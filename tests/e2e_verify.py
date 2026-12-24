from __future__ import annotations

import hashlib
import io
import json
import math
import os
import shutil
import socket
import sqlite3
import struct
import subprocess
import sys
import tempfile
import threading
import time
import wave
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Optional

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BACKEND_PY = ROOT / "backend" / ".venv" / "bin" / "python"
BACKEND_DIR = ROOT / "backend"
TMP_DIR = ROOT / "tests" / "tmp_e2e"


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def make_sine_wav(freq: float = 440.0, duration_s: float = 0.25, sr: int = 22050) -> bytes:
    n_samples = int(sr * duration_s)
    frames = bytearray()
    for i in range(n_samples):
        val = int(math.sin(2.0 * math.pi * freq * (i / sr)) * 0.25 * 32767)
        frames += struct.pack("<h", val)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def zstd_compress(data: bytes) -> bytes:
    proc = subprocess.run(
        [str(BACKEND_PY), "-c", "import sys, zstandard as z; sys.stdout.buffer.write(z.ZstdCompressor().compress(sys.stdin.buffer.read()))"],
        input=data,
        capture_output=True,
        check=True,
    )
    return proc.stdout


def encode_varint(val: int) -> bytes:
    out = bytearray()
    while True:
        b = val & 0x7F
        val >>= 7
        if val:
            out.append(b | 0x80)
        else:
            out.append(b)
            break
    return bytes(out)


def encode_protobuf_media_entries(filenames: list[str]) -> bytes:
    """Encode Anki's MediaEntries protobuf: repeated MediaEntry { name=1, size=2, sha1=3 }."""
    out = bytearray()
    for name in filenames:
        name_bytes = name.encode("utf-8")
        entry = (
            b"\x0a" + encode_varint(len(name_bytes)) + name_bytes
            + b"\x10" + encode_varint(100)
            + b"\x1a\x14" + hashlib.sha1(name_bytes).digest()
        )
        out += b"\x0a" + encode_varint(len(entry)) + entry
    return bytes(out)


def build_legacy_apkg(path: Path) -> None:
    """Create a legacy Anki .apkg (collection.anki2 + JSON media)."""
    with tempfile.TemporaryDirectory() as td:
        db_file = Path(td) / "collection.anki2"
        conn = sqlite3.connect(str(db_file))
        conn.execute(
            "CREATE TABLE col (id integer primary key, models text, decks text)"
        )
        conn.execute("CREATE TABLE notes (id integer primary key, mid integer, flds text, tags text)")
        models = {
            "1001": {
                "name": "Korean Basic",
                "flds": [
                    {"name": "Korean", "ord": 0},
                    {"name": "English", "ord": 1},
                    {"name": "Romanization", "ord": 2},
                ],
            }
        }
        decks = {"1": {"name": "Legacy Korean Deck"}}
        conn.execute(
            "INSERT INTO col (id, models, decks) VALUES (1, ?, ?)",
            (json.dumps(models), json.dumps(decks)),
        )
        notes = [
            (1, 1001, "<b>도서관</b> [sound:lib.wav]\x1fLibrary<br><i>place to study</i>\x1fdoseogwan"),
            (2, 1001, "<div>지하철</div>\x1fSubway\x1fjihacheol"),
            (3, 1001, "병원\x1fHospital\x1fbyeongwon"),
        ]
        conn.executemany("INSERT INTO notes (id, mid, flds, tags) VALUES (?, ?, ?, '')", notes)
        conn.commit()
        conn.close()

        with zipfile.ZipFile(path, "w") as zf:
            zf.write(db_file, arcname="collection.anki2")
            zf.writestr("media", json.dumps({"0": "lib.wav"}))
            zf.writestr("0", make_sine_wav(523.25))


