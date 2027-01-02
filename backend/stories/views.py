from datetime import datetime
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.db import connection, transaction
from django.db.models import Case, Count, F, IntegerField, Q, Value, When
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from analytics.models import Hit
from analytics.services import log_hit

from .models import Columnist, HomeSetting, HomeSlot, MenuItem, Piece, Section, Tag, with_tag
from .serializers import PieceDetailSerializer, PieceSerializer

LOCAL_TZ = ZoneInfo('Asia/Kathmandu')

CACHE_HOME = 'stories:home:v1'
CACHE_HOME_LIVE = 'stories:home_live:v1'
CACHE_HOME_SETTING = 'stories:home_setting:v1'
CACHE_SHELVES = 'stories:shelves:v3'
CACHE_SUBJECTS = 'stories:subjects:v2'
CACHE_CLOCK = 'stories:clock_in'

# The index the prototype shipped with. The desk owns this table now, so the rows are
# written into Section on first read and every door after that is a database edit.
DEFAULT_SECTIONS = [
    ('breaking', 'Breaking', 'ब्रेकिङ', 'mode', 2, False, False),
    ('news', 'News', 'समाचार', 'mode', 4, True, False),
    ('article', 'Opinion', 'विचार', 'mode', 5, True, False),
    ('cat:Politics', 'Politics', 'राजनीति', 'beat', 11, False, True),
    ('cat:Economics', 'Economics', 'अर्थतन्त्र', 'beat', 12, False, True),
    ('cat:International', 'International', 'अन्तर्राष्ट्रिय', 'beat', 13, False, True),
    ('cat:Society', 'Society', 'समाज', 'beat', 14, False, True),
    ('cat:Sports', 'Sports', 'खेल', 'beat', 15, False, True),
    ('sub:Sports', 'Sports', 'खेल', 'sub', 20, True, False),
    ('sub:Politics', 'Politics', 'राजनीति', 'sub', 21, True, False),
    ('sub:Business', 'Business', 'व्यापार', 'sub', 22, True, False),
    ('sub:World', 'World', 'विश्व', 'sub', 23, True, False),
    ('sub:Society', 'Society', 'समाज', 'sub', 24, True, False),
]


def ensure_sections():
    Section.objects.bulk_create([
        Section(key=k, label=label, label_ne=ne, group=group, order=order, on=on, in_letter=letter)
        for k, label, ne, group, order, on, letter in DEFAULT_SECTIONS
    ], ignore_conflicts=True)


def bust_home_cache():
    cache.delete_many([CACHE_HOME, CACHE_HOME_LIVE, CACHE_HOME_SETTING, CACHE_SHELVES, CACHE_SUBJECTS])


def bust_subjects_cache():
    cache.delete(CACHE_SUBJECTS)
    from alerts.push import bust_section_flags_cache
    bust_section_flags_cache()


def clock_in(force=False):
    """The publish clock, read off every river call and the clock tick door (9.1):
    a scheduled piece steps onto the floor at its exact Nepal Time moment (even
    after the host slept through it), and a notice past its shelf life steps off
    into the drawer as archived. A pulled piece carries no moment at all, so the
    clock can never put it back. A guest contribution waits until the writer's
    sign-off on the final text is on file (9.7).

    One clock run at a time per database (Postgres advisory lock), with per-piece
    atomic claims so two workers never fire the same piece or its letter twice."""
    if not force and not cache.add(CACHE_CLOCK, 1, 5):
        return []
    now = timezone.now()
    fired_ids = []
    fired_rows = []
    with transaction.atomic():
        if connection.vendor == 'postgresql':
            with connection.cursor() as cur:
                cur.execute('SELECT pg_try_advisory_xact_lock(727401)')
                if not cur.fetchone()[0]:
                    return []
        candidates = list(
            Piece.objects.filter(published=False, published_at__lte=now, deleted_at__isnull=True)
            .filter(Q(label__in=[Piece.LABEL_GUEST], writer_signoff=True) | ~Q(label=Piece.LABEL_GUEST))
            .select_related('scheduled_by').order_by('published_at', 'pk')[:50]
        )
        for piece in candidates:
            claimed = Piece.objects.filter(pk=piece.pk, published=False).update(published=True)
            if claimed:
                piece.published = True
                fired_ids.append(piece.pk)
                fired_rows.append(piece)
        expired = Piece.objects.filter(published=True, expires_at__lte=now).update(
            published=False, published_at=None, archived=True)
    if fired_ids or expired:
        bust_home_cache()
    for piece in fired_rows:
        from apps.adminpanel.journal import record
        record(piece.scheduled_by, 'publish', piece.slug, 'Scheduled publish on Nepal Time clock')
        from publishing.models import Version
        from stories.serializers import PieceDetailSerializer
        snap = PieceDetailSerializer(piece).data
        snap['body'] = piece.body
        Version.objects.create(
            piece=piece,
            actor=piece.scheduled_by.get_username() if piece.scheduled_by else 'npt-clock',
            snapshot=snap,
        )
    if fired_ids:
        from letter.delivery import trigger_letters
        trigger_letters(fired_ids)
        from alerts.push import trigger_piece_push
        trigger_piece_push(fired_ids)
        from editions.service import schedule_auto_translations
        schedule_auto_translations(fired_ids)
        from social.service import schedule_fb
        schedule_fb(fired_ids)
    if cache.add('stories:letter_resume', 1, 30):
        from letter.delivery import schedule_letter_resume
        schedule_letter_resume()
    return fired_ids


