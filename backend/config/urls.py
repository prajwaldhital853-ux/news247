from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('stories.urls')),
    path('api/search/', include('search.urls')),
    path('api/ads/', include('advertising.urls')),
    path('api/letter/', include('letter.urls')),
    path('api/contact/', include('pages.urls')),
    path('api/desk/', include('desk.urls')),
    path('api/analytics/', include('analytics.urls')),
    path('', include('seo.urls')),
]
