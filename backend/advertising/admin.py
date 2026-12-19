from django.contrib import admin

from .models import AdSlot


@admin.register(AdSlot)
class AdSlotAdmin(admin.ModelAdmin):
    list_display = ('slot', 'position', 'state', 'brand', 'head')
    list_filter = ('position', 'state')
    list_editable = ('state',)
