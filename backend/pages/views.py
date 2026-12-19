from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import ContactMessage


@api_view(['POST'])
def contact(request):
    name = (request.data.get('name') or '').strip()
    email = (request.data.get('email') or '').strip()
    subject = (request.data.get('subject') or '').strip()
    message = (request.data.get('message') or '').strip()
    if not name or '@' not in email or not message:
        return Response({'detail': 'Name, email and message are required.'}, status=400)
    ContactMessage.objects.create(name=name, email=email, subject=subject, message=message)
    return Response({'ok': True})
