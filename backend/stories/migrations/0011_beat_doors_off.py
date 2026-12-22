from django.db import migrations


def close_beat_doors(apps, schema_editor):
    Section = apps.get_model('stories', 'Section')
    Section.objects.filter(group='beat').update(on=False)


class Migration(migrations.Migration):
    dependencies = [
        ('stories', '0010_piece_tags_gin'),
    ]

    operations = [
        migrations.RunPython(close_beat_doors, migrations.RunPython.noop),
    ]
