HamrahAI UI stylesheet repair

This patch restores the original complete styles.css from HamrahAI-source.tar.gz
and appends the inference/chat styles plus readability improvements.

It intentionally does not replace app.js, index.html, Kotlin, C++, CMake, or Gradle.
The inference integration and chat behavior remain unchanged.

Apply from the repository root:
  tar -xzf /d/Downloads/HamrahAI-ui-fix.tar.gz
  git diff -- app/src/main/assets/styles.css
  git add app/src/main/assets/styles.css
  git commit -m "Restore original UI styling and polish local chat"
  git push origin main

Then download the new GitHub Actions APK and install it with:
  adb install -r "D:\Downloads\HamrahAI-debug\app-debug.apk"
