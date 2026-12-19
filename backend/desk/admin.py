from django.contrib import admin

from .models import AuditLog, Seat


@admin.register(Seat)
class SeatAdmin(admin.ModelAdmin):
    list_display = ('user', 'role')
    list_filter = ('role',)
    search_fields = ('user__username', 'user__email')


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ('at', 'actor', 'action', 'target')
    list_filter = ('action',)
    search_fields = ('target', 'actor__username')
    readonly_fields = ('at', 'actor', 'action', 'target')
