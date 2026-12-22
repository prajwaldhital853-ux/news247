from django.core.cache import cache
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import AdSlot


@api_view(['GET'])
def ads(request):
    out = cache.get('ads:public:v1')
    if out is None:
        out = {}
        for slot in AdSlot.objects.exclude(state='closed'):
            out[str(slot.slot)] = {
                'slot': slot.slot,
                'position': slot.position,
                'state': slot.state,
                'brand': slot.brand,
                'head': slot.head,
                'sub': slot.sub,
                'cta': slot.cta,
                'fine': slot.fine,
                'ad_note': slot.ad_note,
                'img': slot.img,
                'url': slot.url,
                'adsense_code': slot.adsense_code,
                'alt_text': slot.alt_text,
            }
        cache.set('ads:public:v1', out, 30)
    return Response({'slots': out})
