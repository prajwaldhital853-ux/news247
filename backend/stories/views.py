from django.db.models import F, Q
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from analytics.services import log_hit

from .models import Columnist, HomeSetting, HomeSlot, MenuItem, Piece, Section, Tag, with_tag
from .serializers import PieceDetailSerializer, PieceSerializer

AFFAIRS_SUBJECTS = ['Politics', 'Economics', 'International', 'Society']

# The index the prototype shipped with. The desk owns this table now, so the rows are
# written into Section on first read and every door after that is a database edit.
DEFAULT_SECTIONS = [
    ('all', 'All', 'सबै', 'mode', 1, True, False),
    ('breaking', 'Breaking', 'ब्रेकिङ', 'mode', 2, True, False),
    ('affairs', 'Current affairs', 'समसामयिक', 'mode', 3, True, False),
    ('news', 'News', 'समाचार', 'mode', 4, True, False),
    ('article', 'Opinion', 'विचार', 'mode', 5, True, False),
    ('cat:Politics', 'Politics', 'राजनीति', 'beat', 11, False, True),
    ('cat:Economics', 'Economics', 'अर्थतन्त्र', 'beat', 12, False, True),
    ('cat:International', 'International', 'अन्तर्राष्ट्रिय', 'beat', 13, False, True),
    ('cat:Society', 'Society', 'समाज', 'beat', 14, False, True),
    ('cat:Sports', 'Sports', 'खेल', 'beat', 15, False, True),
]


def ensure_sections():
    if Section.objects.exists():
        return
    Section.objects.bulk_create([
        Section(key=k, label=label, label_ne=ne, group=group, order=order, on=on, in_letter=letter)
        for k, label, ne, group, order, on, letter in DEFAULT_SECTIONS
    ])


def clock_in():
    """The publish clock, read off every river call: a scheduled piece steps onto the
    floor the moment its time comes (even after the host slept through it), and a
    notice past its shelf life steps off into the drawer as archived. A pulled piece
    carries no moment at all, so the clock can never put it back (1.1)."""
    now = timezone.now()
    Piece.objects.filter(published=False, published_at__lte=now, deleted_at__isnull=True).update(published=True)
    Piece.objects.filter(published=True, expires_at__lte=now).update(
        published=False, published_at=None, archived=True)


def ranked(filter_name, pool='all', scope='river'):
    """The one ranking the rail reads from: the desk's featured pick leads inside a
    filter (the opinion editor's discretion), breaking stands next, then the desk's
    rank order. Published pieces only. Rank 90 and above is the archive shelf (3.11) —
    the prototype's river pools are ARTICLES.concat(NEWS), never ARCHIVE, so shelf
    pieces stay out of every reader river; the archive page asks with scope=all when it
    wants the whole floor."""
    qs = Piece.objects.filter(published=True, deleted_at__isnull=True)
    if scope != 'all':
        qs = qs.exclude(rank__gte=90)
    if pool == 'articles':
        qs = qs.filter(kind=Piece.KIND_ARTICLE)
    elif pool == 'news':
        qs = qs.filter(kind=Piece.KIND_NEWS)
    elif pool == 'opinion':
        # The Opinion page carries signed opinion and nothing else (2.3): an editorial or
        # a guest column wears its own label and does not pass for one.
        qs = qs.filter(kind=Piece.KIND_ARTICLE, label='Opinion')
    if filter_name == 'breaking':
        qs = with_tag(qs, 'breaking')
    elif filter_name == 'affairs':
        qs = qs.filter(subject__in=AFFAIRS_SUBJECTS)
    elif filter_name == 'news':
        qs = qs.filter(kind=Piece.KIND_NEWS)
    elif filter_name == 'article':
        qs = qs.filter(kind=Piece.KIND_ARTICLE)
    elif filter_name.startswith('sub:'):
        qs = qs.filter(kind=Piece.KIND_NEWS, section=filter_name[4:])
    elif filter_name.startswith('cat:'):
        qs = qs.filter(subject=filter_name[4:])
    elif filter_name.startswith('tag:'):
        # A topic page (10.2): the mark is what the register holds, not a section key.
        qs = with_tag(qs, filter_name[4:])
    elif filter_name.startswith('author:'):
        # A byline page (10.3) prints everything that name ever filed, registered or not.
        qs = qs.filter(author__iexact=filter_name[len('author:'):])
    return list(qs.order_by('-featured', 'rank', '-published_at'))


