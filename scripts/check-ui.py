#!/usr/bin/env python3
"""Dependency-free structural checks for the HamrahAI WebView shell."""
from __future__ import annotations

import re
import sys
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "app" / "src" / "main" / "assets"
INDEX = ASSETS / "index.html"
APP_JS = ASSETS / "app.js"
CSS = ASSETS / "styles.css"
ACTIVITY = ROOT / "app" / "src" / "main" / "java" / "ir" / "hamrahai" / "node" / "MainActivity.kt"

REQUIRED_SECTIONS = {"chat", "models", "network", "wallet", "settings"}
REQUIRED_IDS = {
    "menuToggle", "appDrawer", "drawerClose", "drawerBackdrop",
    "serverBadge", "topImportButton", "drawerModelName", "drawerEngineStatus",
    "chatWelcome", "welcomeImportButton", "welcomeStartButton", "welcomeModelsButton", "llamaFrame",
    "modelsScreen", "modelsList", "modelsEmpty", "modelsStatus",
    "networkScreen", "walletScreen", "settingsScreen", "engineSettingsPane",
    "uiSettingsPane", "engineTab", "uiTab", "openUiSettingsButton",
    "settingContextSize", "settingPredictTokens", "settingThreads",
    "settingThreadsBatch", "settingTemperature", "settingTopP",
    "settingRepeatPenalty", "saveEngineButton", "stopEngineButton",
    "resetEngineButton", "toast",
}


class ShellParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: list[str] = []
        self.sections: set[str] = set()
        self.scripts: list[str] = []
        self.styles: list[str] = []
        self.has_server_frame = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        element_id = values.get("id")
        if element_id:
            self.ids.append(element_id)
        if "data-section" in values and values["data-section"]:
            self.sections.add(str(values["data-section"]))
        if tag == "script" and values.get("src"):
            self.scripts.append(str(values["src"]))
        if tag == "link" and values.get("rel") == "stylesheet" and values.get("href"):
            self.styles.append(str(values["href"]))
        if tag == "iframe" and values.get("id") == "llamaFrame":
            self.has_server_frame = True


def fail(message: str) -> None:
    print("FAIL:", message, file=sys.stderr)
    sys.exit(1)


for path in (INDEX, APP_JS, CSS, ACTIVITY):
    if not path.is_file():
        fail(f"Missing required file: {path.relative_to(ROOT)}")

html = INDEX.read_text(encoding="utf-8")
js = APP_JS.read_text(encoding="utf-8")
css = CSS.read_text(encoding="utf-8")
kotlin = ACTIVITY.read_text(encoding="utf-8")

parser = ShellParser()
parser.feed(html)
duplicates = [name for name, count in Counter(parser.ids).items() if count > 1]
if duplicates:
    fail("Duplicate HTML IDs: " + ", ".join(sorted(duplicates)))

missing_ids = REQUIRED_IDS.difference(parser.ids)
if missing_ids:
    fail("Missing HTML controls: " + ", ".join(sorted(missing_ids)))

if parser.sections != REQUIRED_SECTIONS:
    fail(
        "Navigation sections mismatch. Expected "
        + ", ".join(sorted(REQUIRED_SECTIONS))
        + "; found "
        + ", ".join(sorted(parser.sections))
    )

if not parser.has_server_frame:
    fail("The upstream Llama Chat iframe is missing.")
if "app.js" not in parser.scripts or "styles.css" not in parser.styles:
    fail("The shell does not link its local JavaScript and stylesheet.")

# Every literal ID queried through the small $() helper must exist in the HTML.
queried_ids = set(re.findall(r"""\$\(\s*["']#([A-Za-z0-9_-]+)["']""", js))
missing_queries = queried_ids.difference(parser.ids)
if missing_queries:
    fail("JavaScript queries missing HTML IDs: " + ", ".join(sorted(missing_queries)))

# These callbacks cross the Kotlin/WebView boundary and must exist on both sides.
callbacks = {
    "onNativeReady",
    "onServerStarting",
    "onServerReady",
    "onServerStopped",
    "onModelLoading",
    "onModelCopyProgress",
    "onModelError",
    "onServerError",
}
for callback in callbacks:
    if not re.search(rf"\b{re.escape(callback)}\b", js):
        fail(f"Missing JavaScript callback: {callback}")
    if f'callShell("{callback}"' not in kotlin:
        # Model/error callbacks can be forwarded via the bridge's generic callback path.
        if callback not in {"onModelError", "onServerError"}:
            fail(f"Missing Kotlin callback dispatch: {callback}")

if "llama-integration.js" in kotlin or "injectLlamaNavigation" in kotlin:
    fail("Legacy DOM-injection integration is still referenced.")
if "HamrahBoot" in js or "HamrahBoot" in kotlin:
    fail("Legacy single-page boot controller is still referenced.")

required_engine_flags = (
    '"--host"',
    '"--port"',
    '"--ctx-size"',
    '"--n-predict"',
    '"--temp"',
    '"--top-p"',
    '"--repeat-penalty"',
    '"--threads"',
    '"--threads-batch"',
)
for flag in required_engine_flags:
    if flag not in kotlin:
        fail(f"Missing llama-server argument mapping: {flag}")

if "127.0.0.1" not in kotlin or "SERVER_PORT" not in kotlin:
    fail("The embedded server is not explicitly bound to loopback.")

if '.putString("last_model_name", modelDestination.name)' not in kotlin:
    fail("The selected model identifier must match the private GGUF filename.")

if "loadModel(selectedModel)" not in js:
    fail("The Chat landing screen cannot start the previously selected model.")

if "upstream-mode" not in js or "body.upstream-mode" not in css:
    fail("Upstream chat/settings pages must use the single-sidebar layout.")

if "activityDestroyed = true" not in kotlin or "engineExecutor.execute { stopServerQuietly() }" not in kotlin:
    fail("Activity shutdown must cancel pending work and stop the native server off the UI thread.")

print(
    "HamrahAI UI smoke checks passed: "
    f"{len(parser.ids)} unique IDs, {len(parser.sections)} sections, "
    f"{len(callbacks)} native callbacks."
)
