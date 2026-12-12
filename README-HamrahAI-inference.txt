HAMRAH AI — SINGLE-SCREEN LLAMA.CPP CHAT

Pinned llama.cpp submodule:
b03a763b5bb0d967ca55f371fc2e671c30615855

ARCHITECTURE
- The Android ARM64 APK builds llama.cpp into libhamrahai-native.so.
- The upstream llama-server implementation runs in-process on a native thread.
- The app UI is a single local WebView page from app/src/main/assets. It does not load the llama-server root page and does not embed an iframe.
- The app sends chat history to http://127.0.0.1:8080/v1/chat/completions through a native Android HTTP bridge and streams SSE tokens back into the WebView.
- GGUF files are copied into filesDir/models using a temporary partial file and an atomic-style rename/backup flow.
- The server binds to 127.0.0.1 only and is not exposed to the LAN.

MODEL SETTINGS
Defaults passed to llama-server:
  --host 127.0.0.1
  --port 8080
  --ctx-size 8192
  --n-predict 6000
  --temp 0.75
  --top-p 0.9
  --repeat-penalty 1.1
  --threads <device setting>
  --threads-batch <device setting>

The defaults are intentionally conservative starting values, not a promise that every model fits every device. Context and model size determine RAM requirements. Vulkan is disabled; Arm CPU kernels including KleidiAI are enabled where supported.

BUILD
- Clone with submodules: git clone --recursive ...
- Install Android SDK platform 35, NDK 27.2.12479018, CMake 3.22.1, JDK 17, and Gradle 8.11.1.
- Build an optimized test APK: gradle --no-daemon clean assembleRelease
- CI runs JavaScript syntax checks, structural chat/native-bridge checks, and the Android Release build.

INFERENCE FLOW
1. The Android document picker selects a single-file .gguf.
2. HamrahAI copies it to private app storage and verifies the copy completed.
3. The app starts the embedded llama_server with the absolute private model path.
4. Readiness is determined from the server health endpoint, not from its web UI root.
5. The chat bridge posts OpenAI-compatible chat messages to /v1/chat/completions and forwards streamed content tokens to the local chat UI.

LIMITATIONS
- Only single-file GGUF import is implemented; split GGUF support is not included.
- Vulkan/GPU offload is not enabled.
- Actual load success, sustained generation speed, RAM use and thermal behavior must be tested on the target handset and chosen GGUF.
- The CI release APK is signed with the standard debug key for testing. A production release requires a private signing key.
