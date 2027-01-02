from django.conf import settings
from django.core.cache import cache
from django.db import connection, models
from django.db.models.functions import Upper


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
    LABEL_FEATURED = 'Featured by the Desk'
    LABEL_NEWS = 'News'
    LABEL_CHOICES = [
        (LABEL_EDITORIAL, LABEL_EDITORIAL),
        (LABEL_OPINION, LABEL_OPINION),
        (LABEL_COMMENTARY, LABEL_COMMENTARY),
        (LABEL_GUEST, LABEL_GUEST),
        (LABEL_FEATURED, LABEL_FEATURED),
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
    # Author profile picture filed on the piece itself; blank falls back to the
    # matching columnist profile photo (2.2).
    author_photo = models.CharField(max_length=300, blank=True, default='')
    # Dateline location — Kathmandu, Pokhara — printed at the head of the lead (1.1).
    place = models.CharField(max_length=40, blank=True, default='')
    # The edition the text was filed in ('en', 'ne', …).
    lang = models.CharField(max_length=2, blank=True, default='en')
    # The other half of this piece's language pair (1.1); one hop both ways resolves it.
    translation_of = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL,
                                       related_name='translations')
    # When on, a published translation only reaches readers while it matches the
    # current original text; editors can switch it off per piece.
    translation_sync = models.BooleanField(default=True)
    mins = models.PositiveSmallIntegerField(default=0)
    # Once the desk takes the clock over, the counted reading time stands aside (1.1).
    mins_locked = models.BooleanField(default=False)
    clickable = models.BooleanField(default=True)
    font_family = models.CharField(max_length=12, blank=True, default='', choices=[
        ('', 'Site default'), ('serif', 'Serif'), ('sans', 'Sans-serif'),
    ])
    font_size = models.CharField(max_length=12, blank=True, default='', choices=[
        ('', 'Default size'), ('small', 'Smaller'), ('large', 'Larger'),
    ])
    # Per-piece typography (9.4): headline size, headline weight and body size move
    # independently and never touch the site's own typography.
    headline_size = models.CharField(max_length=12, blank=True, default='', choices=[
        ('', 'Site default'), ('small', 'Smaller'), ('large', 'Larger'),
    ])
    headline_weight = models.CharField(max_length=12, blank=True, default='', choices=[
        ('', 'Site default'), ('400', 'Regular 400'), ('500', 'Medium 500'),
        ('600', 'Semibold 600'), ('700', 'Bold 700'),
    ])
    body_size = models.CharField(max_length=12, blank=True, default='', choices=[
        ('', 'Site default'), ('small', 'Smaller'), ('large', 'Larger'),
    ])
    views = models.PositiveIntegerField(default=0)
    # Either a bare picture name from the site's own image folder, or the address a
    # filed upload returned. Long enough for the second without clipping the first.
    img = models.CharField(max_length=300, blank=True)
    alt = models.CharField(max_length=200, blank=True)
    credit = models.CharField(max_length=200, blank=True)
    body = models.TextField(blank=True)
    # An ad band every N top-level blocks; 0 keeps the text clean (1.2). A sensitive
    # story flips no_ads and no band ever lands in it.
    ads_every = models.PositiveSmallIntegerField(default=3)
    no_ads = models.BooleanField(default=False)
    # What the desk changed after publication; published_at never moves for it (4.6).
    correction = models.TextField(blank=True, default='')
    correction_at = models.DateTimeField(null=True, blank=True)
    # Desk ranking: smaller sorts higher. Breaking leads inside a filter (3.7). A piece
    # the desk never placed files straight into the top band, so a new filing leads every
    # river it belongs to until someone moves it down on purpose.
    rank = models.PositiveIntegerField(default=1)
    # The two standing flags beyond breaking and the pin: a featured piece is offered
    # as one of the desk's chosen reads, a trending one wears the rising mark (2).
    featured = models.BooleanField(default=False)
    trending = models.BooleanField(default=False)
    published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    # The review workflow's mark: filed for an editor's eye and waiting on it (5).
    submitted_at = models.DateTimeField(null=True, blank=True)
    # Who review was handed to: blank or 'line' means the line's editors plus Owner;
    # otherwise a specific staff username.
    review_to = models.CharField(max_length=80, blank=True, default='')
    submitted_by = models.CharField(max_length=150, blank=True, default='')
    # A notice with a shelf life steps off the river on this moment on its own (1.1).
    expires_at = models.DateTimeField(null=True, blank=True)
    # Pulled off the floor for good and kept in the drawer: archived (2).
    archived = models.BooleanField(default=False)
    # The trash: a deleted piece keeps its address and its history until it is purged,
    # so a wrong click costs nothing (2).
    deleted_at = models.DateTimeField(null=True, blank=True)
    in_letter = models.BooleanField(default=True)
    # Per-piece desk feature switches (8.7): push alerts and automatic translation.
    no_push = models.BooleanField(default=False)
    translate_on_publish = models.BooleanField(default=True)
    # Automatic social publishing (18.3): an editor's per-article choice. Website
    # publication never waits on the post going out.
    fb_on = models.BooleanField(default=False)
    fb_caption = models.TextField(blank=True, default='')
    # Guest contribution sign-off on the final text before publication (9.7).
    writer_signoff = models.BooleanField(default=False)
    writer_signoff_at = models.DateTimeField(null=True, blank=True)
    # Who set the clock: a scheduled piece that fires on time logs that seat (8.9).
    scheduled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='scheduled_pieces',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['rank', '-published_at']
        indexes = [
            models.Index(fields=['published', '-published_at'], name='piece_pub_recent_idx'),
            models.Index(fields=['published', 'kind', 'label'], name='piece_pool_kind_idx'),
            models.Index(fields=['kind', 'section'], name='piece_news_section_idx'),
            models.Index(fields=['subject', 'published'], name='piece_subj_pub_idx'),
            models.Index(fields=['rank'], name='piece_rank_idx'),
            models.Index(fields=['published', 'author'], name='piece_pub_author_idx'),
            models.Index(fields=['published', '-updated_at'], name='piece_pub_updated_idx'),
            models.Index(Upper('author'), name='piece_author_upper_idx'),
        ]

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

    GROUP_CHOICES = [
        ('mode', 'Desk mode'), ('beat', 'Beat'),
        ('sub', 'Sub-section'), ('osub', 'Opinion sub-section'),
    ]

    key = models.CharField(max_length=60, unique=True)
    label = models.CharField(max_length=60)
    label_ne = models.CharField(max_length=60, blank=True)
    group = models.CharField(max_length=6, choices=GROUP_CHOICES, default='beat')
    order = models.PositiveSmallIntegerField(default=10)
    on = models.BooleanField(default=True)
    # A beat the letter can be narrowed to (6.3); modes are never letter subjects.
    in_letter = models.BooleanField(default=True)
    # Desk feature switches for a whole section (8.7).
    ads_on = models.BooleanField(default=True)
    alerts_on = models.BooleanField(default=True)
    auto_translate = models.BooleanField(default=True)

    class Meta:
        ordering = ['order', 'label']

    def __str__(self):
        return f'{self.label} ({self.key})'


