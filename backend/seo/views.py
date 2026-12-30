import json
import os
from datetime import timedelta
from xml.sax.saxutils import escape

from django.http import HttpResponse
from django.db.models.functions import TruncMonth
from django.utils import timezone

from stories.models import Piece


def site_base():
    return os.environ.get('SITE_BASE_URL', 'https://www.news-24.today').rstrip('/')


def piece_path(piece):
    return ('/news/' if piece.kind == Piece.KIND_NEWS else '/article/') + piece.slug


def robots_txt(request):
    base = site_base()
    lines = [
        'User-agent: *',
        'Disallow: /admin',
        'Allow: /',
        f'Sitemap: {base}/sitemap.xml',
        f'Sitemap: {base}/sitemap-news.xml',
    ]
    return HttpResponse('\n'.join(lines) + '\n', content_type='text/plain')


def news_sitemap(request):
    """Rolling two-day Google News sitemap on canonical URLs. Only original
    English pieces go in, never machine or human translations."""
    cutoff = timezone.now() - timedelta(hours=48)
    pieces = (
        Piece.objects.filter(published=True, deleted_at__isnull=True, published_at__gte=cutoff)
        .filter(lang='en')
        .exclude(translation_of__isnull=False)
        .order_by('-published_at')[:1000]
    )
    base = site_base()
    rows = []
    for p in pieces:
        loc = base + piece_path(p)
        stamp = (p.published_at or p.updated_at).strftime('%Y-%m-%dT%H:%M:%S+00:00')
        if p.published_at:
            stamp = p.published_at.strftime('%Y-%m-%dT%H:%M:%S%z')
        rows.append(
            '<url><loc>%s</loc><news:news><news:publication><news:name>News247</news:name>'
            '<news:language>en</news:language></news:publication>'
            '<news:publication_date>%s</news:publication_date><news:title>%s</news:title>'
            '</news:news></url>'
            % (escape(loc), stamp, escape(p.title))
        )
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'
        + ''.join(rows) + '</urlset>'
    )
    return HttpResponse(xml, content_type='application/xml; charset=utf-8')


def sitemap_xml(request):
    """Rolling list (12.4): newest pieces first under a hard cap so the file never
    balloons, plus the background archive month pages for search indexing (11.2)."""
    base = site_base()
    rows = []
    for path, prio in (('/', '1.0'), ('/news', '0.9'), ('/opinions', '0.9'), ('/stories', '0.8'),
                       ('/search', '0.5'), ('/write', '0.4'), ('/advertise', '0.4'),
                       ('/about', '0.5'), ('/contact', '0.5')):
        rows.append(f'<url><loc>{base}{path}</loc><priority>{prio}</priority></url>')
    months = (
        Piece.objects.filter(published=True, deleted_at__isnull=True, published_at__isnull=False)
        .annotate(month=TruncMonth('published_at'))
        .values_list('month', flat=True).distinct().order_by('-month')[:240]
    )
    for m in months:
        rows.append(f'<url><loc>{base}/archive/?m={m.strftime("%Y-%m")}</loc><priority>0.4</priority></url>')
    pieces = (
        Piece.objects.filter(published=True, deleted_at__isnull=True)
        .defer('body')
        .order_by('-published_at')[:5000]
    )
    for p in pieces:
        loc = base + piece_path(p)
        lastmod = p.updated_at.strftime('%Y-%m-%d')
        rows.append(f'<url><loc>{escape(loc)}</loc><lastmod>{lastmod}</lastmod></url>')
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + ''.join(rows) + '</urlset>'
    )
    return HttpResponse(xml, content_type='application/xml; charset=utf-8')


def structured_data(request, slug):
    piece = Piece.objects.filter(slug=slug, published=True, deleted_at__isnull=True).first()
    if not piece:
        return HttpResponse('{}', content_type='application/ld+json')
    data = {
        '@context': 'https://schema.org',
        '@type': 'NewsArticle' if piece.kind == Piece.KIND_NEWS else 'Article',
        'headline': piece.title,
        'description': piece.dek,
        'datePublished': piece.published_at.isoformat() if piece.published_at else '',
        'dateModified': piece.updated_at.isoformat(),
        'author': [{'@type': 'Person', 'name': piece.author}],
        'publisher': {'@type': 'Organization', 'name': 'News247'},
        'mainEntityOfPage': site_base() + piece_path(piece),
        'isAccessibleForFree': True,
    }
    if piece.img:
        data['image'] = [piece.img]
    return HttpResponse(json.dumps(data), content_type='application/ld+json')