def build_modern_anki21b_apkg(path: Path) -> None:
    """Create a modern Anki 23+ .apkg (collection.anki21b zstd + fields/decks tables + protobuf media zstd)."""
    with tempfile.TemporaryDirectory() as td:
        db_file = Path(td) / "collection.sqlite"
        conn = sqlite3.connect(str(db_file))
        conn.execute("CREATE TABLE decks (id integer primary key, name text)")
        conn.execute("CREATE TABLE fields (ntid integer, ord integer, name text)")
        conn.execute("CREATE TABLE notes (id integer primary key, mid integer, flds text, tags text)")
        conn.execute("INSERT INTO decks (id, name) VALUES (1, 'Modern Cafe Deck')")
        conn.executemany(
            "INSERT INTO fields (ntid, ord, name) VALUES (?, ?, ?)",
            [
                (2001, 0, "Front Word"),
                (2001, 1, "Meaning"),
                (2001, 2, "Example Sentence"),
            ],
        )
        notes = [
            (10, 2001, "주문하다 [sound:cafe.wav]\x1fTo order\x1f커피를 주문하다."),
            (11, 2001, "계산하다\x1fTo pay the bill\x1f카드로 계산하다."),
            (12, 2001, "영수증\x1fReceipt\x1f영수증 주세요."),
        ]
        conn.executemany("INSERT INTO notes (id, mid, flds, tags) VALUES (?, ?, ?, '')", notes)
        conn.commit()
        conn.close()

        db_zst = zstd_compress(db_file.read_bytes())
        media_pb_zst = zstd_compress(encode_protobuf_media_entries(["cafe.wav"]))
        audio_zst = zstd_compress(make_sine_wav(659.25))

        with zipfile.ZipFile(path, "w") as zf:
            zf.writestr("collection.anki21b", db_zst)
            zf.writestr("media", media_pb_zst)
            zf.writestr("0", audio_zst)


