from rest_framework import permissions
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from .models import PushSubscription, default_kinds
from .push import alert_settings, ensure_vapid


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def vapid_key(request):
    pub, _ = ensure_vapid(alert_settings())
    return Response({'publicKey': pub})


@api_view(['POST', 'DELETE'])
@permission_classes([permissions.AllowAny])
def subscribe(request):
    data = request.data if isinstance(request.data, dict) else {}
    endpoint = (data.get('endpoint') or '').strip()
    if not endpoint.startswith('https://'):
        return Response({'detail': 'A push endpoint is required.'}, status=400)
    if request.method == 'DELETE':
        PushSubscription.objects.filter(endpoint=endpoint).update(active=False)
        return Response({'subscribed': False})

    keys = data.get('keys') or {}
    p256dh = (keys.get('p256dh') or '').strip()
    auth = (keys.get('auth') or '').strip()
    if not p256dh or not auth:
        return Response({'detail': 'Push keys are required.'}, status=400)
    raw_kinds = data.get('kinds')
    kinds = [k for k in raw_kinds if k in default_kinds()] if isinstance(raw_kinds, list) else []
    sub, _ = PushSubscription.objects.update_or_create(
        endpoint=endpoint,
        defaults={
            'p256dh': p256dh,
            'auth': auth,
            'kinds': kinds or default_kinds(),
            'active': True,
        },
    )
    return Response({'subscribed': True, 'id': sub.pk})
