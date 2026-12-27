import logging

from django.conf import settings
from django.contrib.auth import authenticate
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Exists, OuterRef, Q
from rest_framework import generics, status
from rest_framework.exceptions import NotFound
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.moderation.models import BanRequest

from . import google_signin
from .access import cell_value, change_permission, user_can
from .models import User
from .permission_catalog import (
    BANS_APPLY,
    GROUPS,
    PERMISSIONS_MANAGE,
    ROLES,
    USERS_VIEW,
    USERS_VIEW_EMAIL,
    lock_reason_for,
)
from .permissions import Can, IsNotBanned
from .serializers import (
    ChangePasswordSerializer,
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    RolePermissionChangeSerializer,
    UpdateProfileSerializer,
    UserAdminSerializer,
    UserMeSerializer,
    UserStaffSerializer,
)
from .services import (
    blacklist_all_user_tokens,
    logout_user,
    rotate_refresh_token,
    start_session,
)

logger = logging.getLogger(__name__)


# ── Auth endpoints ────────────────────────────────────────────────────────────

class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes   = [ScopedRateThrottle]
    throttle_scope     = 'auth'

    def post(self, request):
        serializer = LoginSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        return start_session(
            request, user, remember=serializer.validated_data['remember'],
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        response = Response({'detail': 'Logout realizado.'}, status=status.HTTP_200_OK)
        logout_user(request, response)
        return response


class RegisterView(generics.CreateAPIView):
    permission_classes = [AllowAny]
    throttle_classes   = [ScopedRateThrottle]
    throttle_scope     = 'auth'
    serializer_class   = RegisterSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        # O cadastro não tem a caixa "Lembrar de mim": sessão de 30 dias.
        return start_session(
            request, user, remember=True, status_code=status.HTTP_201_CREATED,
        )


# ── Entrar com Google (ADR-048, réplica animada Fatia 3b) ────────────────────

def _bad_request(detail: str, **extra) -> Response:
    # 400, nunca 401: o interceptador do front trata 401 como sessão vencida
    # e tentaria renovar o token antes de mostrar a mensagem.
    return Response({**extra, 'detail': detail}, status=status.HTTP_400_BAD_REQUEST)


class _GoogleBaseView(APIView):
    """Base das duas rotas do Google.

    - Só aceitam JSON (`JSONParser`). Um site de terceiros consegue mandar
      um <form> para cá sem preflight, mas não um corpo JSON: isso fecha o
      "login CSRF" (o atacante logar o leitor na conta DELE). Formulário e
      multipart levam 415.
    - Usam o mesmo limite de tentativas do login por senha (escopo `auth`).
    - Sem `GOOGLE_OAUTH_CLIENT_ID` no ambiente, a rota responde 404 antes de
      ler o corpo, gastar o limite ou falar com o Google.
    """

    permission_classes = [AllowAny]
    throttle_classes   = [ScopedRateThrottle]
    throttle_scope     = 'auth'
    parser_classes     = [JSONParser]

    def initial(self, request, *args, **kwargs):
        if not settings.GOOGLE_OAUTH_CLIENT_ID:
            raise NotFound()
        super().initial(request, *args, **kwargs)


class GoogleLoginView(_GoogleBaseView):
    """POST /auth/google/ {credential}: os três casos do ADR-048.

    - `sub` já ligado a uma conta: entra (200).
    - Nenhuma conta com o e-mail: cria a de leitor, sem senha, e entra (201).
    - Conta com o e-mail e sem Google: 409 `link_required` com o
      `link_token`; o front pede a senha e chama /auth/google/link/.

    Sempre `remember=True` (30 dias): o botão do Google não tem a caixa
    "Lembrar de mim" (ADR-048, nota da Fatia 3b).
    """

    def post(self, request):
        data = request.data
        credential = data.get('credential') if isinstance(data, dict) else None
        try:
            identity = google_signin.verify_credential(credential)
        except google_signin.GoogleTokenError as exc:
            logger.info('google: credential recusada (%s)', exc)
            return _bad_request(google_signin.NEUTRAL_DETAIL)

        try:
            user = google_signin.find_account(identity.sub, identity.email)
        except google_signin.AmbiguousAccount:
            logger.warning('google: duas contas com o mesmo e-mail em caixa diferente')
            return _bad_request(google_signin.NEUTRAL_DETAIL)

        if user is None:
            user = google_signin.create_google_account(identity)
            if user is None:
                return _bad_request(google_signin.NEUTRAL_DETAIL)
            google_signin.record_audit(
                request, user, google_signin.SIGNUP_ACTION, status.HTTP_201_CREATED,
            )
            return start_session(
                request, user, remember=True, status_code=status.HTTP_201_CREATED,
            )

        # Mesmas regras do login por senha: desativada parece falha comum,
        # suspensa diz que está suspensa.
        if not user.is_active:
            return _bad_request(google_signin.NEUTRAL_DETAIL)
        if user.is_banned:
            return _bad_request(google_signin.BANNED_DETAIL)

        if user.google_sub == identity.sub:
            return start_session(request, user, remember=True)
        if user.google_sub:
            # O e-mail é de uma conta ligada a OUTRA conta Google.
            return _bad_request(google_signin.NEUTRAL_DETAIL)

        return Response(
            {
                'code': google_signin.LINK_REQUIRED_CODE,
                'email': user.email,
                'link_token': google_signin.make_link_token(
                    user, identity, remember=True,
                ),
            },
            status=status.HTTP_409_CONFLICT,
        )


class GoogleLinkView(_GoogleBaseView):
    """POST /auth/google/link/ {link_token, password}: liga e entra.

    O cadastro não confirma o e-mail. Sem a senha, quem criasse uma conta
    Google com o e-mail de outra pessoa entraria na conta dela. A senha
    passa pelo `authenticate`, então conta no django-axes como no login.
    """

    def post(self, request):
        data = request.data
        if not isinstance(data, dict):
            return _bad_request(google_signin.LINK_NEUTRAL_DETAIL)
        password = data.get('password')
        if not isinstance(password, str) or not password:
            return _bad_request(google_signin.MISSING_PASSWORD_DETAIL)
        try:
            payload = google_signin.read_link_token(data.get('link_token'))
        except google_signin.LinkTokenError:
            return _bad_request(
                google_signin.LINK_EXPIRED_DETAIL, code=google_signin.LINK_EXPIRED_CODE,
            )

        # Tudo pode ter mudado nos 10 minutos desde o 409.
        try:
            user = User.objects.filter(pk=payload['uid']).first()
        except (ValueError, DjangoValidationError):
            user = None
        if (
            user is None
            or user.email.lower() != payload['email']
            or user.google_sub is not None
            or google_signin.sub_taken(payload['sub'])
        ):
            return _bad_request(google_signin.LINK_NEUTRAL_DETAIL)

        # `email=` e não `username=`: o django-axes lê o usuário da chave
        # USERNAME_FIELD (`email`) das credenciais do sinal de falha. Com
        # `username=`, a falha fica gravada sem usuário e só o bloqueio por IP
        # funciona (é o que acontece hoje no LoginSerializer; ver o PR).
        authenticated = authenticate(
            request=request, email=user.email, password=password,
        )
        if authenticated is None and getattr(request, 'axes_locked_out', False):
            # Conta bloqueada pelo django-axes: o `authenticate` devolve None
            # até com a senha certa. "Senha incorreta." mentiria e convidaria
            # a tentar de novo (revisão de segurança do PR #79, G-10).
            return Response(
                {'detail': google_signin.LOCKED_OUT_DETAIL},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        if authenticated is None or authenticated.pk != user.pk:
            return _bad_request(google_signin.WRONG_PASSWORD_DETAIL)
        if authenticated.is_banned:
            return _bad_request(google_signin.BANNED_DETAIL)

        if not google_signin.link_google_sub(authenticated, payload['sub']):
            return _bad_request(google_signin.LINK_NEUTRAL_DETAIL)
        google_signin.record_audit(
            request, authenticated, google_signin.LINK_ACTION, status.HTTP_200_OK,
        )
        return start_session(request, authenticated, remember=payload['remember'])


class TokenRefreshView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        response = Response(status=status.HTTP_200_OK)
        ok = rotate_refresh_token(request, response)
        if not ok:
            return Response(
                {'detail': 'Token de atualização inválido ou ausente.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        return response


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(
            UserMeSerializer(request.user, context={'request': request}).data
        )

    def patch(self, request):
        serializer = UpdateProfileSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            UserMeSerializer(request.user, context={'request': request}).data
        )


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        # S7 — invalida TODAS as sessões (não só a atual). Cobre dispositivo
        # esquecido / atacante com senha antiga. Padrão NYT/GitHub/Substack.
        blacklist_all_user_tokens(request.user)
        response = Response({'detail': 'Senha alterada com sucesso.'})
        logout_user(request, response)
        return response


# ── Password reset ────────────────────────────────────────────────────────────

class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes   = [ScopedRateThrottle]
    throttle_scope     = 'auth'

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token_obj = serializer.save()

        if token_obj:
            # ADR-009: email vai pra fila Celery (em dev EAGER, em prod
            # via Redis broker → worker em processo separado). Retry com
            # backoff exponencial dentro da task se SMTP falhar.
            from apps.users.tasks import send_password_reset_email
            send_password_reset_email.delay(
                user_email=token_obj.user.email,
                token=str(token_obj.token),
            )

        # Always return 200 to avoid email enumeration
        return Response(
            {'detail': 'Se o e-mail existir, você receberá as instruções em instantes.'},
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Senha redefinida com sucesso.'}, status=status.HTTP_200_OK)


# ── Admin: user management ────────────────────────────────────────────────────

def _user_admin_qs():
    return User.objects.annotate(
        article_count=Count('articles', filter=Q(articles__status='published'), distinct=True),
        comment_count=Count('comments', filter=Q(comments__is_deleted=False), distinct=True),
        # `pk` desempata: sem ele, contas da mesma data podiam repetir ou
        # sumir entre uma página e outra.
    ).order_by('-date_joined', 'pk')


class _UserReadMixin:
    """Leitura de usuários no Painel (U11), nunca pública.

    Quem pede um banimento precisa da lista, mas e-mail e datas de acesso têm
    permissão própria. A ordenação acompanha: sem `ordering_fields`, o DRF só
    aceita campos do serializer devolvido aqui.
    """
    permission_classes = [Can(USERS_VIEW), IsNotBanned]
    queryset           = _user_admin_qs()

    def get_queryset(self):
        """`ban_requested`: quem está vendo já tem pedido em aberto para a
        pessoa. Vem na linha porque a lista de pedidos também é paginada, e
        lê-la no front só acertaria os 20 primeiros."""
        return super().get_queryset().annotate(ban_requested=Exists(
            BanRequest.objects.filter(
                target=OuterRef('pk'),
                requested_by=self.request.user,
                status=BanRequest.Status.PENDING,
            ),
        ))

    def get_serializer_class(self):
        if user_can(self.request.user, USERS_VIEW_EMAIL):
            return UserAdminSerializer
        return UserStaffSerializer


class UserListView(_UserReadMixin, generics.ListAPIView):
    filterset_fields = ['role', 'is_active', 'is_banned']

    @property
    def search_fields(self):
        """Quem não vê e-mail não busca por ele: a presença na lista o revelaria."""
        fields = ['username', 'first_name', 'last_name']
        return ['email', *fields] if user_can(self.request.user, USERS_VIEW_EMAIL) else fields


class UserDetailView(_UserReadMixin, generics.RetrieveAPIView):
    lookup_field = 'pk'


class UserSummaryView(APIView):
    """Contagens dos cartões de Usuários no Painel, do banco inteiro (P9).

    `banned` só sai para quem pode banir: os demais não veem contas suspensas.
    `active` é quem não está banido, o mesmo recorte da lista de Pessoas.
    """
    permission_classes = [Can(USERS_VIEW), IsNotBanned]

    def get(self, request):
        counts = {
            'total':  Count('pk'),
            'active': Count('pk', filter=Q(is_banned=False)),
            'staff':  Count('pk', filter=Q(role__in=[User.Role.DEV, User.Role.ADMIN])),
        }
        if user_can(request.user, BANS_APPLY):
            counts['banned'] = Count('pk', filter=Q(is_banned=True))
        return Response(User.objects.aggregate(**counts))


class RolePermissionsView(APIView):
    """A tabela "Papéis e permissões" (ADR-054).

    GET   → grupos, permissões e, em cada cargo, o valor e o motivo da trava
            para quem está olhando (o admin não muda a coluna Admin).
    PATCH → {role, permission, allowed} muda uma célula. Travada: 403 com o
            motivo em `detail`.
    """
    permission_classes = [Can(PERMISSIONS_MANAGE), IsNotBanned]
    # Só JSON: num formulário, `allowed` ausente viraria False em vez de erro.
    parser_classes     = [JSONParser]

    def _cell(self, role, code):
        return {
            'allowed': cell_value(role, code),
            'lock_reason': lock_reason_for(self.request.user, role, code),
        }

    def get(self, request):
        return Response({
            'roles': [{'key': role.value, 'label': role.label} for role in ROLES],
            'groups': [
                {
                    'key': group.key,
                    'label': group.label,
                    'description': group.description,
                    'permissions': [
                        {
                            'key': code,
                            'label': permission.label,
                            'needs_panel': permission.needs_panel,
                            'roles': {role.value: self._cell(role, code) for role in ROLES},
                        }
                        for code, permission in group.permissions.items()
                    ],
                }
                for group in GROUPS
            ],
        })

    def patch(self, request):
        serializer = RolePermissionChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        role, code = serializer.validated_data['role'], serializer.validated_data['permission']
        change_permission(request, role, code, serializer.validated_data['allowed'])
        return Response({'role': role, 'permission': code, **self._cell(role, code)})
