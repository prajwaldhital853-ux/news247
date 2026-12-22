from django.core.cache import cache
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Subscriber


@api_view(['POST'])
def subscribe(request):
    """Subject ticks before the address is accepted (6.4). The tick is matched
    against the granular subject mark on the piece (6.3), never the reader door."""
    email = (request.data.get('email') or '').strip().lower()
    picked = request.data.get('subjects') or []
    if not email or '@' not in email:
        return Response({'detail': 'A valid email address is required.'}, status=400)
    if not picked:
        return Response({'detail': 'Choose at least one subject.'}, status=400)
    sub, _ = Subscriber.objects.update_or_create(
        email=email,
        defaults={'subjects': list(picked)},
    )
    cache.delete('desk:reader_subjects:v1')
    return Response({'ok': True, 'email': sub.email, 'subjects': sub.subjects})
