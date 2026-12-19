from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from stories.models import Piece
from stories.serializers import PieceSerializer

KIND_MAP = {'article': Piece.KIND_ARTICLE, 'news': Piece.KIND_NEWS}


@api_view(['GET'])
def search(request):
    """One search box: author, subject and keyword, articles and news in one
    index (11.1)."""
    q = (request.GET.get('q') or '').strip()
    author = (request.GET.get('author') or '').strip()
    cat = (request.GET.get('cat') or '').strip()
    kind = (request.GET.get('kind') or '').strip()

    # The prototype searches ARTICLES.concat(NEWS); the archive shelf (rank >= 90)
    # stays out of the index like it stays out of every reader river.
    qs = Piece.objects.filter(published=True).exclude(rank__gte=90)
    if q:
        qs = qs.filter(
            Q(title__icontains=q)
            | Q(dek__icontains=q)
            | Q(author__icontains=q)
            | Q(subject__icontains=q)
            | Q(body__icontains=q)
        )
    if author:
        qs = qs.filter(author__icontains=author)
    if cat:
        qs = qs.filter(subject=cat)
    if kind in KIND_MAP:
        qs = qs.filter(kind=KIND_MAP[kind])
    return Response({'items': PieceSerializer(list(qs.order_by('rank', '-published_at')), many=True).data})
