from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase


class TokenTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("partner", password="x-pass-123")
        self.token = Token.objects.create(user=self.user).key

    def test_generate_token(self):
        r = self.client.post("/api/users/generate-token/", {"username": "partner", "password": "x-pass-123"})
        self.assertEqual((r.status_code, r.data["token"]), (200, self.token))

    def test_wrong_password(self):
        r = self.client.post("/api/users/generate-token/", {"username": "partner", "password": "nope"})
        self.assertEqual(r.status_code, 403)

    def test_missing_fields(self):
        r = self.client.post("/api/users/generate-token/", {"username": "partner"})
        self.assertEqual(r.status_code, 400)
