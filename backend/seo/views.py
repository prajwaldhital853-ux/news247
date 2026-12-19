from django.http import HttpResponse
from rest_framework.decorators import api_view
from rest_framework.response import Response

import json

from stories.models import Piece


def robots_txt(request):
    """The desk is not indexed and not linked from reader pages (8.9)."""
    lines = ['User-agent: *', 'Disallow: /desk', 'Disallow: /admin/', 'Allow: /']
    return HttpResponse('\n'.join(lines), content_type='text/plain')


@api_view(['GET'])
def news_sitemap(request):
    """One sitemap, rolling to the newest pieces (12.4). Only originals go in
    (12.3); there are no per-language URLs to duplicate (5.2)."""
    pieces = (
        Piece.objects.filter(published=True)
        .exclude(label=Piece.LABEL_GUEST)
        .order_by('-published_at')[:100]
    )
    base = 'https://www.news-24.today'
    rows = []
    for p in pieces:
        loc = f"{base}/{'news' if p.kind == Piece.KIND_NEWS else 'article'}/{p.slug}/"
        stamp = p.updated_at.strftime('%Y-%m-%dT%H:%M:%S%z')
        rows.append(
            '<url><loc>%s</loc><news:news><news:publication><news:name>News247</news:name>'
            '<news:language>%s</news:language></news:publication>'
            '<news:publication_date>%s</news:publication_date><news:title>%s</news:title>'
            '</news:news><lastmod>%s</lastmod></url>'
            % (loc, 'en', stamp, p.title, stamp)
        )
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'
        + ''.join(rows) + '</urlset>'
    )
    return Response(xml, content_type='application/xml')


def structured_data(request, slug):
    """Article structured data for the reading pages (12.2). The reading page
    embeds this block."""
    piece = Piece.objects.filter(slug=slug, published=True).first()
    if not piece:
        return HttpResponse('{}', content_type='application/ld+json')
    data = {
        '@context': 'https://schema.org',
        '@type': 'NewsArticle' if piece.kind == Piece.KIND_NEWS else 'Article',
        'headline': piece.title,
        'description': piece.dek,
        'datePublished': piece.published_at.strftime('%Y-%m-%dT%H:%M:%S%z') if piece.published_at else '',
        'dateModified': piece.updated_at.strftime('%Y-%m-%dT%H:%M:%S%z'),
        'author': [{'@type': 'Person', 'name': piece.author}],
        'publisher': {'@type': 'Organization', 'name': 'News247'},
        'isAccessibleForFree': True,
    }
    return HttpResponse(json.dumps(data), content_type='application/ld+json')
