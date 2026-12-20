from django.apps import AppConfig


class AccountsConfig(AppConfig):
    name = 'apps.accounts'
    # The account row keeps the stock table, and that table's integer key, so every
    # key a live database already holds stays valid across the swap.
    default_auto_field = 'django.db.models.AutoField'
