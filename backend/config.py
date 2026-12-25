from __future__ import annotations

from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # TTS
    tts_provider: str = "supertonic"
    podcast_tts_provider: str = ""
    supertonic_model: str = "supertonic-3"
    supertonic_steps: int = 8
    supertonic_default_voice: str = "F1"

    qwen3_mlx_model: str = "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-bf16"
    melotts_device: str = "cpu"

    http_tts_base_url: str = "http://localhost:8080/v1/audio/speech"
    http_tts_api_key: str = ""
    http_tts_model: str = "tts-1"

    # LLM
    llm_provider: str = "openai_compatible"
    llm_base_url: str = "http://localhost:8001/v1"
    llm_api_key: str = ""
    llm_model: str = "qwen4"
    llm_timeout_seconds: float = 120.0
    llm_enable_thinking: bool = False
    llm_temperature: float = 0.5
    llm_top_p: float = 0.85
    llm_use_json_mode: bool = False
    podcast_proofread_pass: bool = True

    # Dictionary (offline SQLite + optional LLM fallback)
    dictionary_provider: str = "kaikki"
    dictionary_llm_fallback: bool = True

    # Server / Storage
    backend_port: int = 8010
    data_dir: str = "./data"

    @property
    def resolved_podcast_tts_provider(self) -> str:
        p = (self.podcast_tts_provider or "").strip().lower()
        return p if p else self.tts_provider.strip().lower()

    @property
    def resolved_tts_provider(self) -> str:
        return self.tts_provider.strip().lower()

    @property
    def resolved_llm_provider(self) -> str:
        return self.llm_provider.strip().lower()

    @property
    def data_path(self) -> Path:
        raw = Path(self.data_dir)
        path = raw if raw.is_absolute() else (PROJECT_ROOT / raw)
        return path.resolve()

    @property
    def db_path(self) -> Path:
        return self.data_path / "app.db"

    @property
    def words_audio_dir(self) -> Path:
        return self.data_path / "audio" / "words"

    @property
    def imported_audio_dir(self) -> Path:
        return self.data_path / "audio" / "imported"

    @property
    def podcasts_audio_dir(self) -> Path:
        return self.data_path / "audio" / "podcasts"

    @property
    def tmp_imports_dir(self) -> Path:
        return self.data_path / "tmp_imports"

    @property
    def dictionaries_dir(self) -> Path:
        return self.data_path / "dictionaries"

    def ensure_dirs(self) -> None:
        for d in (
            self.data_path,
            self.words_audio_dir,
            self.imported_audio_dir,
            self.podcasts_audio_dir,
            self.tmp_imports_dir,
            self.dictionaries_dir,
        ):
            d.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings
