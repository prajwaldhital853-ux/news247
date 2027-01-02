from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import re
import threading

from django.conf import settings

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate, Upper
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.text import slugify
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from advertising.models import AdSlot
from alerts.models import AlertSetting, QueuedAlert, default_kinds
from analytics.models import Hit
from apps.adminpanel.journal import record
from apps.adminpanel.models import AuditLog as Ledger, StaffAccount
from letter.models import LetterDelivery, LetterRecipient, Subscriber, SubscriberLog
from pages.models import ContactMessage
from publishing.models import EditLock, Note, Version
from social.models import SocialPost
from stories.models import Columnist, HomeSetting, HomeSlot, MenuItem, Piece, Section, Tag, with_tag
from stories.serializers import pair_rows, piece_status
from stories.views import bust_home_cache, bust_subjects_cache, clock_in
from .clean import clean_body
from .models import Seat
from .notices import mark as mark_notices
from .notices import tray as bell_tray
from .serializers import SeatSerializer

# An average news read, the number the counted minute is built on (1.1).
WORDS_PER_MIN = 225


def settle_mins(piece):
    """Reading time is counted off the text on every save unless the desk has taken
    the clock over (mins_locked), so a piece never carries a minute the text cannot."""
    if piece.mins_locked:
        return
    words = len(re.sub(r'<[^>]+>', ' ', piece.body or '').split())
    piece.mins = max(1, (words + WORDS_PER_MIN - 1) // WORDS_PER_MIN) if words else 0


def link_id(data):
    """The pair link rides as the other piece's id; blank tears the pair apart."""
    if 'translation_of' not in data:
        return None
    ref = data.get('translation_of')
    return int(ref) if ref else None


def moment(raw):
    """A desk clock reading ('2026-12-20T10:30') stored as one absolute moment."""
    if not raw:
        return None
    try:
        when = raw if isinstance(raw, datetime) else datetime.fromisoformat(str(raw))
    except (ValueError, TypeError):
        return None
    return when if when.tzinfo else when.replace(tzinfo=ZoneInfo('Asia/Kathmandu'))


NPT = ZoneInfo('Asia/Kathmandu')


def role_of(user):
    if not user.is_authenticated:
        return None
    if user.is_superuser:
        return 'owner'
    seat = getattr(user, 'seat', None)
    return seat.role if seat else None


def staff_only(user):
    return bool(role_of(user)) or user.is_staff


def audit(actor, action, target, detail=''):
    """The desk writes into the console's one ledger.

    A seat change and a pulled headline belong in the same append-only list: two
    tables means two screens, and the seat asking "who took this off the floor" has
    to guess which half holds the answer. Whatever sentence the desk knows at the
    moment of the write travels with the row, because that is what the reason column
    on the audit screen reads.
    """
    record(actor, action, target, detail)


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
    data['scheduled_input'] = (
        piece.published_at.astimezone(NPT).strftime('%Y-%m-%dT%H:%M')
        if piece.published_at else ''
    )
    data['status'] = piece_status(piece)
    data['review_to'] = piece.review_to
    data['submitted_by'] = piece.submitted_by
    data['fb_on'] = piece.fb_on
    data['fb_caption'] = piece.fb_caption
    post = piece.social_posts.order_by('-created_at', '-pk').first()
    data['fb'] = {'status': post.status, 'url': post.url, 'error': post.error} if post else None
    return data


def page_params(request, default_size=20, max_size=100):
    try:
        page = max(1, int(request.GET.get('page', '1') or 1))
    except (TypeError, ValueError):
        page = 1
    try:
        size = min(max_size, max(1, int(request.GET.get('size', str(default_size)) or default_size)))
    except (TypeError, ValueError):
        size = default_size
    return page, size


def stamp(piece, user):
    snap = piece_dict(piece)
    snap['body'] = piece.body
    Version.objects.create(piece=piece, actor=user.get_username(), snapshot=snap)
    bust_home_cache()
    cache.delete('desk:sync_notices')


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def queue(request):
    if not staff_only(request.user):
        return Response({'detail': 'Staff only.'}, status=403)
    """The publish queue: scheduled pieces first, drafts under them (9.1).
    Paged so a desk with thousands of drafts never pulls them all in one go."""
    clock_in()
    page, size = page_params(request, default_size=50, max_size=200)
    try:
        draft_page = max(1, int(request.GET.get('draft_page', '1') or 1))
    except (TypeError, ValueError):
        draft_page = 1
    sched_qs = (
        Piece.objects.filter(deleted_at__isnull=True, archived=False)
        .exclude(published=True).filter(published_at__isnull=False)
        .order_by('-updated_at', '-pk')
    )
    draft_qs = (
        Piece.objects.filter(deleted_at__isnull=True, archived=False, published=False,
                             published_at__isnull=True)
        .order_by('-updated_at', '-pk')
    )
    total = sched_qs.count()
    draft_total = draft_qs.count()
    start = (page - 1) * size
    dstart = (draft_page - 1) * size
    scheduled = list(sched_qs.defer('body')[start:start + size])
    drafts = list(draft_qs.defer('body')[dstart:dstart + size])
    return Response({
        'scheduled': [piece_dict(p) for p in scheduled],
        'drafts': [piece_dict(p) for p in drafts],
        'page': page,
        'size': size,
        'total': total,
        'hasMore': start + size < total,
        'draftPage': draft_page,
        'draftTotal': draft_total,
        'draftHasMore': dstart + size < draft_total,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def library(request):
    if not staff_only(request.user):
        return Response({'detail': 'Staff only.'}, status=403)
    """Every piece the desk owns, live or not, with the columns it sorts on. The queue
    only shows what is unpublished, so the whole floor needs its own door."""
    clock_in()
    state = request.GET.get('state', 'all')
    pool = request.GET.get('pool', 'all')
    q = request.GET.get('q', '').strip()
    sort = request.GET.get('sort', 'new')
    try:
        page = max(1, int(request.GET.get('page', '1') or 1))
    except (TypeError, ValueError):
        page = 1
    try:
        size = min(100, max(5, int(request.GET.get('size', '20') or 20)))
    except (TypeError, ValueError):
        size = 20
    qs = Piece.objects.all()
    # The trash is its own state; every other list leaves it out (2).
    if state == 'trash':
        qs = qs.filter(deleted_at__isnull=False)
    else:
        qs = qs.filter(deleted_at__isnull=True)
    if state == 'live':
        qs = qs.filter(published=True)
    elif state == 'draft':
        qs = qs.filter(published=False, published_at__isnull=True, archived=False)
    elif state == 'scheduled':
        qs = qs.filter(published=False, archived=False).exclude(published_at__isnull=True)
    elif state == 'pending':
        qs = qs.filter(published=False, archived=False, published_at__isnull=True,
                       submitted_at__isnull=False)
    elif state == 'archived':
        qs = qs.filter(archived=True)
    elif state == 'archive':
        qs = qs.filter(rank__gte=90)
    elif state == 'breaking':
        qs = with_tag(qs, 'breaking')
    elif state == 'sponsored':
        qs = qs.filter(sponsored=True)
    elif state == 'featured':
        qs = qs.filter(featured=True)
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
    sorts = {
        'new': ('-published_at', '-pk'), 'old': ('published_at', 'pk'),
        'views': ('-views', '-pk'), 'rank': ('rank', '-published_at', '-pk'),
        'title': ('title', '-pk'), 'fresh': ('-updated_at', '-pk'),
    }
    qs = qs.order_by(*sorts.get(sort, ('-published_at', '-pk')))
    total = qs.count()
    start = (page - 1) * size
    rows = list(qs.defer('body')[start:start + size])
    # The state-tab badges come from one conditional aggregate instead of 11 COUNTs.
    not_trash = Q(deleted_at__isnull=True)
    agg = Piece.objects.aggregate(
        all=Count('pk', filter=not_trash),
        live=Count('pk', filter=Q(deleted_at__isnull=True, published=True)),
        draft=Count('pk', filter=Q(deleted_at__isnull=True, published=False,
                                  published_at__isnull=True, archived=False)),
        scheduled=Count('pk', filter=Q(deleted_at__isnull=True, published=False,
                                       archived=False) & ~Q(published_at__isnull=True)),
        pending=Count('pk', filter=Q(deleted_at__isnull=True, published=False, archived=False,
                                     published_at__isnull=True, submitted_at__isnull=False)),
        archived=Count('pk', filter=Q(deleted_at__isnull=True, archived=True)),
        archive=Count('pk', filter=Q(deleted_at__isnull=True, rank__gte=90)),
        sponsored=Count('pk', filter=Q(deleted_at__isnull=True, sponsored=True)),
        featured=Count('pk', filter=Q(deleted_at__isnull=True, featured=True)),
        trash=Count('pk', filter=Q(deleted_at__isnull=False)),
    )
    counts = dict(agg)
    counts['breaking'] = with_tag(Piece.objects.filter(not_trash), 'breaking').count()
    return Response({
        'items': [piece_dict(p) for p in rows],
        'counts': counts,
        'page': page,
        'size': size,
        'hasMore': start + size < total,
        'total': total,
    })


def can_touch(role, kind):
    """Who works which line: an editor both, a reporter the news, a contributor the
    opinion page (5). The two line editors keep the split they always had."""
    if role in ('owner', 'editor'):
        return True
    if role in ('opinion', 'contributor'):
        return kind == Piece.KIND_ARTICLE
    if role in ('news', 'reporter'):
        return kind == Piece.KIND_NEWS
    return False


def may_edit(user, piece):
    """A reporter or a contributor works their own byline only; everyone else on the
    line works the whole line (5)."""
    role = role_of(user)
    if not role or not can_touch(role, piece.kind):
        return False
    if role in ('reporter', 'contributor'):
        return piece.author == user.get_username()
    return True


def may_publish(role):
    """Reporters and contributors file; the call to publish is an editor's (5)."""
    return role in ('owner', 'editor', 'opinion', 'news')


# An edit lock older than this is an abandoned tab, not a hand on the piece (1.1).
LOCK_TTL = timedelta(minutes=30)


def lock_row(piece):
    """The lock on this piece, dead ones swept on the way past."""
    holder = getattr(piece, 'edit_lock', None)
    if holder and timezone.now() - holder.at > LOCK_TTL:
        holder.delete()
        return None
    return holder


ARTICLE_LABELS = (
    Piece.LABEL_OPINION, Piece.LABEL_EDITORIAL, Piece.LABEL_COMMENTARY,
    Piece.LABEL_GUEST, Piece.LABEL_FEATURED,
)


def normalize_piece_labels(data, piece):
    """News items always file under the News label; paid pieces never file as
    Editorial or Commentary (2.1, 2.2, 2.6)."""
    kind = data.get('kind') or (piece.kind if piece else Piece.KIND_ARTICLE)
    if kind == Piece.KIND_NEWS:
        data['label'] = Piece.LABEL_NEWS
        return data
    label = data.get('label') or (piece.label if piece else Piece.LABEL_OPINION)
    sponsored = data.get('sponsored', piece.sponsored if piece else False)
    if label not in ARTICLE_LABELS:
        label = Piece.LABEL_OPINION
    if sponsored and label in (Piece.LABEL_EDITORIAL, Piece.LABEL_COMMENTARY):
        label = Piece.LABEL_OPINION
    data['label'] = label
    return data


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_create(request):
    role = role_of(request.user)
    kind = request.data.get('kind', Piece.KIND_ARTICLE)
    if not role or not can_touch(role, kind):
        return Response({'detail': 'Your role cannot file this kind of piece.'}, status=403)
    allowed = ['kind', 'slug', 'label', 'subject', 'section', 'tags', 'sponsored',
               'title', 'dek', 'title_card', 'title_ne', 'dek_ne', 'kicker', 'author', 'author_photo',
               'place', 'lang', 'mins', 'mins_locked', 'clickable', 'font_family', 'font_size',
               'headline_size', 'headline_weight', 'body_size',
               'img', 'alt', 'credit', 'body',
               'rank', 'featured', 'trending', 'in_letter', 'ads_every', 'no_ads', 'correction',
               'no_push', 'translate_on_publish', 'writer_signoff']

    def holds(k):
        return may_publish(role) or k not in ('featured', 'trending', 'rank', 'writer_signoff')
    fields = {k: request.data[k] for k in allowed if k in request.data and holds(k)}
    if 'body' in fields:
        fields['body'] = clean_body(fields['body'])
    fields['correction'] = str(fields.get('correction') or '').strip()
    fields['correction_at'] = timezone.now() if fields['correction'] else None
    fields['author'] = str(fields.get('author') or '').strip() or request.user.get_username()
    # A reporter or a contributor files under their own byline, never someone else's (5).
    if role in ('reporter', 'contributor'):
        fields['author'] = request.user.get_username()
    # Every filed address is slugified and de-duplicated here, so a typed or stale
    # address can never collide with a piece already on the floor. Devanagari and CJK
    # titles keep a readable address rather than falling back to a bare 'piece'.
    base = (slugify(fields.get('slug') or '', allow_unicode=True)
            or slugify(fields.get('title') or '', allow_unicode=True) or 'piece')[:145].strip('-') or 'piece'
    slug, n = base, 2
    while Piece.objects.filter(slug=slug).exists():
        slug = f'{base}-{n}'
        n += 1
    fields['slug'] = slug
    normalize_piece_labels(fields, None)
    fields['translation_of_id'] = link_id(request.data)
    fields['expires_at'] = moment(request.data.get('expires_at'))
    # A piece filed onto the clock carries its firing moment from birth: published_at
    # holds when it goes live and published stays False until the clock fires it.
    if isinstance(fields.get('tags'), list):
        fields['tags'] = ['breaking' if str(t).strip().lower() == 'breaking' else str(t).strip()
                          for t in fields['tags'] if str(t).strip()]
    if fields.get('writer_signoff'):
        fields['writer_signoff_at'] = timezone.now()
    scheduled_for = moment(request.data.get('scheduled_at')) if may_publish(role) else None
    if scheduled_for is not None:
        fields['published_at'] = scheduled_for
        fields['scheduled_by'] = request.user
    piece = Piece.objects.create(published=False, **fields)
    settle_mins(piece)
    piece.save(update_fields=['mins'])
    stamp(piece, request.user)
    audit(request.user, 'create', piece.slug)
    return Response(piece_dict(piece), status=201)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def piece_edit(request, piece_id):
    if request.method == 'DELETE':
        """Only an owner pulls a piece off the floor; everyone else unpublishes. The
        piece goes to the trash with its address and its history intact, so a wrong
        click costs nothing. Pieces are never hard-deleted (9.3)."""
        if role_of(request.user) != 'owner':
            return Response({'detail': 'Your role cannot open this desk.'}, status=403)
        doomed = Piece.objects.filter(pk=piece_id).first()
        if not doomed:
            return Response({'detail': 'Not found.'}, status=404)
        doomed.deleted_at = timezone.now()
        doomed.published = False
        doomed.published_at = None
        doomed.save()
        stamp(piece=doomed, user=request.user)
        bust_home_cache()
        audit(request.user, 'trash', doomed.slug)
        return Response(piece_dict(doomed))
    role = role_of(request.user)
    piece = (
        Piece.objects.select_related('translation_of', 'edit_lock')
        .prefetch_related('translations').filter(pk=piece_id).first()
    )
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not role:
        return Response({'detail': 'Your role cannot edit this piece.'}, status=403)
    if request.method == 'GET':
        # The river serializer leaves the text out; the composer needs all of it.
        full = piece_dict(piece)
        full['body'] = piece.body
        full['pair'] = pair_rows(piece)
        holder = lock_row(piece)
        full['locked_by'] = holder.actor if holder else ''
        return Response(full)
    if not may_edit(request.user, piece):
        return Response({'detail': 'Your role cannot edit this piece.'}, status=403)
    # One hand on the piece at a time: another seat's fresh lock holds the door and
    # names who is inside (1.1).
    holder = lock_row(piece)
    if holder and holder.actor != request.user.get_username():
        return Response({'detail': f'{holder.actor} is editing this piece.'}, status=409)
    if (not may_publish(role)) and (
        (request.data.get('scheduled_at') not in (None, ''))
        or (piece.published and request.data.get('status') == 'draft')
    ):
        return Response({'detail': 'Publishing, scheduling and pulling a live piece stay with the Super admin and editors (8.2).'}, status=403)
    allowed = ['label', 'subject', 'section', 'tags', 'sponsored', 'title', 'dek',
               'title_card', 'title_ne', 'dek_ne', 'kicker', 'author', 'author_photo', 'place', 'lang',
               'mins', 'mins_locked', 'clickable', 'font_family', 'font_size',
               'headline_size', 'headline_weight', 'body_size',
               'img', 'alt', 'credit', 'body', 'in_letter',
               'rank', 'featured', 'trending', 'ads_every', 'no_ads', 'correction',
               'no_push', 'translate_on_publish', 'writer_signoff',
               'fb_on', 'fb_caption']
    if not may_publish(role):
        allowed = [k for k in allowed if k not in ('featured', 'trending', 'rank', 'writer_signoff')]
    if role in ('reporter', 'contributor'):
        allowed = [k for k in allowed if k != 'author']
    from editions.service import mark_source_updated, source_hash_of
    before_featured = piece.featured
    before_live = piece.published
    source_before = source_hash_of(piece)
    for k in allowed:
        if k in request.data:
            value = clean_body(request.data[k]) if k == 'body' else request.data[k]
            if k == 'correction':
                value = str(value or '').strip()
                if value != piece.correction:
                    piece.correction_at = timezone.now() if value else None
            setattr(piece, k, value)
    if 'translation_of' in request.data:
        piece.translation_of_id = link_id(request.data)
    if 'expires_at' in request.data:
        piece.expires_at = moment(request.data.get('expires_at'))
    if isinstance(piece.tags, list):
        piece.tags = ['breaking' if str(t).strip().lower() == 'breaking' else str(t).strip()
                      for t in piece.tags if str(t).strip()]
    if 'writer_signoff' in request.data and may_publish(role):
        piece.writer_signoff_at = timezone.now() if piece.writer_signoff else None
    if 'scheduled_at' in request.data:
        piece.published_at = moment(request.data.get('scheduled_at'))
        if piece.published_at is not None:
            piece.published = False
            piece.scheduled_by = request.user
    if not (piece.author or '').strip():
        piece.author = request.user.get_username()
    if request.data.get('status') == 'draft':
        # Back to the drawer: the moment goes with the pull, so the publish clock can
        # never put an unscheduled piece back on the floor by itself.
        piece.published = False
        piece.published_at = None
    piece.label = normalize_piece_labels({
        'kind': piece.kind, 'label': piece.label, 'sponsored': piece.sponsored,
    }, piece)['label']
    settle_mins(piece)
    piece.save()
    if source_hash_of(piece) != source_before:
        mark_source_updated(piece)
    stamp(piece, request.user)
    audit(request.user, 'edit', piece.slug)
    if piece.featured != before_featured:
        audit(request.user, 'feature' if piece.featured else 'unfeature', piece.slug,
              'Featured at the top' if piece.featured else 'Un-featured')
    if before_live and not piece.published:
        audit(request.user, 'unpublish', piece.slug, 'Pulled from live feeds, address kept')
    return Response(piece_dict(piece))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_publish(request, piece_id):
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not may_publish(role) or not can_touch(role, piece.kind):
        return Response({'detail': 'Your role cannot publish this piece.'}, status=403)
    action = request.data.get('action', 'publish')
    was_live = piece.published
    if action == 'publish':
        if not (piece.title or '').strip():
            return Response({'detail': 'Add a headline before publishing this piece.', 'code': 'title_required'}, status=400)
        if piece.label == Piece.LABEL_GUEST and not piece.writer_signoff:
            return Response({'detail': 'Writer sign-off on the final text is required before a guest contribution publishes (9.7).',
                             'code': 'writer_signoff_required'}, status=400)
        piece.published = True
        piece.archived = False
        piece.submitted_at = None
        piece.scheduled_by = None
        if piece.published_at is None or not request.data.get('keep_schedule'):
            piece.published_at = timezone.now()
        piece.save()
        stamp(piece, request.user)
        audit(request.user, 'publish', piece.slug)
    else:
        # A pulled piece keeps its address and its history (9.3); its moment goes with
        # the pull, so the publish clock can never put it back on the floor.
        piece.published = False
        piece.published_at = None
        piece.save()
        stamp(piece, request.user)
        audit(request.user, 'unpublish', piece.slug)
    bust_home_cache()
    if action == 'publish':
        from alerts.push import piece_auto_translate_enabled
        from editions.service import schedule_auto_translations
        from social.service import schedule_fb
        if piece_auto_translate_enabled(piece):
            schedule_auto_translations([piece.pk])
        schedule_fb([piece.pk])
    if action == 'publish' and not was_live:
        from letter.delivery import trigger_letters
        from alerts.push import trigger_piece_push
        trigger_letters([piece.pk])
        trigger_piece_push([piece.pk])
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
    page, size = page_params(request, default_size=20, max_size=100)
    qs = piece.versions.order_by('-at', '-pk')
    total = qs.count()
    start = (page - 1) * size
    return Response({
        'versions': [
            {'id': v.pk, 'actor': v.actor, 'at': v.at.isoformat(), 'snapshot': v.snapshot}
            for v in qs[start:start + size]
        ],
        'total': total,
        'page': page,
        'size': size,
        'hasMore': start + size < total,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_revert(request, piece_id):
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not role or not may_edit(request.user, piece):
        return Response({'detail': 'Your role cannot edit this piece.'}, status=403)
    version = piece.versions.filter(pk=request.data.get('version_id')).first()
    if not version:
        return Response({'detail': 'No such version.'}, status=404)
    snap = version.snapshot
    allowed = ['label', 'subject', 'section', 'tags', 'sponsored', 'title', 'dek',
               'title_card', 'title_ne', 'dek_ne', 'kicker', 'author', 'author_photo', 'place', 'lang',
               'mins', 'mins_locked', 'clickable', 'font_family', 'font_size',
               'img', 'alt', 'credit', 'body', 'ads_every', 'no_ads',
               'in_letter', 'no_push', 'translate_on_publish',
               'headline_size', 'headline_weight', 'body_size',
               'featured', 'trending', 'correction']
    if not may_publish(role):
        allowed = [k for k in allowed if k not in ('featured', 'trending', 'rank')]
    from editions.service import mark_source_updated, source_hash_of
    source_before = source_hash_of(piece)
    for k in allowed:
        if k in snap:
            setattr(piece, k, snap[k])
    if 'correction' in snap:
        piece.correction_at = timezone.now() if piece.correction else None
    piece.save()
    if source_hash_of(piece) != source_before:
        mark_source_updated(piece)
    # Restoring an earlier version does not delete the newer one (9.2).
    stamp(piece, request.user)
    audit(request.user, 'revert', piece.slug)
    return Response(piece_dict(piece))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_restore(request, piece_id):
    """Out of the trash and back on the desk: the piece keeps its address and comes
    back unpublished, exactly as it went in (2)."""
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    piece.deleted_at = None
    piece.save()
    bust_home_cache()
    audit(request.user, 'restore', piece.slug)
    return Response(piece_dict(piece))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_bulk(request):
    """One hand across many rows (2). Every piece is checked on its own, so one row a
    role cannot touch never holds up the rest of the batch."""
    role = role_of(request.user)
    action = request.data.get('action', '')
    ids = request.data.get('ids') or []
    if action == 'purge':
        return Response({'detail': 'Pieces are soft-pulled, never hard-deleted (9.3). Trash and Restore keep the URL and history.'}, status=400)
    owner_only = {'trash', 'restore'}
    if action in owner_only and role != 'owner':
        return Response({'detail': 'Your role cannot do that to these pieces.'}, status=403)
    # The standing calls — what publishes, what the clock carries, what leads the list —
    # belong to an editor. A filing seat files (5).
    editors_only = {'publish', 'unpublish', 'schedule', 'feature', 'unfeature', 'trend', 'untrend'}
    if action in editors_only and not may_publish(role):
        return Response({'detail': 'Your role cannot do that to these pieces.'}, status=403)
    done = 0
    newly_live = []
    published_ids = []
    for piece in Piece.objects.filter(pk__in=ids):
        if action not in owner_only and (not role or not can_touch(role, piece.kind)):
            continue
        was_live = piece.published
        if action == 'publish':
            if not (piece.title or '').strip():
                continue
            if piece.label == Piece.LABEL_GUEST and not piece.writer_signoff:
                continue
            piece.published = True
            piece.archived = False
            piece.submitted_at = None
            piece.scheduled_by = None
            if piece.published_at is None or piece.published_at > timezone.now():
                piece.published_at = timezone.now()
        elif action == 'unpublish':
            piece.published = False
            piece.published_at = None
        elif action == 'schedule':
            when = moment(request.data.get('scheduled_at'))
            if not when:
                continue
            piece.published_at = when
            piece.published = False
            piece.scheduled_by = request.user
        elif action == 'archive':
            piece.archived = True
            piece.published = False
            piece.published_at = None
        elif action == 'unarchive':
            piece.archived = False
        elif action == 'feature':
            piece.featured = True
        elif action == 'unfeature':
            piece.featured = False
        elif action == 'trend':
            piece.trending = True
        elif action == 'untrend':
            piece.trending = False
        elif action == 'trash':
            piece.deleted_at = timezone.now()
            piece.published = False
            piece.published_at = None
        elif action == 'restore':
            piece.deleted_at = None
        else:
            continue
        piece.save()
        stamp(piece, request.user)
        audit(request.user, f'bulk_{action}', piece.slug)
        if action in ('publish', 'unpublish', 'feature', 'unfeature'):
            audit(request.user, action, piece.slug, f'Bulk {action}')
        done += 1
        if action == 'publish':
            published_ids.append(piece.pk)
            if not was_live:
                newly_live.append(piece.pk)
    bust_home_cache()
    if published_ids:
        from alerts.push import piece_auto_translate_enabled
        from editions.service import schedule_auto_translations
        from social.service import schedule_fb
        auto_ids = [p.pk for p in Piece.objects.filter(pk__in=published_ids) if piece_auto_translate_enabled(p)]
        if auto_ids:
            schedule_auto_translations(auto_ids)
        schedule_fb(published_ids)
    if newly_live:
        from letter.delivery import trigger_letters
        from alerts.push import trigger_piece_push
        trigger_letters(newly_live)
        trigger_piece_push(newly_live)
    return Response({'ok': done})


REVIEW_ROLE_LABELS = {
    'owner': 'Super admin',
    'superadmin': 'Administrator',
    'editor': 'Editor',
    'opinion': 'Opinion editor',
    'news': 'News editor',
}


def line_review_roles(kind):
    return ('owner', 'editor', 'opinion') if kind != Piece.KIND_NEWS else ('owner', 'editor', 'news')


def review_recipient_users(kind):
    """Staff accounts allowed to review a piece of this line, deduplicated by user."""
    User = get_user_model()
    out = []
    seen = set()
    for u in User.objects.filter(is_superuser=True, is_active=True):
        seen.add(u.pk)
        out.append((u, 'owner'))
    for seat in Seat.objects.filter(role__in=line_review_roles(kind)).select_related('user').order_by('pk'):
        u = seat.user
        if not u.is_active or u.pk in seen:
            continue
        seen.add(u.pk)
        out.append((u, 'owner' if u.is_superuser else seat.role))
    return out


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def review_recipients(request):
    """Who a piece can be sent to for review, so the composer names the person (5)."""
    if not staff_only(request.user):
        return Response({'detail': 'Staff only.'}, status=403)
    kind = Piece.KIND_NEWS if request.GET.get('kind') == Piece.KIND_NEWS else Piece.KIND_ARTICLE
    rows = [
        {'username': u.get_username(), 'role': role, 'label': f"{u.get_full_name() or u.get_username()} ({REVIEW_ROLE_LABELS.get(role, role)})"}
        for u, role in review_recipient_users(kind)
    ]
    return Response({'reviewers': rows})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_submit(request, piece_id):
    """The hand-off: any staff seat on the line files the piece for review to the line
    editors or to one named reviewer. It stays off the floor until approved."""
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not may_edit(request.user, piece):
        return Response({'detail': 'Your role cannot file this piece.'}, status=403)
    if not (piece.title or '').strip():
        return Response({'detail': 'Add a headline before sending this piece for review.', 'code': 'title_required'}, status=400)
    if piece.published:
        return Response({'detail': 'This piece is already live. Edit it directly or pull it back to draft before sending it for review.'}, status=400)
    review_to = str(request.data.get('review_to') or 'line').strip() or 'line'
    if review_to != 'line':
        valid = {u.get_username() for u, _ in review_recipient_users(piece.kind)}
        if review_to not in valid:
            return Response({'detail': 'Choose a reviewer on this publication line or the line editors.'}, status=400)
    piece.review_to = review_to
    piece.submitted_by = request.user.get_username()
    piece.submitted_at = timezone.now()
    piece.published_at = None
    piece.save()
    stamp(piece, request.user)
    audit(request.user, 'submit', piece.slug, f'Submitted to {review_to}')
    return Response(piece_dict(piece))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def piece_approve(request, piece_id):
    """The editor's word (5). Approve clears the review mark; with action=publish the
    piece goes onto the floor in the same breath."""
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not may_publish(role) or not can_touch(role, piece.kind):
        return Response({'detail': 'Your role cannot approve this piece.'}, status=403)
    if request.data.get('action') == 'publish' and not (piece.title or '').strip():
        return Response({'detail': 'Add a headline before publishing this piece.', 'code': 'title_required'}, status=400)
    if request.data.get('action') == 'publish' and piece.label == Piece.LABEL_GUEST and not piece.writer_signoff:
        return Response({'detail': 'Writer sign-off on the final text is required before a guest contribution publishes (9.7).',
                         'code': 'writer_signoff_required'}, status=400)
    was_live = piece.published
    piece.submitted_at = None
    if request.data.get('action') == 'publish':
        piece.published = True
        piece.archived = False
        if piece.published_at is None:
            piece.published_at = timezone.now()
    piece.save()
    stamp(piece, request.user)
    audit(request.user, 'approve', piece.slug)
    if request.data.get('action') == 'publish':
        audit(request.user, 'publish', piece.slug, 'Approved and published')
        bust_home_cache()
        from alerts.push import piece_auto_translate_enabled
        from editions.service import schedule_auto_translations
        from social.service import schedule_fb
        if piece_auto_translate_enabled(piece):
            schedule_auto_translations([piece.pk])
        schedule_fb([piece.pk])
        if not was_live:
            from letter.delivery import trigger_letters
            from alerts.push import trigger_piece_push
            trigger_letters([piece.pk])
            trigger_piece_push([piece.pk])
    return Response(piece_dict(piece))


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def piece_notes(request, piece_id):
    """Internal editorial notes on a piece (5). The desk talks to itself here; a
    reader never sees a word of it."""
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    if not may_edit(request.user, piece):
        return Response({'detail': 'Not your line.'}, status=403)
    if request.method == 'GET':
        return Response({'notes': [
            {'id': n.pk, 'actor': n.actor, 'body': n.body, 'at': n.at.isoformat()}
            for n in piece.notes.all()
        ]})
    body = (request.data.get('body') or '').strip()
    if not body:
        return Response({'detail': 'A note needs words.'}, status=400)
    note = Note.objects.create(piece=piece, actor=request.user.get_username(), body=body)
    audit(request.user, 'note', piece.slug, body)
    return Response({'id': note.pk, 'actor': note.actor, 'body': note.body,
                     'at': note.at.isoformat()}, status=201)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def note_delete(request, piece_id, note_id):
    note = Note.objects.filter(pk=note_id, piece_id=piece_id).first()
    if not note:
        return Response({'detail': 'Not found.'}, status=404)
    if role_of(request.user) != 'owner' and note.actor != request.user.get_username():
        return Response({'detail': 'That note is not yours.'}, status=403)
    note.delete()
    return Response({'ok': True})


@api_view(['GET', 'POST', 'DELETE'])
@permission_classes([IsAuthenticated])
def piece_lock(request, piece_id):
    """The edit lock (1.1). Taking a lock another seat holds needs the word force —
    the door names who is inside, and the desk decides to walk in anyway."""
    piece = Piece.objects.filter(pk=piece_id).first()
    if not piece:
        return Response({'detail': 'Not found.'}, status=404)
    me = request.user.get_username()
    holder = lock_row(piece)
    if request.method == 'GET':
        return Response({'locked_by': holder.actor if holder else ''})
    if request.method == 'DELETE':
        if holder:
            holder.delete()
            audit(request.user, 'unlock', piece.slug, f'{holder.actor} was editing it')
        return Response({'locked_by': ''})
    if holder and holder.actor != me and not request.data.get('force'):
        return Response({'detail': f'{holder.actor} is editing this piece.'}, status=409)
    if holder:
        holder.actor = me
        holder.save()
    else:
        EditLock.objects.create(piece=piece, actor=me)
    return Response({'locked_by': me})


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def seats(request):
    role = role_of(request.user)
    if not staff_only(request.user):
        return Response({'detail': 'Staff only.'}, status=403)
    if request.method == 'GET':
        return Response({'seats': SeatSerializer(Seat.objects.select_related('user'), many=True).data})
    if role not in ('owner', 'superadmin'):
        # A closed door goes grey, not missing (8.6).
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    if role == 'superadmin' and request.data.get('role') not in ('opinion', 'news', 'reporter'):
        return Response({'detail': 'Administrator seats open Opinion Editor, News Editor and Reporter roles only.'}, status=403)
    serializer = SeatSerializer(data=request.data, context={'request': request})
    if not serializer.is_valid():
        return Response(serializer.errors, status=400)
    seat = serializer.save()
    audit(request.user, 'seat_create', seat.user.username)
    return Response(SeatSerializer(seat).data, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def ads_desk(request):
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    out = {}
    for slot in AdSlot.objects.all():
        out[str(slot.slot)] = {
            'slot': slot.slot, 'position': slot.position, 'state': slot.state,
            'brand': slot.brand, 'head': slot.head, 'sub': slot.sub, 'cta': slot.cta,
            'fine': slot.fine, 'ad_note': slot.ad_note, 'img': slot.img,
            'url': slot.url, 'alt_text': slot.alt_text, 'adsense_code': slot.adsense_code,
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
    if 'state' in request.data and request.data['state'] not in ('banner', 'adsense', 'closed'):
        return Response({'detail': 'State must be banner, adsense or closed.'}, status=400)
    if 'position' in request.data and request.data['position'] not in dict(AdSlot.POSITION_CHOICES):
        return Response({'detail': 'Unknown slot position.'}, status=400)
    for k in ['state', 'position', 'brand', 'head', 'sub', 'cta', 'fine', 'ad_note',
              'img', 'url', 'alt_text', 'adsense_code']:
        if k in request.data:
            setattr(slot, k, request.data[k])
    # Every unit carries alt text (10.5): a live banner without one is refused.
    if slot.state == 'banner' and (slot.img or '').strip() and not (slot.alt_text or '').strip():
        return Response({'detail': 'A live banner needs alt text (10.5).'}, status=400)
    slot.save()
    cache.delete('ads:public:v1')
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
        cache.delete('ads:public:v1')
        audit(request.user, 'ad_slot_delete', f'slot {slot_no}')
        return Response({'ok': True})
    highest = AdSlot.objects.order_by('-slot').values_list('slot', flat=True).first() or 0
    slot = AdSlot.objects.create(slot=int(request.data.get('slot') or highest + 1),
                                 position=request.data.get('position', 'under_lead'),
                                 state=request.data.get('state', 'closed'))
    cache.delete('ads:public:v1')
    audit(request.user, 'ad_slot_create', f'slot {slot.slot}')
    return Response({'slot': slot.slot}, status=201)


@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def alerts_desk(request):
    role = role_of(request.user)
    if request.method == 'GET':
        setting = AlertSetting.objects.first() or AlertSetting.objects.create()
        from alerts.push import normalize_kinds
        return Response({
            'max_per_day': min(3, max(1, setting.max_per_day or 3)),
            'kinds': normalize_kinds(setting.kinds or default_kinds()),
            'queued': [alert_dict(a) for a in QueuedAlert.objects.all()[:20]],
        })
    if role not in ('owner', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    from alerts.push import alert_settings, normalize_kinds
    setting = alert_settings()
    if 'max_per_day' in request.data:
        try:
            setting.max_per_day = max(1, min(3, int(request.data['max_per_day'] or 3)))
        except (TypeError, ValueError):
            return Response({'detail': 'Daily cap runs from 1 to 3 (7.2).'}, status=400)
    if 'kinds' in request.data and isinstance(request.data['kinds'], list):
        setting.kinds = normalize_kinds(request.data['kinds'])
    setting.kinds = normalize_kinds(setting.kinds or default_kinds())
    setting.max_per_day = max(1, min(3, setting.max_per_day or 3))
    setting.save()
    audit(request.user, 'alert_setting', f'{setting.max_per_day}/day {",".join(setting.kinds)}')
    return Response({'max_per_day': setting.max_per_day, 'kinds': setting.kinds})


def alert_dict(alert):
    return {'id': alert.pk, 'title': alert.title, 'body': alert.body, 'url': alert.url,
            'kind': alert.kind, 'sent': alert.sent, 'sent_to': alert.sent_to,
            'actor': alert.actor, 'at': alert.created_at.isoformat()}


@api_view(['POST', 'DELETE'])
@permission_classes([IsAuthenticated])
def alerts_queue(request, alert_id=None):
    """Send a push line from the desk to subscribed browsers."""
    from alerts.push import dispatch_alert

    role = role_of(request.user)
    if role not in ('owner', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    from alerts.push import MAX_PUSH_PER_DAY, alert_settings, normalize_kinds
    if request.method == 'DELETE':
        alert = QueuedAlert.objects.filter(pk=alert_id).first()
        if not alert:
            return Response({'detail': 'Not found.'}, status=404)
        if alert.sent:
            return Response({'detail': 'An alert that already went to browsers cannot be unsent.'}, status=400)
        alert.delete()
        audit(request.user, 'alert_drop', str(alert_id))
        return Response({'ok': True})
    title = (request.data.get('title') or '').strip()
    kind = request.data.get('kind') or 'breaking'
    if kind == 'opinion':
        kind = 'lead_opinion'
    url = (request.data.get('url') or '').strip()
    site = (getattr(settings, 'SITE_URL', '') or '').rstrip('/')
    path = url[len(site):] if site and url.startswith(site) else url
    valid_url = (
        path.startswith('/') and not path.startswith('//')
        and not path.startswith('/admin') and not path.startswith('/desk')
        and len(path) > 1
    )
    if kind not in ('breaking', 'lead_opinion') or not title or not valid_url:
        return Response({'detail': 'A title and a direct link to a piece on this site are required (7.2).'}, status=400)
    setting = alert_settings()
    kinds = normalize_kinds(setting.kinds or default_kinds())
    if kind not in kinds:
        return Response({'detail': 'Desk alerts are set to breaking only (7.6). Switch to breaking plus lead opinion first.'}, status=400)
    cap = min(MAX_PUSH_PER_DAY, max(1, setting.max_per_day or MAX_PUSH_PER_DAY))
    tz = ZoneInfo('Asia/Kathmandu')
    today_start = datetime.combine(timezone.now().astimezone(tz).date(), datetime.min.time(), tzinfo=tz)
    from django.db import transaction
    with transaction.atomic():
        AlertSetting.objects.select_for_update().filter(pk=setting.pk).first()
        used = QueuedAlert.objects.filter(created_at__gte=today_start, sent=True).count()
        if used >= cap:
            return Response({'detail': f'Daily push cap reached ({cap} per day, never above 3, 7.2).'}, status=400)
        alert = QueuedAlert.objects.create(
            title=title[:200],
            body=(request.data.get('body') or '')[:400],
            url=path[:300],
            kind=kind,
            actor=request.user.get_username(),
        )
        dispatch_alert(alert)
    audit(request.user, 'alert_queue', alert.title)
    return Response(alert_dict(alert), status=201)


def section_dict(row):
    return {'id': row.pk, 'key': row.key, 'label': row.label, 'label_ne': row.label_ne,
            'group': row.group, 'order': row.order, 'on': row.on, 'in_letter': row.in_letter,
            'ads_on': row.ads_on, 'alerts_on': row.alerts_on, 'auto_translate': row.auto_translate}


SUB_SECTION_ROLES = ('owner', 'editor', 'news', 'opinion')
SUB_GROUPS = ('sub', 'osub')


def _sub_kind(group):
    return Piece.KIND_ARTICLE if group == 'osub' else Piece.KIND_NEWS


def _may_tend_section(role, row_group):
    if role in ('owner', 'editor'):
        return row_group in ('mode', 'beat', 'sub', 'osub') if role == 'owner' else row_group in SUB_GROUPS
    if role == 'news':
        return row_group == 'sub'
    if role == 'opinion':
        return row_group == 'osub'
    return False


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def sections(request):
    """The river's index and the letter's subjects, in one table (3.3, 6.3).
    News editors and desk editors may open and tend sub-sections inside News;
    modes and beats stay with the owner."""
    from stories.views import ensure_sections
    if request.method == 'GET':
        ensure_sections()
        return Response({'sections': [section_dict(s) for s in Section.objects.all()]})
    role = role_of(request.user)
    if role not in SUB_SECTION_ROLES:
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    label = (request.data.get('label') or '').strip()
    requested_group = request.data.get('group') or ''
    if requested_group in SUB_GROUPS and not _may_tend_section(role, requested_group):
        return Response({'detail': 'Your role cannot open that sub-section list.'}, status=403)
    group = requested_group or 'beat'
    if role == 'owner' and group in ('mode', 'beat', 'sub', 'osub'):
        pass
    elif group in SUB_GROUPS and _may_tend_section(role, group):
        pass
    else:
        group = 'osub' if role == 'opinion' else 'sub'
    if group in SUB_GROUPS:
        label = label[:40]
        key = f'{"osub" if group == "osub" else "sub"}:{label}'[:60]
        label_ne = (request.data.get('label_ne') or '')[:40]
        in_letter = False
    else:
        key = (request.data.get('key') or '').strip()[:60]
        label = label[:60]
        label_ne = (request.data.get('label_ne') or '')[:60]
        in_letter = bool(request.data.get('in_letter', group == 'beat'))
    if not key or not label:
        return Response({'detail': 'A door needs a key and a label.'}, status=400)
    if Section.objects.filter(key=key).exists():
        return Response({'detail': 'That key is already on the index.', 'code': 'duplicate_key'}, status=400)
    row = Section.objects.create(
        key=key, label=label, label_ne=label_ne, group=group,
        order=int(request.data.get('order') or 20),
        on=bool(request.data.get('on', True)),
        in_letter=in_letter,
    )
    bust_subjects_cache()
    audit(request.user, 'section_create', row.key)
    return Response(section_dict(row), status=201)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def section_edit(request, section_id):
    role = role_of(request.user)
    row = Section.objects.filter(pk=section_id).first()
    if not row:
        return Response({'detail': 'Not found.'}, status=404)
    if not _may_tend_section(role, row.group):
        return Response({'detail': 'Your role cannot change this section.'}, status=403)
    if request.method == 'DELETE':
        key = row.key
        label = row.label
        group = row.group
        row.delete()
        if group in SUB_GROUPS:
            Piece.objects.filter(kind=_sub_kind(group), section=label).update(section='')
        bust_subjects_cache()
        audit(request.user, 'section_delete', key)
        return Response({'ok': True})
    old_label = row.label
    if 'label' in request.data:
        lbl = str(request.data.get('label') or '').strip()
        if not lbl:
            return Response({'detail': 'A section needs a label.'}, status=400)
        row.label = lbl[:40] if row.group in SUB_GROUPS else lbl[:60]
    if 'label_ne' in request.data:
        row.label_ne = str(request.data.get('label_ne') or '')[:60]
    if role == 'owner' and 'group' in request.data and row.group not in SUB_GROUPS and request.data['group'] in ('mode', 'beat'):
        row.group = request.data['group']
    if 'order' in request.data:
        row.order = int(request.data['order'])
    if 'on' in request.data:
        row.on = request.data['on'] if isinstance(request.data['on'], bool) else str(request.data['on']).lower() == 'true'
    if role == 'owner' and 'in_letter' in request.data and row.group not in SUB_GROUPS:
        row.in_letter = bool(request.data['in_letter'])
    for flag in ('ads_on', 'alerts_on', 'auto_translate'):
        if flag in request.data:
            if flag == 'ads_on' and role != 'owner':
                return Response({'detail': 'Ad slot switches are the Super admin\'s call (8.1).'}, status=403)
            setattr(row, flag, bool(request.data[flag]))
    if row.group in SUB_GROUPS:
        row.in_letter = False
        prefix = 'osub' if row.group == 'osub' else 'sub'
        new_key = f'{prefix}:{row.label}'[:60]
        if Section.objects.filter(key=new_key).exclude(pk=row.pk).exists():
            return Response({'detail': 'That key is already on the index.', 'code': 'duplicate_key'}, status=400)
        row.key = new_key
    row.save()
    if row.group in SUB_GROUPS and row.label != old_label:
        Piece.objects.filter(kind=_sub_kind(row.group), section=old_label).update(section=row.label)
    bust_subjects_cache()
    audit(request.user, 'section_change', row.key)
    return Response(section_dict(row))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def readers(request):
    if role_of(request.user) not in ('owner', 'editor', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    """The letter list (6.2): how many, how many confirmed, and what they asked for.
    `recent` is one page of subscribers; totals stay whole-list counts."""
    page, size = page_params(request, default_size=20, max_size=100)
    base = Subscriber.objects.all()
    total = base.count()
    confirmed = base.filter(confirmed=True).count()
    start = (page - 1) * size
    rows = list(base.order_by('-created_at', '-pk')[start:start + size])
    by_subject = cache.get('desk:reader_subjects:v1')
    if by_subject is None:
        by_subject = {}
        stream = Subscriber.objects.values_list('subjects', flat=True).iterator(chunk_size=2000)
        for subjects in stream:
            for mark in (subjects or []):
                by_subject[mark] = by_subject.get(mark, 0) + 1
        cache.set('desk:reader_subjects:v1', by_subject, 60)
    # Language groups and the held letter groups (18.2): a group whose language has
    # no approved translation waits for the desk's final say.
    by_lang = {row['lang']: row['n'] for row in base.values('lang').annotate(n=Count('pk'))}
    held_rows = list(
        LetterRecipient.objects.filter(status='held')
        .values('delivery_id', 'lang').annotate(count=Count('pk'))
        .order_by('-delivery_id')
    )
    titles = dict(LetterDelivery.objects.filter(
        pk__in=[h['delivery_id'] for h in held_rows],
    ).values_list('pk', 'title'))
    held = [
        {'deliveryId': h['delivery_id'], 'title': titles.get(h['delivery_id'], ''),
         'lang': h['lang'], 'count': h['count']}
        for h in held_rows[:20]
    ]
    return Response({
        'total': total,
        'confirmed': confirmed,
        'bySubject': by_subject,
        'byLang': by_lang,
        'held': held,
        'recent': [
            {'id': r.pk, 'email': r.email, 'subjects': r.subjects or [], 'lang': r.lang,
             'confirmed': r.confirmed, 'at': r.created_at.isoformat()}
            for r in rows
        ],
        'deliveries': [
            {'id': d.pk, 'title': d.title, 'subject': d.subject, 'matched': d.matched,
             'sent': d.sent, 'failed': d.failed, 'at': d.created_at.isoformat()}
            for d in LetterDelivery.objects.order_by('-created_at', '-pk')[:10]
        ],
        'log': [
            {'email': r.email, 'event': r.get_event_display(), 'detail': r.detail,
             'at': r.at.isoformat()}
            for r in SubscriberLog.objects.order_by('-at', '-pk')[:15]
        ],
        'page': page,
        'size': size,
        'hasMore': start + size < total,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def held_resolve(request):
    """The desk's final say over a held letter group (18.2): readers whose language
    has no approved translation wait, and an administrator either sends them the
    English original or skips the group. Nothing is translated at send time."""
    if role_of(request.user) not in ('owner', 'editor'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    delivery = LetterDelivery.objects.filter(pk=request.data.get('delivery_id')).first()
    if not delivery:
        return Response({'detail': 'Not found.'}, status=404)
    lang = str(request.data.get('lang') or '').strip().lower()
    action = str(request.data.get('action') or '').strip()
    rows = LetterRecipient.objects.filter(delivery_id=delivery.pk, status='held')
    if lang:
        rows = rows.filter(lang=lang)
    if not rows.exists():
        return Response({'detail': 'Nothing is held for that piece and language.'}, status=404)
    if action == 'send_original':
        rows.update(status='queued', lang='en', error='')
        audit(request.user, 'letter_send_original', f'delivery {delivery.pk} lang {lang or "all"}')
        from apps.common.outbox import provider_configured
        from letter.delivery import _run_work, send_queued_for
        if provider_configured():
            threading.Thread(
                target=_run_work,
                args=(send_queued_for, (delivery.pk,), 'letter-held'),
                daemon=True,
            ).start()
        else:
            send_queued_for(delivery.pk)
    elif action == 'skip':
        rows.update(status='skipped')
        audit(request.user, 'letter_skip_group', f'delivery {delivery.pk} lang {lang or "all"}')
    else:
        return Response({'detail': 'Action must be send_original or skip.'}, status=400)
    return Response({
        'ok': True,
        'heldLeft': LetterRecipient.objects.filter(delivery_id=delivery.pk, status='held').count(),
    })


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def reader_edit(request, reader_id):
    if role_of(request.user) not in ('owner', 'editor', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    row = Subscriber.objects.filter(pk=reader_id).first()
    if not row:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        email = row.email
        row.delete()
        cache.delete('desk:reader_subjects:v1')
        SubscriberLog.objects.create(
            email=email, event='unsubscribe',
            detail=f'removed from the desk by {request.user.get_username()}'[:200],
        )
        audit(request.user, 'reader_remove', email)
        return Response({'ok': True})
    if 'confirmed' in request.data:
        row.confirmed = bool(request.data['confirmed'])
    if 'subjects' in request.data:
        row.subjects = request.data['subjects']
    row.save()
    cache.delete('desk:reader_subjects:v1')
    SubscriberLog.objects.create(
        email=row.email, event='update',
        detail=f'changed at the desk by {request.user.get_username()}'[:200],
    )
    audit(request.user, 'reader_change', row.email)
    return Response({'ok': True})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def inbox(request):
    """Mail from the contact page (13.8). A rightsholder expects a quick answer, so the
    desk sees the open count before it sees anything else."""
    if not staff_only(request.user):
        return Response({'detail': 'Staff only.'}, status=403)
    only_open = request.GET.get('state') == 'open'
    page, size = page_params(request, default_size=20, max_size=100)
    base = ContactMessage.objects.all()
    if request.GET.get('kind') == 'pitch':
        base = base.filter(kind='pitch')
    qs = base.filter(handled=False) if only_open else base
    filtered = qs.count()
    open_count = base.filter(handled=False).count() if not only_open else filtered
    start = (page - 1) * size
    return Response({
        'open': open_count,
        'total': base.count(),
        'filtered': filtered,
        'page': page,
        'size': size,
        'hasMore': start + size < filtered,
        'items': [
            {'id': m.pk, 'name': m.name, 'email': m.email, 'subject': m.subject,
             'message': m.message, 'handled': m.handled,
             'kind': m.kind, 'argument': m.argument, 'evidence': m.evidence, 'bio': m.bio,
             'original_signoff': m.original_signoff, 'writer_final_signoff': m.writer_final_signoff,
             'at': m.created_at.isoformat()}
            for m in qs.order_by('-created_at', '-pk')[start:start + size]
        ],
    })


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def inbox_edit(request, msg_id):
    if not staff_only(request.user):
        return Response({'detail': 'Staff only.'}, status=403)
    msg = ContactMessage.objects.filter(pk=msg_id).first()
    if not msg:
        return Response({'detail': 'Not found.'}, status=404)
    if 'writer_final_signoff' in request.data:
        msg.writer_final_signoff = bool(request.data.get('writer_final_signoff'))
        msg.writer_signoff_at = timezone.now() if msg.writer_final_signoff else None
        msg.save(update_fields=['writer_final_signoff', 'writer_signoff_at'])
        piece_id = request.data.get('piece_id')
        if piece_id:
            piece = Piece.objects.filter(pk=piece_id).first()
            if piece is not None and can_touch(role_of(request.user), piece.kind) and may_publish(role_of(request.user)):
                piece.writer_signoff = msg.writer_final_signoff
                piece.writer_signoff_at = msg.writer_signoff_at
                piece.save(update_fields=['writer_signoff', 'writer_signoff_at'])
                stamp(piece, request.user)
        audit(request.user, 'writer_signoff', f'pitch:{msg.pk}',
              'Final text signed off' if msg.writer_final_signoff else 'Final sign-off withdrawn')
        return Response({'ok': True, 'handled': msg.handled, 'writer_final_signoff': msg.writer_final_signoff})
    msg.handled = bool(request.data.get('handled', not msg.handled))
    msg.handled_at = timezone.now() if msg.handled else None
    msg.save()
    cache.delete('desk:sync_notices')
    audit(request.user, 'message_close' if msg.handled else 'message_open', msg.email)
    return Response({'ok': True, 'handled': msg.handled})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def bell(request):
    """What the top-right bell carries: every wait on the desk, newest first (5)."""
    return Response(bell_tray(request.user))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def bell_read(request):
    """Opening a notice clears it for this seat alone, whether it was opened from the
    bell or on the screen that answers it (5)."""
    mark_notices(request.user, request.data)
    return Response(bell_tray(request.user))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def activity(request):
    """Who did what to the site, newest first (8.10)."""
    if role_of(request.user) not in ('owner', 'editor'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    page, size = page_params(request, default_size=20, max_size=100)
    base = Ledger.objects.all()
    total = base.count()
    start = (page - 1) * size
    rows = base.select_related('actor').order_by('-created_at', '-pk')[start:start + size]
    return Response({
        'items': [
            {'id': r.pk, 'actor': r.actor.get_username() if r.actor else 'the platform itself',
             'action': r.action, 'target': r.target, 'at': r.created_at.isoformat()}
            for r in rows
        ],
        'total': total,
        'page': page,
        'size': size,
        'hasMore': start + size < total,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def analytics(request):
    """The desk's dashboard. Read off the live tables, grouped by the database and
    held for 30 seconds so a busy desk does not re-run a dozen scans on every visit."""
    role = role_of(request.user)
    # A filing seat writes for the desk; it does not read the house's numbers (5).
    if not role or role in ('reporter', 'contributor'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)

    payload = cache.get('desk:analytics:v1')
    if payload is not None:
        return Response(payload)

    today = timezone.localdate()
    since30 = today - timedelta(days=29)
    week_start = today - timedelta(days=6)
    last_start = today - timedelta(days=13)
    pieces = Piece.objects.filter(deleted_at__isnull=True)

    def day_counts(qs, field, start):
        counts = {}
        grouped = (
            qs.filter(**{f'{field}__date__gte': start})
            .annotate(d=TruncDate(field)).values('d').annotate(n=Count('pk'))
        )
        for row in grouped:
            d = row['d']
            if isinstance(d, str):
                d = parse_date(d)
            if d is not None:
                counts[d] = row['n']
        return counts

    pub_days = day_counts(Piece.objects.filter(published=True, deleted_at__isnull=True), 'published_at', since30)
    reader_days = day_counts(Subscriber.objects.all(), 'created_at', since30)
    mail_days = day_counts(ContactMessage.objects.all(), 'created_at', since30)
    # The reads a day drew, off the hit log rather than off the running counter (14).
    hit_days = day_counts(Hit.objects.all(), 'at', since30)
    by_day = [
        {'day': (since30 + timedelta(days=i)).isoformat(),
         'published': pub_days.get(since30 + timedelta(days=i), 0),
         'readers': reader_days.get(since30 + timedelta(days=i), 0),
         'mail': mail_days.get(since30 + timedelta(days=i), 0),
         'reads': hit_days.get(since30 + timedelta(days=i), 0)}
        for i in range(30)
    ]

    def week(start, end):
        in_pub = pieces.filter(published=True, published_at__date__gte=start, published_at__date__lte=end)
        return {
            'published': in_pub.count(),
            'drafts': pieces.filter(created_at__date__gte=start, created_at__date__lte=end).count(),
            'readers': Subscriber.objects.filter(created_at__date__gte=start,
                                                 created_at__date__lte=end).count(),
            'mail': ContactMessage.objects.filter(created_at__date__gte=start,
                                                  created_at__date__lte=end).count(),
            'reads': in_pub.aggregate(s=Sum('views'))['s'] or 0,
        }

    by_kind = list(pieces.values('kind').annotate(n=Count('id'), reads=Sum('views')))
    by_subject = list(pieces.values('subject').annotate(n=Count('id'), reads=Sum('views')).order_by('-n'))
    top = [{'title': p.title, 'kind': p.kind, 'subject': p.subject, 'slug': p.slug, 'views': p.views}
           for p in pieces.filter(views__gt=0).only('title', 'kind', 'subject', 'slug', 'views').order_by('-views')[:10]]
    live = pieces.filter(published=True)

    # Where the reads came from and what they were read on (14), off the hit log.
    hits30 = Hit.objects.filter(at__date__gte=since30)
    by_source = [{'label': r['source'], 'n': r['n']}
                 for r in hits30.values('source').annotate(n=Count('id')).order_by('-n')[:8]]
    by_device = [{'label': r['device'], 'n': r['n']}
                 for r in hits30.values('device').annotate(n=Count('id')).order_by('-n')]
    by_author = [{'label': r['author'] or 'Unfiled', 'n': r['n'], 'reads': r['reads'] or 0}
                 for r in pieces.values('author').annotate(n=Count('id'),
                                                           reads=Sum('views')).order_by('-reads')[:8]]
    # The work an editor still owes (1): filed for review, not yet given a word.
    waiting = pieces.filter(published=False, submitted_at__isnull=False).order_by('-submitted_at')
    reviews = [{'id': p.pk, 'title': p.title, 'author': p.author, 'kind': p.kind,
                'at': p.submitted_at.isoformat()}
               for p in waiting.only('title', 'author', 'kind', 'submitted_at')[:6]]

    piece_totals = pieces.aggregate(
        live=Count('pk', filter=Q(published=True)),
        drafts=Count('pk', filter=Q(published=False, published_at__isnull=True)),
        scheduled=Count('pk', filter=Q(published=False, published_at__isnull=False)),
        reads=Sum('views'),
    )
    sub_totals = Subscriber.objects.aggregate(
        readers=Count('pk'), confirmed=Count('pk', filter=Q(confirmed=True)))
    payload = {
        'totals': {
            'live': piece_totals['live'],
            'drafts': piece_totals['drafts'],
            'scheduled': piece_totals['scheduled'],
            'pending': waiting.count(),
            'reads': piece_totals['reads'] or 0,
            'todayReads': Hit.objects.filter(at__date=today).count(),
            'monthReads': hits30.count(),
            'trash': Piece.objects.filter(deleted_at__isnull=False).count(),
            'readers': sub_totals['readers'],
            'confirmed': sub_totals['confirmed'],
            'mailOpen': ContactMessage.objects.filter(handled=False).count(),
            'breaking': with_tag(live, 'breaking').count(),
            'alerts': QueuedAlert.objects.filter(sent=False).count(),
        },
        'byDay': by_day,
        'week': {'this': week(week_start, today), 'last': week(last_start, week_start - timedelta(days=1))},
        'byKind': by_kind,
        'bySubject': by_subject,
        'bySource': by_source,
        'byDevice': by_device,
        'byAuthor': by_author,
        'reviews': reviews,
        'topPieces': top,
        'recent': [{'actor': r.actor.get_username() if r.actor else 'the platform itself',
                    'action': r.action, 'target': r.target, 'at': r.created_at.isoformat()}
                   for r in Ledger.objects.select_related('actor').order_by('-created_at', '-pk')[:8]],
    }
    cache.set('desk:analytics:v1', payload, 30)
    return Response(payload)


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
    moved = []
    if 'role' in request.data and request.data['role'] in ('owner', 'superadmin', 'opinion', 'news', 'reporter'):
        old_role = seat.role
        seat.role = request.data['role']
        seat.save()
        StaffAccount.objects.filter(user=seat.user).update(role=seat.role)
        moved.append(f'role: {old_role} -> {seat.role}')
    if 'active' in request.data:
        seat.user.is_active = bool(request.data['active'])
        seat.user.save(update_fields=['is_active'])
        StaffAccount.objects.filter(user=seat.user).update(is_enabled=seat.user.is_active)
        moved.append('seat closed' if not seat.user.is_active else 'seat reopened')
    if request.data.get('password'):
        seat.user.set_password(request.data['password'])
        seat.user.save()
        # The new word itself never reaches the log: a ledger that can be read by
        # another seat is not a place to leave a password standing.
        moved.append('password replaced')
    audit(request.user, 'seat_change', seat.user.username, ', '.join(moved))
    return Response(SeatSerializer(seat).data)


# --------------------------------------------------------------- front page

HOME_INTS = {
    'river_page': (1, 40), 'most_read_count': (1, 12), 'in_brief_count': (1, 12),
    'aside_week': (1, 12), 'shelf_count': (1, 12), 'letter_days': (1, 90),
}
HOME_BOOLS = ('ticker_on', 'most_read_on', 'in_brief_on', 'aside_on')
HOME_LEADS = tuple(key for key, _label in HomeSetting.LEAD_CHOICES)


def home_dict(row):
    """Every field on the one settings row, read off the model so the screen cannot drift
    from the table it edits."""
    return {f.name: getattr(row, f.name) for f in row._meta.fields
            if f.name not in ('id', 'updated_at')}


def slot_dict(row):
    return {
        'id': row.pk, 'band': row.band, 'order': row.order, 'note': row.note,
        'piece': {
            'id': row.piece_id, 'title': row.piece.title, 'slug': row.piece.slug,
            'kind': row.piece.kind, 'author': row.piece.author,
            'published': row.piece.published, 'tags': row.piece.tags or [],
        },
    }


def candidate_dict(piece):
    return {
        'id': piece.pk, 'title': piece.title, 'slug': piece.slug, 'kind': piece.kind,
        'author': piece.author, 'tags': piece.tags or [],
        'published_at': piece.published_at, 'rank': piece.rank,
    }


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def homepage(request):
    """What leads the front page, what is pinned where, and how deep each band runs (10.1).

    One row of settings and one list of pins, read and written from the same door the
    river reads, so a switch thrown here is on the page on the next request instead of
    on the next deploy.
    """
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    row = HomeSetting.load()
    if request.method == 'PUT':
        data = request.data or {}
        moved = []
        if 'lead_mode' in data:
            if data['lead_mode'] not in HOME_LEADS:
                return Response({'detail': 'That lead rule is not one the desk offers.'}, status=400)
            if row.lead_mode != data['lead_mode']:
                row.lead_mode = data['lead_mode']
                moved.append('lead rule')
        for name in HOME_BOOLS:
            if name in data and bool(data[name]) != getattr(row, name):
                setattr(row, name, bool(data[name]))
                moved.append(name)
        if 'ticker_text' in data:
            text = str(data['ticker_text'] or '')[:240]
            if text != row.ticker_text:
                row.ticker_text = text
                moved.append('ticker line')
        for name, (low, high) in HOME_INTS.items():
            if name not in data:
                continue
            try:
                value = int(data[name])
            except (TypeError, ValueError):
                return Response({'detail': f'{name} needs a whole number.'}, status=400)
            if not low <= value <= high:
                return Response({'detail': f'{name} runs from {low} to {high}.'}, status=400)
            if value != getattr(row, name):
                setattr(row, name, value)
                moved.append(name)
        row.save()
        bust_home_cache()
        audit(request.user, 'home_settings', 'front page',
              ', '.join(moved) if moved else 'saved with nothing moved')
    pieces = (Piece.objects.filter(published=True, deleted_at__isnull=True)
              .defer('body').order_by('-published_at', '-pk')[:80])
    return Response({
        'settings': home_dict(row),
        'slots': [slot_dict(s) for s in HomeSlot.objects.select_related('piece')],
        'bands': [{'id': key, 'label': label} for key, label in HomeSlot.BANDS],
        'candidates': [candidate_dict(p) for p in pieces],
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def home_slot(request):
    """Pin a piece into a named slot on the front page."""
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    band = (request.data.get('band') or '').strip()
    if band not in dict(HomeSlot.BANDS):
        return Response({'detail': 'That slot is not one the front page has.'}, status=400)
    piece = Piece.objects.filter(pk=request.data.get('piece') or 0).first()
    if piece is None:
        return Response({'detail': 'No piece with that id.'}, status=404)
    if HomeSlot.objects.filter(band=band, piece=piece).exists():
        return Response({'detail': 'That piece is already pinned to that slot.'}, status=400)
    row = HomeSlot.objects.create(
        band=band, piece=piece, order=int(request.data.get('order') or 10),
        note=str(request.data.get('note') or '')[:160],
    )
    bust_home_cache()
    audit(request.user, 'home_pin', f'{band}/{piece.slug}', row.note)
    return Response(slot_dict(row), status=201)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def home_slot_edit(request, slot_id):
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    row = HomeSlot.objects.select_related('piece').filter(pk=slot_id).first()
    if row is None:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        where = f'{row.band}/{row.piece.slug}'
        row.delete()
        bust_home_cache()
        audit(request.user, 'home_unpin', where)
        return Response({'ok': True})
    if 'order' in request.data:
        row.order = int(request.data['order'])
    if 'note' in request.data:
        row.note = str(request.data['note'])[:160]
    row.save()
    bust_home_cache()
    audit(request.user, 'home_pin', f'{row.band}/{row.piece.slug}', f'order={row.order}')
    return Response(slot_dict(row))


# ------------------------------------------------------------------ taxonomy

def tag_counts():
    """How many published pieces wear each mark, in one pass over the river.

    Counted off ``Piece.tags`` rather than a relation table because that list is what
    the reader's topic filter already reads, and a screen whose numbers disagree with the
    filter is worse than a screen with no numbers.
    """
    counts = {}
    stream = Piece.objects.filter(published=True, deleted_at__isnull=True).values_list('tags', flat=True).iterator(chunk_size=2000)
    for marks in stream:
        for mark in (marks or []):
            counts[mark] = counts.get(mark, 0) + 1
    return counts


def tag_dict(row, counts):
    return {
        'id': row.pk, 'name': row.name, 'slug': row.slug, 'on': row.on,
        'merge_into': row.merge_into, 'note': row.note,
        'pieces': counts.get(row.name, 0),
    }


def wear_tags(name, value):
    """Every piece wearing ``name`` now wears ``value``. The list is rewritten row by row
    because sqlite and Postgres store a JSON list differently and neither dialect of
    in-place list edit runs on both."""
    moved = 0
    batch = []
    stream = with_tag(Piece.objects.filter(published=True), name).only('pk', 'tags').iterator(chunk_size=500)
    for piece in stream:
        piece.tags = [value if m == name else m for m in (piece.tags or [])]
        batch.append(piece)
        moved += 1
        if len(batch) >= 500:
            Piece.objects.bulk_update(batch, ['tags'])
            batch = []
    if batch:
        Piece.objects.bulk_update(batch, ['tags'])
    bust_home_cache()
    return moved


def free_slug(model, base, keep=None):
    """An address nobody holds yet: the name, then the name with a number on it."""
    stem = slugify(base) or 'x'
    held = set(model.objects.values_list('slug', flat=True))
    if keep:
        held.discard(keep)
    guess, n = stem, 2
    while guess in held:
        guess = f'{stem}-{n}'
        n += 1
    return guess


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def tags(request):
    """The topic registry: every mark a published piece wears, named and counted (10.2)."""
    if request.method == 'GET':
        counts = tag_counts()
        rows = list(Tag.objects.all())
        named = {row.name for row in rows}
        # A mark a piece wears that nobody registered is listed too, or the screen would
        # quietly hide the exact typos it exists to catch.
        loose = sorted(set(counts) - named)
        return Response({
            'tags': [tag_dict(row, counts) for row in rows],
            'unregistered': [{'name': name, 'slug': '', 'pieces': counts[name], 'on': False,
                              'merge_into': '', 'note': '', 'id': None} for name in loose],
        })
    if role_of(request.user) not in ('owner', 'editor', 'news', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    name = str(request.data.get('name') or '').strip()[:60]
    if not name:
        return Response({'detail': 'A topic needs a name.'}, status=400)
    if Tag.objects.filter(name__iexact=name).exists():
        return Response({'detail': 'That topic is already on the register.'}, status=400)
    row = Tag.objects.create(
        name=name, slug=free_slug(Tag, request.data.get('slug') or name),
        on=bool(request.data.get('on', True)),
        note=str(request.data.get('note') or '')[:200],
    )
    audit(request.user, 'tag_create', row.name)
    return Response(tag_dict(row, tag_counts()), status=201)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def tag_edit(request, tag_id):
    if role_of(request.user) not in ('owner', 'editor', 'news', 'opinion'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    row = Tag.objects.filter(pk=tag_id).first()
    if row is None:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        name = row.name
        row.delete()
        audit(request.user, 'tag_delete', name)
        return Response({'ok': True})
    data = request.data or {}
    moved = []
    if 'name' in data and str(data['name']).strip() and str(data['name']).strip() != row.name:
        fresh = str(data['name']).strip()[:60]
        if Tag.objects.filter(name__iexact=fresh).exclude(pk=row.pk).exists():
            return Response({'detail': 'Another topic already answers to that name.'}, status=400)
        moved.append(f'renamed from {row.name}')
        wear_tags(row.name, fresh)
        row.name = fresh
        row.slug = free_slug(Tag, fresh, keep=row.slug)
    if 'on' in data:
        row.on = bool(data['on'])
        moved.append('put back on the topic pages' if row.on else 'held back')
    if 'note' in data:
        row.note = str(data['note'])[:200]
    if 'merge_into' in data:
        into = str(data['merge_into'] or '').strip()
        if into and into.lower() == row.name.lower():
            return Response({'detail': 'A topic cannot fold into itself.'}, status=400)
        if into and not Tag.objects.filter(name__iexact=into).exists():
            return Response({'detail': 'Fold it into a topic already on the register.'}, status=400)
        if into:
            moved.append(f'folded into {into}')
            wear_tags(row.name, into)
        row.merge_into = into
    row.save()
    audit(request.user, 'tag_change', row.name, ', '.join(moved) if moved else 'saved with nothing moved')
    return Response(tag_dict(row, tag_counts()))


def columnist_dict(row, count=None):
    if count is None:
        count = Piece.objects.filter(author__iexact=row.name, published=True).count()
    return {
        'id': row.pk, 'name': row.name, 'slug': row.slug, 'role': row.role,
        'bio': row.bio, 'bio_ne': row.bio_ne, 'photo': row.photo, 'credit': row.credit,
        'beats': row.beats or [], 'email': row.email, 'on': row.on,
        'pieces': count,
    }


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def columnists(request):
    """The bylines with a page of their own, and how much each has run (10.3)."""
    if request.method == 'GET':
        counts = {
            r['name']: r['n']
            for r in Piece.objects.filter(published=True)
            .values(name=Upper('author')).annotate(n=Count('pk'))
        }
        return Response({'columnists': [
            columnist_dict(row, counts.get(row.name.upper(), 0))
            for row in Columnist.objects.all()
        ]})
    if role_of(request.user) not in ('owner', 'editor'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    name = str(request.data.get('name') or '').strip()[:80]
    if not name:
        return Response({'detail': 'A byline needs a name.'}, status=400)
    if Columnist.objects.filter(name__iexact=name).exists():
        return Response({'detail': 'That byline is already on the list.'}, status=400)
    row = Columnist.objects.create(
        name=name, slug=free_slug(Columnist, request.data.get('slug') or name),
        role=data_role(request.data.get('role')),
        bio=str(request.data.get('bio') or '')[:2000],
        bio_ne=str(request.data.get('bio_ne') or '')[:2000],
        photo=str(request.data.get('photo') or '')[:200],
        credit=str(request.data.get('credit') or '')[:200],
        beats=request.data.get('beats') if isinstance(request.data.get('beats'), list) else [],
        email=str(request.data.get('email') or '')[:120],
        on=bool(request.data.get('on', True)),
    )
    audit(request.user, 'columnist_create', row.name)
    return Response(columnist_dict(row), status=201)


def data_role(value):
    return value if value in dict(Columnist.ROLE_CHOICES) else 'staff'


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def columnist_edit(request, columnist_id):
    if role_of(request.user) not in ('owner', 'editor'):
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    row = Columnist.objects.filter(pk=columnist_id).first()
    if row is None:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        name = row.name
        row.delete()
        audit(request.user, 'columnist_delete', name)
        return Response({'ok': True})
    data = request.data or {}
    if 'name' in data and str(data['name']).strip():
        row.name = str(data['name']).strip()[:80]
    for name in ('bio', 'bio_ne', 'photo', 'credit', 'email'):
        if name in data:
            setattr(row, name, str(data[name])[:2000])
    if 'role' in data:
        row.role = data_role(data['role'])
    if 'beats' in data and isinstance(data['beats'], list):
        row.beats = [str(b)[:60] for b in data['beats'][:12]]
    if 'on' in data:
        row.on = bool(data['on'])
    row.save()
    audit(request.user, 'columnist_change', row.name)
    return Response(columnist_dict(row))


def menu_dict(row):
    return {'id': row.pk, 'label': row.label, 'label_ne': row.label_ne, 'href': row.href,
            'place': row.place, 'order': row.order, 'on': row.on}


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def menu(request):
    """The reader's own navigation, in the order the desk wants it (10.4)."""
    if request.method == 'GET':
        return Response({
            'items': [menu_dict(row) for row in MenuItem.objects.all()],
            'places': [{'id': key, 'label': label} for key, label in MenuItem.PLACES],
            'roles': [{'id': key, 'label': label} for key, label in Columnist.ROLE_CHOICES],
            'sections': [{'key': s.key, 'label': s.label} for s in Section.objects.filter(on=True)],
        })
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    label = str(request.data.get('label') or '').strip()[:60]
    href = str(request.data.get('href') or '').strip()[:160]
    if not label or not href:
        return Response({'detail': 'A menu door needs a label and an address.'}, status=400)
    if href.startswith('/admin') or href.startswith('/desk'):
        return Response({'detail': 'Menu links never point at the desk or admin (8.8).'}, status=400)
    if not href.startswith('/'):
        return Response({'detail': 'The address starts at the slash, like /opinions.'}, status=400)
    row = MenuItem.objects.create(
        label=label, label_ne=str(request.data.get('label_ne') or '')[:60], href=href,
        place=data_place(request.data.get('place')),
        order=int(request.data.get('order') or 10), on=bool(request.data.get('on', True)),
    )
    bust_home_cache()
    audit(request.user, 'menu_create', f'{row.place}/{row.label}')
    return Response(menu_dict(row), status=201)


def data_place(value):
    return value if value in dict(MenuItem.PLACES) else 'main'


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def menu_edit(request, item_id):
    if role_of(request.user) != 'owner':
        return Response({'detail': 'Your role cannot open this desk.'}, status=403)
    row = MenuItem.objects.filter(pk=item_id).first()
    if row is None:
        return Response({'detail': 'Not found.'}, status=404)
    if request.method == 'DELETE':
        where = f'{row.place}/{row.label}'
        row.delete()
        bust_home_cache()
        audit(request.user, 'menu_delete', where)
        return Response({'ok': True})
    data = request.data or {}
    if 'label' in data and str(data['label']).strip():
        row.label = str(data['label']).strip()[:60]
    if 'label_ne' in data:
        row.label_ne = str(data['label_ne'])[:60]
    if 'href' in data:
        href = str(data['href'])[:160]
        if href.startswith('/admin') or href.startswith('/desk'):
            return Response({'detail': 'Menu links never point at the desk or admin (8.8).'}, status=400)
        if href and not href.startswith('/'):
            return Response({'detail': 'The address starts at the slash, like /opinions.'}, status=400)
        row.href = href
    if 'place' in data:
        row.place = data_place(data['place'])
    if 'order' in data:
        row.order = int(data['order'])
    if 'on' in data:
        row.on = bool(data['on'])
    row.save()
    bust_home_cache()
    audit(request.user, 'menu_change', f'{row.place}/{row.label}')
    return Response(menu_dict(row))
