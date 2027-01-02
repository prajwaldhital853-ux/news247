from django.db import migrations

import re

# First keyword that appears in the filed text wins, so the picture reads with the story.
MATCH = [
    (('फिल्म', 'फल्म', 'film', 'cinema', 'movie', 'box office'), 'city'),
    (('football', 'futsal', 'cricket', 'semi-final', 'quarter-final', 'squad', 'first-time caps',
      'tournament', 'national team', 'goalless', '10k', 'sevens', 'athletics'), 'valley'),
    (('सुदूरपश्चिम', 'कर्मचारी', 'खाली', 'पद', 'far-west', 'far western', 'sudurpashchim',
      'karnali', 'surkhet'), 'mountain'),
    (('air', 'airlines', 'airway', 'flight', 'airport', 'rotations', 'remittance', 'migrant',
      'visa', 'permit', 'abroad', 'foreign employment'), 'airport'),
    (('water', 'tanker', 'supply', 'tap', 'faucet', 'pipe'), 'tanker'),
    (('intake', 'kulekhani', 'dry hours', 'load-shedding', 'hydropower', 'river', 'basin',
      'flood', 'monsoon'), 'river'),
    (('coalition', 'parliament', 'bill', 'budget', 'election', 'minister', 'mandate', 'vote',
      'committee', 'constitution', 'census', 'local level', 'ward president',
      'service delivery'), 'paliment'),
    (('school', 'uniform', 'student', 'exam', 'curriculum', 'teacher', 'campus', 'classroom'), 'exam'),
    (('hospital', 'clinic', 'patient', 'nurse', 'health post', 'medical'), 'city'),
    (('market', 'trade', 'shop', 'business', 'tariff', 'import', 'export', 'price', 'inflation',
      'customs', 'credit', 'loan'), 'market'),
    (('farm', 'harvest', 'coffee', 'tea', 'agriculture', 'crop', 'irrigation', 'orchard'), 'farm'),
    (('bus', 'transport', 'vehicle', 'electric', 'fuel', 'petrol', 'parking', 'timetable'), 'bus'),
    (('road', 'highway', 'bridge', 'tunnel', 'flyover'), 'highway'),
    (('temple', 'heritage', 'monastery', 'mandir', 'durbar', 'bhaktapur', 'patan', 'stupa'), 'temple'),
    (('mountain', 'himal', 'landslide', 'ridge'), 'mountain'),
    (('queue', 'line up', 'waiting'), 'queue'),
    (('kathmandu', 'valley', 'metro', 'metropolitan', 'urban', 'municipal', 'city'), 'valley'),
]


def match_image(apps, schema_editor):
    Piece = apps.get_model('stories', 'Piece')
    for p in Piece.objects.filter(published=True, deleted_at__isnull=True):
        hay = ' '.join([p.title or '', p.dek or '', p.subject or '', p.section or '']).lower()
        want = ''
        for words, key in MATCH:
            if any(re.search(r'(?<!\w)' + re.escape(w) + r'(?!\w)', hay) for w in words):
                want = key
                break
        if not want or want == (p.img or '').strip():
            continue
        Piece.objects.filter(pk=p.pk).update(img=want)


class Migration(migrations.Migration):
    dependencies = [
        ('stories', '0023_ads_every_default'),
    ]

    operations = [
        migrations.RunPython(match_image, migrations.RunPython.noop),
    ]
