from django.contrib import admin

from .models import Order, OrderItem


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    min_num = 1
    readonly_fields = ("line_total",)

    @admin.display(description="Сумма, ₸")
    def line_total(self, item):
        if item.price is None or item.quantity is None:
            return "—"
        return item.get_cost()


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        "id", "first_name", "last_name", "phone", "status", "total_cost", "created",
    )
    list_filter = ("status", "created")
    search_fields = ("=id", "first_name", "last_name", "email", "phone")
    readonly_fields = ("created", "updated", "total_cost")
    inlines = (OrderItemInline,)

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related("items")

    @admin.display(description="Сумма, ₸")
    def total_cost(self, order):
        return order.get_total_cost()
