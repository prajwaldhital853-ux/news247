from django.db import migrations


def clean_rail_and_samples(apps, schema_editor):
    Section = apps.get_model('stories', 'Section')
    Piece = apps.get_model('stories', 'Piece')
    Section.objects.filter(group='mode', key='all').delete()
    Piece.objects.filter(kind='news', author='News247 Desk').update(author='NNA Media Desk')
    for slug, img in (
        ('himalayan-everest-air-adds-two-weekly-biratnagar-rotations', 'airport'),
        ('tribhuvan-university-sets-march-for-the-first-semester-exam', 'exam'),
    ):
        Piece.objects.filter(kind='news', slug=slug, img='').update(img=img)


class Migration(migrations.Migration):

    dependencies = [
        ('stories', '0016_piece_labels_and_opinion_subs'),
    ]

    operations = [
        migrations.RunPython(clean_rail_and_samples, migrations.RunPython.noop),
    ]
