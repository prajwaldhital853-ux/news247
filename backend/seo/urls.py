from django.urls import path

from . import views

urlpatterns = [
    path('robots.txt', views.robots_txt),
    path('sitemap-news.xml', views.news_sitemap),
    path('structured/<slug:slug>/', views.structured_data),
]
