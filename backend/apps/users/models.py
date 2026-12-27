import uuid
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models
from django.utils import timezone

from .managers import UserManager


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        DEV    = 'dev',    'Dev'              # dono/criador — todo poder do admin + IMUNE a ban
        ADMIN  = 'admin',  'Administrador'   # poder total — incluindo banir (também imune a ban)
        EDITOR = 'editor', 'Editor'           # publica artigos + solicita ban
        USER   = 'user',   'Leitor'           # cadastro público; só lê/comenta/curte

    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email      = models.EmailField(unique=True, db_index=True)
    username   = models.CharField(max_length=150, unique=True, db_index=True)
    first_name = models.CharField(max_length=150)
    last_name  = models.CharField(max_length=150)
    role       = models.CharField(max_length=10, choices=Role.choices, default=Role.USER, db_index=True)
    bio        = models.TextField(blank=True)
    avatar     = models.ImageField(upload_to='avatars/%Y/%m/', null=True, blank=True)

    # Entrar com Google (ADR-048): o `sub` do ID token, o identificador fixo
    # da conta Google. O e-mail continua sendo a identidade; isto só diz
    # qual conta Google é mais uma porta para esta conta. NULL quando não há
    # Google ligado (nunca ''), para o índice único aceitar várias contas sem
    # Google no SQLite e no PostgreSQL. `editable=False`: não aparece em
    # formulário nenhum; ligar e desligar é só pelo fluxo do Google.
    google_sub = models.CharField(
        max_length=255, unique=True, null=True, blank=True, editable=False,
    )

    is_active  = models.BooleanField(default=True)
    is_staff   = models.BooleanField(default=False)
    is_banned  = models.BooleanField(default=False, db_index=True)

    date_joined = models.DateTimeField(auto_now_add=True)
    updated_at  = models.DateTimeField(auto_now=True)

    USERNAME_FIELD  = 'email'
    REQUIRED_FIELDS = ['username', 'first_name', 'last_name']

    objects = UserManager()

    class Meta:
        db_table = 'users'
        ordering = ['-date_joined']
        indexes = [
            models.Index(fields=['role', 'is_active', 'is_banned']),
        ]

    def __str__(self) -> str:
        return self.email

    @property
    def full_name(self) -> str:
        return f'{self.first_name} {self.last_name}'.strip()

    @property
    def avatar_initial(self) -> str:
        return (self.first_name[:1] or self.email[:1]).upper()

    @property
    def is_dev(self) -> bool:
        return self.role == self.Role.DEV

    @property
    def is_admin(self) -> bool:
        """Inclui Dev: dev é admin++. É um fato sobre o cargo, para a hierarquia;
        não libera acesso. Para "pode fazer isto?", use `access.user_can`."""
        return self.role in (self.Role.ADMIN, self.Role.DEV)

    @property
    def is_editor(self) -> bool:
        return self.role == self.Role.EDITOR

    @property
    def is_immune_to_ban(self) -> bool:
        """Imune a SOLICITAÇÃO de ban (BanRequest, feita por editor): dev e
        admin nunca podem ser alvo de pedido de banimento. O ban DIRETO usa a
        regra relacional `can_be_banned_by` (dev pode banir admin)."""
        return self.role in (self.Role.DEV, self.Role.ADMIN)

    def is_within_reach_of(self, actor: 'User | None') -> bool:
        """A parte da regra de banimento que nenhuma permissão muda (ADR-054):
          - dev:        NUNCA banível (superadmin, imune a todos);
          - admin:      banível APENAS por um dev;
          - ninguém bane a si mesmo.
        Relacional: depende do ator, não só do alvo."""
        if actor is None or not getattr(actor, 'is_authenticated', False):
            return False
        if actor.pk == self.pk:
            return False
        if self.role == self.Role.DEV:    # dev é imune a todos
            return False
        if self.role == self.Role.ADMIN:  # admin só pode ser banido por um dev
            return actor.is_dev
        return True

    def can_be_banned_by(self, actor: 'User | None') -> bool:
        """Ban DIRETO: a hierarquia acima e a permissão de banir, que o site
        liga e desliga por cargo."""
        from .access import user_can
        from .permission_catalog import BANS_APPLY
        return self.is_within_reach_of(actor) and user_can(actor, BANS_APPLY)

    def can_be_unbanned_by(self, actor: 'User | None') -> bool:
        """Quem pode DESBANIR quem — mesma hierarquia do ban (por role do alvo):
        admin só é desbanível por dev; editor/user por quem pode banir. Impede
        que um admin comum DESFAÇA a punição que um dev aplicou sobre um admin
        (anularia a regra pelo lado inverso)."""
        return self.can_be_banned_by(actor)


class RolePermission(models.Model):
    """Uma permissão que alguém mudou pelo site (ADR-054).

    Só o que foi mudado: a lista de permissões, os valores iniciais e as travas
    estão em `permission_catalog.py`. Leia por `access.user_can` e mude por
    `access.change_permission`, que confere a trava e audita. Fora do /admin/
    do Django de propósito: lá não há trava nem registro.
    """
    role       = models.CharField(max_length=10, choices=User.Role.choices)
    permission = models.CharField(max_length=60)
    allowed    = models.BooleanField()
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'role_permissions'
        constraints = [
            models.UniqueConstraint(
                fields=['role', 'permission'], name='role_permissions_role_permission_uniq',
            ),
            # O dev tem sempre tudo: nem por SQL direto existe linha para ele.
            models.CheckConstraint(
                condition=models.Q(role__in=['admin', 'editor', 'user']),
                name='role_permissions_role_valid',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.permission}: {self.role} = {self.allowed}'


class PasswordResetToken(models.Model):
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user       = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='password_reset_tokens',
    )
    token      = models.UUIDField(unique=True, default=uuid.uuid4, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_used    = models.BooleanField(default=False, db_index=True)

    class Meta:
        db_table = 'password_reset_tokens'
        indexes  = [models.Index(fields=['token', 'is_used'])]

    def save(self, *args, **kwargs):
        if not self.expires_at:
            self.expires_at = timezone.now() + timedelta(hours=1)
        super().save(*args, **kwargs)

    @property
    def is_valid(self) -> bool:
        return not self.is_used and timezone.now() < self.expires_at

    def __str__(self):
        return f'PasswordResetToken for {self.user_id}'
