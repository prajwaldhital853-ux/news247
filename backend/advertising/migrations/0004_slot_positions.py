from django.db import migrations


def align_positions(apps, schema_editor):
    AdSlot = apps.get_model('advertising', 'AdSlot')
    AdSlot.objects.get_or_create(slot=1, defaults={'position': 'under_lead', 'state': 'closed'})
    AdSlot.objects.get_or_create(slot=2, defaults={'position': 'in_piece', 'state': 'closed'})
    AdSlot.objects.get_or_create(slot=3, defaults={'position': 'side', 'state': 'closed'})
    AdSlot.objects.filter(slot=2, position__in=('side_list', 'in_river', 'side')).update(position='in_piece')
    AdSlot.objects.filter(slot=4, position='in_river').update(state='closed')


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):
    dependencies = [('advertising', '0003_adslot_url_alter_adslot_img')]
    operations = [migrations.RunPython(align_positions, noop)]
