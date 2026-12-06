
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./nrg_risk.db"
    secret_key: str
    access_token_expire_minutes: int = 60 * 24

    # Anthropic API Key (optional)
    anthropic_api_key: str | None = None

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )


settings = Settings()
