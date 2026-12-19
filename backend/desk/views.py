from datetime import datetime, timedelta

from django.contrib.auth.models import User
from django.db.models import Count, Q, Sum
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.text import slugify
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView

from advertising.models import AdSlot
from alerts.models import AlertSetting, QueuedAlert
from letter.models import Subscriber
from pages.models import ContactMessage
from publishing.models import Version
from stories.models import Piece, Section
from .clean import clean_body
from .models import AuditLog, Seat
from .serializers import DeskTokenSerializer, SeatSerializer


def role_of(user):
    seat = getattr(user, 'seat', None)
    return seat.role if seat else None


def audit(actor, action, target):
    AuditLog.objects.create(actor=actor, action=action, target=target)


class DeskTokenView(TokenObtainPairView):
    serializer_class = DeskTokenSerializer


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def me(request):
    role = role_of(request.user)
    if not role:
        return Response({'detail': 'No seat assigned.'}, status=403)
    return Response({'name': request.user.get_username(), 'role': role})


def piece_dict(piece):
    from stories.serializers import PieceSerializer
    data = PieceSerializer(piece).data
    data['id'] = piece.pk
    data['published'] = piece.published
    data['rank'] = piece.rank
    data['in_letter'] = piece.in_letter
    data['scheduled_at'] = piece.published_at.isoformat() if piece.published_at else ''
    data['status'] = ('live' if piece.published
                      else 'scheduled' if piece.published_at else 'draft')
    return data


