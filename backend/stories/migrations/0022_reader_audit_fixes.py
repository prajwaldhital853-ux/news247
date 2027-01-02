from datetime import timedelta

from django.db import migrations
from django.utils.timezone import localtime

AUTHOR_PHOTOS = {
    'r. shrestha': '/img/authors/r-shrestha.jpg',
    's. maharjan': '/img/authors/s-maharjan.jpg',
    'dr. a. gurung': '/img/authors/a-gurung.jpg',
    'p. yadav': '/img/authors/p-yadav.jpg',
    'b. thapa': '/img/authors/b-thapa.jpg',
    'k. rai': '/img/authors/k-rai.jpg',
    'news247 desk': '/img/authors/nna-desk-b.jpg',
    'nna media desk': '/img/authors/nna-desk-a.jpg',
}
STOCK = [
    'tanker', 'airport', 'paliment', 'city', 'market', 'valley', 'queue',
    'river', 'mountain', 'highway', 'tap', 'bus', 'temple', 'exam',
]


def fix_pieces(apps, schema_editor):
    from zoneinfo import ZoneInfo
    ktm = ZoneInfo('Asia/Kathmandu')
    Piece = apps.get_model('stories', 'Piece')

    # 5.10 / 18.1: Nepali originals are filed as Nepali so English readers get their saved English copy.
    Piece.objects.filter(slug__in=('piece', 'सन-२०२६-उतकषट-१०-नपल-फलम')).update(lang='ne')
    # A login username is never a printed byline.
    Piece.objects.filter(author__iexact='superadmin').update(author='NNA Media Desk')

    for p in Piece.objects.filter(published=True, deleted_at__isnull=True):
        fields = {}
        photo = (p.author_photo or '').strip()
        if not photo or photo.startswith('/media/'):
            fields['author_photo'] = AUTHOR_PHOTOS.get(
                (p.author or '').strip().lower(),
                '/img/authors/nna-desk-a.jpg',
            )
        img = (p.img or '').strip()
        if img.startswith('/media/'):
            if p.slug == 'piece':
                fields['img'] = 'paliment'
            elif 'फिल्म' in (p.title or '') or 'फल्म' in (p.title or ''):
                fields['img'] = 'city'
            else:
                fields['img'] = STOCK[p.pk % len(STOCK)]
        elif not img and p.kind == 'article':
            fields['img'] = STOCK[p.pk % len(STOCK)]
        # Sample rows filed at 00:00 Kathmandu keep their calendar date but move to a reading hour.
        if p.published_at:
            lt = localtime(p.published_at, ktm)
            if lt.hour == 0 and lt.minute == 0 and lt.second == 0:
                fields['published_at'] = p.published_at + timedelta(hours=6 + (p.pk % 12), minutes=(p.pk * 7) % 60)
        if fields:
            Piece.objects.filter(pk=p.pk).update(**fields)


class Migration(migrations.Migration):
    dependencies = [
        ('stories', '0021_piece_author_photo_and_review_target'),
    ]

    operations = [
        migrations.RunPython(fix_pieces, migrations.RunPython.noop),
    ]
