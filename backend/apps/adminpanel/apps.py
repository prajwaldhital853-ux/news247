from django.apps import AppConfig


class AdminPanelConfig(AppConfig):
    name = 'apps.adminpanel'

    def ready(self):
        # Imported here rather than at module top so the registry is full when the
        # store wires its post_save hooks to the settings table.
        from . import settings_store
        settings_store.connect()
