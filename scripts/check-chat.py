#!/usr/bin/env python3
from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
html=(root/"app/src/main/assets/index.html").read_text()
js=(root/"app/src/main/assets/app.js").read_text()
kotlin=(root/"app/src/main/java/ir/hamrahai/node/MainActivity.kt").read_text()
cmake=(root/"app/src/main/cpp/CMakeLists.txt").read_text()
ids=re.findall(r'\\bid="([^"]+)"',html)
assert len(ids)==len(set(ids)),"Duplicate HTML IDs"
for required in ["importButton","welcomeImport","conversation","messages","composer","prompt","sendButton","stopButton","statusText","pages","viewport","tabDock","modelList","engineBadge","saveEngineSettings"]:
    assert required in ids,f"Missing HTML element: {required}"
for selector in re.findall(r"""\\$\\(\\s*['"]([A-Za-z][A-Za-z0-9_-]*)['"]\\s*\\)""",js):
    assert selector in ids,f"JS selector missing from HTML: {selector}"
assert html.count('class="page ')==4,"Expected four pages"
assert html.count('data-tab=')==4,"Expected four tabs"
assert "<iframe" not in html.lower(),"Chat must use the native bridge"
for method in ["pickModel","getModelCatalog","getEngineSettings","getEngineStatus","loadModel","deleteModel","restartEngine","sendMessage","stopServer"]:
    assert f"'{method}'" in js or f'"{method}"' in js,f"Missing native call: {method}"
for callback in ["onNativeReady","onServerStarting","onServerReady","onServerError","onServerStopped","onModelLoading","onModelCopyProgress","onModelError","onChatToken","onChatComplete","onChatError"]:
    assert callback in js,f"Missing callback: {callback}"
assert "/v1/chat/completions" in kotlin and "fun sendMessage" in kotlin and "fun streamChat" in kotlin
assert "LLAMA_BUILD_UI OFF" in cmake
assert "127.0.0.1" in kotlin and '"--model"' in kotlin
assert "touchstart" in js and "touchmove" in js and "touchend" in js
print("HamrahAI four-tab UI and native bridge checks passed.")
