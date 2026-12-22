"""Photos on the desk (2.5, 13.3).

The composer used to take a picture name and nothing more, so the file never left the
seat's machine and the preview could only guess at a folder. This is the door the file
actually goes through: one upload, one read, and the address the piece carries is the
address the reader is served.
"""
import io
import secrets

from PIL import Image, ImageChops
from django.conf import settings
from django.http import FileResponse, Http404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

# What the desk may file. The extension is taken from these bytes rather than from the
# file name, because a name is whatever the sender typed and a picture is what it is.
KINDS = (
    (b'\xff\xd8\xff', 'jpg'),
    (b'\x89PNG\r\n\x1a\n', 'png'),
    (b'GIF87a', 'gif'),
    (b'GIF89a', 'gif'),
)

MAX_BYTES = 8 * 1024 * 1024
CONTENT_TYPES = {'jpg': 'image/jpeg', 'png': 'image/png', 'gif': 'image/gif', 'webp': 'image/webp'}


def sniff(head):
    """The one answer to 'what is this file': its own leading bytes, never its name."""
    for mark, ext in KINDS:
        if head.startswith(mark):
            return ext
    if head[:4] == b'RIFF' and head[8:12] == b'WEBP':
        return 'webp'
    return None


def safe_stem(name):
    """The file name a reader never sees, kept short and dull so a URL cannot carry a
    path, a dot-directory or anything else the sender typed."""
    stem = (name or '').rsplit('/', 1)[-1].rsplit('\\', 1)[-1].split('.')[0]
    kept = ''.join(c for c in stem.lower() if c.isalnum() or c in '-_')[:24]
    return kept or 'cover'


def lossless_bytes(raw, ext):
    """Shrink the container, never the picture.

    PNG's optimize pass and lossless WebP only change reversible coding, and every
    candidate is checked pixel for pixel against the decoded original before it is
    accepted. JPEG is never re-saved here: re-encoding an already-lossy JPEG rounds
    its pixels a second time, so JPEG bytes pass through untouched. Animated files
    and anything Pillow cannot read cleanly pass through byte for byte too."""
    if ext not in ('png', 'webp') or len(raw) < 256:
        return raw
    try:
        im = Image.open(io.BytesIO(raw))
        if getattr(im, 'is_animated', False):
            return raw
        im.load()
        icc = im.info.get('icc_profile')
        exif = im.info.get('exif')
        buf = io.BytesIO()
        if ext == 'png':
            kw = {'format': 'PNG', 'optimize': True}
        else:
            kw = {'format': 'WEBP', 'lossless': True, 'quality': 100, 'method': 6, 'exact': True}
        if icc:
            kw['icc_profile'] = icc
        if exif:
            kw['exif'] = exif
        im.save(buf, **kw)
        out = buf.getvalue()
        if not (0 < len(out) < len(raw)):
            return raw
        check = Image.open(io.BytesIO(out))
        check.load()
        if check.size != im.size:
            return raw
        if ImageChops.difference(im.convert('RGBA'), check.convert('RGBA')).getbbox() is not None:
            return raw
        return out
    except Exception:
        return raw


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def upload(request):
    """One picture off the composer, filed under the site's own image folder.

    The piece keeps the returned address rather than the file name, so a preview and
    the page a reader opens read the same thing (2.5).
    """
    blob = request.FILES.get('file')
    if blob is None:
        return Response({'detail': 'No picture came with that request.'}, status=400)
    if blob.size > MAX_BYTES:
        return Response({'detail': 'That picture is over 8 MB. Send a smaller one.'}, status=400)

    head = blob.read(16)
    blob.seek(0)
    ext = sniff(head)
    if ext is None:
        return Response({'detail': 'That file is not a JPEG, PNG, GIF or WebP picture.'}, status=400)

    raw = blob.read()
    data = lossless_bytes(raw, ext)

    name = f'{safe_stem(blob.name)}-{secrets.token_hex(3)}{("." + ext)}'
    folder = settings.MEDIA_ROOT / 'covers'
    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / name, 'wb') as out:
        out.write(data)

    return Response({'url': f'{settings.MEDIA_URL}covers/{name}', 'name': name})


def serve(request, name):
    """A filed picture, served as the kind of picture it is.

    The path is walked against the media root and never leaves it, and the content type
    comes from the stored extension, so nothing a sender typed can turn a read into
    something the browser executes.
    """
    root = settings.MEDIA_ROOT.resolve()
    path = (root / name).resolve()
    if root not in path.parents or not path.is_file():
        raise Http404
    ext = path.suffix.lstrip('.').lower()
    return FileResponse(
        open(path, 'rb'),
        content_type=CONTENT_TYPES.get(ext, 'application/octet-stream'),
        headers={
            'X-Content-Type-Options': 'nosniff',
            'Content-Disposition': f'inline; filename="{path.name}"',
            'Cache-Control': 'public, max-age=31536000, immutable',
        },
    )
