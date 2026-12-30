from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import ContactMessage


@api_view(['POST'])
def contact(request):
    name = (request.data.get('name') or '').strip()
    email = (request.data.get('email') or '').strip()
    subject = (request.data.get('subject') or '').strip()
    message = (request.data.get('message') or '').strip()
    kind = (request.data.get('kind') or '').strip()
    argument = (request.data.get('argument') or '').strip()
    evidence = (request.data.get('evidence') or '').strip()
    bio = (request.data.get('bio') or '').strip()[:400]
    original_signoff = bool(request.data.get('original_signoff'))
    if kind == 'pitch':
        if not name or '@' not in email or not argument or not evidence or not bio:
            return Response({'detail': 'Name, email, argument, evidence and a short bio are required for a pitch (9.7).'}, status=400)
        if not original_signoff:
            return Response({'detail': 'Please confirm the pitch is your own original work before sending (9.7).'}, status=400)
        ContactMessage.objects.create(
            name=name[:120], email=email, subject=(subject or f'Pitch: {argument[:80]}')[:200],
            message=(message or argument)[:5000], kind='pitch', argument=argument, evidence=evidence,
            bio=bio, original_signoff=True,
        )
        return Response({'ok': True, 'response_note': 'The desk reads every pitch and answers within five working days. Nothing publishes before you sign off the final text.'})
    if not name or '@' not in email or not message:
        return Response({'detail': 'Name, email and message are required.'}, status=400)
    ContactMessage.objects.create(name=name, email=email, subject=subject, message=message)
    return Response({'ok': True})
