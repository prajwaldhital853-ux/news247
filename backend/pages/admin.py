from django.contrib import admin

from .models import ContactMessage


@admin.register(ContactMessage)
class ContactMessageAdmin(admin.ModelAdmin):
    list_display = ('subject', 'name', 'email', 'handled', 'created_at')
    list_filter = ('handled',)
    search_fields = ('subject', 'email', 'message')
