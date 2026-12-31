from django.urls import path

from . import views

urlpatterns = [
    path('pieces/<str:slug>/translate/', views.translate_piece),
]
