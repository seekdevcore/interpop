from functools import partial

from django import forms
from django.contrib import admin
from django.contrib.admin.widgets import AdminTextareaWidget, AdminTextInputWidget
from django.core.files.uploadedfile import UploadedFile
from rest_framework.exceptions import ValidationError

from apps.users.access import user_can
from apps.users.permission_catalog import ARTICLES_REVIEW

from .cover import process_cover
from .models import Article, Category
from .publication import READER_FIELDS
from .saving import Conflict, lock_unchanged, save_article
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
    # A versão que a tela abriu: volta no envio, para a tela velha não gravar por cima.
    opened_version = forms.IntegerField(required=False, widget=forms.HiddenInput)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if not self.instance._state.adding:
            self.initial.setdefault('opened_version', self.instance.version)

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
        if before:
            try:
                # O admin abre a transação antes de validar: a trava vale até gravar.
                lock_unchanged(before, opened=cleaned.get('opened_version'))
            except Conflict as conflict:
                raise forms.ValidationError(conflict.detail)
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
    readonly_fields = ('view_count', 'version', 'created_at', 'updated_at')

    def get_readonly_fields(self, request, obj=None):
        fields = super().get_readonly_fields(request, obj)
        return fields if user_can(request.user, ARTICLES_REVIEW) else (*fields, 'is_featured')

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
        # próprias, com a mesma regra da API (ADR-060), e o histórico também (ADR-052).
        before = Article.objects.filter(pk=obj.pk).first()
        changes = {
            f: getattr(obj, f) for f in ('status', 'published_at', 'category', *READER_FIELDS)
        }
        save = partial(super().save_model, request, obj, form, change)

        def write(fields):
            # Endereço digitado nesta gravação é escolha de quem publica.
            if form is not None and 'slug' in form.changed_data:
                fields.pop('slug', None)
            for field, value in fields.items():
                setattr(obj, field, value)
            save()
            return obj

        save_article(request, before, changes, write)
