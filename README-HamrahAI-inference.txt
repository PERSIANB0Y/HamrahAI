HAMRAH AI — EMBEDDED LLAMA-SERVER BUILD

Pinned llama.cpp submodule:
b03a763b5bb0d967ca55f371fc2e671c30615855

ARCHITECTURE
- The APK statically links the pinned llama.cpp sources into libhamrahai-native.so.
- The upstream llama-server implementation runs in-process on a dedicated native thread.
- llama-server serves the upstream Llama Chat web app from http://127.0.0.1:8080/.
- Android WebView opens that local server. HamrahAI adds five app sections around the official chat UI: Chat, Model Manager, Network Jobs, Wallet and Settings.
- Settings has Engine Settings (llama-server parameters) and UI Settings (the upstream Llama Chat settings page).
- Model files are imported as single-file GGUF into filesDir/models. The server binds to 127.0.0.1 only; it is not exposed to the LAN.
- The server's HTTP implementation, model loading, chat completion API, streaming, sampling, and context management are upstream llama.cpp code.

PERFORMANCE BUILD
- Android builds are arm64-v8a and always use CMake Release optimization, including local debug-variant native builds.
- GGML_CPU_KLEIDIAI is enabled to compile Arm-optimized CPU kernels where supported by the device.
- The old hand-written JNI token loop is no longer the active inference path.
- The default engine profile matches the requested CLI values:
    --host 127.0.0.1
    --port 8080
    --ctx-size 8192
    --n-predict 6000
    --temp 0.75
    --top-p 0.9
    --repeat-penalty 1.1
    --threads <device setting>
    --threads-batch <device setting>
- The default output/context values are intentionally editable. Large contexts use more RAM and may cause Android to kill the process on devices with limited memory.
- Vulkan is not enabled in this build. KleidiAI is CPU acceleration, not GPU acceleration.

BUILD
- Clone with submodules: git clone --recursive ...
- Install Android SDK, NDK 27.2.12479018, CMake 3.22.1, JDK 17, and Node.js 22.
- Gradle/CMake invokes npm ci and npm run build to compile the upstream Llama Chat UI into llama-server's embedded assets.
- Build an optimized installable test APK: gradle --no-daemon clean assembleRelease
- CI performs the same release build on pushes and pull requests.

CLI EQUIVALENT
The engine settings screen generates the equivalent of:
  llama-server --model <private-model-path> \
    --host 127.0.0.1 --port 8080 \
    --ctx-size 8192 --n-predict 6000 \
    --temp 0.75 --top-p 0.9 --repeat-penalty 1.1

The server is embedded and starts through llama_server(argc, argv) inside the APK's JNI library. Android does not copy an ELF executable to app storage and try to exec it.

LIMITATIONS THAT REMAIN
- Only single-file GGUF import is implemented; split GGUF support is not included.
- Network Jobs currently has no coordinator, scheduler, or queue backend.
- Wallet/token balance and token price are not fabricated; a real token contract/ledger and price source must be connected before those values can be displayed.
- There is no Vulkan backend in this branch.
- Device token/s should be measured on the same phone, same GGUF, same context, same prompt, same output length, and similar thermal state. The release build and server architecture remove known overheads but do not guarantee a particular tokens/second figure.
- The release APK in CI is signed with the standard debug key for testing. A production release needs a private signing key.
