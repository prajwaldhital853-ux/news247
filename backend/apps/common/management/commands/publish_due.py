from django.core.management.base import BaseCommand

from stories.views import clock_in


class Command(BaseCommand):
    help = 'Fire scheduled pieces whose Nepal Time moment has arrived (9.1).'

    def handle(self, *args, **options):
        fired = clock_in(force=True)
        self.stdout.write(self.style.SUCCESS(f'Published {len(fired)} due piece(s)'))
