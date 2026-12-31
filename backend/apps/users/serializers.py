import re

from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from .access import user_can
from .avatar import process_avatar
from .lockout import clear_account_failures
from .models import PasswordResetToken, User
from .permission_catalog import PERMISSIONS

# Handle público: letras, números, ponto, hífen ou underline (ex.: Intetsu_Gabe).
# Case é PRESERVADO (não força lowercase) — unicidade é checada case-insensitive.
USERNAME_RE = re.compile(r'^[A-Za-z0-9_.-]+$')


def _validate_username(value, *, exclude_pk=None):
    value = value.strip()
    if not value:
        raise serializers.ValidationError('O nome de usuário não pode ser vazio.')
    if not USERNAME_RE.match(value):
        raise serializers.ValidationError(
            'Use apenas letras, números, ponto, hífen ou underline (sem espaços).'
        )
    qs = User.objects.filter(username__iexact=value)
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    if qs.exists():
        raise serializers.ValidationError('Este nome de usuário já está em uso.')
    return value


# ── Public user representation ───────────────────────────────────────────────

class UserPublicSerializer(serializers.ModelSerializer):
    full_name      = serializers.CharField(read_only=True)
    avatar_initial = serializers.CharField(read_only=True)

    class Meta:
        model  = User
        fields = [
            'id', 'username', 'full_name', 'first_name', 'last_name',
            'role', 'bio', 'avatar', 'avatar_initial', 'date_joined', 'is_banned',
        ]


# ── O próprio usuário (/me, login, cadastro) ─────────────────────────────────

class UserMeSerializer(UserPublicSerializer):
    """Público + o próprio e-mail + o que a pessoa pode. Só para respostas ao
    dono da conta.

    Nunca usar aninhado: UserPublicSerializer aparece como autor em artigos,
    comentários e moderação, e lá o e-mail e as permissões não podem sair.

    `permissions` só diz ao site quais botões mostrar. Quem decide é o
    endpoint, que pergunta de novo a `user_can` (ADR-054).
    """
    permissions = serializers.SerializerMethodField()

    class Meta(UserPublicSerializer.Meta):
        fields = UserPublicSerializer.Meta.fields + ['email', 'permissions']
        read_only_fields = ['email']

    def get_permissions(self, user) -> list[str]:
        return [code for code in PERMISSIONS if user_can(user, code)]


# ── Usuários no Painel ───────────────────────────────────────────────────────

class UserStaffSerializer(UserPublicSerializer):
    """O que o editor vê no Painel: público + contagens, sem e-mail nem datas
    de acesso. Basta para escolher quem banir (U11).

    `ban_requested`: quem está vendo já pediu o banimento desta pessoa e o
    pedido segue em aberto."""
    article_count = serializers.IntegerField(read_only=True, default=0)
    comment_count = serializers.IntegerField(read_only=True, default=0)
    ban_requested = serializers.BooleanField(read_only=True, default=False)

    class Meta(UserPublicSerializer.Meta):
        fields = UserPublicSerializer.Meta.fields + [
            'article_count', 'comment_count', 'ban_requested',
        ]


class UserAdminSerializer(UserStaffSerializer):
    """O que admin e dev veem: soma e-mail e datas de acesso."""

    class Meta(UserStaffSerializer.Meta):
        fields = UserStaffSerializer.Meta.fields + [
            'email', 'last_login', 'updated_at',
        ]


# ── Auth ─────────────────────────────────────────────────────────────────────

class LoginSerializer(serializers.Serializer):
    email    = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    # "Lembrar de mim": ausente vale como desmarcado (sessão do navegador).
    # Valor que não é booleano dá 400 aqui, antes do `authenticate`, então
    # não conta tentativa no django-axes.
    remember = serializers.BooleanField(default=False)

    def validate(self, data):
        request = self.context.get('request')
        user = authenticate(request=request, username=data['email'], password=data['password'])
        if not user:
            raise serializers.ValidationError('E-mail ou senha inválidos.')
        if not user.is_active:
            raise serializers.ValidationError('Conta desativada.')
        if user.is_banned:
            raise serializers.ValidationError('Conta suspensa.')
        clear_account_failures(user.email)
        data['user'] = user
        return data


