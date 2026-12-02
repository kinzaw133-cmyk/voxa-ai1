"""
URL configuration for the assistant app.
"""

from django.urls import path

from . import views

app_name = "assistant"

urlpatterns = [
    path("", views.index, name="index"),
    path("api/translate/", views.translate, name="translate"),
    path("api/greetings/", views.greetings, name="greetings"),
    path("api/chat/", views.chat, name="chat"),
]
