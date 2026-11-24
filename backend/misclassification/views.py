import hashlib
import logging

from django.core.cache import cache
from drf_spectacular.utils import OpenApiExample, OpenApiResponse, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from misclassification.models import MisclassificationLog
from misclassification.pipeline import PipelineRejection, get_clients, run_check
from misclassification.pipeline.constants import CACHE_TTL_S
from misclassification.serializers import (
    CheckRequestSerializer,
    CheckResponseSerializer,
    ErrorResponseSerializer,
    MisclassificationLogSerializer,
)

logger = logging.getLogger("climavar")

# Evaluation mode: send the header "X-ClimaVAR-Eval: true" with an admin token.
# The check then skips the cache, is NOT saved to the database (so research
# runs never mix with real usage data), and returns pipeline diagnostics.
# Optional body field "eval_options": {"force_backup": bool, "skip_sanity": bool}
EVAL_HEADER = "HTTP_X_CLIMAVAR_EVAL"


def _is_eval(request) -> bool:
    flag = request.META.get(EVAL_HEADER, "").strip().lower() == "true"
    return flag and request.user.is_staff


CHECK_EXAMPLES = [
    OpenApiExample("Request (English)", value={"text": "Climate change is a religion.", "language": "english"}, request_only=True),
    OpenApiExample("Request (Arabic)", value={"text": "التغير المناخي ليس سببه النشاط البشري", "language": "arabic"}, request_only=True),
    OpenApiExample(
        "Response (misinformation)",
        value={
            "llm_response": "RED CARD! Climate change is not a belief system: it is backed by decades of evidence and the scientific consensus of the IPCC.",
            "misinformation": 1,
            "references": [],
            "source": "climategpt",
        },
        response_only=True,
    ),
]


class MisclassificationViewSet(viewsets.ViewSet):
    permission_classes = [IsAdminUser]

    @extend_schema(
        summary="Check a climate claim",
        description="Evaluates a climate claim or question and returns a football-style verdict.",
        request=CheckRequestSerializer,
        responses={
            200: CheckResponseSerializer,
            400: OpenApiResponse(response=ErrorResponseSerializer),
            503: OpenApiResponse(response=ErrorResponseSerializer),
        },
        examples=CHECK_EXAMPLES,
    )
    @action(detail=False, methods=["post"], permission_classes=[IsAuthenticated], url_path="check-misclassification")
    def check_misclassification(self, request):
        query = request.data.get("text", "") or ""
        requested_language = (request.data.get("language") or "english").lower().strip()
        eval_mode = _is_eval(request)

        cache_key = "climavar_v3_" + hashlib.md5((query + requested_language).lower().encode()).hexdigest()
        if not eval_mode:
            cached = cache.get(cache_key)
            if cached:
                return Response(cached, status=status.HTTP_200_OK)

        options = (request.data.get("eval_options") or {}) if eval_mode else {}
        llm, climategpt = get_clients()

        try:
            result = run_check(
                query,
                requested_language,
                llm=llm,
                climategpt=climategpt,
                force_backup=bool(options.get("force_backup")),
                skip_sanity=bool(options.get("skip_sanity")),
            )
        except PipelineRejection as rej:
            body = {"message": rej.message}
            if eval_mode:
                body["reason"] = rej.reason
            return Response(body, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            logger.exception("Pipeline failure: %s", exc)
            return Response(
                {"message": "ClimaVAR is temporarily unavailable. Please try again in a few minutes."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        body = result.public()

        if eval_mode:
            body["diagnostics"] = result.diagnostics()
            return Response(body, status=status.HTTP_200_OK)

        MisclassificationLog.objects.create(
            user=request.user,
            user_input=query,
            llm_output=result.llm_response,
            is_misinformation=result.verdict,
            references="",
        )
        cache.set(cache_key, body, timeout=CACHE_TTL_S)
        logger.info(
            "check verdict=%s source=%s lang=%s total_ms=%s",
            result.verdict, result.source, result.language, result.timings_ms.get("total"),
        )
        return Response(body, status=status.HTTP_200_OK)


@extend_schema_view(
    list=extend_schema(summary="List check logs", description="Admin only."),
    retrieve=extend_schema(exclude=True),
    create=extend_schema(exclude=True),
    update=extend_schema(exclude=True),
    partial_update=extend_schema(exclude=True),
    destroy=extend_schema(exclude=True),
)
class MisclassificationLogViewSet(viewsets.ModelViewSet):
    queryset = MisclassificationLog.objects.all().order_by("-timestamp")
    serializer_class = MisclassificationLogSerializer
    permission_classes = [IsAdminUser]
