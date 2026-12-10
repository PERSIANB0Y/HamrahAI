#include <jni.h>
#include <android/log.h>

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <string>
#include <utility>
#include <vector>

#include "llama.h"

#define LOG_TAG "HamrahAI-Native"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {
std::once_flag g_backend_once;
std::mutex g_engine_mutex;
std::atomic<bool> g_stop_requested{false};
llama_model * g_model = nullptr;
llama_context * g_context = nullptr;
std::vector<std::pair<std::string, std::string>> g_history;

void ensure_backend() {
    std::call_once(g_backend_once, []() {
        llama_backend_init();
        LOGI("llama.cpp backend initialized: %s", llama_print_system_info());
    });
}

void unload_locked() {
    if (g_context) {
        llama_free(g_context);
        g_context = nullptr;
    }
    if (g_model) {
        llama_model_free(g_model);
        g_model = nullptr;
    }
    g_history.clear();
}

jstring make_ascii_string(JNIEnv * env, const std::string & value) {
    return env->NewStringUTF(value.c_str());
}

// Convert only complete UTF-8 sequences to UTF-16. Token boundaries can split
// a multi-byte character, so incomplete trailing bytes stay in pending_utf8.
size_t utf8_to_utf16_prefix(const std::string & input, std::vector<jchar> & output) {
    size_t i = 0;
    while (i < input.size()) {
        const unsigned char c0 = static_cast<unsigned char>(input[i]);
        uint32_t cp = 0;
        size_t count = 0;

        if (c0 < 0x80) {
            cp = c0;
            count = 1;
        } else if ((c0 & 0xE0) == 0xC0) {
            cp = c0 & 0x1F;
            count = 2;
        } else if ((c0 & 0xF0) == 0xE0) {
            cp = c0 & 0x0F;
            count = 3;
        } else if ((c0 & 0xF8) == 0xF0) {
            cp = c0 & 0x07;
            count = 4;
        } else {
            output.push_back(static_cast<jchar>(0xFFFD));
            ++i;
            continue;
        }

        if (i + count > input.size()) break;

        bool valid = true;
        for (size_t j = 1; j < count; ++j) {
            const unsigned char cx = static_cast<unsigned char>(input[i + j]);
            if ((cx & 0xC0) != 0x80) {
                valid = false;
                break;
            }
            cp = (cp << 6) | (cx & 0x3F);
        }

        if (!valid || (count == 2 && cp < 0x80) ||
            (count == 3 && cp < 0x800) ||
            (count == 4 && cp < 0x10000) ||
            cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) {
            output.push_back(static_cast<jchar>(0xFFFD));
            ++i;
            continue;
        }

        if (cp <= 0xFFFF) {
            output.push_back(static_cast<jchar>(cp));
        } else {
            cp -= 0x10000;
            output.push_back(static_cast<jchar>(0xD800 + (cp >> 10)));
            output.push_back(static_cast<jchar>(0xDC00 + (cp & 0x3FF)));
        }
        i += count;
    }
    return i;
}

void emit_utf8(JNIEnv * env, jobject callback, jmethodID on_token,
               std::string & pending_utf8, bool flush_incomplete = false) {
    std::vector<jchar> utf16;
    const size_t consumed = utf8_to_utf16_prefix(pending_utf8, utf16);

    if (consumed > 0) {
        jstring piece = env->NewString(utf16.data(), static_cast<jsize>(utf16.size()));
        if (piece) {
            env->CallVoidMethod(callback, on_token, piece);
            env->DeleteLocalRef(piece);
        }
        pending_utf8.erase(0, consumed);
    }

    if (flush_incomplete && !pending_utf8.empty()) {
        const jchar replacement = static_cast<jchar>(0xFFFD);
        jstring piece = env->NewString(&replacement, 1);
        if (piece) {
            env->CallVoidMethod(callback, on_token, piece);
            env->DeleteLocalRef(piece);
        }
        pending_utf8.clear();
    }
}

void callback_error(JNIEnv * env, jobject callback, jmethodID on_error,
                    const std::string & message) {
    jstring text = make_ascii_string(env, message);
    if (text) {
        env->CallVoidMethod(callback, on_error, text);
        env->DeleteLocalRef(text);
    }
}

