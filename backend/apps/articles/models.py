import uuid
from datetime import timedelta

from django.conf import settings
from django.db import connection, models, transaction
from django.utils import timezone
from django.utils.text import slugify


class Category(models.Model):
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=100, unique=True, blank=True)

    class Meta:
        db_table  = 'categories'
        ordering  = ['name']
        verbose_name_plural = 'categorias'

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name, allow_unicode=True)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


# Número qualquer, só nosso: a trava que põe as trocas de destaque em fila.
FEATURED_SWAP_LOCK = 52_0052


class Article(models.Model):
    class Status(models.TextChoices):
        DRAFT     = 'draft',     'Rascunho'
        PUBLISHED = 'published', 'Publicado'

    id          = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title       = models.CharField(max_length=500)
    slug        = models.SlugField(max_length=520, unique=True, blank=True, db_index=True)
    excerpt     = models.TextField(max_length=1000)
    body        = models.TextField()
    cover_image = models.ImageField(upload_to='covers/%Y/%m/', null=True, blank=True)
    # Legenda da capa (padrão G1 / Folha / Estadão):
    # "Pessoa retratada — Foto: Agência / Fotógrafo"
    cover_caption = models.CharField(
        max_length=300,
        blank=True,
        default='',
        help_text='Legenda da imagem de capa (autor da foto, contexto).',
    )
    author      = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='articles',
    )
    category    = models.ForeignKey(
        Category,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='articles',
    )
    status      = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT, db_index=True)
    is_featured = models.BooleanField(default=False, db_index=True)
    view_count  = models.PositiveIntegerField(default=0)
    created_at  = models.DateTimeField(auto_now_add=True)
    updated_at  = models.DateTimeField(auto_now=True)
    # Primeira publicação. Não muda depois: ordena o site e o resumo semanal.
    published_at = models.DateTimeField(null=True, blank=True)
    # Avisos que a página mostra ao lado da data original (`publication.py`).
    republished_at = models.DateTimeField(null=True, blank=True)
    edited_at      = models.DateTimeField(null=True, blank=True)
    # Sobe a cada gravação que muda o conteúdo ou a situação (`saving.py`).
    version        = models.IntegerField(default=1, db_default=1, editable=False)

    class Meta:
        db_table = 'articles'
        ordering = ['-published_at', '-created_at']
        indexes  = [
            models.Index(fields=['status', '-published_at']),
            models.Index(fields=['author', 'status']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(version__gte=1), name='articles_version_min_1'),
        ]

    def _unique_slug(self) -> str:
        # Título sem letra nem número ("???") daria endereço vazio, que não abre.
        base = slugify(self.title, allow_unicode=True)[:500] or 'materia'
        slug, n = base, 1
        while Article.objects.filter(slug=slug).exclude(pk=self.pk).exists():
            slug, n = f'{base}-{n}', n + 1
        return slug

    def _wait_for_the_swap(self) -> None:
        """Duas matérias virando destaque ao mesmo tempo: cada uma não veria a
        outra, e as duas ficariam. Quem já é o destaque não entra na fila: com a
        linha travada, esperaria por quem espera por ela."""
        if connection.vendor != 'postgresql':
            return
        if Article.objects.filter(
            pk=self.pk, is_featured=True, status=Article.Status.PUBLISHED,
        ).exists():
            return
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(%s)', [FEATURED_SWAP_LOCK])

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = self._unique_slug()
        # Destaque único entre as que estão no ar: marcar esta desmarca as outras.
        # Padrão NYT/Substack — só 1 matéria ocupa o hero da home. Sem isso,
        # Home.tsx (find(is_featured)) pegaria um featured arbitrário quando
        # houvesse 2+. Rascunho guarda a marca e a troca acontece quando ele é
        # publicado. 2 writes (save + update) → atomic por ADR-012.
        published = Article.Status.PUBLISHED
        on_top = self.is_featured and self.status == published
        with transaction.atomic():
            if on_top:
                self._wait_for_the_swap()
            super().save(*args, **kwargs)
            if on_top:
                Article.objects.filter(
                    is_featured=True, status=published,
                ).exclude(pk=self.pk).update(is_featured=False)

    def __str__(self):
        return self.title


class ArticlePhoto(models.Model):
    """Foto da biblioteca da matéria (ADR-062). O corpo a cita pelo nome, em
    `\\image{…}`; o arquivo no disco é outro, regravado e com nome aleatório."""
    id         = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # Sem índice próprio: o do nome único já começa por article_id.
    article    = models.ForeignKey(
        Article, on_delete=models.CASCADE, related_name='photos', db_index=False,
    )
    name       = models.CharField(max_length=100)
    image      = models.ImageField(
        upload_to='photos/%Y/%m/', width_field='width', height_field='height',
    )
    # A página reserva o espaço da foto antes de ela carregar.
    width      = models.PositiveIntegerField(editable=False)
    height     = models.PositiveIntegerField(editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'article_photos'
        ordering = ['created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['article', 'name'], name='unique_photo_name_per_article'),
        ]

    def __str__(self):
        return self.name


def _person(**kwargs):
    """Quem escreveu, pediu ou decidiu. A conta apagada deixa o registro sem nome."""
    return models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
        related_name='+', **kwargs,
    )


