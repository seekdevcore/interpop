import uuid
from django.db import models


class NewsletterSubscriber(models.Model):
    email              = models.EmailField(unique=True, db_index=True)
    subscribed_at      = models.DateTimeField(auto_now_add=True)
    is_active          = models.BooleanField(default=True, db_index=True)
    unsubscribe_token  = models.UUIDField(unique=True, default=uuid.uuid4, db_index=True)
    # Fim da janela da última edição enviada a esta pessoa. É marcado antes do
    # envio, num UPDATE só, e impede que uma tarefa refeita mande de novo.
    last_edition_end   = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        db_table = 'newsletter_subscribers'
        ordering = ['-subscribed_at']
        indexes  = [models.Index(fields=['email', 'is_active'])]

    def __str__(self):
        return self.email


class NewsletterEdition(models.Model):
    """Uma edição do resumo semanal. Semana sem matéria não tem edição."""

    window_end = models.DateTimeField(unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # Vazio enquanto os envios ainda estão indo para a fila. Se a tarefa cair
    # no meio, a próxima tentativa encontra o campo vazio e continua.
    queued_at  = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'newsletter_editions'
        ordering = ['-window_end']

    def __str__(self):
        return f'Edição fechada em {self.window_end:%d/%m/%Y}'