std::string fallback_prompt(const std::vector<std::pair<std::string, std::string>> & history,
                            const std::string & user_text) {
    std::string prompt = "You are a helpful assistant.\n";
    for (const auto & item : history) {
        prompt += "User: " + item.first + "\nAssistant: " + item.second + "\n";
    }
    prompt += "User: " + user_text + "\nAssistant:";
    return prompt;
}

std::string build_prompt(const std::vector<std::pair<std::string, std::string>> & history,
                         const std::string & user_text) {
    const char * tmpl = llama_model_chat_template(g_model, nullptr);
    if (!tmpl) return fallback_prompt(history, user_text);

    std::vector<std::pair<std::string, std::string>> all_messages;
    all_messages.reserve(history.size() + 2);
    all_messages.emplace_back("system", "You are a helpful assistant.");
    for (const auto & item : history) {
        all_messages.emplace_back("user", item.first);
        all_messages.emplace_back("assistant", item.second);
    }
    all_messages.emplace_back("user", user_text);

    std::vector<llama_chat_message> messages;
    messages.reserve(all_messages.size());
    for (const auto & item : all_messages) {
        messages.push_back({item.first.c_str(), item.second.c_str()});
    }

    size_t total_chars = 0;
    for (const auto & item : all_messages) {
        total_chars += item.first.size() + item.second.size();
    }
    size_t capacity = std::max<size_t>(2048, total_chars * 2 + 1024);
    capacity = std::min<size_t>(capacity, static_cast<size_t>(INT32_MAX - 1));
    std::vector<char> buffer(capacity, '\0');

    int32_t written = llama_chat_apply_template(
        tmpl, messages.data(), messages.size(), true,
        buffer.data(), static_cast<int32_t>(buffer.size()));

    if (written < 0) return fallback_prompt(history, user_text);
    if (static_cast<size_t>(written) >= buffer.size()) {
        buffer.resize(static_cast<size_t>(written) + 1, '\0');
        written = llama_chat_apply_template(
            tmpl, messages.data(), messages.size(), true,
            buffer.data(), static_cast<int32_t>(buffer.size()));
        if (written < 0) return fallback_prompt(history, user_text);
    }
    return std::string(buffer.data(), static_cast<size_t>(written));
}

bool tokenize_prompt(const llama_vocab * vocab, const std::string & prompt,
                     std::vector<llama_token> & tokens) {
    const int32_t required = llama_tokenize(
        vocab, prompt.data(), static_cast<int32_t>(prompt.size()),
        nullptr, 0, true, true);

    if (required == INT32_MIN || required >= 0) return false;
    const int32_t count = -required;
    if (count <= 0) return false;

    tokens.resize(static_cast<size_t>(count));
    const int32_t actual = llama_tokenize(
        vocab, prompt.data(), static_cast<int32_t>(prompt.size()),
        tokens.data(), count, true, true);
    if (actual < 0) return false;
    tokens.resize(static_cast<size_t>(actual));
    return !tokens.empty();
}
} // namespace

extern "C" JNIEXPORT jstring JNICALL
Java_ir_hamrahai_node_MainActivity_nativeLlamaInfo(JNIEnv * env, jobject) {
    ensure_backend();
    const char * info = llama_print_system_info();
    return env->NewStringUTF(info ? info : "llama.cpp backend ready");
}

