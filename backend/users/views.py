from django.contrib.auth import authenticate, login
from django.contrib.auth.models import User
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

from users.serializers import (
    CredentialsSerializer,
    LoginSerializer,
    TokenResponseSerializer,
    UserSerializer,
)


def _check_credentials(request):
    """Returns (user, error_response)."""
    username = request.data.get("username")
    password = request.data.get("password")
    if username is None or password is None:
        return None, Response(
            {"message": "Username and password cannot be empty"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    user = authenticate(username=username, password=password)
    if user is None:
        return None, Response(
            {"message": "Invalid username or password!!"},
            status=status.HTTP_403_FORBIDDEN,
        )
    return user, None


@extend_schema_view(
    list=extend_schema(exclude=True),
    retrieve=extend_schema(exclude=True),
    create=extend_schema(exclude=True),
    update=extend_schema(exclude=True),
    partial_update=extend_schema(exclude=True),
    destroy=extend_schema(exclude=True),
)
class UserViewSet(viewsets.ModelViewSet):
    """API accounts (website and partner integrations). Admin only, except token/login."""

    queryset = User.objects.all()
    serializer_class = UserSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(
        summary="Generate API token",
        description="Returns the API token used to call the check endpoint.",
        request=CredentialsSerializer,
        responses={200: TokenResponseSerializer},
    )
    @action(detail=False, methods=["post"], url_path="generate-token", permission_classes=[AllowAny])
    def generate_token(self, request):
        user, error = _check_credentials(request)
        if error:
            return error
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key}, status=status.HTTP_200_OK)

    @extend_schema(
        summary="Log in",
        request=CredentialsSerializer,
        responses={200: LoginSerializer},
    )
    @action(detail=False, methods=["post"], url_path="login", permission_classes=[AllowAny])
    def login(self, request, *args, **kwargs):
        user, error = _check_credentials(request)
        if error:
            return error
        if not user.is_active:
            return Response({"message": "This account is not active!!"}, status=status.HTTP_401_UNAUTHORIZED)
        login(request, user)
        data = LoginSerializer({"message": "Logged in successfully", "user": user}).data
        return Response(data, status=status.HTTP_200_OK)
