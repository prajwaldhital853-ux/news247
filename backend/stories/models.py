from django.db import models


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
    title_ne = models.CharField(max_length=250, blank=True)
    dek_ne = models.CharField(max_length=400, blank=True)
    author = models.CharField(max_length=80)
    mins = models.PositiveSmallIntegerField(default=0)
    views = models.PositiveIntegerField(default=0)
    img = models.CharField(max_length=40, blank=True)
    alt = models.CharField(max_length=200, blank=True)
    credit = models.CharField(max_length=200, blank=True)
    body = models.TextField(blank=True)
    # Desk ranking: smaller sorts higher. Breaking leads inside a filter (3.7).
    rank = models.PositiveIntegerField(default=100)
    published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    in_letter = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['rank', '-published_at']

    def __str__(self):
        return f'{self.kind}:{self.slug}'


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
