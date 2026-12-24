# KoriFlow — Local Korean Learning Studio

Local Korean vocabulary & listening studio running on macOS Apple Silicon (M5), with **`.env`-swappable TTS and LLM providers**, **Anki `.apkg` import**, **Audio-to-Meaning Listening Quiz**, and **Multi-Speaker Podcast Studio**.

## Quick Start

```bash
chmod +x start.sh
./start.sh
```

Open **http://localhost:5173**.

---

## Switching TTS & LLM Providers via `.env`

Edit [`.env`](.env) and restart the backend — no code changes required.

### TTS Options (`TTS_PROVIDER` & optional `PODCAST_TTS_PROVIDER`)
| Value | Description |
| --- | --- |
| `supertonic` | **Default (pre-installed).** Supertone ONNX local model (`supertonic-3`), 10 built-in voices (`F1`–`F5`, `M1`–`M5`), crisp Korean pronunciation on CPU. |
| `qwen3_mlx` | Apple Silicon MLX (`mlx-audio`). Install optional extra: `uv pip install --python backend/.venv/bin/python mlx-audio`. |
| `melotts` | MeloTTS-Korean (`myshell-ai/MeloTTS-Korean`). |
| `http_tts` | Any OpenAI-compatible `/v1/audio/speech` server (CosyVoice, Fish Speech, Kokoro, etc.) via `HTTP_TTS_BASE_URL`. |
| `macos_say` | Zero-dependency macOS built-in `say` fallback (`Yuna`). |

You can mix engines — for example:
```env
TTS_PROVIDER=supertonic
PODCAST_TTS_PROVIDER=qwen3_mlx
```

### LLM Options (`LLM_PROVIDER`)
Default is configured for **vLLM serving Qwen4 with an API key**:
```env
LLM_PROVIDER=openai_compatible
LLM_BASE_URL=http://localhost:8001/v1
LLM_API_KEY=your-vllm-api-key
LLM_MODEL=qwen4
```
Note: Keep `LLM_BASE_URL` on a different port than `BACKEND_PORT` (default `8010`). `<think>...</think>` blocks from thinking models are automatically stripped before parsing JSON.

Also supported: `gemini` and `anthropic`.

---

## Where Audio Is Stored

```text
data/
├── app.db                          # SQLite: sets, cards, progress, podcast scripts
└── audio/
    ├── words/<provider>/           # <voice>_<speed>_<sha256>.wav (auto-cached per engine)
    ├── imported/<set_id>/          # Optional embedded audio imported from Anki .apkg
    └── podcasts/podcast_<id>.wav   # Merged multi-speaker podcast WAV files
```
Switching `TTS_PROVIDER` automatically isolates cache folders so voices never mix.
