from django.core.cache import cache
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from stories.models import Piece
from stories.serializers import PieceSerializer

KIND_MAP = {'article': Piece.KIND_ARTICLE, 'news': Piece.KIND_NEWS}


def _int_arg(raw, default, low, high):
    try:
        return min(high, max(low, int(raw)))
    except (TypeError, ValueError):
        return default


@api_view(['GET'])
def search(request):
    """One search box: author, subject and keyword, articles and news in one
    index (11.1). SQL-paged so a big archive never ships every hit at once."""
    q = (request.GET.get('q') or '').strip()
    author = (request.GET.get('author') or '').strip()
    cat = (request.GET.get('cat') or '').strip()
    section = (request.GET.get('section') or '').strip()
    kind = (request.GET.get('kind') or '').strip()
    page = _int_arg(request.GET.get('page'), 1, 1, 1000000)
    size = _int_arg(request.GET.get('size'), 20, 1, 50)

    # The archive shelf (rank >= 90) stays out of the index like it stays out of
    # every reader river.
    qs = Piece.objects.filter(published=True, deleted_at__isnull=True).exclude(rank__gte=90)
    if q:
        tr_ids = Piece.objects.filter(
            Q(auto_texts__title__icontains=q) | Q(auto_texts__dek__icontains=q) | Q(auto_texts__body__icontains=q),
            auto_texts__status__in=('approved', 'published'),
        ).values('pk')
        qs = qs.filter(
            Q(title__icontains=q)
            | Q(dek__icontains=q)
            | Q(author__icontains=q)
            | Q(subject__icontains=q)
            | Q(section__icontains=q)
            | Q(body__icontains=q)
            | Q(pk__in=tr_ids)
        )
    if author:
        qs = qs.filter(author__icontains=author)
    if cat:
        qs = qs.filter(subject=cat)
    if section:
        qs = qs.filter(section__iexact=section)
    if kind in KIND_MAP:
        qs = qs.filter(kind=KIND_MAP[kind])
    qs = qs.defer('body').prefetch_related('auto_texts').order_by('-published_at', '-pk')
    total = qs.count()
    start = (page - 1) * size
    items = list(qs[start:start + size])

    authors = cache.get('search:authors:v1')
    if authors is None:
        authors = list(
            Piece.objects.filter(published=True, deleted_at__isnull=True)
            .exclude(author='').order_by('author')
            .values_list('author', flat=True).distinct()[:200]
        )
        cache.set('search:authors:v1', authors, 60)
    return Response({
        'items': PieceSerializer(items, many=True).data,
        'total': total,
        'page': page,
        'size': size,
        'hasMore': start + size < total,
        'authors': authors,
    })
