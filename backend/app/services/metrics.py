def fuel_liters(distance_km: float, efficiency_kmpl: float) -> float:
    return distance_km / efficiency_kmpl


def fuel_cost(liters: float, price_per_liter: float) -> float:
    return liters * price_per_liter


def distance_reduction_pct(baseline_km: float, optimized_km: float) -> float:
    if baseline_km <= 0:
        return 0.0
    return (baseline_km - optimized_km) / baseline_km * 100.0
