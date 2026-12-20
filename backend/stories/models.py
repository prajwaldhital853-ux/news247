from django.db import connection, models


class Piece(models.Model):
    """Everything the reader sees in the river. An article carries opinion; a news
    item is desk reporting with no opinion in the text (requirement 2.1)."""

    KIND_ARTICLE = 'article'
    KIND_NEWS = 'news'
    KIND_CHOICES = [(KIND_ARTICLE, 'Article'), (KIND_NEWS, 'News item')]

    LABEL_EDITORIAL = 'Editorial'
    LABEL_OPINION = 'Opinion'
    LABEL_COMMENTARY = 'Commentary'
    LABEL_GUEST = 'Guest contribution'
    LABEL_NEWS = 'News'
    LABEL_CHOICES = [
        (LABEL_EDITORIAL, LABEL_EDITORIAL),
        (LABEL_OPINION, LABEL_OPINION),
        (LABEL_COMMENTARY, LABEL_COMMENTARY),
        (LABEL_GUEST, LABEL_GUEST),
        (LABEL_NEWS, LABEL_NEWS),
    ]

    SUBJECT_CHOICES = [
        ('Politics', 'Politics'),
        ('Economics', 'Economics'),
        ('International', 'International affairs'),
        ('Society', 'Society'),
        ('Sports', 'Sports'),
    ]

    kind = models.CharField(max_length=10, choices=KIND_CHOICES)
    slug = models.SlugField(max_length=160, unique=True)
    label = models.CharField(max_length=20, choices=LABEL_CHOICES)
    subject = models.CharField(max_length=20, choices=SUBJECT_CHOICES)
    # News sub-section opened from the desk by name (3.4, 9.5); blank for the main line.
    section = models.CharField(max_length=40, blank=True, default='')
    tags = models.JSONField(default=list, blank=True)
    sponsored = models.BooleanField(default=False)
    title = models.CharField(max_length=250)
    dek = models.CharField(max_length=400, blank=True)
    # The short headline that prints on cards; blank falls back to the full title.
    title_card = models.CharField(max_length=120, blank=True, default='')
    title_ne = models.CharField(max_length=250, blank=True)
    dek_ne = models.CharField(max_length=400, blank=True)
    # Eyebrow above the headline: Exclusive, Analysis, Developing, Fact Check (1.1).
    kicker = models.CharField(max_length=32, blank=True, default='')
    author = models.CharField(max_length=80)
    # Dateline location — Kathmandu, Pokhara — printed at the head of the lead (1.1).
    place = models.CharField(max_length=40, blank=True, default='')
    # The edition the text was filed in ('en', 'ne', …).
    lang = models.CharField(max_length=2, blank=True, default='en')
    # The other half of this piece's language pair (1.1); one hop both ways resolves it.
    translation_of = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL,
                                       related_name='translations')
    mins = models.PositiveSmallIntegerField(default=0)
    # Once the desk takes the clock over, the counted reading time stands aside (1.1).
    mins_locked = models.BooleanField(default=False)
    views = models.PositiveIntegerField(default=0)
    img = models.CharField(max_length=40, blank=True)
    alt = models.CharField(max_length=200, blank=True)
    credit = models.CharField(max_length=200, blank=True)
    body = models.TextField(blank=True)
    # An ad band every N top-level blocks; 0 keeps the text clean (1.2). A sensitive
    # story flips no_ads and no band ever lands in it.
    ads_every = models.PositiveSmallIntegerField(default=0)
    no_ads = models.BooleanField(default=False)
    # Desk ranking: smaller sorts higher. Breaking leads inside a filter (3.7).
    rank = models.PositiveIntegerField(default=100)
    # The two standing flags beyond breaking and the pin: a featured piece is offered
    # as one of the desk's chosen reads, a trending one wears the rising mark (2).
    featured = models.BooleanField(default=False)
    trending = models.BooleanField(default=False)
    published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    # The review workflow's mark: filed for an editor's eye and waiting on it (5).
    submitted_at = models.DateTimeField(null=True, blank=True)
    # A notice with a shelf life steps off the river on this moment on its own (1.1).
    expires_at = models.DateTimeField(null=True, blank=True)
    # Pulled off the floor for good and kept in the drawer: archived (2).
    archived = models.BooleanField(default=False)
    # The trash: a deleted piece keeps its address and its history until it is purged,
    # so a wrong click costs nothing (2).
    deleted_at = models.DateTimeField(null=True, blank=True)
    in_letter = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['rank', '-published_at']

    def __str__(self):
        return f'{self.kind}:{self.slug}'


def with_tag(qs, name):
    """A piece wears a tag when its JSON list holds it. Postgres answers that with a
    containment operator; sqlite has none, so the mark is read off the stored text."""
    if connection.vendor == 'postgresql':
        return qs.filter(tags__contains=[name])
    return qs.filter(tags__icontains=f'"{name}"')


class Section(models.Model):
    """A door in the river's index. The chips, the drawer and the letter subjects all
    read this one table, so a new beat opens from the desk instead of a deploy.

    ``key`` is the filter string the river already understands: a standing mode
    ('all', 'breaking', 'affairs', 'news', 'article'), a beat ('cat:Politics') or a
    news sub-section ('sub:Cricket')."""

    GROUP_CHOICES = [('mode', 'Desk mode'), ('beat', 'Beat'), ('sub', 'Sub-section')]

    key = models.CharField(max_length=60, unique=True)
    label = models.CharField(max_length=60)
    label_ne = models.CharField(max_length=60, blank=True)
    group = models.CharField(max_length=6, choices=GROUP_CHOICES, default='beat')
    order = models.PositiveSmallIntegerField(default=10)
    on = models.BooleanField(default=True)
    # A beat the letter can be narrowed to (6.3); modes are never letter subjects.
    in_letter = models.BooleanField(default=True)

    class Meta:
        ordering = ['order', 'label']

    def __str__(self):
        return f'{self.label} ({self.key})'
