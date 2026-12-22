from django.contrib import admin
from django.urls import include, path

from apps.common.errors import server_error
from media import views as media_views

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('apps.accounts.urls')),
    path('api/', include('apps.adminpanel.urls')),
    path('api/', include('stories.urls')),
    path('api/search/', include('search.urls')),
    path('api/ads/', include('advertising.urls')),
    path('api/letter/', include('letter.urls')),
    path('api/alerts/', include('alerts.urls')),
    path('api/', include('editions.urls')),
    path('api/contact/', include('pages.urls')),
    # Before the desk include, so a picture upload is its own door and not a route the
    # desk's own list has to know about.
    path('api/desk/upload/', media_views.upload),
    path('api/desk/', include('desk.urls')),
    path('api/analytics/', include('analytics.urls')),
    # Filed pictures, read back at the address a piece carries. The site proxies this
    # path, so a cover is same-origin to the reader whatever host serves the pages.
    path('media/<path:name>', media_views.serve),
    path('', include('seo.urls')),
]

# A crash answers a fetch with an HTML page unless this says otherwise, and all a
# client can report about HTML is "something unreadable" — with no id to look up.
handler500 = server_error