@api_view(['GET', 'POST'])
def clock_tick(request):
    """Idempotent clock door for an external ping (Render runs no shell cron):
    publishes only pieces the desk already scheduled at a past NPT moment."""
    import os
    secret = os.environ.get('CLOCK_SECRET', '').strip()
    if secret:
        offered = request.headers.get('X-Clock-Key') or request.query_params.get('key') or ''
        if offered != secret:
            return Response({'detail': 'Clock key required.'}, status=403)
    fired = clock_in(force=True)
    return Response({'ok': True, 'published': fired, 'at': timezone.now().isoformat()})


def ranked(filter_name, pool='all', scope='river'):
    """The one ordering the river reads from (3.7): Feature at the top first, then
    breaking pieces, then desk order (rank, newest first on a tie). Published pieces
    only; rank 90 and above is the archive shelf, left out unless scope=all is asked."""
    qs = Piece.objects.filter(published=True, deleted_at__isnull=True)
    if scope != 'all':
        qs = qs.exclude(rank__gte=90)
    if pool in ('articles', 'opinion'):
        qs = qs.filter(kind=Piece.KIND_ARTICLE)
    elif pool == 'news':
        qs = qs.filter(kind=Piece.KIND_NEWS)
    if filter_name == 'breaking':
        qs = with_tag(qs, 'breaking')
    elif filter_name == 'news':
        qs = qs.filter(kind=Piece.KIND_NEWS)
    elif filter_name in ('opinion', 'article'):
        qs = qs.filter(kind=Piece.KIND_ARTICLE)
    elif filter_name == 'editorial':
        qs = qs.filter(kind=Piece.KIND_ARTICLE, label='Editorial')
    elif filter_name.startswith('osub:'):
        qs = qs.filter(kind=Piece.KIND_ARTICLE, section__iexact=filter_name[5:])
    elif filter_name.startswith('sub:'):
        qs = qs.filter(kind=Piece.KIND_NEWS, section__iexact=filter_name[4:])
    elif filter_name.startswith('cat:'):
        qs = qs.filter(subject=filter_name[4:])
    elif filter_name.startswith('tag:'):
        # A topic page (10.2): the mark is what the register holds, not a section key.
        qs = with_tag(qs, filter_name[4:])
    elif filter_name.startswith('author:'):
        # A byline page (10.3) prints everything that name ever filed, registered or not.
        qs = qs.filter(author__iexact=filter_name[len('author:'):])
    breaking_ids = with_tag(Piece.objects.all().values('pk'), 'breaking')
    return qs.annotate(
        _brk=Case(When(pk__in=breaking_ids, then=Value(1)), default=Value(0), output_field=IntegerField()),
    ).order_by('-featured', '-_brk', 'rank', '-published_at', '-pk')


def _int_arg(raw, default, low, high):
    try:
        return min(high, max(low, int(raw)))
    except (TypeError, ValueError):
        return default


def _month_bounds(raw):
    text = str(raw or '').strip()
    if len(text) != 7 or text[4] != '-':
        return None
    try:
        year, month = int(text[:4]), int(text[5:])
        start = datetime(year, month, 1, tzinfo=LOCAL_TZ)
        end = datetime(year + 1, 1, 1, tzinfo=LOCAL_TZ) if month == 12 else datetime(year, month + 1, 1, tzinfo=LOCAL_TZ)
        return start, end
    except ValueError:
        return None


