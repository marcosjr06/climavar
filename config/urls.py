"""
URL routes. Every public path is identical to the previous version, so the
website, the mobile apps and partner integrations keep working unchanged.
"""

from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView
from rest_framework import routers

from misclassification.urls import router as misclassification_router
from users.urls import router as users_router

router = routers.DefaultRouter()
router.registry.extend(users_router.registry)
router.registry.extend(misclassification_router.registry)

urlpatterns = [
    path("api/admin/", admin.site.urls),
    path("api/", include(router.urls)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
]
