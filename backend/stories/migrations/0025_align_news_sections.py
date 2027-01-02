from django.db import migrations

SECTION_FOR_SUBJECT = {
    'politics': 'Politics',
    'economics': 'Business',
    'international': 'World',
    'international relations': 'World',
    'international affairs': 'World',
    'society': 'Society',
    'sports': 'Sports',
}


def align_news_sections(apps, schema_editor):
    Piece = apps.get_model('stories', 'Piece')
    for p in Piece.objects.filter(kind='news', deleted_at__isnull=True).exclude(section=''):
        want = SECTION_FOR_SUBJECT.get((p.subject or '').strip().lower())
        if want and want != p.section:
            Piece.objects.filter(pk=p.pk).update(section=want)


class Migration(migrations.Migration):
    dependencies = [
        ('stories', '0024_topical_stock_images'),
    ]

    operations = [
        migrations.RunPython(align_news_sections, migrations.RunPython.noop),
    ]
