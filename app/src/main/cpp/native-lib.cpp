#include <jni.h>
#include <mutex>
#include "llama.h"

extern "C"
JNIEXPORT jstring JNICALL
Java_ir_hamrahai_node_MainActivity_nativeLlamaInfo(
    JNIEnv* env,
    jobject /* thiz */
) {
    static std::once_flag initFlag;

    std::call_once(initFlag, []() {
        llama_backend_init();
    });

    const char* info = llama_print_system_info();

    return env->NewStringUTF(
        info ? info : "llama.cpp initialized"
    );
}
