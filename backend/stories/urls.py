from django.urls import path

from . import views

urlpatterns = [
    path('pieces/', views.piece_list),
    path('pieces/<slug:slug>/', views.piece_detail),
    path('home/', views.home),
    path('home/live/', views.home_live),
    path('shelves/', views.shelves),
    path('subjects/', views.subjects),
    path('archive/', views.archive),
    path('clock/', views.clock_tick),
]
