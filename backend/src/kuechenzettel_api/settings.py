from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Konfiguration aus Umgebungsvariablen (lokal aus .env, in Cloud Run aus Secret Manager)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "local"
    supabase_url: str = "http://127.0.0.1:54321"
    # Ab V3: anthropic_api_key, Modellnamen, Ratenlimits


@lru_cache
def get_settings() -> Settings:
    return Settings()