@api_view(['GET'])
def piece_list(request):
    """One page of the river. `items` is the exact page slice (lead included) so a
    numbered pager never skips or repeats a piece across pages; `lead` names the
    story that opens page 1 for screens that paint a hero above the grid."""
    clock_in()
    filter_name = request.GET.get('filter', 'all')
    pool = request.GET.get('pool', 'all')
    scope = request.GET.get('scope', 'river')
    row = HomeSetting.load()
    page = _int_arg(request.GET.get('page'), 1, 1, 1000000)
    size = _int_arg(request.GET.get('size'), row.river_page or 8, 1, 48)
    base = ranked(filter_name, pool, scope).defer('body').prefetch_related('auto_texts')
    bounds = _month_bounds(request.GET.get('month'))
    if bounds is not None:
        # An archive month reads strictly newest first (3.7 governs Opinion leads, not month pages).
        base = base.filter(published_at__gte=bounds[0], published_at__lt=bounds[1]).order_by('-published_at', '-pk')
    total = base.count()
    start = (page - 1) * size
    items = list(base[start:start + size])
    lead = None
    if page == 1 and total:
        if filter_name == 'all':
            lead = front_lead(base)
        else:
            lead = base.first()
    return Response({
        'lead': PieceSerializer(lead).data if lead else None,
        'items': PieceSerializer(items, many=True).data,
        'page': page,
        'size': size,
        'hasMore': start + size < total,
        'total': total,
    })


def front_lead(qs):
    """Which story opens the front page, by the rule the desk set (10.1).

    A pin wins over the rule: the desk put that piece there on purpose. A pinned piece
    that has since been pulled or moved to the shelf is skipped rather than printed.
    """
    standing = qs.filter(published=True, deleted_at__isnull=True)
    for slot in HomeSlot.objects.filter(band='lead').select_related('piece').order_by('order', 'pk')[:10]:
        if slot.piece.published and not slot.piece.deleted_at:
            return slot.piece
    row = HomeSetting.load()
    if row.lead_mode == HomeSetting.LEAD_BREAKING:
        found = with_tag(standing, 'breaking').first()
        if found is not None:
            return found
    if row.lead_mode == HomeSetting.LEAD_PINNED:
        for slot in HomeSlot.objects.select_related('piece').order_by('order', 'pk')[:20]:
            if slot.piece.published and not slot.piece.deleted_at:
                return slot.piece
    return standing.first()


def _home_payload():
    row = HomeSetting.load()
    slots = {}
    for slot in HomeSlot.objects.select_related('piece').prefetch_related('piece__auto_texts').defer('piece__body').all():
        if slot.piece.published and not slot.piece.deleted_at:
            slots.setdefault(slot.band, []).append(PieceSerializer(slot.piece).data)
    topics = {t.name: t for t in Tag.objects.all()}
    return {
        'ticker': {'on': row.ticker_on, 'text': row.ticker_text},
        'bands': {'most_read': row.most_read_on, 'in_brief': row.in_brief_on, 'aside': row.aside_on},
        'counts': {'most_read': row.most_read_count, 'in_brief': row.in_brief_count,
                   'river_page': row.river_page, 'aside_week': row.aside_week, 'shelf': row.shelf_count,
                   'letter_days': row.letter_days},
        'lead_mode': row.lead_mode,
        'slots': slots,
        'menu': [{'label': m.label, 'label_ne': m.label_ne, 'href': m.href, 'place': m.place,
                  'order': m.order} for m in MenuItem.objects.filter(on=True)],
        'columnists': [{'name': c.name, 'slug': c.slug, 'role': c.role, 'bio': c.bio,
                        'photo': c.photo, 'credit': c.credit, 'beats': c.beats or []}
                       for c in Columnist.objects.filter(on=True)],
        'topics': [{'name': t.name, 'slug': t.slug} for t in topics.values() if t.on],
    }


@api_view(['GET'])
def home(request):
    """The front page's own arrangement, in one read (10.1, 10.3, 10.4)."""
    clock_in()
    payload = cache.get(CACHE_HOME)
    if payload is None:
        payload = _home_payload()
        cache.set(CACHE_HOME, payload, 15)
    return Response(payload)


def _pins_for(band):
    out = []
    for slot in HomeSlot.objects.filter(band=band).select_related('piece').defer('piece__body').order_by('order', 'pk')[:12]:
        if slot.piece.published and not slot.piece.deleted_at:
            out.append(slot.piece)
    return out


def _dedupe_cap(rows, count):
    seen = set()
    out = []
    for p in rows:
        if p.pk in seen:
            continue
        seen.add(p.pk)
        out.append(p)
        if len(out) >= count:
            break
    return out


