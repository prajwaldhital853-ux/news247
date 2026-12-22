from django.urls import path

from . import views

urlpatterns = [
    path('pieces/<slug:slug>/translate/', views.translate_piece),
]
