from rest_framework import serializers

from apps.users.serializers import UserPublicSerializer

from .models import Article, ArticleVersion, FeatureRequest
from .saving import differs
from .serializers import ArticleWriteSerializer, CategorySerializer
from .validation import TITLE_REQUIRED


class ProposalSerializer(ArticleWriteSerializer):
    """Os cinco campos que a proposta pode mudar, com a validação da publicação.
    O que não vem fica como está no ar."""
    title = serializers.CharField(required=False, error_messages={'blank': TITLE_REQUIRED})
    version = serializers.IntegerField(min_value=1)

    class Meta:
        model  = Article
        fields = ['title', 'excerpt', 'body', 'cover_caption', 'category_id', 'version']

    IMAGES = ('cover_image', 'new_photos', 'removed_photos')

    def validate(self, attrs):
        if images := [field for field in self.IMAGES if field in self.initial_data]:
            # Ignorar em silêncio faria a pessoa achar que a foto foi junto.
            raise serializers.ValidationError(dict.fromkeys(
                images, ['A proposta não troca capa nem fotos.']))
        attrs = super().validate(attrs)
        texts = {f: attrs[f] for f in ArticleVersion.TEXT_FIELDS if f in attrs}
        if not differs(self.instance, texts, texts):
            raise serializers.ValidationError('A proposta está igual ao que está no ar.')
        return texts


class RejectionSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=300)


class OptionalRejectionSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=300, allow_blank=True, default='')


class VersionSerializer(serializers.ModelSerializer):
    """Uma linha do histórico, sem os textos."""
    author     = UserPublicSerializer(read_only=True)
    decided_by = UserPublicSerializer(read_only=True)

    class Meta:
        model  = ArticleVersion
        fields = [
            'id', 'status', 'base_version', 'author', 'created_at',
            'decided_by', 'decided_at', 'decision_note',
        ]


class VersionTextsSerializer(serializers.Serializer):
    """Os cinco campos, de uma versão ou da matéria que está no ar."""
    title         = serializers.CharField()
    excerpt       = serializers.CharField()
    body          = serializers.CharField()
    cover_caption = serializers.CharField()
    category      = CategorySerializer()


class FeatureRequestSerializer(serializers.ModelSerializer):
    status       = serializers.CharField(source='current_status', read_only=True)
    requested_by = UserPublicSerializer(read_only=True)
    decided_by   = UserPublicSerializer(read_only=True)
    expires_at   = serializers.DateTimeField(read_only=True)

    class Meta:
        model  = FeatureRequest
        fields = [
            'id', 'status', 'requested_by', 'created_at', 'expires_at',
            'decided_by', 'decided_at', 'decline_reason',
        ]
