"""Apaga do disco o arquivo da foto que saiu do banco (ADR-062).

Vale para os três caminhos: foto tirada da biblioteca, matéria apagada pela API e
matéria apagada no admin. Depois do commit: se a transação voltar atrás, a linha
continua lá e o arquivo também tem de continuar.
"""
from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import ArticlePhoto


@receiver(post_delete, sender=ArticlePhoto, dispatch_uid='articles.delete_photo_file')
def delete_photo_file(sender, instance, **kwargs):
    image = instance.image
    transaction.on_commit(lambda: image.storage.delete(image.name))
