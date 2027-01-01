from django.contrib.auth import get_user_model
from django.utils.crypto import get_random_string
from rest_framework import serializers

from apps.adminpanel.models import StaffAccount

from .models import Seat

User = get_user_model()


class SeatSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source='user.username')
    email = serializers.EmailField(source='user.email')

    class Meta:
        model = Seat
        fields = ['id', 'name', 'email', 'role']

    def validate_role(self, value):
        if value not in ('owner', 'superadmin', 'opinion', 'news', 'reporter'):
            raise serializers.ValidationError('Choose Owner, Administrator (Super Admin), Opinion Editor, News Editor or Reporter.')
        return value

    def create(self, validated_data):
        user_data = validated_data.pop('user')
        # A seat laid without a password gets one nobody holds; it is opened by a reset.
        password = self.context['request'].data.get('password') or get_random_string(16)
        user = User.objects.create_user(
            username=user_data['username'],
            email=user_data.get('email', ''),
            password=password,
        )
        seat = Seat.objects.create(user=user, role=validated_data['role'])
        # The console keeps its own roster row for the same person: without it the
        # new seat holds a desk that the signed-in door knows nothing about, so the
        # screens its role opens are never handed out and a lost password has no
        # address to be posted to.
        user.is_staff = True
        user.save(update_fields=['is_staff'])
        StaffAccount.objects.update_or_create(
            user=user, defaults={'role': seat.role, 'is_enabled': True, 'revoked_at': None},
        )
        return seat
