import json
import re
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_ALLOWED_ORIGINS = (
    "https://fleet-iq-two.vercel.app",
)


def _normalize_origin(origin: str) -> str:
    return origin.strip().strip("\"'").rstrip("/")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_jwt_secret: str = ""
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000,https://fleet-iq-two.vercel.app"
    auth_required: bool = True
    osrm_url: str = ""
    fuel_price_per_liter: float = 100.0
    avg_speed_kmph: float = 30.0

    @property
    def cors_list(self) -> list[str]:
        raw = (self.cors_origins or "").strip()
        items: list[str] = []
        if raw.startswith("[") and raw.endswith("]"):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    items = [str(item) for item in parsed]
            except Exception:
                items = re.split(r"[\s,;]+", raw.strip("[]"))
        elif raw:
            items = re.split(r"[\s,;]+", raw)

        normalized: list[str] = []
        for candidate in [*items, *DEFAULT_ALLOWED_ORIGINS]:
            cleaned = _normalize_origin(candidate)
            if cleaned and cleaned not in normalized:
                normalized.append(cleaned)
        return normalized


@lru_cache
def get_settings() -> Settings:
    return Settings()