@api_view(['GET'])
def piece_list(request):
    clock_in()
    filter_name = request.GET.get('filter', 'all')
    pool = request.GET.get('pool', 'all')
    scope = request.GET.get('scope', 'river')
    page = max(1, int(request.GET.get('page', '1')))
    size = HomeSetting.load().river_page
    pieces = ranked(filter_name, pool, scope)
    # The prototype's paintLead picks the filter's first breaking piece before falling
    # back to list[0]. The desk's featured pick stands above that: an opinion editor who
    # features an article means it, not a tag. On the front page the desk's own rule from
    # the Front page screen stands above both.
    lead = None
    if pieces:
        if filter_name == 'all':
            lead = front_lead(pieces)
        else:
            featured = [p for p in pieces if p.featured]
            breaking = [p for p in pieces if 'breaking' in (p.tags or [])]
            lead = featured[0] if featured else (breaking[0] if breaking else pieces[0])
    rest = [p for p in pieces if p.pk != (lead.pk if lead else 0)]
    start = (page - 1) * size
    items = rest[start:start + size]
    return Response({
        'lead': PieceSerializer(lead).data if lead else None,
        'items': PieceSerializer(items, many=True).data,
        'page': page,
        'hasMore': start + size < len(rest),
        'total': len(rest),
    })


def front_lead(pieces):
    """Which story opens the front page, by the rule the desk set (10.1).

    A pin wins over the rule: the desk put that piece there on purpose, and the ranking
    is what stands when nobody has. A pinned piece that has since been pulled or moved to
    the shelf is skipped rather than printed, because a lead the desk took off the floor
    should not come back through the front door.
    """
    standing = [p for p in pieces if p.published and not p.deleted_at]
    for slot in HomeSlot.objects.filter(band='lead').select_related('piece').order_by('order', 'pk'):
        if slot.piece.published and not slot.piece.deleted_at:
            return slot.piece
    row = HomeSetting.load()
    if row.lead_mode == HomeSetting.LEAD_BREAKING:
        for piece in standing:
            if 'breaking' in (piece.tags or []):
                return piece
    if row.lead_mode == HomeSetting.LEAD_PINNED:
        for slot in HomeSlot.objects.select_related('piece').order_by('order', 'pk'):
            if slot.piece.published and not slot.piece.deleted_at:
                return slot.piece
    return standing[0] if standing else None


@api_view(['GET'])
def home(request):
    """The front page's own arrangement, in one read (10.1, 10.3, 10.4).

    The river answers piece by piece; this answers the shape around it: whether the
    ticker line is up, which bands run and how deep, what the desk pinned into each slot,
    what the menu is allowed to say, and which bylines have a page of their own. One call
    because the page needs all of it before it paints, and a band that appears a second
    later is a band the reader watches arrive.
    """
    row = HomeSetting.load()
    slots = {}
    for slot in HomeSlot.objects.select_related('piece').all():
        if slot.piece.published and not slot.piece.deleted_at:
            slots.setdefault(slot.band, []).append(PieceSerializer(slot.piece).data)
    topics = {t.name: t for t in Tag.objects.all()}
    return Response({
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
    })


@api_view(['GET'])
def piece_detail(request, slug):
    clock_in()
    piece = Piece.objects.filter(slug=slug, published=True).first()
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
    row = HomeSetting.load()
    opinion = ranked('article')[:row.aside_week]
    shelf = list(
        Piece.objects.filter(published=True, kind=Piece.KIND_ARTICLE, rank__gte=90)
        .order_by('-published_at')[:row.shelf_count]
    )
    return Response({
        'opinionWeek': PieceSerializer(opinion, many=True).data,
        'archiveShelf': PieceSerializer(shelf, many=True).data,
    })


@api_view(['GET'])
def subjects(request):
    """Letter subjects are the granular marks (6.3); live news sub-sections (3.4)."""
    ensure_sections()
    subs = list(
        Piece.objects.filter(published=True, kind=Piece.KIND_NEWS)
        .exclude(section='')
        .order_by('section')
        .values_list('section', flat=True).distinct()
    )
    rows = list(Section.objects.all())
    return Response({
        'letterSubjects': [s.label for s in rows if s.in_letter],
        'newsSubs': subs,
        'doors': [
            {'key': s.key, 'label': s.label, 'labelNe': s.label_ne, 'group': s.group}
            for s in rows if s.on
        ],
    })


@api_view(['GET'])
def archive(request):
    """Year and month pages kept in the background for Google (11.2)."""
    clock_in()
    months = {}
    for piece in Piece.objects.filter(published=True):
        key = piece.published_at.strftime('%Y-%m')
        months.setdefault(key, {'year': piece.published_at.year, 'month': piece.published_at.month, 'count': 0})
        months[key]['count'] += 1
    years = {}
    for key in sorted(months, reverse=True):
        m = months[key]
        years.setdefault(str(m['year']), []).append({'month': m['month'], 'count': m['count']})
    return Response({'years': years})
