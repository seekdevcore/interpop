from rest_framework import serializers
from apps.users.serializers import UserPublicSerializer
from .models import Article, Category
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


class ArticleDetailSerializer(ArticleListSerializer):
    class Meta(ArticleListSerializer.Meta):
        # cover_caption só na detail view — não inflate o payload da listagem.
        fields = ArticleListSerializer.Meta.fields + [
            'body', 'cover_caption', 'updated_at', 'republished_at', 'edited_at',
        ]


class ArticleWriteSerializer(serializers.ModelSerializer):
    """Aqui só o formato de cada campo. O que cada situação exige, os limites e a
    sintaxe do corpo estão em `validation.py`, que o admin do Django também usa."""
    title = serializers.CharField(
        error_messages={'required': TITLE_REQUIRED, 'blank': TITLE_REQUIRED},
    )
    excerpt = serializers.CharField(required=False, allow_blank=True)
    # Sem aparar: a linha do erro tem de ser a que o autor vê no campo.
    body = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    category_id = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(), source='category', required=False, allow_null=True
    )

    class Meta:
        model  = Article
        fields = [
            'id', 'slug', 'title', 'excerpt', 'body', 'cover_image', 'cover_caption',
            'category_id', 'status', 'is_featured',
        ]
        # Voltam na resposta: o editor precisa do id e do endereço do rascunho que
        # acabou de criar, e do endereço que a primeira publicação refez.
        read_only_fields = ['id', 'slug']

    def validate(self, attrs):
        errors = article_errors(self.instance, attrs)
        if 'category' in errors:
            errors['category_id'] = errors.pop('category')
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    def create(self, validated_data):
        validated_data['author'] = self.context['request'].user
        return super().create(validated_data)
