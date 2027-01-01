from django import forms
from django.contrib import admin
from django.contrib.admin.widgets import AdminTextareaWidget, AdminTextInputWidget
from django.core.files.uploadedfile import UploadedFile
from rest_framework.exceptions import ValidationError

from .cover import process_cover
from .models import Article, Category
from .publication import READER_FIELDS, publication_fields
from .validation import MAX_LENGTH, article_errors


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display  = ('name', 'slug')
    prepopulated_fields = {'slug': ('name',)}


class ArticleForm(forms.ModelForm):
    """A mesma validação da API (`validation.py`, ADR-061)."""
    title = forms.CharField(
        widget=AdminTextInputWidget(attrs={'maxlength': MAX_LENGTH['title'][0]}),
    )
    # O rascunho pode não ter resumo nem corpo: quem cobra é a publicação.
    excerpt = forms.CharField(
        required=False,
        widget=AdminTextareaWidget(attrs={'maxlength': MAX_LENGTH['excerpt'][0]}),
    )
    body = forms.CharField(required=False, strip=False, widget=AdminTextareaWidget)

    def clean_cover_image(self):
        cover = self.cleaned_data['cover_image']
        # A capa que não mudou vem como está no banco, e a retirada vem como `False`.
        if not isinstance(cover, UploadedFile):
            return cover
        try:
            return process_cover(cover)
        except ValidationError as error:
            raise forms.ValidationError(error.detail)

    def clean(self):
        cleaned = super().clean()
        before = None if self.instance._state.adding else self.instance
        for field, messages in article_errors(before, cleaned).items():
            # O campo que já falhou sozinho saiu de `cleaned` e tem o seu aviso.
            if field not in self.errors:
                self.add_error(field, messages)
        return cleaned


@admin.register(Article)
class ArticleAdmin(admin.ModelAdmin):
    form           = ArticleForm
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
        # e edição de artigo já publicado. Republicar e editar ficam em datas
        # próprias, com a mesma regra da API (ADR-060).
        before = Article.objects.filter(pk=obj.pk).first()
        after = {f: getattr(obj, f) for f in ('status', 'published_at', *READER_FIELDS)}
        fields = publication_fields(before, after)
        # Endereço digitado nesta gravação é escolha de quem publica.
        if form is not None and 'slug' in form.changed_data:
            fields.pop('slug', None)
        for field, value in fields.items():
            setattr(obj, field, value)
        super().save_model(request, obj, form, change)