def _live_bands_payload():
    """Most read today and In brief off the live tables, not a 3-page scrape.

    Most read ranks today's pieces by reads logged since local midnight (lifetime
    views break a tie), filling any spare seat on a quiet day from the all-time
    leaders. In brief lists today's news and signed opinion, newest first, filled
    from the latest earlier ones when the day is young. Desk pins still lead their
    own band."""
    clock_in()
    row = HomeSetting.load()
    need_most = max(1, min(12, row.most_read_count or 5))
    need_brief = max(1, min(12, row.in_brief_count or 5))
    day_start = timezone.localtime(timezone.now()).replace(hour=0, minute=0, second=0, microsecond=0)

    river_pool = Piece.objects.filter(
        published=True, deleted_at__isnull=True).exclude(rank__gte=90).prefetch_related('auto_texts')
    tallies = list(
        Hit.objects.filter(at__gte=day_start, piece__in=river_pool)
        .values('piece_id').annotate(n=Count('pk')).order_by('-n')[:60]
    )
    today_reads = {t['piece_id']: t['n'] for t in tallies}
    by_id = {
        p.pk: p for p in river_pool.filter(pk__in=list(today_reads)).defer('body')
    }
    ranked_today = sorted(
        by_id.values(), key=lambda p: (today_reads.get(p.pk, 0), p.views), reverse=True)
    if len(ranked_today) < need_most:
        have = {p.pk for p in ranked_today}
        fillers = list(
            river_pool.exclude(pk__in=have).defer('body').order_by('-views', '-published_at', '-pk')[:need_most])
        ranked_today.extend(fillers)
    most_read = _dedupe_cap(_pins_for('most_read') + ranked_today, need_most)

    brief_pool = river_pool.filter(
        Q(kind=Piece.KIND_NEWS) | Q(kind=Piece.KIND_ARTICLE, label='Opinion')).defer('body')
    brief_today = list(
        brief_pool.filter(published_at__gte=day_start).order_by('-published_at', '-pk')[:need_brief])
    if len(brief_today) < need_brief:
        have = {p.pk for p in brief_today}
        brief_today.extend(list(
            brief_pool.exclude(pk__in=have).order_by('-published_at', '-pk')[:need_brief - len(brief_today)]))
    in_brief = _dedupe_cap(_pins_for('in_brief') + brief_today, need_brief)

    return {
        'mostRead': PieceSerializer(most_read, many=True).data,
        'inBrief': PieceSerializer(in_brief, many=True).data,
        'counts': {'most_read': need_most, 'in_brief': need_brief},
        'at': timezone.now().isoformat(),
    }


@api_view(['GET'])
def home_live(request):
    """Lightweight poll for the two home bands that move with reads and filings."""
    clock_in()
    payload = cache.get(CACHE_HOME_LIVE)
    if payload is None:
        payload = _live_bands_payload()
        cache.set(CACHE_HOME_LIVE, payload, 8)
    return Response(payload)


@api_view(['GET'])
def piece_detail(request, slug):
    clock_in()
    piece = (
        Piece.objects.filter(slug=slug, published=True, deleted_at__isnull=True)
        .select_related('translation_of').prefetch_related('translations').first()
    )
    if piece is None:
        return Response({'detail': 'Not found.'}, status=404)
    # The counter is the only reason "most read" exists, so it moves on the read
    # rather than on a job nobody runs.
    Piece.objects.filter(pk=piece.pk).update(views=F('views') + 1)
    piece.views += 1
    # The counter says how many; a report needs from where and on what (14), so the
    # read leaves a row beside it.
    log_hit(piece, request)
    return Response(PieceDetailSerializer(piece).data)


