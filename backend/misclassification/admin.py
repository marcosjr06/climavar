from django.contrib import admin

from misclassification.models import MisclassificationLog


@admin.register(MisclassificationLog)
class MisclassificationLogAdmin(admin.ModelAdmin):
    list_display = ("id", "timestamp", "user", "is_misinformation", "user_input")
    list_filter = ("is_misinformation", "user")
    search_fields = ("user_input",)
