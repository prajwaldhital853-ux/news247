import csv
from datetime import timedelta
from io import StringIO

from django.db.models import Count, Sum
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated

from apps.adminpanel.journal import record
from stories.models import Piece
from stories.serializers import piece_status
from .models import Hit

# A filing seat reads its own pieces, not the house's numbers (5).
FILING = ('reporter', 'contributor')


def seat_role(user):
    seat = getattr(user, 'seat', None)
    return seat.role if seat else ''


def window(request):
    """The report's dates. A month back unless the desk names its own, and never a
    range wide enough to tie up the host."""
    today = timezone.localdate()
    start = parse_date(request.GET.get('from') or '') or (today - timedelta(days=29))
    end = parse_date(request.GET.get('to') or '') or today
    if start > end:
        start, end = end, start
    if (end - start).days > 365:
        start = end - timedelta(days=365)
    return start, end


def csv_response(name, header, rows):
    out = StringIO()
    writer = csv.writer(out)
    writer.writerow(header)
    for row in rows:
        writer.writerow(row)
    res = HttpResponse(out.getvalue(), content_type='text/csv; charset=utf-8')
    res['Content-Disposition'] = f'attachment; filename="news247-{name}.csv"'
    return res


def live_pieces():
    return Piece.objects.filter(deleted_at__isnull=True)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def report(request, kind):
    """The export door (14). Each report is one flat table: what the desk shows on
    screen, in a file a client can open."""
    if seat_role(request.user) in FILING or not seat_role(request.user):
        return HttpResponse('This seat does not read the reports.', status=403)
    start, end = window(request)
    # A file that left the building is the thing somebody is asked about in March
    # about January, so the export door writes to the same ledger as every other act.
    record(request.user, 'export_csv', f'{kind}.csv', f'{start} to {end}')
    hits = Hit.objects.filter(at__date__gte=start, at__date__lte=end)

    if kind == 'pieces':
        return csv_response(
            'pieces',
            ['slug', 'title', 'line', 'label', 'beat', 'author', 'standing', 'published at', 'reads', 'minutes'],
            [[p.slug, p.title, p.kind, p.label, p.section or p.subject, p.author, piece_status(p),
              p.published_at.isoformat() if p.published_at else '', p.views, p.mins]
             for p in live_pieces().order_by('-views')],
        )

    if kind == 'traffic':
        days = {}
        for d in hits.values_list('at__date', flat=True):
            days[d] = days.get(d, 0) + 1
        return csv_response(
            'traffic',
            ['day', 'reads', 'pieces read'],
            [[day.isoformat(),
              days.get(day, 0),
              hits.filter(at__date=day).values('piece').distinct().count()]
             for day in (start + timedelta(days=i) for i in range((end - start).days + 1))],
        )

    if kind == 'sources':
        return csv_response(
            'sources',
            ['source', 'reads'],
            [[r['source'], r['n']] for r in hits.values('source').annotate(n=Count('id')).order_by('-n')],
        )

    if kind == 'devices':
        return csv_response(
            'devices',
            ['device', 'reads'],
            [[r['device'], r['n']] for r in hits.values('device').annotate(n=Count('id')).order_by('-n')],
        )

    if kind == 'authors':
        rows = []
        for r in live_pieces().values('author').annotate(n=Count('id'), reads=Sum('views')).order_by('-reads'):
            reads = r['reads'] or 0
            rows.append([r['author'] or 'Unfiled', r['n'], reads, round(reads / r['n'], 1)])
        return csv_response('authors', ['author', 'pieces', 'reads', 'reads per piece'], rows)

    if kind == 'beats':
        beats = {}
        for p in live_pieces().values('subject', 'section', 'views'):
            row = beats.setdefault(p['section'] or p['subject'], [0, 0])
            row[0] += 1
            row[1] += p['views'] or 0
        return csv_response(
            'beats',
            ['beat', 'pieces', 'reads'],
            [[k, v[0], v[1]] for k, v in sorted(beats.items(), key=lambda kv: -kv[1][1])],
        )

    return HttpResponse('No such report.', status=404)
