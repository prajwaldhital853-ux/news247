from django.db import migrations


def add_gin(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute(
        'CREATE INDEX IF NOT EXISTS piece_tags_gin_idx ON stories_piece USING GIN (tags)'
    )


def drop_gin(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute('DROP INDEX IF EXISTS piece_tags_gin_idx')


class Migration(migrations.Migration):

    dependencies = [
        ('stories', '0009_homeslot_homeslot_band_order_idx_and_more'),
    ]

    operations = [
        migrations.RunPython(add_gin, drop_gin),
    ]
