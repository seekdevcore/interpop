from functools import partial

from django.db import transaction
from rest_framework import serializers

from apps.users.access import user_can
from apps.users.permission_catalog import ARTICLES_REVIEW
from apps.users.serializers import UserPublicSerializer
from .cover import process_cover
from .models import Article, ArticlePhoto, Category
from .photos import photo_name, prepare_photos
from .saving import Conflict
from .validation import TITLE_REQUIRED, article_errors


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model  = Category
        fields = ['id', 'name', 'slug']


class ArticleListSerializer(serializers.ModelSerializer):
    author   = UserPublicSerializer(read_only=True)
    category = CategorySerializer(read_only=True)
    # Read from queryset annotation (set by ArticleListView) — zero extra queries.
    comment_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model  = Article
        fields = [
            'id', 'slug', 'title', 'excerpt', 'cover_image',
            'author', 'category', 'status', 'is_featured',
            'view_count', 'comment_count', 'published_at', 'created_at',
        ]

    def to_representation(self, article):
        """`awaiting` só vem para quem lê as aprovações (`with_awaiting`): para o
        leitor, nem o nome do campo aparece."""
        data = super().to_representation(article)
        if hasattr(article, 'awaits_proposal'):
            data['awaiting'] = [
                kind for kind, waiting in (
                    ('proposal', article.awaits_proposal),
                    ('feature_request', article.awaits_feature),
                ) if waiting
            ]
        return data


class ArticlePhotoSerializer(serializers.ModelSerializer):
    url = serializers.ImageField(source='image', read_only=True)

    class Meta:
        model  = ArticlePhoto
        fields = ['id', 'name', 'url', 'width', 'height']


class ArticleDetailSerializer(ArticleListSerializer):
    photos = ArticlePhotoSerializer(many=True, read_only=True)

    class Meta(ArticleListSerializer.Meta):
        # Corpo, legenda e fotos só na detail view — não inflate o payload da listagem.
        fields = ArticleListSerializer.Meta.fields + [
            'body', 'cover_caption', 'photos', 'updated_at', 'republished_at', 'edited_at',
            'version',
        ]


def api_errors(errors: dict) -> dict:
    """Os erros de `validation.py` com os nomes dos campos da API."""
    if 'category' in errors:
        errors['category_id'] = errors.pop('category')
    return errors


class ArticleWriteSerializer(serializers.ModelSerializer):
    """Aqui só o formato de cada campo. O que cada situação exige, os limites e a
    sintaxe do corpo estão em `validation.py`, que o admin do Django também usa; as
    regras das fotos, em `photos.py`."""
    title = serializers.CharField(
        error_messages={'required': TITLE_REQUIRED, 'blank': TITLE_REQUIRED},
    )
    excerpt = serializers.CharField(required=False, allow_blank=True)
    # Sem aparar: a linha do erro tem de ser a que o autor vê no campo.
    body = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    category_id = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(), source='category', required=False, allow_null=True
    )

    # A versão que a tela abriu. Sem ela, vale só a comparação feita ao gravar.
    version = serializers.IntegerField(required=False, min_value=1)

    photos = ArticlePhotoSerializer(many=True, read_only=True)
    # Arquivo vazio passa daqui para receber o mesmo aviso, com nome, dos outros.
    new_photos = serializers.ListField(
        child=serializers.FileField(allow_empty_file=True), write_only=True, required=False,
    )
    removed_photos = serializers.ListField(
        child=serializers.UUIDField(), write_only=True, required=False,
    )

    class Meta:
        model  = Article
        fields = [
            'id', 'slug', 'title', 'excerpt', 'body', 'cover_image', 'cover_caption',
            'category_id', 'status', 'is_featured',
            'photos', 'new_photos', 'removed_photos', 'version',
        ]
        # Voltam na resposta: o editor precisa do id e do endereço do rascunho que
        # acabou de criar, e do endereço que a primeira publicação refez.
        read_only_fields = ['id', 'slug']

    def validate_cover_image(self, upload):
        return upload and process_cover(upload)

    def validate(self, attrs):
        opened = attrs.pop('version', None)
        if self.instance and opened not in (None, self.instance.version):
            raise Conflict
        if not user_can(self.context['request'].user, ARTICLES_REVIEW):
            # Ignorado, e não recusado: a resposta traz a marca como ela está.
            attrs.pop('is_featured', None)

        saved = self.instance.photos.values_list('pk', 'name') if self.instance else ()
        removed = attrs.get('removed_photos', ())
        kept = {name for pk, name in saved if pk not in removed}
        uploads = attrs.get('new_photos', ())

        # A foto recusada conta como presente: o corpo não precisa reclamar também.
        photos = kept | {photo_name(upload) for upload in uploads}
        errors = api_errors(article_errors(self.instance, attrs, photos))
        try:
            attrs['new_photos'] = prepare_photos(kept, uploads)
        except serializers.ValidationError as refused:
            errors['photos'] = refused.detail
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    def create(self, validated_data):
        validated_data['author'] = self.context['request'].user
        return self._save(super().create, validated_data)

    def update(self, instance, validated_data):
        return self._save(partial(super().update, instance), validated_data)

    @transaction.atomic
    def _save(self, save_article, validated_data):
        """A matéria e as fotos entram juntas ou não entram."""
        new = validated_data.pop('new_photos', ())
        removed = validated_data.pop('removed_photos', ())
        article = save_article(validated_data)
        # Primeiro as que saem: a nova pode ter o mesmo nome.
        article.photos.filter(pk__in=removed).delete()
        article.photos.add(*new, bulk=False)
        return article