# --------------------------------------------------------------- front page

class HomeSetting(models.Model):
    """One row: how the front page is arranged today (10.1).

    A table with a single row rather than a pile of environment variables, because a
    setting nobody can see is a setting nobody can answer for when the page looks wrong.
    Every field here has a switch on the desk's Front page screen, and the river reads
    this row on every request.
    """

    LEAD_RANK = 'rank'
    LEAD_PINNED = 'pinned'
    LEAD_BREAKING = 'breaking'
    LEAD_CHOICES = [
        (LEAD_RANK, "The desk's own ranking"),
        (LEAD_PINNED, 'A piece the desk pins'),
        (LEAD_BREAKING, 'The newest breaking piece'),
    ]

    lead_mode = models.CharField(max_length=12, choices=LEAD_CHOICES, default=LEAD_RANK)
    # The running line above the river. Off by default: the desk took it down once already.
    ticker_on = models.BooleanField(default=False)
    ticker_text = models.CharField(max_length=240, blank=True, default='')
    # How many pieces one page of the river carries before the load-more step.
    river_page = models.PositiveSmallIntegerField(default=8)
    most_read_on = models.BooleanField(default=True)
    most_read_count = models.PositiveSmallIntegerField(default=5)
    in_brief_on = models.BooleanField(default=True)
    in_brief_count = models.PositiveSmallIntegerField(default=5)
    # The side column: opinion this week, and how deep the archive shelf reaches.
    aside_on = models.BooleanField(default=True)
    aside_week = models.PositiveSmallIntegerField(default=4)
    shelf_count = models.PositiveSmallIntegerField(default=4)
    # The letter's window in days: how far back a send reaches (6.1).
    letter_days = models.PositiveSmallIntegerField(default=7)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Front page setting'
        verbose_name_plural = 'Front page settings'

    @classmethod
    def load(cls):
        row = cache.get('stories:home_setting:v1')
        if row is not None:
            return row
        row = cls.objects.first()
        if not row:
            row = cls.objects.create()
        cache.set('stories:home_setting:v1', row, 30)
        return row

    def __str__(self):
        return f'front page ({self.lead_mode})'


