import json
import os
from datetime import datetime
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone
from django.utils.text import slugify

from advertising.models import AdSlot
from alerts.models import AlertSetting
from desk.models import Seat
from stories.models import Piece

User = get_user_model()


def parse_when(when):
    for fmt in ('%d %b %Y', '%d %B %Y'):
        try:
            naive = datetime.strptime(when, fmt)
            return timezone.make_aware(naive)
        except (ValueError, TypeError):
            continue
    return timezone.now()


def add_piece(pieces, **fields):
    slug = slugify(fields['title'])[:155]
    base, n = slug, 2
    while any(p['slug'] == slug for p in pieces):
        slug = f'{base}-{n}'
        n += 1
    fields['slug'] = slug
    pieces.append(fields)


class Command(BaseCommand):
    help = 'Load the prototype demo data into the database.'

    def add_arguments(self, parser):
        parser.add_argument('--file', default=str(Path(__file__).resolve().parents[4] / '.qa' / 'demo-data.json'))
        parser.add_argument('--force', action='store_true', help='Wipe and reload the demo rows even when the desk already has pieces.')

    def handle(self, *args, **opts):
        # Three demo seats: the super admin, the opinion editor, one news editor (8.1).
        # Passwords come from the deploy environment; the dev fallbacks are what the sign-in card prints.
        seats = [
            ('owner', 'superadmin', os.getenv('DESK_SUPERADMIN_PASSWORD', 'superadmin247')),
            ('opinion', 'opinion', os.getenv('DESK_OPINION_PASSWORD', 'opinion247')),
            ('news', 'news', os.getenv('DESK_NEWS_PASSWORD', 'news247')),
        ]
        for role, username, password in seats:
            user = User.objects.filter(username=username).first()
            # The console door signs staff in with the address on the seat, so an
            # account laid by an earlier build gets one now rather than staying shut.
            if user is None:
                user = User(username=username)
                user.set_password(password)
            if not user.email:
                user.email = f'{username}@news-24.today'
            user.email_verified = True
            user.is_staff = True
            if role == 'owner':
                user.is_superuser = True
            user.save()
            Seat.objects.update_or_create(user=user, defaults={'role': role})
        AlertSetting.objects.get_or_create()

        # The build runs this on every deploy and the load wipes filed pieces, so it stops once the desk has any.
        if Piece.objects.exists() and not opts['force']:
            self.stdout.write('Pieces are already filed; demo load skipped. Pass --force to wipe and reload.')
            return

        data = json.loads(Path(opts['file']).read_text(encoding='utf-8'))
        pieces = []

        # The prototype reading pages carry one body per kind; the desk owns the text in the
        # build, so the copy is loaded into every piece of that kind.
        bodies = {}
        bodies_file = Path(opts['file']).parent / 'bodies.json'
        if bodies_file.exists():
            bodies = json.loads(bodies_file.read_text(encoding='utf-8'))

        for i, a in enumerate(data['articles']):
            ne = a.get('ne') or {}
            add_piece(
                pieces,
                kind=Piece.KIND_ARTICLE,
                label=a['label'],
                subject=a['cat'],
                tags=a.get('tags') or [],
                sponsored=bool(a.get('sponsored')),
                title=a['title'],
                dek=a.get('dek', ''),
                title_ne=ne.get('title', ''),
                dek_ne=ne.get('dek', ''),
                author=a['author'],
                mins=a.get('mins', 0),
                views=a.get('views', 0),
                img=a.get('img', ''),
                rank=i + 1,
                published=True,
                published_at=parse_when(a.get('when')),
            )

        for i, n_item in enumerate(data['news']):
            ne = n_item.get('ne') or {}
            subject = n_item['cat']
            add_piece(
                pieces,
                kind=Piece.KIND_NEWS,
                label=Piece.LABEL_NEWS,
                subject=subject,
                section=subject if subject == 'Sports' else '',
                tags=n_item.get('tags') or [],
                sponsored=False,
                title=n_item['title'],
                dek=n_item.get('dek', ''),
                title_ne=ne.get('title', ''),
                dek_ne=ne.get('dek', ''),
                author='News247 Desk',
                mins=0,
                views=0,
                img=n_item.get('img', ''),
                rank=len(data['articles']) + i + 1,
                published=True,
                published_at=parse_when(n_item.get('when')),
            )

        for i, s in enumerate(data['archiveShelf']):
            ne = s.get('ne') or {}
            add_piece(
                pieces,
                kind=Piece.KIND_ARTICLE,
                label=Piece.LABEL_OPINION,
                subject=s['cat'],
                tags=[],
                sponsored=False,
                title=s['title'],
                dek='',
                title_ne=ne.get('title', ''),
                dek_ne=ne.get('dek', ''),
                author='News247 Desk',
                mins=5,
                views=0,
                img=s.get('img', ''),
                rank=95 + i,
                published=True,
                published_at=parse_when(s.get('when')),
            )

        Piece.objects.all().delete()
        for fields in pieces:
            fields['body'] = '\n\n'.join(bodies.get(fields['kind'], []))
            Piece.objects.create(**fields)

        ads = data['ads']
        AdSlot.objects.all().delete()
        AdSlot.objects.create(
            slot=1, position='under_lead', state='banner',
            brand=ads['indexSlot1Band']['brand'], head=ads['indexSlot1Band']['headline'],
            sub=ads['indexSlot1Band']['sub'], cta=ads['indexSlot1Band']['cta'],
            ad_note=ads['indexSlot1Band']['dataAd'], img='highway',
        )
        # Slot 2 is the side column of the All stories page (latest.html creative).
        AdSlot.objects.create(
            slot=2, position='side_list', state='banner',
            brand='Riverfront Lodge, Chitwan',
            head='Two nights by the Rapti from Rs 9,400.',
            sub='Canoe, jeep and a guide included. Free cancellation up to seven days out.',
            fine='Booked with the property direct. The desk is paid for the box, not for the guest.',
            cta='See rooms',
            ad_note='a sidebar unit like the one Google AdSense serves once a site is approved.',
            img='river',
        )
        AdSlot.objects.create(
            slot=3, position='side', state='banner',
            brand=ads['indexSlot3Tall']['brand'], head=ads['indexSlot3Tall']['headline'],
            sub=ads['indexSlot3Tall']['sub'],
            fine=ads['indexSlot3Tall'].get('fine', ''),
            cta=ads['indexSlot3Tall'].get('cta', ''),
            ad_note=ads['indexSlot3Tall']['dataAd'], img='mountain',
        )
        # The native unit the river carries after its first pass.
        AdSlot.objects.create(
            slot=4, position='in_river', state='banner',
            brand=ads['nativeUnit']['brand'], head=ads['nativeUnit']['headline'],
            sub=ads['nativeUnit']['body'], cta=ads['nativeUnit']['site'],
            ad_note=ads['nativeUnit']['dataAd'], img='farm',
        )
        # Slot 5 is the side column of the Opinion page (opinions.html creative).
        AdSlot.objects.create(
            slot=5, position='side_list', state='banner',
            brand='Golfeshwar Study Centre',
            head='A Saturday class that reads the budget with you.',
            sub='Eight weeks, Rs 4,500. Economics and current affairs for +2 and Lok Sewa.',
            fine='Editorial never sees who bought this box, and a paying advertiser cannot place a piece.',
            cta='Enrol',
            ad_note='a tall sidebar creative, 300 wide by roughly 250, the shape that earns most on a reading page.',
            img='exam',
        )

        self.stdout.write(self.style.SUCCESS(f'Seeded {len(pieces)} pieces, 5 ad slots, {len(seats)} desk seats.'))
