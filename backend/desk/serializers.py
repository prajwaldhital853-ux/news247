from django.contrib.auth.models import User
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import Seat


class DeskTokenSerializer(TokenObtainPairSerializer):
    """The desk sign-in returns the seat's role beside the tokens, so the UI can
    lock doors without a second round trip (8.6)."""

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        seat = getattr(user, 'seat', None)
        token['role'] = seat.role if seat else 'news'
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        seat = getattr(self.user, 'seat', None)
        data['role'] = seat.role if seat else None
        data['name'] = self.user.get_username()
        return data


class SeatSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source='user.username')
    email = serializers.EmailField(source='user.email')

    class Meta:
        model = Seat
        fields = ['id', 'name', 'email', 'role']

    def create(self, validated_data):
        user_data = validated_data.pop('user')
        password = self.context['request'].data.get('password') or User.objects.make_random_password()
        user = User.objects.create_user(
            username=user_data['username'],
            email=user_data.get('email', ''),
            password=password,
        )
        return Seat.objects.create(user=user, role=validated_data['role'])
