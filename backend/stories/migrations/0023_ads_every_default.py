from django.db import migrations, models


def open_in_piece_cadence(apps, schema_editor):
    Piece = apps.get_model('stories', 'Piece')
    Piece.objects.filter(ads_every=0, no_ads=False).update(ads_every=3)


class Migration(migrations.Migration):
    dependencies = [
        ('stories', '0022_reader_audit_fixes'),
    ]

    operations = [
        migrations.AlterField(
            model_name='piece',
            name='ads_every',
            field=models.PositiveSmallIntegerField(default=3),
        ),
        migrations.RunPython(open_in_piece_cadence, migrations.RunPython.noop),
    ]
