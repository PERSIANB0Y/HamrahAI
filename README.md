# HamrahAI Android app

HamrahAI is a native Android host for local GGUF inference through llama.cpp, with a WebView-based four-tab interface.

## App sections
- **Chat:** streams real responses from the locally running llama.cpp server.
- **Models:** lists GGUF files stored in the app's private model directory; import, load, and delete use the Android bridge.
- **Activity:** reports the live native engine state, selected model, local host, and port. It does not invent token-speed metrics.
- **Settings:** appearance preferences plus runtime settings passed to the native llama-server and applied by restarting the active model.

## Navigation
- Tap the glass bottom dock to select a section.
- Swipe horizontally across the page area to move between sections. Android WebView uses Touch Events for finger gestures; vertical scrolling and text entry remain native.
- Drag across the dock to scrub between sections; release snaps to the nearest tab.

## Native integration
The UI uses the existing `HamrahAndroid` JavaScript interface. It does not replace the Kotlin activity, JNI layer, GGUF import flow, or llama.cpp server. Chat history is sent to the native OpenAI-compatible `/v1/chat/completions` endpoint and streamed back through `HamrahApp` callbacks.

## Build
Pushes to `main` run the GitHub Actions Android release build. The generated APK is uploaded as the `HamrahAI-release` workflow artifact.
## Android integration
The approved four-tab UI is now wired to the existing native Android bridge:
- Chat streams real responses from the local llama.cpp server.
- Models lists installed GGUF files and supports import, load, and delete through Android.
- Activity shows live native engine status and connection details without fabricated speed readings.
- Settings saves appearance preferences and llama.cpp runtime settings.
- Android WebView touch events handle horizontal page swipes and dock scrubbing while preserving vertical scrolling and editable text.

GitHub Actions builds the Release APK on pushes to `main` and uploads it as the `HamrahAI-release` artifact.
