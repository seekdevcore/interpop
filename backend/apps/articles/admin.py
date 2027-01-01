from django.contrib import admin
from django.utils import timezone

from .models import Article, Category


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display  = ('name', 'slug')
    prepopulated_fields = {'slug': ('name',)}


@admin.register(Article)
class ArticleAdmin(admin.ModelAdmin):
    list_display   = ('title', 'author', 'category', 'status', 'is_featured', 'view_count', 'published_at')
    list_filter    = ('status', 'is_featured', 'category')
    search_fields  = ('title', 'author__email')
    prepopulated_fields = {'slug': ('title',)}
    readonly_fields = ('view_count', 'created_at', 'updated_at')

    def save_model(self, request, obj, form, change):
        # OPS-1 (CONCERNS / F-10): ao publicar via admin, popular
        # published_at automaticamente. Editor frequentemente esquecia
        # do campo (null=True, blank=True) — artigo virava 'published'
        # com published_at=None, quebrando:
        #   - ordering '-published_at' (joga para o fim)
        #   - template `|date:"d \d\e F"` (renderiza vazio)
        #   - ranking de busca cai no fallback `-created_at`
        # NÃO sobrescreve valor existente: respeita agendamento manual
        # e edição de artigo já publicado.
        if obj.status == Article.Status.PUBLISHED and obj.published_at is None:
            obj.published_at = timezone.now()
        super().save_model(request, obj, form, change)
