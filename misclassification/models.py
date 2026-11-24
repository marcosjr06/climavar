from django.contrib.auth.models import User
from django.db import models

from misclassification.pipeline.constants import ACCURATE, MISINFORMATION, PARTIAL

VERDICT_CHOICES = [
    (ACCURATE, "Accurate"),
    (MISINFORMATION, "Misinformation"),
    (PARTIAL, "Partial / Needs context"),
]


class MisclassificationLog(models.Model):
    """
    One row per completed check. Stores no personal data: only the submitted
    text, the generated answer, the verdict, the time, and which API account
    (website or partner integration) made the call.
    """

    id = models.AutoField(primary_key=True)
    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    user_input = models.TextField(max_length=300)
    llm_output = models.TextField(max_length=300)
    is_misinformation = models.IntegerField(null=False, default=0, choices=VERDICT_CHOICES)
    timestamp = models.DateTimeField(auto_now_add=True)
    references = models.TextField(null=True)