class MockVLLMHandler(BaseHTTPRequestHandler):
    expected_api_key = "test-qwen4-key"
    last_auth_header: Optional[str] = None
    last_model: Optional[str] = None
    request_count = 0

    def log_message(self, format, *args):
        return  # Keep test output clean

    def do_POST(self):
        if not self.path.endswith("/chat/completions"):
            self.send_response(404)
            self.end_headers()
            return
        auth = self.headers.get("Authorization")
        MockVLLMHandler.last_auth_header = auth
        MockVLLMHandler.request_count += 1
        if auth != f"Bearer {self.expected_api_key}":
            self.send_response(401)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Invalid API key"}).encode())
            return

        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        MockVLLMHandler.last_model = body.get("model")

        # Simulate Qwen4 thinking tags + JSON podcast output
        script_obj = {
            "title": "Coffee Break with Friends (카페 대화)",
            "summary": "Two friends greet each other, order coffee, and talk about studying Korean.",
            "dialogue": [
                {
                    "speaker": "speaker1",
                    "speaker_name": "Jisoo",
                    "korean": "안녕하세요! 오늘 오후에 시간 있어요?",
                    "english": "Hello! Do you have time this afternoon?",
                    "target_words": ["안녕하세요", "시간"],
                },
                {
                    "speaker": "speaker2",
                    "speaker_name": "Minjun",
                    "korean": "네, 좋아요. 같이 커피 마시고 공부하다.",
                    "english": "Yes, sounds good. Let's drink coffee and study together.",
                    "target_words": ["커피", "공부하다"],
                },
                {
                    "speaker": "speaker1",
                    "speaker_name": "Jisoo",
                    "korean": "좋아해요! 시원한 물 한 잔도 부탁해요.",
                    "english": "I like that! Please get a glass of cold water too.",
                    "target_words": ["물"],
                },
                {
                    "speaker": "speaker2",
                    "speaker_name": "Minjun",
                    "korean": "네, 친구랑 학교 앞에서 만나요. 감사합니다!",
                    "english": "Yes, let's meet in front of the school with our friend. Thank you!",
                    "target_words": ["친구", "학교", "감사합니다"],
                },
            ],
            "check_in_questions": [
                {
                    "after_line_index": 1,
                    "question": "What do Jisoo and Minjun plan to drink while studying?",
                    "options": ["Tea", "Coffee", "Juice", "Milk"],
                    "correct_index": 1,
                    "explanation": "Minjun says they will drink coffee (커피) and study together.",
                }
            ],
        }
        content = "<think>Planning a beginner Korean dialogue with the vocab words.</think>\n```json\n" + json.dumps(script_obj, ensure_ascii=False) + "\n```"
        resp = {
            "id": "mock-qwen4-1",
            "object": "chat.completion",
            "model": body.get("model"),
            "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
        }
        raw = json.dumps(resp, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


def wait_for_server(url: str, timeout: float = 25.0) -> None:
    import urllib.request

    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Server did not become ready: {url}")


def main() -> None:
    if TMP_DIR.exists():
        shutil.rmtree(TMP_DIR)
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    test_data_dir = TMP_DIR / "data"
    legacy_apkg = TMP_DIR / "legacy_deck.apkg"
    modern_apkg = TMP_DIR / "modern_deck.apkg"
    build_legacy_apkg(legacy_apkg)
    build_modern_anki21b_apkg(modern_apkg)

    mock_port = find_free_port()
    app_port = find_free_port()

    mock_server = HTTPServer(("127.0.0.1", mock_port), MockVLLMHandler)
    mock_thread = threading.Thread(target=mock_server.serve_forever, daemon=True)
    mock_thread.start()

    env = os.environ.copy()
    env.update(
        {
            "TTS_PROVIDER": "supertonic",
            "PODCAST_TTS_PROVIDER": "",
            "LLM_PROVIDER": "openai_compatible",
            "LLM_BASE_URL": f"http://127.0.0.1:{mock_port}/v1",
            "LLM_API_KEY": "test-qwen4-key",
            "LLM_MODEL": "qwen4",
            "DATA_DIR": str(test_data_dir),
            "BACKEND_PORT": str(app_port),
        }
    )

    backend_proc = subprocess.Popen(
        [
            str(BACKEND_PY),
            "-m",
            "uvicorn",
            "main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(app_port),
        ],
        cwd=str(BACKEND_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    base_url = f"http://127.0.0.1:{app_port}"
    errors: list[str] = []

    try:
        try:
            wait_for_server(f"{base_url}/api/status")
        except Exception:
            backend_proc.terminate()
            out, _ = backend_proc.communicate(timeout=5)
            print("=== BACKEND LOG ===\n", out)
            raise
        print(f"[OK] Backend ready at {base_url} (mock vLLM at :{mock_port})")

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 860})
            page = context.new_page()

            page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
            page.on(
                "console",
                lambda msg: errors.append(f"CONSOLE_ERROR: {msg.text}")
                if msg.type == "error" and "favicon" not in msg.text
                else None,
            )
            page.on(
                "response",
                lambda resp: errors.append(f"HTTP_{resp.status}: {resp.url}")
                if resp.status >= 500
                else None,
            )

            # 1. Home page + starter deck + provider badge
            page.goto(base_url, wait_until="networkidle")
            assert page.get_by_text("Everyday Korean Essentials (TOPIK 1)").is_visible()
            badge_text = page.get_by_test_id("provider-badge").inner_text()
            assert "supertonic" in badge_text and "qwen4" in badge_text, f"Unexpected badge: {badge_text}"
            page.screenshot(path=str(TMP_DIR / "01_home.png"))
            print("[OK] 1. Home page & provider badge verified:", badge_text)

            # 2. Import Paste/Text set
            page.get_by_role("button", name="Import (.apkg / Text)").click()
            page.get_by_role("button", name="Paste / CSV").click()
            page.get_by_placeholder("e.g., Korean Restaurant Vocab").fill("Fruit Basics")
            page.locator("textarea").fill("사과\tApple\n바나나\tBanana\n우유\tMilk")
            page.get_by_role("button", name="Import Set").click()
            page.wait_for_url("**/sets/*")
            page.get_by_text("사과").wait_for()
            page.get_by_text("바나나").wait_for()
            print("[OK] 2. Paste/CSV text import verified")

            # Add & delete a card on this set
            page.get_by_placeholder("Korean (e.g., 도서관)").fill("딸기")
            page.get_by_placeholder("English meaning (e.g., Library)").fill("Strawberry")
            page.get_by_role("button", name="Add").click()
            page.get_by_text("딸기").wait_for()
            page.get_by_label("Delete 딸기").click()
            page.wait_for_timeout(400)
            assert page.get_by_text("딸기").count() == 0
            print("[OK] 2b. Add & delete card verified")

            # 3. Import legacy .apkg (collection.anki2 + JSON media)
            page.get_by_role("button", name="Back to Study Sets").click()
            page.get_by_role("button", name="Import (.apkg / Text)").click()
            page.locator('input[type="file"]').set_input_files(str(legacy_apkg))
            page.get_by_text("Legacy Korean Deck · 3 notes detected").wait_for(timeout=10000)
            page.get_by_role("button", name="Import 3 cards").click()
            page.wait_for_url("**/sets/*")
            page.get_by_text("도서관").wait_for()
            page.get_by_text("Library place to study").wait_for()
            print("[OK] 3a. Legacy .apkg (anki2 + HTML strip + audio) import verified")

            # 4. Import modern .apkg (collection.anki21b zstd + protobuf media)
            page.get_by_role("button", name="Back to Study Sets").click()
            page.get_by_role("button", name="Import (.apkg / Text)").click()
            page.locator('input[type="file"]').set_input_files(str(modern_apkg))
            page.get_by_text("Modern Cafe Deck · 3 notes detected").wait_for(timeout=10000)
            page.get_by_role("button", name="Import 3 cards").click()
            page.wait_for_url("**/sets/*")
            page.get_by_text("주문하다", exact=True).wait_for()
            page.get_by_text("계산하다", exact=True).wait_for()
            page.get_by_text("영수증", exact=True).wait_for()
            imported_wavs = list((test_data_dir / "audio" / "imported").rglob("*.wav"))
            assert len(imported_wavs) == 2, f"Expected 2 extracted apkg audio files, got {imported_wavs}"
            print(f"[OK] 3b. Modern .apkg (anki21b zstd + protobuf media) import verified ({len(imported_wavs)} embedded WAVs extracted)")

            # 5. Open starter deck for Flashcards, Learn, Listening, and Podcast Studio
            page.get_by_role("button", name="Back to Study Sets").click()
            page.get_by_text("Everyday Korean Essentials (TOPIK 1)").click()
            page.wait_for_url("**/sets/1")

            # 5a. Flashcard mode + real Supertonic WAV generation
            page.get_by_role("button", name="Flashcards").click()
            page.wait_for_url("**/flashcards")
            with page.expect_response(lambda r: "/api/audio/word" in r.url and r.status in (200, 206), timeout=30000) as resp_info:
                page.get_by_label("Play pronunciation").first.click()
            audio_resp = resp_info.value
            assert "audio/wav" in audio_resp.headers.get("content-type", ""), audio_resp.headers
            page.get_by_test_id("flashcard").click()
            page.wait_for_timeout(300)
            page.get_by_role("button", name="Know it (2)").click()
            page.wait_for_timeout(200)
            # Confirm WAV cached on disk under supertonic/
            cached_wavs = list((test_data_dir / "audio" / "words" / "supertonic").glob("*.wav"))
            assert len(cached_wavs) >= 1 and cached_wavs[0].stat().st_size > 1000, f"No cached WAVs: {cached_wavs}"
            print(f"[OK] 4. Flashcard flip + real Supertonic WAV cached ({cached_wavs[0].name}, {cached_wavs[0].stat().st_size} bytes)")

            # 5b. Learn mode
            page.get_by_role("button", name="Everyday Korean Essentials (TOPIK 1)").click()
            page.get_by_role("button", name="Learn").click()
            page.wait_for_url("**/learn")
            # Answer first MC question
            page.locator("div.grid button").first.click()
            page.get_by_role("button", name="Continue").wait_for()
            page.get_by_role("button", name="Continue").click()
            print("[OK] 5. Learn mode round verified")

            # 5c. Listening Quiz (Audio-to-Meaning — Korean MUST be hidden before answer!)
            page.get_by_role("button", name="Everyday Korean Essentials (TOPIK 1)").click()
            page.get_by_role("button", name="Listening Quiz").click()
            page.wait_for_url("**/listening")
            page.get_by_test_id("korean-hidden-hint").wait_for()
            assert page.get_by_test_id("korean-reveal").count() == 0
            page.screenshot(path=str(TMP_DIR / "02_listening_hidden.png"))

            # Verify slow 0.75x audio request hits real Supertonic
            with page.expect_response(lambda r: "/api/audio/word" in r.url and "speed=0.75" in r.url and r.status in (200, 206), timeout=30000):
                page.get_by_role("button", name="Slow 0.75x (S)").click()

            # Answer first option and confirm Hangul reveal appears
            page.get_by_test_id("listening-options").locator("button").first.click()
            page.get_by_test_id("korean-reveal").wait_for()
            reveal_text = page.get_by_test_id("korean-reveal").inner_text()
            assert any("\uac00" <= ch <= "\ud7af" for ch in reveal_text), f"Expected Hangul reveal, got: {reveal_text}"
            print("[OK] 6. Listening Quiz (hidden Hangul -> slow audio -> reveal) verified")

            # 5d. Podcast Studio (Generate modal + real Supertonic multi-speaker WAV + vocab popover + check-in)
            page.get_by_role("button", name="Everyday Korean Essentials (TOPIK 1)").click()
            page.get_by_role("button", name="Podcast Studio").click()
            page.wait_for_url("**/podcasts")
            page.get_by_role("button", name="Generate a podcast").click()
            dialog = page.get_by_role("dialog", name="Generate a podcast")
            dialog.wait_for()
            # Assert all screenshot fields exist
            for label in ["Type of podcast*", "Speaker 1", "Speaker 2", "Duration*", "Level (TOPIK)*", "Language*", "Check In Questions"]:
                assert dialog.get_by_text(label).is_visible(), f"Missing field: {label}"
            page.screenshot(path=str(TMP_DIR / "03_podcast_modal.png"))

            dialog.get_by_role("button", name="Generate").click()
            page.get_by_text("Coffee Break with Friends (카페 대화)").first.wait_for(timeout=90000)

            # Verify mock vLLM received Bearer auth header & model qwen4
            assert MockVLLMHandler.last_auth_header == "Bearer test-qwen4-key"
            assert MockVLLMHandler.last_model == "qwen4"

            # Verify real merged podcast WAV exists & HTML5 audio loads duration > 0
            podcast_wavs = list((test_data_dir / "audio" / "podcasts").glob("podcast_*.wav"))
            assert len(podcast_wavs) == 1 and podcast_wavs[0].stat().st_size > 10000
            duration_s = page.evaluate(
                """() => new Promise((resolve) => {
                    const el = document.querySelector('audio');
                    if (!el) return resolve(-1);
                    if (el.readyState >= 1 && Number.isFinite(el.duration)) return resolve(el.duration);
                    el.addEventListener('loadedmetadata', () => resolve(el.duration), { once: true });
                    setTimeout(() => resolve(el.duration || 0), 5000);
                })"""
            )
            assert duration_s > 2.0, f"Unexpected podcast duration: {duration_s}"

            # Click a highlighted vocabulary pill and check popover opens
            page.locator("button", has_text="안녕하세요").first.click()
            page.get_by_test_id("vocab-popover").wait_for()
            assert "Hello (polite)" in page.get_by_test_id("vocab-popover").inner_text()

            # Answer Check-in Question inline card
            checkin = page.get_by_test_id("checkin-card").first
            checkin.get_by_role("button", name="Coffee").click()
            checkin.get_by_text("Correct!").wait_for()
            page.wait_for_timeout(300)
            page.screenshot(path=str(TMP_DIR / "04_podcast_player.png"))
            print(f"[OK] 7. Podcast Studio verified (WAV={podcast_wavs[0].stat().st_size} bytes, duration={duration_s:.2f}s, vLLM auth OK)")

            browser.close()

        if errors:
            raise AssertionError("Runtime errors detected:\n" + "\n".join(errors))
        print("\nALL PLAYWRIGHT E2E CHECKS PASSED WITH ZERO ERRORS!")
    except Exception:
        try:
            backend_proc.terminate()
            out, _ = backend_proc.communicate(timeout=5)
            if out:
                print("=== BACKEND LOG ===\n", out[-4000:])
        except Exception:
            pass
        raise
    finally:
        if backend_proc.poll() is None:
            backend_proc.terminate()
            try:
                backend_proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                backend_proc.kill()
        mock_server.shutdown()


if __name__ == "__main__":
    main()
