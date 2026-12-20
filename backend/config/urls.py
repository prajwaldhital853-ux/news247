from django.contrib import admin
from django.urls import include, path

from apps.common.errors import server_error

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('apps.accounts.urls')),
    path('api/', include('apps.adminpanel.urls')),
    path('api/', include('stories.urls')),
    path('api/search/', include('search.urls')),
    path('api/ads/', include('advertising.urls')),
    path('api/letter/', include('letter.urls')),
    path('api/contact/', include('pages.urls')),
    path('api/desk/', include('desk.urls')),
    path('api/analytics/', include('analytics.urls')),
    path('', include('seo.urls')),
]

# A crash answers a fetch with an HTML page unless this says otherwise, and all a
# client can report about HTML is "something unreadable" — with no id to look up.
handler500 = server_error
