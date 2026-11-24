from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from rest_framework import serializers
from rest_framework.exceptions import ValidationError as DRFValidationError


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ["username", "email", "first_name", "last_name"]
        extra_kwargs = {"password": {"write_only": True, "required": True}}

    def create(self, validated_data):
        try:
            validate_password(validated_data["password"])
        except ValidationError as e:
            raise DRFValidationError(e.messages)
        validated_data["password"] = make_password(validated_data["password"])
        return super().create(validated_data)


class LoginSerializer(serializers.Serializer):
    user = UserSerializer()
    message = serializers.CharField()


class CredentialsSerializer(serializers.Serializer):
    username = serializers.CharField(required=True)
    password = serializers.CharField(required=True)


class TokenResponseSerializer(serializers.Serializer):
    token = serializers.CharField()
