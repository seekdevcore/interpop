from django.apps import AppConfig


class NewsletterConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name               = 'apps.newsletter'
    label              = 'newsletter'
    # Sem `ready()` e sem sinais: publicar uma matéria não manda e-mail. O
    # resumo sai uma vez por semana, pelo agendamento `CELERY_BEAT_SCHEDULE`
    # (ADR-059).
