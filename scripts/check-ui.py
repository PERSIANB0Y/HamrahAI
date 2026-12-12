#!/usr/bin/env python3
from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
html=(root/"app/src/main/assets/index.html").read_text()
js=(root/"app/src/main/assets/app.js").read_text()
kotlin=(root/"app/src/main/java/ir/hamrahai/node/MainActivity.kt").read_text()
cmake=(root/"app/src/main/cpp/CMakeLists.txt").read_text()
ids=re.findall(r'\bid="([^"]+)"',html)
assert len(ids)==len(set(ids)),"Duplicate HTML IDs"
for required in ["importButton","welcomeImport","conversation","messages","composer","prompt","sendButton","stopButton","statusText","pages","viewport","tabDock","modelList","engineBadge","saveEngineSettings"]:
    assert required in ids,f"Missing HTML element: {required}"
for selector in re.findall(r"""\$\(\s*['"]([A-Za-z][A-Za-z0-9_-]*)['"]\s*\)""",js):
    assert selector in ids,f"JS selector missing from HTML: {selector}"
assert html.count('class="page ')==4,"Expected four pages"
assert html.count('data-tab=')==4,"Expected four tabs"
assert 'aria-expanded="false"' in html, "Navigation dock should start minimized"
assert "is-collapsed" in js and "aria-expanded" in js, "Navigation dock must support expand/collapse"
assert ".tab-dock.is-collapsed" in css, "Minimized dock styling is missing"
assert "<iframe" not in html.lower(),"Chat must use the native bridge"
for method in ["pickModel","getModelCatalog","getEngineSettings","getEngineStatus","loadModel","deleteModel","restartEngine","sendMessage","stopServer"]:
    assert f"'{method}'" in js or f'"{method}"' in js,f"Missing native call: {method}"
for callback in ["onNativeReady","onServerStarting","onServerReady","onServerError","onServerStopped","onModelLoading","onModelCopyProgress","onModelError","onChatToken","onChatComplete","onChatError"]:
    assert callback in js,f"Missing callback: {callback}"
assert "/v1/chat/completions" in kotlin and "fun sendMessage" in kotlin and "fun streamChat" in kotlin
assert "LLAMA_BUILD_UI OFF" in cmake
assert "127.0.0.1" in kotlin and '"--model"' in kotlin
assert "touchstart" in js and "touchmove" in js and "touchend" in js
css=(root/"app/src/main/assets/styles.css").read_text()
composer=css.split(".composer{",1)[1].split("}",1)[0]
assert "box-shadow:none" in composer, "Composer shadow must stay disabled"
assert "calc(96px + env(safe-area-inset-bottom, 0px))" in css, "Chat content should reserve less space for the bottom dock"
print("HamrahAI four-tab UI smoke checks passed.")
