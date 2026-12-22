from django.db import migrations, models


def close_removed_doors(apps, schema_editor):
    Section = apps.get_model('stories', 'Section')
    Section.objects.filter(group='mode', key__in=['all', 'breaking', 'affairs']).update(on=False)


class Migration(migrations.Migration):

    dependencies = [
        ('stories', '0011_beat_doors_off'),
    ]

    operations = [
        migrations.AddField(
            model_name='piece',
            name='clickable',
            field=models.BooleanField(default=True),
        ),
        migrations.RunPython(close_removed_doors, migrations.RunPython.noop),
    ]
