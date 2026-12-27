from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.users.access import user_can
from apps.users.permission_catalog import (
    BANS_APPLY,
    BANS_REQUEST,
    BANS_REVIEW,
    USERS_VIEW_EMAIL,
)
from apps.users.permissions import Can, IsNotBanned
from .models import Ban, BanRequest
from .serializers import BanRequestSerializer, BanSerializer
from .services import (
    approve_ban_request,
    ban_user,
    reject_ban_request,
    unban_user,
)


def _person_search(user, relation):
    """Busca pela pessoa. Quem não vê e-mail não busca por ele: a presença na
    lista o revelaria (U11, como em UserListView)."""
    fields = [f'{relation}__username', f'{relation}__first_name', f'{relation}__last_name']
    return [f'{relation}__email', *fields] if user_can(user, USERS_VIEW_EMAIL) else fields


# ─── Ban direto ──────────────────────────────────────────────────────────

class BanListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsNotBanned, Can(BANS_APPLY)]
    serializer_class   = BanSerializer
    # `pk` desempata datas iguais. Fica aqui, e não no Meta.ordering, porque lá
    # viraria migration.
    queryset           = Ban.objects.filter(is_active=True).select_related(
        'user', 'banned_by', 'unbanned_by'
    ).order_by('-created_at', 'pk')
    ordering_fields = ['created_at']

    @property
    def search_fields(self):
        return _person_search(self.request.user, 'user')

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        target          = serializer.validated_data['user']
        reason          = serializer.validated_data['reason']
        trigger_message = serializer.validated_data.get('trigger_message', '')

        ban = ban_user(target, request.user, reason, trigger_message)
        return Response(BanSerializer(ban).data, status=status.HTTP_201_CREATED)


class BanDestroyView(generics.RetrieveDestroyAPIView):
    permission_classes = [IsNotBanned, Can(BANS_APPLY)]
    serializer_class   = BanSerializer
    queryset           = Ban.objects.filter(is_active=True).select_related('user', 'banned_by')
    lookup_field       = 'pk'

    def perform_destroy(self, instance):
        unban_user(instance, self.request.user)


# ─── BanRequest (um solicita, outro decide) ──────────────────────────────

class BanRequestListCreateView(generics.ListCreateAPIView):
    """
    GET  → quem decide vê todas, menos as contra si; os demais, só as que fizeram
    POST → cria nova solicitação
    """
    serializer_class   = BanRequestSerializer
    filterset_fields   = ['status']
    ordering_fields    = ['created_at']

    def get_permissions(self):
        who = Can(BANS_REQUEST) if self.request.method == 'POST' else IsAuthenticated
        return [IsNotBanned(), who()]

    @property
    def search_fields(self):
        return _person_search(self.request.user, 'target')

    def get_queryset(self):
        qs = BanRequest.objects.select_related(
            'target', 'requested_by', 'decided_by',
        ).order_by('-created_at', 'pk')
        u = self.request.user
        if user_can(u, BANS_REVIEW):
            return qs.exclude(target=u)
        return qs.filter(requested_by=u)

    def perform_create(self, serializer):
        serializer.save(requested_by=self.request.user)


class BanRequestDecideView(APIView):
    """POST /api/moderation/ban-requests/<pk>/decide/ — aprova ou rejeita.

    Body: { "action": "approve" | "reject", "decision_note": "..." (opcional) }
    Aprovar cria Ban real (User.is_banned=True). Rejeitar só muda status.
    """
    permission_classes = [IsNotBanned, Can(BANS_REVIEW)]

    def post(self, request, pk):
        try:
            obj = BanRequest.objects.get(pk=pk)
        except BanRequest.DoesNotExist:
            return Response({'detail': 'Solicitação não encontrada.'}, status=status.HTTP_404_NOT_FOUND)

        if obj.status != BanRequest.Status.PENDING:
            return Response(
                {'detail': f'Solicitação já {obj.get_status_display().lower()}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        action = request.data.get('action')
        note   = request.data.get('decision_note', '')

        if action == 'approve':
            approve_ban_request(obj, request.user, decision_note=note)
        elif action == 'reject':
            reject_ban_request(obj, request.user, decision_note=note)
        else:
            return Response(
                {'detail': "action deve ser 'approve' ou 'reject'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        obj.refresh_from_db()
        return Response(BanRequestSerializer(obj).data, status=status.HTTP_200_OK)
