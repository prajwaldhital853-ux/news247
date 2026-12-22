from django.db import migrations

SUB_ROWS = [
    ('sub:Politics', 'Politics', 'राजनीति', 21),
    ('sub:Business', 'Business', 'व्यापार', 22),
    ('sub:World', 'World', 'विश्व', 23),
    ('sub:Society', 'Society', 'समाज', 24),
]

SAMPLE_SECTIONS = {
    'parliament-passes-the-local-finance-calendar-for-202728': 'Politics',
    'himalayan-everest-air-adds-two-weekly-biratnagar-rotations': 'Business',
    'tribhuvan-university-sets-march-for-the-first-semester-exam': 'Society',
    'cross-border-power-trade-talks-resume-in-kathmandu': 'World',
    'a-goalless-night-in-thimphu-sends-nepal-into-the-semi-final': 'Sports',
    'the-kathmandu-10k-returns-on-a-route-the-monsoon-left-intact': 'Sports',
    'martyrs-day-club-football-moves-to-butwal-after-a-ground-dispute': 'Sports',
    'nepal-name-eight-first-time-caps-in-the-womens-sevens-squad': 'Sports',
    'the-regulator-tightens-two-wheeler-loans-as-consumer-credit-outgrows-deposits': 'Business',
    'a-kulekhani-intake-closes-for-repair-and-the-valleys-dry-hours-stretch': 'Society',
    'raxaul-and-birgunj-return-to-the-pre-2020-bus-timetable': 'World',
    'lalitpurs-parties-sign-a-local-election-accord-after-eleven-rounds': 'Politics',
}


def add_news_subs(apps, schema_editor):
    Section = apps.get_model('stories', 'Section')
    Piece = apps.get_model('stories', 'Piece')
    for key, label, label_ne, order in SUB_ROWS:
        Section.objects.get_or_create(
            key=key,
            defaults={
                'label': label, 'label_ne': label_ne, 'group': 'sub',
                'order': order, 'on': True, 'in_letter': False,
            },
        )
    for slug, section in SAMPLE_SECTIONS.items():
        Piece.objects.filter(slug=slug, kind='news', section='').update(section=section)

    from django.core.cache import cache
    cache.delete('stories:subjects:v1')


class Migration(migrations.Migration):

    dependencies = [
        ('stories', '0012_piece_clickable'),
    ]

    operations = [
        migrations.RunPython(add_news_subs, migrations.RunPython.noop),
    ]
