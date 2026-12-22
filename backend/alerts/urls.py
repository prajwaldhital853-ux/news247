from django.urls import path

from . import views

urlpatterns = [
    path('vapid-key/', views.vapid_key),
    path('subscribe/', views.subscribe),
]
