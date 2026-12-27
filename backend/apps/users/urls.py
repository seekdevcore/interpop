from django.urls import path
from .views import (
    ChangePasswordView,
    GoogleLinkView,
    GoogleLoginView,
    LoginView,
    LogoutView,
    MeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    RegisterView,
    RolePermissionsView,
    TokenRefreshView,
    UserDetailView,
    UserListView,
    UserSummaryView,
)

urlpatterns = [
    path('login/',                    LoginView.as_view(),               name='auth-login'),
    path('logout/',                   LogoutView.as_view(),               name='auth-logout'),
    path('register/',                 RegisterView.as_view(),             name='auth-register'),
    path('google/',                   GoogleLoginView.as_view(),          name='auth-google'),
    path('google/link/',              GoogleLinkView.as_view(),           name='auth-google-link'),
    path('refresh/',                  TokenRefreshView.as_view(),         name='auth-refresh'),
    path('me/',                       MeView.as_view(),                   name='auth-me'),
    path('me/password/',              ChangePasswordView.as_view(),       name='auth-password'),
    path('password-reset/',           PasswordResetRequestView.as_view(), name='auth-password-reset'),
    path('password-reset/confirm/',   PasswordResetConfirmView.as_view(), name='auth-password-reset-confirm'),
    path('permissions/',              RolePermissionsView.as_view(),      name='role-permissions'),
    path('users/',                    UserListView.as_view(),             name='user-list'),
    path('users/summary/',            UserSummaryView.as_view(),          name='user-summary'),
    path('users/<uuid:pk>/',          UserDetailView.as_view(),           name='user-detail'),
]
