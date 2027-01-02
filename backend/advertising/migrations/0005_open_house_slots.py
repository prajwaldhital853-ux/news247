from django.core.cache import cache
from django.db import migrations


def open_house_slots(apps, schema_editor):
    AdSlot = apps.get_model('advertising', 'AdSlot')
    rows = [
        {
            'slot': 1, 'position': 'under_lead', 'state': 'banner',
            'brand': 'NNA Media Nepal',
            'head': 'Put your banner under the day\'s lead.',
            'sub': 'Slot 1 opens the page beneath the lead story, on the front page and list doors.',
            'cta': 'Book slot 1', 'fine': 'Direct booking with the desk',
            'img': '/img/city.jpg', 'url': '/advertise',
            'alt_text': 'Kathmandu skyline: advertise with NNA Media Nepal in slot 1',
        },
        {
            'slot': 2, 'position': 'in_piece', 'state': 'banner',
            'brand': 'NNA Media Nepal',
            'head': 'One clear banner inside the reading.',
            'sub': 'Slot 2 sits between paragraphs, never above the headline.',
            'cta': 'Book slot 2', 'fine': 'Direct booking with the desk',
            'img': '/img/market.jpg', 'url': '/advertise',
            'alt_text': 'Market street: advertise with NNA Media Nepal in slot 2',
        },
        {
            'slot': 3, 'position': 'side', 'state': 'banner',
            'brand': 'NNA Media Nepal',
            'head': 'Your tall unit in the side column.',
            'sub': 'Slot 3 runs in the right-hand column on desktop and below the river on phones.',
            'cta': 'Book slot 3', 'fine': 'Direct booking with the desk',
            'img': '/img/mountain.jpg', 'url': '/advertise',
            'alt_text': 'Himalayan ridge: advertise with NNA Media Nepal in slot 3',
        },
    ]
    for row in rows:
        AdSlot.objects.update_or_create(slot=row['slot'], defaults=row)
    cache.delete('ads:public:v1')


class Migration(migrations.Migration):
    dependencies = [
        ('advertising', '0004_slot_positions'),
    ]

    operations = [
        migrations.RunPython(open_house_slots, migrations.RunPython.noop),
    ]
