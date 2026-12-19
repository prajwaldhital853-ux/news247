from django.contrib import admin

from .models import Version


@admin.register(Version)
class VersionAdmin(admin.ModelAdmin):
    list_display = ('piece', 'actor', 'at')
    search_fields = ('piece__slug', 'actor')