extern "C" JNIEXPORT jstring JNICALL
Java_ir_hamrahai_node_MainActivity_nativeLoadModel(
    JNIEnv * env, jobject, jstring model_path, jint context_size, jint threads) {
    if (!model_path) return env->NewStringUTF("ERROR: Model path is empty.");

    const char * path_chars = env->GetStringUTFChars(model_path, nullptr);
    if (!path_chars) return env->NewStringUTF("ERROR: Could not read model path.");
    const std::string path(path_chars);
    env->ReleaseStringUTFChars(model_path, path_chars);

    std::lock_guard<std::mutex> lock(g_engine_mutex);
    ensure_backend();
    unload_locked();
    g_stop_requested.store(false);

    llama_model_params model_params = llama_model_default_params();
    model_params.n_gpu_layers = 0; // CPU-only first implementation.
    g_model = llama_model_load_from_file(path.c_str(), model_params);
    if (!g_model) {
        LOGE("Failed to load GGUF model: %s", path.c_str());
        return env->NewStringUTF("ERROR: llama.cpp could not load this GGUF file. Check that it is a supported, single-file GGUF and that the phone has enough free RAM.");
    }

    llama_context_params context_params = llama_context_default_params();
    const uint32_t safe_context = static_cast<uint32_t>(std::max(512, std::min(8192, static_cast<int>(context_size))));
    const int32_t safe_threads = std::max(1, std::min(8, static_cast<int>(threads)));
    context_params.n_ctx = safe_context;
    context_params.n_batch = std::min<uint32_t>(512, safe_context);
    context_params.n_ubatch = std::min<uint32_t>(512, safe_context);
    context_params.n_threads = safe_threads;
    context_params.n_threads_batch = safe_threads;

    g_context = llama_init_from_model(g_model, context_params);
    if (!g_context) {
        unload_locked();
        return env->NewStringUTF("ERROR: Could not create the inference context. Try a smaller context size or a smaller model.");
    }

    char description[256] = {0};
    llama_model_desc(g_model, description, sizeof(description));
    const std::string result = std::string("Loaded: ") + description +
        " | context=" + std::to_string(llama_n_ctx(g_context)) +
        " | threads=" + std::to_string(safe_threads) +
        " | backend=CPU";
    LOGI("%s", result.c_str());
    return make_ascii_string(env, result);
}

