#include <jni.h>
#include <android/log.h>

#include <atomic>
#include <exception>
#include <mutex>
#include <string>
#include <thread>
#include <utility>
#include <vector>

// Exported entry points from llama.cpp's tools/server/server.cpp.
// This links the real server implementation into the APK's native library;
// it is not a reimplementation of the HTTP or inference stack.
extern int llama_server(int argc, char ** argv);
extern void llama_server_terminate();

#define LOG_TAG "HamrahAI-Server"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {
std::mutex g_server_mutex;
std::thread g_server_thread;
std::atomic<bool> g_server_running{false};
}

extern "C" JNIEXPORT jboolean JNICALL
Java_ir_hamrahai_node_MainActivity_nativeStartServer(
        JNIEnv * env, jobject, jobjectArray java_args) {
    if (java_args == nullptr) return JNI_FALSE;

    const jsize count = env->GetArrayLength(java_args);
    if (count < 2) return JNI_FALSE;

    std::vector<std::string> arguments;
    arguments.reserve(static_cast<size_t>(count));

    for (jsize i = 0; i < count; ++i) {
        auto value = static_cast<jstring>(env->GetObjectArrayElement(java_args, i));
        if (value == nullptr) return JNI_FALSE;

        const char * chars = env->GetStringUTFChars(value, nullptr);
        if (chars == nullptr) {
            env->DeleteLocalRef(value);
            return JNI_FALSE;
        }

        arguments.emplace_back(chars);
        env->ReleaseStringUTFChars(value, chars);
        env->DeleteLocalRef(value);
    }

    std::lock_guard<std::mutex> lock(g_server_mutex);

    if (g_server_running.load()) {
        LOGE("A llama-server instance is already running");
        return JNI_FALSE;
    }

    // Reap the previous thread if the server exited after an initialization error.
    if (g_server_thread.joinable()) {
        g_server_thread.join();
    }

    g_server_running.store(true);
    try {
        g_server_thread = std::thread([args = std::move(arguments)]() mutable {
            std::vector<char *> argv;
            argv.reserve(args.size());
            for (std::string & item : args) {
                argv.push_back(item.data());
            }

            LOGI("Starting embedded llama-server (%zu arguments)", args.size());
            int result = 1;
            try {
                result = llama_server(static_cast<int>(argv.size()), argv.data());
            } catch (const std::exception & error) {
                LOGE("llama-server exception: %s", error.what());
            } catch (...) {
                LOGE("llama-server failed with an unknown exception");
            }

            LOGI("llama-server exited with code %d", result);
            g_server_running.store(false);
        });
    } catch (const std::exception & error) {
        g_server_running.store(false);
        LOGE("Could not start llama-server thread: %s", error.what());
        return JNI_FALSE;
    }

    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_ir_hamrahai_node_MainActivity_nativeServerActive(JNIEnv *, jobject) {
    return g_server_running.load() ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT void JNICALL
Java_ir_hamrahai_node_MainActivity_nativeStopServer(JNIEnv *, jobject) {
    // The upstream server owns model/context teardown and its HTTP server lifecycle.
    // Ask it to shut down through its public in-process termination entry point.
    if (g_server_running.load()) {
        llama_server_terminate();
    }

    std::thread thread_to_join;
    {
        std::lock_guard<std::mutex> lock(g_server_mutex);
        if (g_server_thread.joinable()) {
            thread_to_join = std::move(g_server_thread);
        }
    }

    if (thread_to_join.joinable()) {
        thread_to_join.join();
    }
}
