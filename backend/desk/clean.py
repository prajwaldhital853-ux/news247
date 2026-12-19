"""The desk's rich-text body, kept safe on its way into the database (round H).

The composer writes HTML and the reading pages render it back untouched, so whatever
reaches a Piece must be trustworthy by itself. This walks the filed markup and keeps the
tags a story uses — paragraphs, headings, lists, quotes, links, inline marks, images —
and drops everything else: script and style bodies, event handlers, javascript: URLs,
and any style beyond a colour. Unknown tags are unwrapped, so their text survives.
"""
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlsplit

ALLOWED = {
    'p': set(), 'br': set(), 'hr': set(), 'div': set(), 'span': {'style'},
    'h2': set(), 'h3': set(), 'h4': set(),
    'strong': set(), 'b': set(), 'em': set(), 'i': set(), 'u': set(),
    's': set(), 'strike': set(), 'del': set(), 'mark': set(),
    'code': set(), 'pre': set(),
    'ul': set(), 'ol': set(), 'li': set(), 'blockquote': set(),
    'a': {'href'}, 'img': {'src', 'alt'},
}
VOID = ('br', 'hr', 'img')
DROP_BODY = ('script', 'style')
STYLE_PROPS = ('color', 'background-color')


def _safe_style(value):
    keep = []
    for part in (value or '').split(';'):
        name, _, val = part.partition(':')
        name, val = name.strip().lower(), val.strip()
        low = val.lower()
        if name in STYLE_PROPS and val and 'url' not in low and 'expression' not in low and '<' not in val:
            keep.append(f'{name}:{val}')
    return ';'.join(keep)


def _safe_url(value):
    raw = (value or '').strip()
    probe = raw.lower().replace('\t', '').replace('\n', '').replace('\r', '')
    if probe.startswith('//'):
        return ''
    try:
        parts = urlsplit(probe)
    except ValueError:
        return ''
    if parts.scheme in ('http', 'https', 'mailto'):
        return raw if parts.netloc else ''
    if not parts.scheme and not parts.netloc:
        return raw  # same-site paths and bare filenames stay
    return ''


class _Cleaner(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in DROP_BODY:
            self.skip += 1
            return
        if self.skip or tag not in ALLOWED:
            return
        keep = ALLOWED[tag]
        rendered = []
        for name, value in attrs:
            name = (name or '').lower()
            if name not in keep:
                continue
            if name == 'style':
                value = _safe_style(value)
                if not value:
                    continue
            elif name in ('href', 'src'):
                value = _safe_url(value)
                if not value:
                    continue
            rendered.append(f'{name}="{escape(value, quote=True)}"')
        if tag == 'a' and any(r.startswith('href=') for r in rendered):
            rendered.append('rel="noopener"')
        open_tag = f'<{tag} {chr(32).join(rendered)}>' if rendered else f'<{tag}>'
        self.out.append(open_tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID and tag in ALLOWED:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in DROP_BODY:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in ALLOWED or tag in VOID:
            return
        self.out.append(f'</{tag}>')

    def handle_data(self, data):
        if not self.skip:
            self.out.append(escape(data))

    def result(self):
        text = ''.join(self.out)
        return text.replace('\xa0', ' ').strip()


def clean_body(value):
    if not isinstance(value, str) or not value.strip():
        return ''
    cleaner = _Cleaner()
    cleaner.feed(value)
    cleaner.close()
    return cleaner.result()
