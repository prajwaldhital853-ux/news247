from django.urls import path

from rest_framework_simplejwt.views import TokenRefreshView

from . import views

urlpatterns = [
    path('token/', views.DeskTokenView.as_view()),
    path('token/refresh/', TokenRefreshView.as_view()),
    path('me/', views.me),
    path('analytics/', views.analytics),
    path('queue/', views.queue),
    path('library/', views.library),
    path('pieces/', views.piece_create),
    path('pieces/bulk/', views.piece_bulk),
    path('pieces/<int:piece_id>/', views.piece_edit),
    path('pieces/<int:piece_id>/publish/', views.piece_publish),
    path('pieces/<int:piece_id>/submit/', views.piece_submit),
    path('pieces/<int:piece_id>/approve/', views.piece_approve),
    path('pieces/<int:piece_id>/notes/', views.piece_notes),
    path('pieces/<int:piece_id>/notes/<int:note_id>/', views.note_delete),
    path('pieces/<int:piece_id>/lock/', views.piece_lock),
    path('pieces/<int:piece_id>/restore/', views.piece_restore),
    path('pieces/<int:piece_id>/history/', views.piece_history),
    path('pieces/<int:piece_id>/revert/', views.piece_revert),
    path('sections/', views.sections),
    path('sections/<int:section_id>/', views.section_edit),
    path('seats/', views.seats),
    path('seats/<int:seat_id>/', views.seat_edit),
    path('ads/', views.ads_desk),
    path('ads/slots/', views.ads_slots_edit),
    path('ads/slots/<int:slot_no>/', views.ads_slots_edit),
    path('ads/<int:slot_no>/', views.ads_slot),
    path('alerts/', views.alerts_desk),
    path('alerts/queue/', views.alerts_queue),
    path('alerts/queue/<int:alert_id>/', views.alerts_queue),
    path('readers/', views.readers),
    path('readers/<int:reader_id>/', views.reader_edit),
    path('inbox/', views.inbox),
    path('inbox/<int:msg_id>/', views.inbox_edit),
    path('bell/', views.bell),
    path('bell/read/', views.bell_read),
    path('activity/', views.activity),
]
