from django.urls import path

from . import views

urlpatterns = [
    path('report/<slug:kind>.csv', views.report),
]