extern "C" JNIEXPORT void JNICALL
Java_ir_hamrahai_node_MainActivity_nativeGenerate(
    JNIEnv * env, jobject, jstring user_prompt, jint max_tokens, jobject callback) {
    if (!callback) return;

    jclass callback_class = env->GetObjectClass(callback);
    jmethodID on_token = env->GetMethodID(callback_class, "onToken", "(Ljava/lang/String;)V");
    jmethodID on_complete = env->GetMethodID(callback_class, "onComplete", "()V");
    jmethodID on_error = env->GetMethodID(callback_class, "onError", "(Ljava/lang/String;)V");
    if (!on_token || !on_complete || !on_error) {
        if (env->ExceptionCheck()) env->ExceptionClear();
        env->DeleteLocalRef(callback_class);
        return;
    }

    if (!user_prompt) {
        callback_error(env, callback, on_error, "Prompt is empty.");
        env->DeleteLocalRef(callback_class);
        return;
    }

    const char * prompt_chars = env->GetStringUTFChars(user_prompt, nullptr);
    if (!prompt_chars) {
        callback_error(env, callback, on_error, "Could not read the prompt.");
        env->DeleteLocalRef(callback_class);
        return;
    }
    const std::string user_text(prompt_chars);
    env->ReleaseStringUTFChars(user_prompt, prompt_chars);

    std::lock_guard<std::mutex> lock(g_engine_mutex);
    if (!g_model || !g_context) {
        callback_error(env, callback, on_error, "No model is loaded. Choose a GGUF model first.");
        env->DeleteLocalRef(callback_class);
        return;
    }

    g_stop_requested.store(false);
    const int32_t output_limit = std::max(1, std::min(1024, static_cast<int>(max_tokens)));
    const llama_vocab * vocab = llama_model_get_vocab(g_model);
    std::vector<llama_token> prompt_tokens;
    std::string formatted_prompt;

    // Drop oldest turns if needed to fit the active context window.
    while (true) {
        formatted_prompt = build_prompt(g_history, user_text);
        if (!tokenize_prompt(vocab, formatted_prompt, prompt_tokens)) {
            callback_error(env, callback, on_error, "Could not tokenize this prompt. Try shorter text.");
            env->DeleteLocalRef(callback_class);
            return;
        }
        const uint32_t context_limit = llama_n_ctx(g_context);
        if (prompt_tokens.size() + static_cast<size_t>(output_limit) <= context_limit) break;
        if (g_history.empty()) {
            callback_error(env, callback, on_error, "Prompt is too long for this model's context size.");
            env->DeleteLocalRef(callback_class);
            return;
        }
        g_history.erase(g_history.begin());
    }

    llama_memory_clear(llama_get_memory(g_context), true);
    const uint32_t batch_limit = std::max<uint32_t>(1, llama_n_batch(g_context));
    for (size_t offset = 0; offset < prompt_tokens.size();) {
        const int32_t count = static_cast<int32_t>(std::min<size_t>(batch_limit, prompt_tokens.size() - offset));
        llama_batch batch = llama_batch_get_one(prompt_tokens.data() + offset, count);
        const int result = llama_decode(g_context, batch);
        if (result != 0) {
            callback_error(env, callback, on_error, "Prompt evaluation failed. Try a smaller context or model.");
            env->DeleteLocalRef(callback_class);
            return;
        }
        offset += static_cast<size_t>(count);
    }

    llama_sampler_chain_params sampler_params = llama_sampler_chain_default_params();
    llama_sampler * sampler = llama_sampler_chain_init(sampler_params);
    if (!sampler) {
        callback_error(env, callback, on_error, "Could not initialize the sampler.");
        env->DeleteLocalRef(callback_class);
        return;
    }
    llama_sampler_chain_add(sampler, llama_sampler_init_top_k(40));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(0.90f, 1));
    llama_sampler_chain_add(sampler, llama_sampler_init_temp(0.70f));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    std::string answer;
    std::string pending_utf8;
    bool decode_failed = false;

    for (int32_t i = 0; i < output_limit && !g_stop_requested.load(); ++i) {
        const llama_token token = llama_sampler_sample(sampler, g_context, -1);
        if (llama_vocab_is_eog(vocab, token)) break;

        char piece_buffer[8192];
        int32_t piece_size = llama_token_to_piece(vocab, token, piece_buffer,
                                                   static_cast<int32_t>(sizeof(piece_buffer)), 0, false);
        if (piece_size < 0) {
            const int32_t needed = -piece_size;
            std::vector<char> large_buffer(static_cast<size_t>(needed) + 1);
            piece_size = llama_token_to_piece(vocab, token, large_buffer.data(), needed, 0, false);
            if (piece_size > 0) {
                pending_utf8.append(large_buffer.data(), static_cast<size_t>(piece_size));
                answer.append(large_buffer.data(), static_cast<size_t>(piece_size));
            }
        } else if (piece_size > 0) {
            pending_utf8.append(piece_buffer, static_cast<size_t>(piece_size));
            answer.append(piece_buffer, static_cast<size_t>(piece_size));
        }
        emit_utf8(env, callback, on_token, pending_utf8, false);

        if (i + 1 < output_limit && !g_stop_requested.load()) {
            llama_batch batch = llama_batch_get_one(const_cast<llama_token *>(&token), 1);
            if (llama_decode(g_context, batch) != 0) {
                decode_failed = true;
                break;
            }
        }
    }

    emit_utf8(env, callback, on_token, pending_utf8, true);
    llama_sampler_free(sampler);

    if (!answer.empty()) {
        g_history.emplace_back(user_text, answer);
        // Bound in-memory history; the oldest turns are trimmed again on context overflow.
        if (g_history.size() > 24) g_history.erase(g_history.begin(), g_history.begin() + 4);
    }

    if (decode_failed) {
        callback_error(env, callback, on_error, "Generation stopped because llama.cpp returned a decode error.");
    } else {
        env->CallVoidMethod(callback, on_complete);
    }

    if (env->ExceptionCheck()) env->ExceptionClear();
    env->DeleteLocalRef(callback_class);
}

extern "C" JNIEXPORT void JNICALL
Java_ir_hamrahai_node_MainActivity_nativeStopGeneration(JNIEnv *, jobject) {
    g_stop_requested.store(true);
}

extern "C" JNIEXPORT void JNICALL
Java_ir_hamrahai_node_MainActivity_nativeUnloadModel(JNIEnv *, jobject) {
    std::lock_guard<std::mutex> lock(g_engine_mutex);
    unload_locked();
}