class RegisterSerializer(serializers.ModelSerializer):
    password  = serializers.CharField(write_only=True, min_length=8)
    password2 = serializers.CharField(write_only=True, label='Confirmação de senha')

    class Meta:
        model  = User
        fields = ['email', 'username', 'first_name', 'last_name', 'password', 'password2']

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError('Este e-mail já está em uso.')
        return value.lower()

    def validate_username(self, value):
        return _validate_username(value)

    def validate(self, data):
        if data['password'] != data.pop('password2'):
            raise serializers.ValidationError({'password2': 'As senhas não coincidem.'})
        try:
            validate_password(data['password'])
        except DjangoValidationError as e:
            raise serializers.ValidationError({'password': list(e.messages)})
        return data

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('Senha atual incorreta.')
        return value

    def validate_new_password(self, value):
        try:
            validate_password(value, user=self.context['request'].user)
        except DjangoValidationError as e:
            raise serializers.ValidationError(list(e.messages))
        return value

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.save(update_fields=['password', 'updated_at'])
        return user


class UpdateProfileSerializer(serializers.ModelSerializer):
    # Declarado explicitamente para (1) trocar o UniqueValidator automático do
    # DRF (case-sensitive) por checagem iexact e (2) preservar o case digitado.
    username = serializers.CharField(max_length=150, required=False)

    class Meta:
        model  = User
        fields = ['username', 'first_name', 'last_name', 'bio', 'avatar']

    def validate_username(self, value):
        return _validate_username(value, exclude_pk=self.instance.pk if self.instance else None)

    def validate_avatar(self, value):
        # Limite de 15 MB, formatos, megapixels e reprocessamento: avatar.py.
        if value is None:
            return value
        return process_avatar(value)

    def update(self, instance, validated_data):
        old_avatar = (
            instance.avatar.name if 'avatar' in validated_data and instance.avatar else None
        )
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save(update_fields=list(validated_data.keys()) + ['updated_at'])
        # A foto antiga sai do disco só depois do commit: se a transação
        # voltar atrás, o banco ainda aponta para ela.
        if old_avatar and old_avatar != instance.avatar.name:
            storage = instance.avatar.storage
            transaction.on_commit(lambda: storage.delete(old_avatar))
        return instance


# ── Password reset ────────────────────────────────────────────────────────────

class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.lower().strip()

    def save(self):
        email = self.validated_data['email']
        try:
            user = User.objects.get(email=email, is_active=True)
        except User.DoesNotExist:
            return None

        # Invalidate any existing unused tokens for this user
        PasswordResetToken.objects.filter(user=user, is_used=False).update(is_used=True)

        token = PasswordResetToken.objects.create(user=user)
        return token


class PasswordResetConfirmSerializer(serializers.Serializer):
    token        = serializers.UUIDField()
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_token(self, value):
        try:
            self._token_obj = PasswordResetToken.objects.select_related('user').get(token=value)
        except PasswordResetToken.DoesNotExist:
            raise serializers.ValidationError('Token inválido.')
        if not self._token_obj.is_valid:
            raise serializers.ValidationError('Token expirado ou já utilizado.')
        return value

    def validate_new_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as e:
            raise serializers.ValidationError(list(e.messages))
        return value

    def save(self):
        # @transaction.atomic: dois writes (user.password + token.is_used) que
        # precisam comitar juntos. Sem isso, crash entre as duas linhas deixava
        # token consumido mas senha não trocada — usuário ficava sem acesso.
        # ADR-012 / item C3 do Improvement-system.md §11.1.
        from django.db import transaction

        from .services import blacklist_all_user_tokens

        with transaction.atomic():
            user = self._token_obj.user
            user.set_password(self.validated_data['new_password'])
            # Redefinir a senha desliga o Google (ADR-048; revisão de segurança
            # do PR #79, G-04). Quem retoma a conta pelo e-mail corta também
            # um Google que outra pessoa tenha ligado a ela. Para voltar a
            # entrar com o Google, liga de novo, com a senha nova.
            user.google_sub = None
            user.save(update_fields=['password', 'google_sub', 'updated_at'])
            self._token_obj.is_used = True
            self._token_obj.save(update_fields=['is_used'])
            # S7 — reset por email invalida TODAS as sessões. Cenário típico:
            # usuário reseta porque suspeita de invasão — atacante autenticado
            # em outro device é cortado imediatamente.
            blacklist_all_user_tokens(user)
            # Quem esqueceu a senha costuma ter travado a conta tentando.
            clear_account_failures(user.email)
            return user


class RolePermissionChangeSerializer(serializers.Serializer):
    role       = serializers.ChoiceField(choices=User.Role.choices)
    permission = serializers.ChoiceField(choices=list(PERMISSIONS))
    allowed    = serializers.BooleanField()