def stamp(piece, user):
    Version.objects.create(piece=piece, actor=user.get_username(), snapshot=piece_dict(piece))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def queue(request):
    """The publish queue: scheduled pieces first, drafts under them (9.1)."""
    scheduled = list(Piece.objects.exclude(published=True).filter(published_at__isnull=False).order_by('published_at'))
    drafts = list(Piece.objects.filter(published=False, published_at__isnull=True).order_by('-updated_at'))
    return Response({
        'scheduled': [piece_dict(p) for p in scheduled],
        'drafts': [piece_dict(p) for p in drafts],
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def library(request):
    """Every piece the desk owns, live or not, with the columns it sorts on. The queue
    only shows what is unpublished, so the whole floor needs its own door."""
    state = request.GET.get('state', 'all')
    pool = request.GET.get('pool', 'all')
    q = request.GET.get('q', '').strip()
    sort = request.GET.get('sort', 'new')
    page = max(1, int(request.GET.get('page', '1') or 1))
    size = 20
    qs = Piece.objects.all()
    if state == 'live':
        qs = qs.filter(published=True)
    elif state == 'draft':
        qs = qs.filter(published=False, published_at__isnull=True)
    elif state == 'scheduled':
        qs = qs.filter(published=False).exclude(published_at__isnull=True)
    elif state == 'archive':
        qs = qs.filter(rank__gte=90)
    elif state == 'breaking':
        qs = qs.filter(tags__contains='breaking')
    elif state == 'sponsored':
        qs = qs.filter(sponsored=True)
    if pool in (Piece.KIND_ARTICLE, Piece.KIND_NEWS):
        qs = qs.filter(kind=pool)
    # The strip above the library filters by the piece's own clock: a live piece by the
    # moment it went up, a scheduled one by the moment it fires, a draft by its birth.
    date_from = parse_date(request.GET.get('from') or '')
    date_to = parse_date(request.GET.get('to') or '')
    if date_from or date_to:
        field = 'created_at' if state == 'draft' else 'published_at'
        if date_from:
            qs = qs.filter(**{f'{field}__date__gte': date_from})
        if date_to:
            qs = qs.filter(**{f'{field}__date__lte': date_to})
    if q:
        qs = qs.filter(Q(title__icontains=q) | Q(dek__icontains=q) | Q(author__icontains=q)
                       | Q(slug__icontains=q) | Q(section__icontains=q))
    sorts = {'new': '-published_at', 'old': 'published_at', 'views': '-views',
             'rank': 'rank', 'title': 'title', 'fresh': '-updated_at'}
    qs = qs.order_by(sorts.get(sort, '-published_at'))
    total = qs.count()
    start = (page - 1) * size
    rows = list(qs[start:start + size])
    counts = {
        'all': Piece.objects.count(),
        'live': Piece.objects.filter(published=True).count(),
        'draft': Piece.objects.filter(published=False, published_at__isnull=True).count(),
        'scheduled': Piece.objects.exclude(published=True).filter(published_at__isnull=False).count(),
        'archive': Piece.objects.filter(rank__gte=90).count(),
        'breaking': Piece.objects.filter(tags__contains='breaking').count(),
        'sponsored': Piece.objects.filter(sponsored=True).count(),
    }
    return Response({
        'items': [piece_dict(p) for p in rows],
        'counts': counts,
        'page': page,
        'size': size,
        'hasMore': start + size < total,
        'total': total,
    })


def can_touch(role, kind):
    if role == 'owner':
        return True
    if role == 'opinion':
        return kind == Piece.KIND_ARTICLE
    return kind == Piece.KIND_NEWS


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_create(request):
    role = role_of(request.user)
    kind = request.data.get('kind', Piece.KIND_ARTICLE)
    if not role or not can_touch(role, kind):
        return Response({'detail': 'Your role cannot file this kind of piece.'}, status=403)
    allowed = ['kind', 'slug', 'label', 'subject', 'section', 'tags', 'sponsored',
               'title', 'dek', 'title_ne', 'dek_ne', 'author', 'mins', 'img', 'alt',
               'credit', 'body', 'rank', 'in_letter']
    fields = {k: request.data[k] for k in allowed if k in request.data}
    if 'body' in fields:
        fields['body'] = clean_body(fields['body'])
    fields.setdefault('author', request.user.get_username())
    # Every filed address is slugified and de-duplicated here, so a typed or stale
    # address can never collide with a piece already on the floor.
    base = slugify(fields.get('slug') or '') or slugify(fields.get('title') or '') or 'piece'
    taken = set(Piece.objects.values_list('slug', flat=True))
    slug, n = base, 2
    while slug in taken:
        slug = f'{base}-{n}'
        n += 1
    fields['slug'] = slug
    piece = Piece.objects.create(published=False, **fields)
    stamp(piece, request.user)
    audit(request.user, 'create', piece.slug)
    return Response(piece_dict(piece), status=201)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def piece_edit(request, piece_id):
    if request.method == 'DELETE':
        """Only an owner pulls a piece off the floor outright; everyone else unpublishes."""
        if role_of(request.user) != 'owner':
            return Response({'detail': 'Your role cannot open this desk.'}, status=403)
        doomed = Piece.objects.filter(pk=piece_id).first()
        if not doomed:
            return Response({'detail': 'Not found.'}, status=404)
        slug = doomed.slug
        doomed.delete()
        audit(request.user, 'delete', slug)
        return Response({'ok': True})
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not role or not can_touch(role, piece.kind):
        return Response({'detail': 'Your role cannot edit this piece.'}, status=403)
    if request.method == 'GET':
        # The river serializer leaves the text out; the composer needs all of it.
        full = piece_dict(piece)
        full['body'] = piece.body
        return Response(full)
    allowed = ['label', 'subject', 'section', 'tags', 'sponsored', 'title', 'dek',
               'title_ne', 'dek_ne', 'author', 'mins', 'img', 'alt', 'credit', 'body',
               'in_letter', 'rank']
    for k in allowed:
        if k in request.data:
            value = clean_body(request.data[k]) if k == 'body' else request.data[k]
            setattr(piece, k, value)
    if 'scheduled_at' in request.data:
        raw = request.data['scheduled_at']
        if raw:
            when = datetime.fromisoformat(raw)
            piece.published_at = when if when.tzinfo else timezone.make_aware(when)
        else:
            piece.published_at = None
    piece.save()
    stamp(piece, request.user)
    audit(request.user, 'edit', piece.slug)
    return Response(piece_dict(piece))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_publish(request, piece_id):
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not role or not can_touch(role, piece.kind):
        return Response({'detail': 'Your role cannot publish this piece.'}, status=403)
    action = request.data.get('action', 'publish')
    if action == 'publish':
        piece.published = True
        if piece.published_at is None or not request.data.get('keep_schedule'):
            piece.published_at = timezone.now()
        piece.save()
        # Publishing is the trigger for the letter (6.1); the send job rides in
        # with the letter milestone and reads in_letter + the piece's marks.
        audit(request.user, 'publish', piece.slug)
    else:
        # A pulled piece keeps its address and its history (9.3).
        piece.published = False
        piece.save()
        audit(request.user, 'unpublish', piece.slug)
    return Response(piece_dict(piece))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def piece_history(request, piece_id):
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not role or not can_touch(role, piece.kind):
        return Response({'detail': 'Your role cannot open this history.'}, status=403)
    return Response({'versions': [
        {'id': v.pk, 'actor': v.actor, 'at': v.at.isoformat(), 'snapshot': v.snapshot}
        for v in piece.versions.all()
    ]})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_revert(request, piece_id):
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not role or not can_touch(role, piece.kind):
        return Response({'detail': 'Your role cannot edit this piece.'}, status=403)
    version = piece.versions.filter(pk=request.data.get('version_id')).first()
    if not version:
        return Response({'detail': 'No such version.'}, status=404)
    snap = version.snapshot
    allowed = ['label', 'subject', 'section', 'tags', 'sponsored', 'title', 'dek',
               'title_ne', 'dek_ne', 'author', 'mins', 'img', 'alt', 'credit', 'body']
    for k in allowed:
        if k in snap:
            setattr(piece, k, snap[k])
    piece.save()
    # Restoring an earlier version does not delete the newer one (9.2).
    stamp(piece, request.user)
    audit(request.user, 'revert', piece.slug)
    return Response(piece_dict(piece))


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def seats(request):
    role = role_of(request.user)
    if request.method == 'GET':
        return Response({'seats': SeatSerializer(Seat.objects.select_related('user'), many=True).data})
    if role != 'owner':
        # A closed door goes grey, not missing (8.6).
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    serializer = SeatSerializer(data=request.data, context={'request': request})
    if not serializer.is_valid():
        return Response(serializer.errors, status=400)
    seat = serializer.save()
    audit(request.user, 'seat_create', seat.user.username)
    return Response(SeatSerializer(seat).data, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def ads_desk(request):
    out = {}
    for slot in AdSlot.objects.all():
        out[str(slot.slot)] = {
            'slot': slot.slot, 'position': slot.position, 'state': slot.state,
            'brand': slot.brand, 'head': slot.head, 'sub': slot.sub, 'cta': slot.cta,
            'fine': slot.fine, 'ad_note': slot.ad_note, 'img': slot.img,
            'alt_text': slot.alt_text, 'adsense_code': slot.adsense_code,
        }
    return Response({'slots': out})


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def ads_slot(request, slot_no):
    role = role_of(request.user)
    if role != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    slot = AdSlot.objects.filter(slot=slot_no).first()
    if not slot:
        return Response({'detail': 'Not found.'}, status=404)
    for k in ['state', 'position', 'brand', 'head', 'sub', 'cta', 'fine', 'ad_note',
              'img', 'alt_text', 'adsense_code']:
        if k in request.data:
            setattr(slot, k, request.data[k])
    slot.save()
    audit(request.user, 'ad_slot_change', f'slot {slot_no}')
    return Response({'ok': True})


@api_view(['POST', 'DELETE'])
@permission_classes([IsAuthenticated])
def ads_slots_edit(request, slot_no=None):
    """An owner opens or closes a position outright; the reader only ever sees a slot
    that is not closed, so a new row is a new place a campaign can run."""
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    if request.method == 'DELETE':
        slot = AdSlot.objects.filter(slot=slot_no).first()
        if not slot:
            return Response({'detail': 'Not found.'}, status=404)
        slot.delete()
        audit(request.user, 'ad_slot_delete', f'slot {slot_no}')
        return Response({'ok': True})
    highest = AdSlot.objects.order_by('-slot').values_list('slot', flat=True).first() or 0
    slot = AdSlot.objects.create(slot=int(request.data.get('slot') or highest + 1),
                                 position=request.data.get('position', 'under_lead'),
                                 state=request.data.get('state', 'closed'))
    audit(request.user, 'ad_slot_create', f'slot {slot.slot}')
    return Response({'slot': slot.slot}, status=201)


@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def alerts_desk(request):
    role = role_of(request.user)
    if request.method == 'GET':
        setting = AlertSetting.objects.first() or AlertSetting.objects.create()
        return Response({
            'max_per_day': setting.max_per_day,
            'kinds': setting.kinds,
            'queued': [alert_dict(a) for a in QueuedAlert.objects.all()[:20]],
        })
    if role not in ('owner', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    setting = AlertSetting.objects.first() or AlertSetting.objects.create()
    if 'max_per_day' in request.data:
        setting.max_per_day = int(request.data['max_per_day'])
    if 'kinds' in request.data:
        setting.kinds = request.data['kinds']
    setting.save()
    audit(request.user, 'alert_setting', f'{setting.max_per_day}/day {",".join(setting.kinds)}')
    return Response({'max_per_day': setting.max_per_day, 'kinds': setting.kinds})


def alert_dict(alert):
    return {'id': alert.pk, 'title': alert.title, 'body': alert.body, 'url': alert.url,
            'kind': alert.kind, 'sent': alert.sent, 'actor': alert.actor,
            'at': alert.created_at.isoformat()}


@api_view(['POST', 'DELETE'])
@permission_classes([IsAuthenticated])
def alerts_queue(request, alert_id=None):
    """The desk writes the line and parks it; the transport that carries it to devices
    reads the same rows, so a queued alert is never only a screenshot in the UI."""
    role = role_of(request.user)
    if role not in ('owner', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    if request.method == 'DELETE':
        alert = QueuedAlert.objects.filter(pk=alert_id).first()
        if not alert:
            return Response({'detail': 'Not found.'}, status=404)
        alert.delete()
        audit(request.user, 'alert_drop', str(alert_id))
        return Response({'ok': True})
    title = (request.data.get('title') or '').strip()
    if not title:
        return Response({'detail': 'An alert needs a title.'}, status=400)
    alert = QueuedAlert.objects.create(
        title=title[:200],
        body=(request.data.get('body') or '')[:400],
        url=(request.data.get('url') or '')[:300],
        kind=request.data.get('kind') or 'breaking',
        actor=request.user.get_username(),
    )
    audit(request.user, 'alert_queue', alert.title)
    return Response(alert_dict(alert), status=201)


def section_dict(row):
    return {'id': row.pk, 'key': row.key, 'label': row.label, 'label_ne': row.label_ne,
            'group': row.group, 'order': row.order, 'on': row.on, 'in_letter': row.in_letter}


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def sections(request):
    """The river's index and the letter's subjects, in one table (3.3, 6.3)."""
    from stories.views import ensure_sections
    if request.method == 'GET':
        ensure_sections()
        return Response({'sections': [section_dict(s) for s in Section.objects.all()]})
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    key = (request.data.get('key') or '').strip()
    label = (request.data.get('label') or '').strip()
    if not key or not label:
        return Response({'detail': 'A door needs a key and a label.'}, status=400)
    if Section.objects.filter(key=key).exists():
        return Response({'detail': 'That key is already on the index.'}, status=400)
    row = Section.objects.create(
        key=key[:60], label=label[:60],
        label_ne=(request.data.get('label_ne') or '')[:60],
        group=request.data.get('group') or 'beat',
        order=int(request.data.get('order') or 20),
        on=bool(request.data.get('on', True)),
        in_letter=bool(request.data.get('in_letter', True)),
    )
    audit(request.user, 'section_create', row.key)
    return Response(section_dict(row), status=201)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def section_edit(request, section_id):
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    row = Section.objects.filter(pk=section_id).first()
    if not row:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        key = row.key
        row.delete()
        audit(request.user, 'section_delete', key)
        return Response({'ok': True})
    for k in ['label', 'label_ne', 'group', 'order', 'on', 'in_letter']:
        if k in request.data:
            setattr(row, k, int(request.data[k]) if k == 'order' else request.data[k])
    row.save()
    audit(request.user, 'section_change', row.key)
    return Response(section_dict(row))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def readers(request):
    """The letter list (6.2): how many, how many confirmed, and what they asked for."""
    rows = list(Subscriber.objects.order_by('-created_at'))
    by_subject = {}
    for row in rows:
        for mark in (row.subjects or []):
            by_subject[mark] = by_subject.get(mark, 0) + 1
    return Response({
        'total': len(rows),
        'confirmed': sum(1 for r in rows if r.confirmed),
        'bySubject': by_subject,
        'recent': [
            {'id': r.pk, 'email': r.email, 'subjects': r.subjects or [],
             'confirmed': r.confirmed, 'at': r.created_at.isoformat()}
            for r in rows[:60]
        ],
    })


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def reader_edit(request, reader_id):
    row = Subscriber.objects.filter(pk=reader_id).first()
    if not row:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        email = row.email
        row.delete()
        audit(request.user, 'reader_remove', email)
        return Response({'ok': True})
    if 'confirmed' in request.data:
        row.confirmed = bool(request.data['confirmed'])
    if 'subjects' in request.data:
        row.subjects = request.data['subjects']
    row.save()
    audit(request.user, 'reader_change', row.email)
    return Response({'ok': True})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def inbox(request):
    """Mail from the contact page (13.8). A rightsholder expects a quick answer, so the
    desk sees the open count before it sees anything else."""
    only_open = request.GET.get('state') == 'open'
    qs = ContactMessage.objects.order_by('-created_at')
    if only_open:
        qs = qs.filter(handled=False)
    return Response({
        'open': ContactMessage.objects.filter(handled=False).count(),
        'total': ContactMessage.objects.count(),
        'items': [
            {'id': m.pk, 'name': m.name, 'email': m.email, 'subject': m.subject,
             'message': m.message, 'handled': m.handled,
             'at': m.created_at.isoformat()}
            for m in qs[:80]
        ],
    })


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def inbox_edit(request, msg_id):
    msg = ContactMessage.objects.filter(pk=msg_id).first()
    if not msg:
        return Response({'detail': 'Not found.'}, status=404)
    msg.handled = bool(request.data.get('handled', not msg.handled))
    msg.handled_at = timezone.now() if msg.handled else None
    msg.save()
    audit(request.user, 'message_close' if msg.handled else 'message_open', msg.email)
    return Response({'ok': True, 'handled': msg.handled})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def activity(request):
    """Who did what to the site, newest first (8.10)."""
    rows = AuditLog.objects.select_related('actor').order_by('-at')[:80]
    return Response({'items': [
        {'id': r.pk, 'actor': r.actor.get_username() if r.actor else 'system',
         'action': r.action, 'target': r.target, 'at': r.at.isoformat()}
        for r in rows
    ]})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def analytics(request):
    """The owner's dashboard. Every number is read off the live tables at the moment
    it is asked for, so the dashboard is a report on the site, never a mock-up."""
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)

    today = timezone.localdate()
    since30 = today - timedelta(days=29)
    week_start = today - timedelta(days=6)
    last_start = today - timedelta(days=13)
    pieces = Piece.objects.all()

    def day_counts(qs, field, start):
        counts = {}
        for d in qs.filter(**{f'{field}__date__gte': start}).values_list(f'{field}__date', flat=True):
            counts[d] = counts.get(d, 0) + 1
        return counts

    pub_days = day_counts(Piece.objects.filter(published=True), 'published_at', since30)
    reader_days = day_counts(Subscriber.objects.all(), 'created_at', since30)
    mail_days = day_counts(ContactMessage.objects.all(), 'created_at', since30)
    by_day = [
        {'day': (since30 + timedelta(days=i)).isoformat(),
         'published': pub_days.get(since30 + timedelta(days=i), 0),
         'readers': reader_days.get(since30 + timedelta(days=i), 0),
         'mail': mail_days.get(since30 + timedelta(days=i), 0)}
        for i in range(30)
    ]

    def week(start, end):
        return {
            'published': pieces.filter(published=True, published_at__date__gte=start,
                                       published_at__date__lte=end).count(),
            'drafts': pieces.filter(created_at__date__gte=start, created_at__date__lte=end).count(),
            'readers': Subscriber.objects.filter(created_at__date__gte=start,
                                                 created_at__date__lte=end).count(),
            'mail': ContactMessage.objects.filter(created_at__date__gte=start,
                                                  created_at__date__lte=end).count(),
            'reads': pieces.filter(published=True, published_at__date__gte=start,
                                   published_at__date__lte=end).aggregate(s=Sum('views'))['s'] or 0,
        }

    by_kind = list(pieces.values('kind').annotate(n=Count('id'), reads=Sum('views')))
    by_subject = list(pieces.values('subject').annotate(n=Count('id'), reads=Sum('views')).order_by('-n'))
    top = [{'title': p.title, 'kind': p.kind, 'subject': p.subject, 'slug': p.slug, 'views': p.views}
           for p in pieces.filter(views__gt=0).order_by('-views')[:10]]
    live = pieces.filter(published=True)

    return Response({
        'totals': {
            'live': live.count(),
            'drafts': pieces.filter(published=False, published_at__isnull=True).count(),
            'scheduled': pieces.filter(published=False, published_at__isnull=False).count(),
            'reads': pieces.aggregate(s=Sum('views'))['s'] or 0,
            'readers': Subscriber.objects.count(),
            'confirmed': Subscriber.objects.filter(confirmed=True).count(),
            'mailOpen': ContactMessage.objects.filter(handled=False).count(),
            'breaking': live.filter(tags__contains='breaking').count(),
            'alerts': QueuedAlert.objects.filter(sent=False).count(),
        },
        'byDay': by_day,
        'week': {'this': week(week_start, today), 'last': week(last_start, week_start - timedelta(days=1))},
        'byKind': by_kind,
        'bySubject': by_subject,
        'topPieces': top,
        'recent': [{'actor': r.actor.get_username() if r.actor else 'system',
                    'action': r.action, 'target': r.target, 'at': r.at.isoformat()}
                   for r in AuditLog.objects.select_related('actor').order_by('-at')[:8]],
    })


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def seat_edit(request, seat_id):
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    seat = Seat.objects.filter(pk=seat_id).select_related('user').first()
    if not seat:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        name = seat.user.username
        seat.user.delete()
        audit(request.user, 'seat_delete', name)
        return Response({'ok': True})
    if 'role' in request.data and request.data['role'] in dict(Seat.ROLE_CHOICES):
        seat.role = request.data['role']
        seat.save()
    if 'active' in request.data:
        seat.user.is_active = bool(request.data['active'])
        seat.user.save(update_fields=['is_active'])
    if request.data.get('password'):
        seat.user.set_password(request.data['password'])
        seat.user.save()
    audit(request.user, 'seat_change', seat.user.username)
    return Response(SeatSerializer(seat).data)
