from django.urls import path

from . import views_audit, views_session, views_staff

urlpatterns = [
    path('admin/session/', views_session.admin_session),
    path('admin/session/login/', views_session.admin_login),
    path('admin/meta/', views_session.admin_meta),
    path('admin/session/verify/', views_session.admin_verify),
    path('admin/session/password/', views_session.admin_set_password),
    path('admin/session/logout/', views_session.admin_logout),
    # A seat recovers its own password here, from the address on the seat. The
    # literal segments sit beside the id routes on purpose, since none of these
    # is a username.
    path('admin/session/forgot/', views_session.admin_forgot),
    path('admin/session/forgot/resend/', views_session.admin_forgot_resend),
    path('admin/session/recovery/', views_session.admin_recovery),
    path('admin/permissions/', views_staff.permission_catalog),
    path('admin/staff/', views_staff.staff_directory),
    path('admin/staff/grant/', views_staff.staff_grant),
    path('admin/staff/create/', views_staff.staff_create),
    path('admin/staff/<str:username>/', views_staff.staff_update),
    path('admin/staff/<str:username>/revoke/', views_staff.staff_revoke),
    path('admin/staff/<str:username>/delete/', views_staff.staff_delete),
    path('admin/staff/<str:username>/reset-two-factor/', views_staff.staff_reset_two_factor),
    path('admin/audit/', views_audit.audit_trail),
]
