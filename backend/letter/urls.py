from django.urls import path

from . import views

urlpatterns = [
    path('subscribe/', views.subscribe),
    path('confirm/', views.confirm_sub),
    path('unsubscribe/', views.unsubscribe),
]
