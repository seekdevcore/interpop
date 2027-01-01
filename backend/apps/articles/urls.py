from django.urls import path

from . import featuring, proposals
from .approval_views import (
    FeatureDecisionView,
    FeatureRequestView,
    HistoryView,
    ProposalDecisionView,
    ProposalView,
    VersionView,
)
from .views import (
    ArticleDetailView,
    ArticleListView,
    ArticleSummaryView,
    ArticleViewCountView,
    CategoryListView,
)

urlpatterns = [
    path('categories/',                CategoryListView.as_view(),     name='category-list'),
    path('articles/',                  ArticleListView.as_view(),      name='article-list'),
    # Fora de `articles/`: ali, `summary` tomaria o endereço de uma matéria.
    path('article-summary/',           ArticleSummaryView.as_view(),   name='article-summary'),
    path('articles/<uslug:slug>/',     ArticleDetailView.as_view(),    name='article-detail'),
    path('articles/<uslug:slug>/view/', ArticleViewCountView.as_view(), name='article-view'),

    # Aprovações editoriais (ADR-052).
    path('articles/<uslug:slug>/proposals/', ProposalView.as_view(), name='article-proposals'),
    path('articles/<uslug:slug>/history/', HistoryView.as_view(), name='article-history'),
    path('articles/<uslug:slug>/feature-request/', FeatureRequestView.as_view(),
         name='article-feature-request'),
    path('article-versions/<uuid:pk>/', VersionView.as_view(), name='article-version'),
    path('article-versions/<uuid:pk>/approve/',
         ProposalDecisionView.as_view(decide=proposals.approve), name='article-version-approve'),
    path('article-versions/<uuid:pk>/reject/',
         ProposalDecisionView.as_view(decide=proposals.reject), name='article-version-reject'),
    path('feature-requests/<uuid:pk>/approve/',
         FeatureDecisionView.as_view(decide=featuring.approve), name='feature-request-approve'),
    path('feature-requests/<uuid:pk>/reject/',
         FeatureDecisionView.as_view(decide=featuring.reject), name='feature-request-reject'),
]