class ArticleVersion(models.Model):
    """O histórico da matéria e as propostas de alteração (ADR-052).

    `applied` é a gravação direta; as outras situações são de proposta. Cada linha
    traz os cinco campos inteiros. Gravada só por `saving.py` e `proposals.py`.
    """
    class Status(models.TextChoices):
        APPLIED  = 'applied',  'Gravada direto'
        PENDING  = 'pending',  'Em análise'
        APPROVED = 'approved', 'Aprovada'
        REJECTED = 'rejected', 'Recusada'
        OUTDATED = 'outdated', 'Desatualizada'

    TEXT_FIELDS = ('title', 'excerpt', 'body', 'category', 'cover_caption')

    id            = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # Sem índice próprio: o da lista do histórico já começa por article_id.
    article       = models.ForeignKey(
        Article, on_delete=models.CASCADE, related_name='versions', db_index=False,
    )
    # A versão da matéria de onde este texto partiu.
    base_version  = models.IntegerField()
    title         = models.CharField(max_length=500)
    excerpt       = models.TextField()
    body          = models.TextField()
    category      = models.ForeignKey(
        Category, on_delete=models.SET_NULL, null=True, related_name='+',
    )
    cover_caption = models.CharField(max_length=300, blank=True, default='')
    author        = _person()
    status        = models.CharField(max_length=10, choices=Status.choices)
    decided_by    = _person()
    decided_at    = models.DateTimeField(null=True)
    decision_note = models.TextField(blank=True, default='')
    created_at    = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'article_versions'
        ordering = ['-created_at']
        indexes  = [
            models.Index(fields=['article', '-created_at'],
                         name='article_versions_article_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(base_version__gte=1),
                name='article_versions_base_version_min_1'),
            models.CheckConstraint(
                condition=models.Q(
                    status__in=['applied', 'pending', 'approved', 'rejected', 'outdated']),
                name='article_versions_status_valid'),
            models.UniqueConstraint(
                fields=['article'], condition=models.Q(status='pending'),
                name='article_versions_one_pending_per_article'),
        ]

    def __str__(self):
        return f'{self.title} ({self.get_status_display()})'


class FeatureRequest(models.Model):
    """Pedido para pôr a matéria no destaque da home (ADR-052).

    Vence sozinho: quem lê usa `current_status`. A linha só é gravada como
    `expired` quando outro pedido ou a marca direta toma o lugar dela.
    """
    class Status(models.TextChoices):
        PENDING   = 'pending',   'Em análise'
        APPROVED  = 'approved',  'Aprovado'
        REJECTED  = 'rejected',  'Recusado'
        CANCELLED = 'cancelled', 'Cancelado'
        EXPIRED   = 'expired',   'Vencido'

    VALID_FOR = timedelta(days=7)

    id             = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    article        = models.ForeignKey(
        Article, on_delete=models.CASCADE, related_name='feature_requests', db_index=False,
    )
    requested_by   = _person()
    status         = models.CharField(
        max_length=10, choices=Status.choices, default=Status.PENDING)
    decline_reason = models.CharField(max_length=300, blank=True, default='')
    decided_by     = _person()
    created_at     = models.DateTimeField(auto_now_add=True)
    decided_at     = models.DateTimeField(null=True)

    class Meta:
        db_table = 'feature_requests'
        ordering = ['-created_at']
        indexes  = [
            models.Index(fields=['article', '-created_at'],
                         name='feature_requests_article_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    status__in=['pending', 'approved', 'rejected', 'cancelled', 'expired']),
                name='feature_requests_status_valid'),
            models.UniqueConstraint(
                fields=['article'], condition=models.Q(status='pending'),
                name='feature_requests_one_pending_per_article'),
        ]

    @classmethod
    def waiting(cls) -> models.Q:
        """Os que ainda podem ser decididos."""
        return models.Q(
            status=cls.Status.PENDING, created_at__gt=timezone.now() - cls.VALID_FOR)

    @property
    def expires_at(self):
        return self.created_at + self.VALID_FOR

    @property
    def current_status(self) -> str:
        expired = self.status == self.Status.PENDING and self.expires_at <= timezone.now()
        return self.Status.EXPIRED if expired else self.status

    def __str__(self):
        return f'{self.article_id} ({self.get_status_display()})'
