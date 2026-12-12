#!/usr/bin/env python3
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
html = (root / "app/src/main/assets/index.html").read_text()
js = (root / "app/src/main/assets/app.js").read_text()
kotlin = (root / "app/src/main/java/ir/hamrahai/node/MainActivity.kt").read_text()
cmake = (root / "app/src/main/cpp/CMakeLists.txt").read_text()

required_ids = ["importButton", "welcomeImport", "conversation", "messages", "composer", "prompt", "sendButton", "stopButton", "statusText"]
ids = re.findall(r'\bid="([^"]+)"', html)
assert len(ids) == len(set(ids)), "Duplicate HTML ids"
for item in required_ids:
    assert item in ids, f"Missing required UI element: {item}"
for selector in re.findall(r'\$\("([A-Za-z][A-Za-z0-9_-]*)"\)', js):
    assert selector in ids, f"JS selector has no HTML element: {selector}"
assert "<iframe" not in html.lower(), "The chat must not depend on an iframe"
assert "/v1/chat/completions" in kotlin, "Native chat API endpoint is missing"
assert "fun sendMessage" in kotlin and "fun streamChat" in kotlin, "Native streaming bridge is incomplete"
assert "LLAMA_BUILD_UI OFF" in cmake, "Upstream web UI must remain disabled"
assert "127.0.0.1" in kotlin and "--model" in kotlin, "Local model server arguments are missing"
assert "onChatToken" in js and "onChatComplete" in js and "onChatError" in js, "Streaming callbacks are missing"
assert "onModelCopyProgress" in js, "Model import progress callback is missing"
print("HamrahAI single-chat structural checks passed.")
