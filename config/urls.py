"""
Main URL configuration for the Voxa AI project.
"""

from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    # Anything else is handled by the assistant app.
    path("", include("assistant.urls")),
]
