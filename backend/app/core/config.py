import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AlphaLens AI"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    log_level: str = "INFO"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # LLM settings
    llm_provider: Literal["auto", "openai", "anthropic", "gemini", "ollama", "mock"] = "auto"
    llm_model: str = "gpt-4o-mini"
    llm_temperature: float = 0.1
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    ollama_base_url: str = "http://localhost:11434"

    # Embedding settings
    embedding_provider: Literal["auto", "openai", "gemini", "ollama", "local_hash"] = "auto"
    embedding_model: str = "text-embedding-3-small"
    embedding_dim: int = 384

    # Vector Store (Qdrant)
    qdrant_url: str = ""
    qdrant_api_key: str = ""
    qdrant_collection: str = "financial_filings"
    data_dir: Path = Path("/tmp/equityiq_data") if os.getenv("VERCEL") else Path("./data")

    # SEC EDGAR
    sec_user_agent: str = "AlphaLensAI research@alphalens.example.com"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def resolved_llm_provider(self) -> Literal["openai", "anthropic", "gemini", "ollama", "mock"]:
        if self.llm_provider != "auto":
            return self.llm_provider
        if self.openai_api_key:
            return "openai"
        if self.anthropic_api_key:
            return "anthropic"
        if self.gemini_api_key:
            return "gemini"
        return "mock"

    def resolved_embedding_provider(self) -> Literal["openai", "gemini", "ollama", "local_hash"]:
        if self.embedding_provider != "auto":
            return self.embedding_provider
        if self.openai_api_key:
            return "openai"
        if self.gemini_api_key:
            return "gemini"
        return "local_hash"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    return settings

