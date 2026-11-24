from rest_framework import serializers

from misclassification.models import MisclassificationLog


class MisclassificationLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = MisclassificationLog
        fields = ["id", "user", "user_input", "llm_output", "timestamp", "is_misinformation", "references"]
        extra_kwargs = {
            "id": {"read_only": True},
            "timestamp": {"read_only": True},
            "user_input": {"required": True},
            "llm_output": {"required": True},
        }


class CheckRequestSerializer(serializers.Serializer):
    text = serializers.CharField(help_text="Climate claim or question (10-300 characters).")
    language = serializers.ChoiceField(
        choices=["english", "portuguese", "spanish", "arabic", "turkish"],
        required=False,
        default="english",
        help_text=(
            "Interface language. The answer follows the language of the text; "
            "this value is used only if detection fails."
        ),
    )


class CheckResponseSerializer(serializers.Serializer):
    llm_response = serializers.CharField(help_text="Football-style verdict, in the language of the input.")
    misinformation = serializers.IntegerField(help_text="0 = accurate, 1 = misinformation, 2 = partial / needs context.")
    references = serializers.ListField(child=serializers.CharField())
    source = serializers.ChoiceField(
        choices=["climategpt", "backup"],
        help_text="climategpt = primary pipeline, backup = alternative pipeline.",
    )


class ErrorResponseSerializer(serializers.Serializer):
    message = serializers.CharField()
