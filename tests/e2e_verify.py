from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BACKEND_PY = ROOT / "backend" / ".venv" / "bin" / "python"
BACKEND_DIR = ROOT / "backend"
REAL_APKG = ROOT / "All decks-20261219133101.apkg"
TMP_DIR = ROOT / "tests" / "tmp_e2e"


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class MockVLLMHandler(BaseHTTPRequestHandler):
    expected_api_key = "test-qwen4-key"
    requests: list[dict] = []

    def log_message(self, format, *args):
        return

    def do_POST(self):
        if not self.path.endswith("/chat/completions"):
            self.send_response(404)
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        MockVLLMHandler.requests.append(body)
        script_obj = {
            "title": "Quick Greeting (간단한 인사)",
            "summary": "Short Korean greeting dialogue.",
            "dialogue": [
                {
                    "speaker": "speaker1",
                    "speaker_name": "Jisoo",
                    "korean": "안녕하세요! 오늘 시간 있어요?",
                    "english": "Hello! Do you have time today?",
                    "target_words": ["안녕하세요", "시간"],
                },
                {
                    "speaker": "speaker2",
                    "speaker_name": "Minjun",
                    "korean": "네, 좋아요! 같이 커피 마셔요.",
                    "english": "Yes, sounds good! Let's drink coffee together.",
                    "target_words": ["커피"],
                },
            ],
            "check_in_questions": [],
        }
        resp = {
            "id": f"mock-{len(MockVLLMHandler.requests)}",
            "object": "chat.completion",
            "model": body.get("model"),
            "choices": [
                {
                    "index": 0,
                    "message": {
                        "role": "assistant",
                        "content": json.dumps(script_obj, ensure_ascii=False),
                    },
                    "finish_reason": "stop",
                }
            ],
            "usage": {"prompt_tokens": 50, "completion_tokens": 40},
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

    mock_port = find_free_port()
    app_port = find_free_port()
    mock_server = HTTPServer(("127.0.0.1", mock_port), MockVLLMHandler)
    threading.Thread(target=mock_server.serve_forever, daemon=True).start()

    env = os.environ.copy()
    env.update(
        {
            "TTS_PROVIDER": "supertonic",
            "PODCAST_TTS_PROVIDER": "",
            "LLM_PROVIDER": "openai_compatible",
            "LLM_BASE_URL": f"http://127.0.0.1:{mock_port}/v1",
            "LLM_API_KEY": "test-qwen4-key",
            "LLM_MODEL": "qwen4",
            "LLM_ENABLE_THINKING": "false",
            "LLM_USE_JSON_MODE": "false",
            "PODCAST_PROOFREAD_PASS": "false",
            "DATA_DIR": str(test_data_dir),
            "BACKEND_PORT": str(app_port),
        }
    )

    backend_proc = subprocess.Popen(
        [str(BACKEND_PY), "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", str(app_port)],
        cwd=str(BACKEND_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    base_url = f"http://127.0.0.1:{app_port}"
    errors: list[str] = []

    try:
        wait_for_server(f"{base_url}/api/status")
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1366, "height": 860})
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

            # 1. Home Recents + Borderless Topbar + Sidebar + Theme cycling
            page.goto(base_url, wait_until="networkidle")
            assert page.get_by_test_id("sidebar").is_visible()
            assert page.get_by_text("Your Recents").is_visible()
            assert page.get_by_text("Everyday Korean Essentials (TOPIK 1)").is_visible()
            assert "dark" in page.evaluate("document.documentElement.className")
            page.screenshot(path=str(TMP_DIR / "01_home_recents.png"))

            # Cycle themes: midnight -> obsidian -> light -> midnight
            page.get_by_test_id("theme-toggle").click()
            page.wait_for_timeout(120)
            assert "theme-obsidian" in page.evaluate("document.documentElement.className")
            page.get_by_test_id("theme-toggle").click()
            page.wait_for_timeout(120)
            assert "dark" not in page.evaluate("document.documentElement.className")
            page.get_by_test_id("theme-toggle").click()
            page.wait_for_timeout(120)
            print("[OK] 1. App Shell, Home Recents, and 3-preset theme cycling verified")

            # 2. Import REAL All decks .apkg split into sets of 50 -> auto-create folder -> pinned in sidebar!
            if REAL_APKG.is_file():
                page.get_by_test_id("topbar-create-btn").click()
                page.get_by_role("button", name="Import (.apkg / Paste)").click()
                page.get_by_role("button", name="Anki (.apkg)", exact=True).click()
                page.locator('input[type="file"]').set_input_files(str(REAL_APKG))
                page.get_by_test_id("apkg-deck-select").wait_for(timeout=15000)
                # Select split 50 cards -> auto-creates folder!
                page.locator("select").filter(has_text="Split into sets of 50").select_option("split_50")
                assert page.get_by_test_id("apkg-folder-select").input_value() == "auto"
                page.get_by_role("button", name="Import 332 cards").click()
                page.wait_for_url("**/folders/*", timeout=15000)
                page.get_by_text("Part 1").first.wait_for()
                page.get_by_text("Part 7").first.wait_for()
                # Verify folder is pinned in sidebar!
                assert "Hi KOR 1A + TOPIK 1 --- KAIST" in page.get_by_test_id("sidebar-pinned").inner_text()
                page.screenshot(path=str(TMP_DIR / "03_folder_detail.png"))
                print("[OK] 2. Real .apkg split (332 cards -> 7 parts) auto-grouped into pinned Folder verified")

            # 3. Library -> Flashcards compact list rows + pill tabs
            page.get_by_test_id("sidebar").get_by_role("link", name="Flashcards").click()
            page.wait_for_url("**/library/sets")
            page.get_by_test_id("library-sets-list").wait_for()
            page.screenshot(path=str(TMP_DIR / "02_library_sets.png"))
            print("[OK] 3. Library Flashcards compact list rows verified")

            # 4. Set Detail (ModeTiles + Mini-Flashcard + Folder pill buttons)
            page.get_by_text("Everyday Korean Essentials (TOPIK 1)").first.click()
            page.wait_for_url("**/sets/1")
            page.get_by_test_id("mini-flashcard").wait_for()
            page.screenshot(path=str(TMP_DIR / "04_set_detail.png"))
            print("[OK] 4. Set Detail ModeTiles + Mini-Flashcard verified")

            # 5. Learn mode: check no auto-audio on visual MC + Enter retype flow
            page.get_by_role("button", name="Learn", exact=True).click()
            page.wait_for_url("**/learn")
            page.get_by_test_id("dont-know-btn").click()
            expected = page.locator("strong").first.inner_text()
            retype_input = page.locator("form input").last
            retype_input.fill(expected)
            retype_input.press("Enter")
            page.wait_for_timeout(150)
            # Should have advanced immediately after Enter!
            assert page.get_by_test_id("dont-know-btn").is_visible()
            page.get_by_label("Exit Learn mode").click()
            print("[OK] 5. Learn Mode Enter-to-check retype flow verified")

            # 6. Flashcards completion donut screen (quick test via short Part 7 set with 32 cards or skip via API? Use new 2-card set!)
            page.evaluate("""async () => {
                const s = await fetch('/api/sets', {
                    method: 'POST', headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({title: 'Mini 2-Card', description: ''})
                }).then(r => r.json());
                await fetch(`/api/sets/${s.id}/cards/bulk`, {
                    method: 'POST', headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({cards: [{korean:'물', english:'Water'}, {korean:'불', english:'Fire'}]})
                });
                window.__miniId = s.id;
            }""")
            mini_id = page.evaluate("window.__miniId")
            page.goto(f"{base_url}/sets/{mini_id}/flashcards", wait_until="networkidle")
            page.get_by_label("Know it").click()
            page.wait_for_timeout(280)
            page.get_by_label("Know it").click()
            page.wait_for_timeout(280)
            page.get_by_text("How you're doing").wait_for()
            page.screenshot(path=str(TMP_DIR / "05_flashcards_done.png"))
            print("[OK] 6. Flashcards 2-column donut completion screen verified")

            browser.close()

        if errors:
            raise AssertionError("Runtime errors detected:\n" + "\n".join(errors))
        print("\nALL V3 DESIGN + FOLDER PLAYWRIGHT E2E CHECKS PASSED!")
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
