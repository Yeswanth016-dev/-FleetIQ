from typing import Literal, Optional
from pydantic import BaseModel, Field

Priority = Literal["High", "Medium", "Low"]


class DepotCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    address: Optional[str] = Field(default=None, max_length=240)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    is_active: bool = True


class DepotUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    address: Optional[str] = Field(default=None, max_length=240)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    is_active: Optional[bool] = None


class CityCreate(BaseModel):
    city_name: str = Field(min_length=1, max_length=100)
    state: str = Field(min_length=1, max_length=100)
    country: str = Field(default="India", min_length=1, max_length=100)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    timezone: str = Field(default="Asia/Kolkata", min_length=1, max_length=64)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: bool = True
    initial_depot: Optional[DepotCreate] = None


class CityUpdate(BaseModel):
    city_name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    state: Optional[str] = Field(default=None, min_length=1, max_length=100)
    country: Optional[str] = Field(default=None, min_length=1, max_length=100)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    timezone: Optional[str] = Field(default=None, min_length=1, max_length=64)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = None


class VehicleIn(BaseModel):
    id: str
    name: str = ""
    vehicle_type: str = "Van"
    capacity_kg: float = Field(gt=0)
    fuel_efficiency_kmpl: float = Field(default=10.0, gt=0)
    status: str = "Available"
    depot_lat: float = Field(ge=-90, le=90)
    depot_lng: float = Field(ge=-180, le=180)
    driver_id: Optional[str] = None
    driver_available: bool = True
    city_id: Optional[str] = None


class DeliveryIn(BaseModel):
    id: str
    weight_kg: float = Field(gt=0)
    priority: Priority = "Medium"
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    deadline_minutes: Optional[int] = Field(default=None, ge=0, description="Minutes from route start")
    status: str = "Pending"
    assigned_vehicle_id: Optional[str] = None
    city_id: Optional[str] = None


class AllocationRequest(BaseModel):
    vehicles: list[VehicleIn] = Field(min_length=1)
    deliveries: list[DeliveryIn] = Field(min_length=1)
    city_id: Optional[str] = None
    persist: bool = True
    is_demo: bool = False


class RoutingRequest(BaseModel):
    vehicles: list[VehicleIn] = Field(min_length=1)
    deliveries: list[DeliveryIn] = Field(min_length=1)
    city_id: Optional[str] = None
    use_osrm: bool = False
    fuel_price_per_liter: Optional[float] = Field(default=None, gt=0)
    avg_speed_kmph: Optional[float] = Field(default=None, gt=0)
    service_minutes: int = Field(default=10, ge=0)
    time_limit_s: int = Field(default=5, ge=1, le=60)
    persist: bool = True
    baseline_distance_km: Optional[float] = Field(default=None, ge=0)
    is_demo: bool = False


class QuantumRequest(BaseModel):
    vehicles: list[VehicleIn] = Field(min_length=1)
    deliveries: list[DeliveryIn] = Field(min_length=1)
    city_id: Optional[str] = None
    layers: int = Field(default=1, ge=1, le=3)
    shots: int = Field(default=1024, ge=64, le=8192)
    max_iterations: int = Field(default=40, ge=5, le=200)
    seed: int = 42
    persist: bool = True
    is_demo: bool = False


class ReoptimizeEvent(BaseModel):
    type: Literal["vehicle_breakdown", "vehicle_unavailable", "new_delivery", "cancel_delivery", "reassign_delivery"]
    vehicle_id: Optional[str] = None
    delivery_id: Optional[str] = None
    new_delivery: Optional[DeliveryIn] = None


class ReoptimizeRequest(BaseModel):
    vehicles: list[VehicleIn] = Field(min_length=1)
    deliveries: list[DeliveryIn] = Field(min_length=1)
    city_id: Optional[str] = None
    event: ReoptimizeEvent
    time_limit_s: int = Field(default=5, ge=1, le=60)
    persist: bool = True
    is_demo: bool = False
