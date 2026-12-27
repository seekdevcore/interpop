from .access import one_read_per_request


class RolePermissionsMiddleware:
    """A tabela de permissões é lida no máximo uma vez por requisição (ADR-054)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        with one_read_per_request():
            return self.get_response(request)