class HomeSlot(models.Model):
    """A place on the front page the desk fills by hand instead of by rule (10.1).

    ``band`` is the slot's name on the screen, ``order`` is its place inside that band,
    and a pinned piece is pulled out of the river's own ranking so the same story does
    not print twice on one page.
    """

    BANDS = [
        ('lead', 'The lead'),
        ('second', 'Second card'),
        ('third', 'Third card'),
        ('most_read', 'Most read'),
        ('in_brief', 'In brief'),
        ('aside', 'Side column'),
    ]

    band = models.CharField(max_length=20, choices=BANDS)
    piece = models.ForeignKey(Piece, on_delete=models.CASCADE, related_name='home_slots')
    order = models.PositiveSmallIntegerField(default=10)
    # Why the desk put it there. It shows on the screen, so the pin has a reason attached
    # to it a week later when nobody remembers.
    note = models.CharField(max_length=160, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['band', 'order', 'pk']
        constraints = [models.UniqueConstraint(fields=['band', 'piece'], name='one_pin_per_band')]
        indexes = [models.Index(fields=['band', 'order'], name='homeslot_band_order_idx')]

    def __str__(self):
        return f'{self.band}:{self.piece_id}'


# ------------------------------------------------------------------ taxonomy

class Tag(models.Model):
    """The registry behind the marks a piece wears (10.2).

    ``Piece.tags`` stays the list the river already filters on; this table is the
    catalogue that gives a mark a count, a home page and a name that can be corrected.
    Without it a typo in one piece's tag box quietly opens a second topic nobody
    intended, and nothing can merge them back.
    """

    name = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=70, unique=True)
    # A mark can be held back from the reader's topic pages while it is being cleaned up.
    on = models.BooleanField(default=True)
    # Folded into another mark: the old address keeps working and points at the new one.
    merge_into = models.CharField(max_length=60, blank=True, default='')
    note = models.CharField(max_length=200, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class Columnist(models.Model):
    """A byline with a page of its own (10.3).

    ``Piece.author`` is free text and stays that way, because a reporter files under
    whatever name the desk agreed with them. This row is what turns that name into a
    person: a bio, a picture, and a page that lists everything they have run.
    """

    ROLE_CHOICES = [
        ('staff', 'Staff reporter'),
        ('columnist', 'Columnist'),
        ('contributor', 'Guest contributor'),
        ('editor', 'Editor'),
    ]

    name = models.CharField(max_length=80, unique=True)
    slug = models.SlugField(max_length=90, unique=True)
    role = models.CharField(max_length=14, choices=ROLE_CHOICES, default='staff')
    bio = models.TextField(blank=True, default='')
    bio_ne = models.TextField(blank=True, default='')
    # A path under /img/ or a full URL, same shape the piece image field already takes.
    photo = models.CharField(max_length=200, blank=True, default='')
    credit = models.CharField(max_length=200, blank=True, default='')
    beats = models.JSONField(default=list, blank=True)
    # The byline links out to this address from the reader's page.
    email = models.EmailField(blank=True, default='')
    on = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f'{self.name} ({self.role})'


class MenuItem(models.Model):
    """The reader's own navigation, ordered from the desk (10.4).

    The masthead and the footer both used to be written into the page. A row here means
    a section opened on the Sections screen can be put on the menu without a deploy, and
    taken back off when the season for it ends.
    """

    PLACES = [('main', 'Top menu'), ('footer', 'Footer'), ('drawer', 'Sections drawer')]

    label = models.CharField(max_length=60)
    label_ne = models.CharField(max_length=60, blank=True, default='')
    href = models.CharField(max_length=160)
    place = models.CharField(max_length=8, choices=PLACES, default='main')
    order = models.PositiveSmallIntegerField(default=10)
    on = models.BooleanField(default=True)

    class Meta:
        ordering = ['place', 'order', 'label']

    def __str__(self):
        return f'{self.place}:{self.label}'