@api_view(['GET'])
def shelves(request):
    """The side column: opinion this week, the archive shelf (3.11). How deep each runs is
    the desk's call on the Front page screen, not a number written into this file."""
    clock_in()
    payload = cache.get(CACHE_SHELVES)
    if payload is not None:
        return Response(payload)
    row = HomeSetting.load()
    opinion = list(ranked('article').defer('body').prefetch_related('auto_texts')[:row.aside_week])
    most_read = list(
        Piece.objects.filter(published=True, deleted_at__isnull=True, kind=Piece.KIND_ARTICLE)
        .defer('body').prefetch_related('auto_texts').order_by('-views', '-published_at', '-pk')[:10]
    )
    most_read_news = list(
        Piece.objects.filter(published=True, deleted_at__isnull=True, kind=Piece.KIND_NEWS)
        .defer('body').prefetch_related('auto_texts').order_by('-views', '-published_at', '-pk')[:10]
    )
    need_shelf = max(1, row.shelf_count or 5)
    shelf = list(
        Piece.objects.filter(published=True, deleted_at__isnull=True, kind=Piece.KIND_ARTICLE, rank__gte=90)
        .defer('body').order_by('-published_at', '-pk')[:need_shelf]
    )
    if len(shelf) < need_shelf:
        used = {p.pk for p in shelf} | {p.pk for p in opinion}
        older = list(
            Piece.objects.filter(published=True, deleted_at__isnull=True, kind=Piece.KIND_ARTICLE)
            .exclude(pk__in=used).exclude(rank__gte=90).defer('body')
            .order_by('published_at', 'pk')[:need_shelf - len(shelf)]
        )
        shelf = _dedupe_cap(shelf + older, need_shelf)
    payload = {
        'opinionWeek': PieceSerializer(opinion, many=True).data,
        'mostRead': PieceSerializer(most_read, many=True).data,
        'mostReadNews': PieceSerializer(most_read_news, many=True).data,
        'archiveShelf': PieceSerializer(shelf, many=True).data,
    }
    cache.set(CACHE_SHELVES, payload, 20)
    return Response(payload)


@api_view(['GET'])
def subjects(request):
    """Letter subjects are the granular marks (6.3); live news sub-sections (3.4)."""
    clock_in()
    payload = cache.get(CACHE_SUBJECTS)
    if payload is not None:
        return Response(payload)
    ensure_sections()
    filed = list(
        Piece.objects.filter(published=True, deleted_at__isnull=True, kind=Piece.KIND_NEWS)
        .exclude(section='')
        .order_by('section')
        .values_list('section', flat=True).distinct()
    )
    filed_op = list(
        Piece.objects.filter(published=True, deleted_at__isnull=True, kind=Piece.KIND_ARTICLE)
        .exclude(section='')
        .order_by('section')
        .values_list('section', flat=True).distinct()
    )
    rows = list(Section.objects.all())
    # 3.4 and 3.2: a sub-section reaches the rail once it carries a published piece
    # and the desk has not switched it off.
    off_subs = {s.label.lower() for s in rows if s.group == 'sub' and not s.on}
    live_subs = {s.lower(): s for s in filed if s and s.lower() not in off_subs}
    sub_order = [s.label.lower() for s in rows if s.group == 'sub' and s.on]
    subs = []
    for name in ['sports'] + [k for k in sub_order if k != 'sports'] + sorted(k for k in live_subs if k != 'sports' and k not in sub_order):
        if name in live_subs and live_subs[name] not in subs:
            subs.append(live_subs[name])
    off_osubs = {s.label.lower() for s in rows if s.group == 'osub' and not s.on}
    live_osubs = {s.lower(): s for s in filed_op if s and s.lower() not in off_osubs}
    osub_order = [s.label.lower() for s in rows if s.group == 'osub' and s.on]
    osubs = []
    for name in osub_order + sorted(k for k in live_osubs if k not in osub_order):
        if name in live_osubs and live_osubs[name] not in osubs:
            osubs.append(live_osubs[name])
    payload = {
        'letterSubjects': [s.label for s in rows if s.in_letter and s.group == 'beat'],
        'newsSubs': subs,
        'opinionSubs': osubs,
        'doors': [
            {'key': s.key, 'label': s.label, 'labelNe': s.label_ne, 'group': s.group}
            for s in rows if s.on
        ],
    }
    cache.set(CACHE_SUBJECTS, payload, 60)
    return Response(payload)


@api_view(['GET'])
def archive(request):
    """Year and month counts, grouped by the database instead of a row-by-row loop."""
    clock_in()
    months = (
        Piece.objects.filter(published=True, deleted_at__isnull=True, published_at__isnull=False)
        .annotate(m=TruncMonth('published_at', tzinfo=LOCAL_TZ)).values('m')
        .annotate(n=Count('pk')).order_by('-m')
    )
    years = {}
    for row in months:
        raw = row['m']
        if raw is None:
            continue
        if isinstance(raw, str):
            year, month = int(raw[:4]), int(raw[5:7])
        else:
            year, month = raw.year, raw.month
        years.setdefault(str(year), []).append({'month': month, 'count': row['n']})
    ordered = {k: years[k] for k in sorted(years, key=lambda y: int(y), reverse=True)}
    return Response({'years': ordered})
