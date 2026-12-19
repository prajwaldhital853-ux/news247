from django.contrib import admin

from .models import Piece, Section


@admin.register(Piece)
class PieceAdmin(admin.ModelAdmin):
    list_display = ('title', 'kind', 'label', 'subject', 'section', 'rank', 'views',
                    'published', 'published_at')
    list_filter = ('kind', 'label', 'subject', 'published', 'sponsored', 'in_letter')
    search_fields = ('title', 'dek', 'author', 'slug', 'body')
    list_editable = ('rank', 'views', 'published')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(Section)
class SectionAdmin(admin.ModelAdmin):
    list_display = ('label', 'key', 'group', 'order', 'on', 'in_letter')
    list_filter = ('group', 'on', 'in_letter')
    list_editable = ('order', 'on', 'in_letter')
