"""Publish-time hook for automatic social posts (18.3). Runs in a daemon thread so
a slow or broken Facebook call can never hold the publish response or block the
website from going live; each piece keeps one exactly-once row per channel."""
import threading

from django.db import close_old_connections

from stories.models import Piece

from .facebook import post_piece


def run_fb_posts(piece_ids):
    close_old_connections()
    try:
        for piece in Piece.objects.filter(
            pk__in=list(piece_ids), published=True, deleted_at__isnull=True, fb_on=True,
        ):
            row = piece.social_posts.filter(channel='facebook').first()
            if row is not None and row.status == 'sent':
                continue
            try:
                post_piece(piece)
            except Exception:
                pass
            close_old_connections()
    finally:
        close_old_connections()


def schedule_fb(piece_ids):
    ids = [pk for pk in (piece_ids or []) if pk]
    if not ids:
        return
    thread = threading.Thread(target=run_fb_posts, args=(ids,), daemon=True)
    thread.start()
