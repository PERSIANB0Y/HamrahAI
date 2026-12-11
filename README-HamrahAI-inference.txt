HAMRAH AI - FIRST LOCAL GGUF INFERENCE INTEGRATION

Targets the llama.cpp submodule commit:
b03a763b5bb0d967ca55f371fc2e671c30615855

WHAT THIS PATCH ADDS
- Android Storage Access Framework picker for a single-file .gguf model.
- Copies the selected model into the app's private files/models directory.
- Loads the model with llama.cpp through JNI.
- Runs CPU inference on arm64-v8a.
- Uses the model's GGUF chat template when available.
- Streams generated UTF-8 text pieces into the existing WebView UI.
- Keeps a small in-memory conversation history while the process remains alive.
- Stops generation through an atomic native cancellation flag.

IMPORTANT LIMITATIONS
- CPU-only for this first implementation. Vulkan/GPU offload is not enabled.
- Single-file GGUF only. Split GGUF sets are not yet handled by the file picker.
- Model import copies the model into app-private storage, so it temporarily needs enough free storage for that copy. Uninstalling the app removes this private copy.
- Default context is 2048 tokens, maximum output is 256 tokens, and thread count is capped at 4.
- This patch does not implement a LAN HTTP server, distributed job scheduling, accounts, or rewards.
- Actual memory use depends on the model architecture, quantization, context, and Android device. Start with a small GGUF model suitable for the phone.

APPLY ON WINDOWS WITH GIT BASH
1. Extract this patch archive into the existing repository folder:
   D:/projects/HamrahAI
   Allow it to overwrite the listed files.

2. In Git Bash:
   cd /d/projects/HamrahAI
   git status
   git add app/src/main/cpp/CMakeLists.txt \
           app/src/main/cpp/native-lib.cpp \
           app/src/main/java/ir/hamrahai/node/MainActivity.kt \
           app/src/main/assets/index.html \
           app/src/main/assets/app.js \
           app/src/main/assets/styles.css
   git commit -m "Add on-device GGUF inference and streaming chat"
   git push origin main

3. Wait for GitHub Actions. If the build fails, send the complete failed step log.

4. Download the new HamrahAI-debug artifact and install it:
   adb install -r app-debug.apk

5. Open HamrahAI > Local AI > Choose GGUF model. Pick a small, single-file
   GGUF model, wait for loading to finish, then send a test prompt.

Do not remove or re-add the llama.cpp submodule. The patch assumes it remains at:
app/src/main/cpp/llama.cpp
