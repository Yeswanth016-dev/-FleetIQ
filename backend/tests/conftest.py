import pytest
from app.schemas.models import VehicleIn, DeliveryIn


@pytest.fixture
def vehicles():
    return [VehicleIn(id="V1", capacity_kg=70, depot_lat=17.385, depot_lng=78.486, driver_id="DR1"),
            VehicleIn(id="V2", capacity_kg=50, depot_lat=17.44, depot_lng=78.35, driver_id="DR2"),
            VehicleIn(id="V3", capacity_kg=40, status="Maintenance", depot_lat=17.4, depot_lng=78.4)]


@pytest.fixture
def deliveries():
    spec = [(30, "High"), (25, "Low"), (40, "Medium")]
    return [DeliveryIn(id=f"D{i}", weight_kg=w, priority=p, lat=17.38 + i * 0.03, lng=78.45 + i * 0.02)
            for i, (w, p) in enumerate(spec)]
