from django.contrib import admin

from .models import AlertSetting, QueuedAlert


@admin.register(AlertSetting)
class AlertSettingAdmin(admin.ModelAdmin):
    list_display = ('max_per_day', 'kinds')


@admin.register(QueuedAlert)
class QueuedAlertAdmin(admin.ModelAdmin):
    list_display = ('title', 'kind', 'sent', 'actor', 'created_at')
    list_filter = ('kind', 'sent')
