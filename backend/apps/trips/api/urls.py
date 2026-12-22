from django.urls import path

from .views import GeocodeView, HealthView, HeatmapView, PlanTripView

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("geocode/", GeocodeView.as_view(), name="geocode"),
    path("trips/plan/", PlanTripView.as_view(), name="plan-trip"),
    path("trips/<str:plan_id>/heatmap/", HeatmapView.as_view(), name="trip-heatmap"),
]
