/**
 * HamrahAI Web UI
 * Small, dependency-free controller for navigation, model state and chat.
 * Token updates are coalesced to animation frames to avoid per-token layout work.
 */
(() => {
    "use strict";

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    const ui = {
        pages: $$(".page"),
        navItems: $$(".nav-item"),
        navigation: $$("[data-page]"),
        content: $("#app-content"),
        chooseModel: $("#chooseModelButton"),
        chatForm: $("#chatForm"),
        chatInput: $("#chatInput"),
        chatMessages: $("#chatMessages"),
        send: $("#sendButton"),
        stop: $("#stopButton"),
        chatEmpty: $("#chatEmpty"),
        modelTitle: $("#modelTitle"),
        modelDetails: $("#modelDetails"),
        engineState: $("#engineState"),
        progressWrap: $("#modelProgressWrap"),
        progressBar: $("#modelProgressBar"),
        progressText: $("#modelProgressText"),
        homeModel: $("#homeModelStatus"),
        homeEngine: $("#homeEngineStatus")
    };

    const state = {
        modelReady: false,
        generating: false,
        assistantContent: null,
        pendingTokens: "",
        tokenFrame: 0,
        followOutput: true,
        maxVisibleMessages: 52
    };

    function showPage(pageName) {
        const target = document.getElementById(pageName);
        if (!target) return;

        ui.pages.forEach(page => page.classList.toggle("active", page === target));
        ui.navItems.forEach(item => {
            const active = item.dataset.page === pageName;
            item.classList.toggle("active", active);
            if (active) item.setAttribute("aria-current", "page");
            else item.removeAttribute("aria-current");
        });

        if (ui.content) ui.content.scrollTo({ top: 0, behavior: "auto" });
        if (pageName === "local") requestAnimationFrame(scrollChatToBottom);
    }

    function setModelState(title, details, status) {
        ui.modelTitle.textContent = title;
        ui.modelDetails.textContent = details;
        ui.engineState.textContent = status;
    }

    function setGenerating(active) {
        state.generating = active;
        ui.send.disabled = !state.modelReady || active;
        ui.stop.hidden = !active;
        ui.stop.disabled = false;
        ui.stop.textContent = "توقف";
        ui.chatInput.setAttribute("aria-busy", String(active));
        // Keep the composer editable while inference runs, so the next prompt can be prepared.
        ui.chatInput.disabled = false;
    }

    function isNearBottom(element, threshold = 88) {
        return element.scrollHeight - element.scrollTop - element.clientHeight < threshold;
    }

    function scrollChatToBottom() {
        if (state.followOutput) ui.chatMessages.scrollTop = ui.chatMessages.scrollHeight;
    }

    function addMessage(role, text) {
        if (ui.chatEmpty && ui.chatEmpty.isConnected) ui.chatEmpty.remove();

        const message = document.createElement("article");
        message.className = "chat-message " + role;

        const label = document.createElement("small");
        label.className = "message-label";
        label.textContent = role === "user" ? "شما" : role === "error" ? "خطا" : "همراه AI";

        const content = document.createElement("div");
        content.className = "message-content";
        content.textContent = text || "";
        message.append(label, content);
        ui.chatMessages.appendChild(message);

        while (ui.chatMessages.querySelectorAll(".chat-message").length > state.maxVisibleMessages) {
            const oldest = ui.chatMessages.querySelector(".chat-message");
            if (!oldest || oldest === message) break;
            oldest.remove();
        }

        state.followOutput = true;
        scrollChatToBottom();
        return content;
    }

    function flushTokens() {
        state.tokenFrame = 0;
        if (!state.pendingTokens) return;
        const chunk = state.pendingTokens;
        state.pendingTokens = "";
        if (!state.assistantContent || !state.assistantContent.isConnected) {
            state.assistantContent = addMessage("assistant", "");
        }
        state.assistantContent.append(document.createTextNode(chunk));
        scrollChatToBottom();
    }

    function receiveToken(token) {
        if (!token) return;
        state.pendingTokens += token;
        if (!state.tokenFrame) state.tokenFrame = requestAnimationFrame(flushTokens);
    }

    function finishGeneration() {
        if (state.tokenFrame) cancelAnimationFrame(state.tokenFrame);
        state.tokenFrame = 0;
        flushTokens();
        state.assistantContent = null;
        setGenerating(false);
    }

    function onSend(event) {
        event.preventDefault();
        if (!state.modelReady || state.generating) return;

        const prompt = ui.chatInput.value.trim();
        if (!prompt) return;

        state.followOutput = true;
        addMessage("user", prompt);
        state.assistantContent = addMessage("assistant", "");
        ui.chatInput.value = "";
        resizeComposer();
        setGenerating(true);

        const bridge = window.HamrahAndroid;
        if (!bridge || typeof bridge.generate !== "function") {
            setGenerating(false);
            if (state.assistantContent && !state.assistantContent.textContent) {
                state.assistantContent.closest(".chat-message")?.remove();
            }
            state.assistantContent = null;
            addMessage("error", "ارتباط با بخش Android برقرار نیست.");
            return;
        }

        try {
            bridge.generate(prompt);
        } catch (_) {
            setGenerating(false);
            if (state.assistantContent && !state.assistantContent.textContent) {
                state.assistantContent.closest(".chat-message")?.remove();
            }
            state.assistantContent = null;
            addMessage("error", "ارسال پیام به موتور محلی ناموفق بود. دوباره تلاش کن.");
        }
    }

    function resizeComposer() {
        ui.chatInput.style.height = "auto";
        ui.chatInput.style.height = Math.min(ui.chatInput.scrollHeight, 180) + "px";
    }

    function onComposerFocus() {
        window.setTimeout(() => {
            const viewportBottom = window.visualViewport
                ? window.visualViewport.offsetTop + window.visualViewport.height
                : window.innerHeight;
            const rect = ui.chatInput.getBoundingClientRect();
            if (rect.bottom > viewportBottom - 14 && ui.content) {
                ui.content.scrollTop += rect.bottom - viewportBottom + 24;
            }
        }, 140);
    }

    ui.navigation.forEach(button => {
        button.addEventListener("click", () => showPage(button.dataset.page));
    });

    ui.chatForm.addEventListener("submit", onSend);
    ui.chatInput.addEventListener("input", resizeComposer);
    ui.chatInput.addEventListener("focus", onComposerFocus);
    ui.chatMessages.addEventListener("scroll", () => {
        state.followOutput = isNearBottom(ui.chatMessages);
    }, { passive: true });

    ui.chooseModel.addEventListener("click", () => {
        const bridge = window.HamrahAndroid;
        if (bridge && typeof bridge.pickModel === "function") bridge.pickModel();
        else setModelState("پل Android در دسترس نیست", "برنامه را دوباره اجرا کن.", "خطا");
    });

    ui.stop.addEventListener("click", () => {
        const bridge = window.HamrahAndroid;
        if (bridge && typeof bridge.stopGeneration === "function") bridge.stopGeneration();
        ui.stop.disabled = true;
        ui.stop.textContent = "در حال توقف…";
    });

    window.addEventListener("resize", onComposerFocus, { passive: true });
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", onComposerFocus, { passive: true });
    }

    // Narrow, explicit bridge surface called by MainActivity.
    window.HamrahUI = Object.freeze({
        showPage,

        onNativeReady(info) {
            setModelState("موتور llama.cpp آماده است", info, "آماده");
        },

        onNativeError(message) {
            setModelState("موتور native در دسترس نیست", message, "خطا");
            ui.homeEngine.textContent = "خطا";
        },

        onModelLoading(message) {
            state.modelReady = false;
            setGenerating(false);
            setModelState("در حال بارگذاری مدل", message, "در حال کار");
            ui.homeModel.textContent = "در حال بارگذاری مدل…";
            ui.homeEngine.textContent = "در حال بارگذاری";
            ui.progressWrap.hidden = false;
            ui.progressText.textContent = message;
            ui.progressBar.style.width = "8%";
        },

        onModelCopyProgress(percentText) {
            const percent = Math.max(0, Math.min(100, Number(percentText) || 0));
            ui.progressWrap.hidden = false;
            ui.progressBar.style.width = percent + "%";
            ui.progressText.textContent = "کپی مدل: " + percent + "%";
        },

        onModelLoaded(name, details) {
            state.modelReady = true;
            setGenerating(false);
            setModelState(name, details, "مدل آماده است");
            ui.homeModel.textContent = "مدل آمادهٔ اجرا: " + name;
            ui.homeEngine.textContent = "آماده";
            ui.progressWrap.hidden = true;
        },

        onModelError(message) {
            state.modelReady = false;
            setGenerating(false);
            setModelState("بارگذاری مدل ناموفق بود", message, "خطا");
            ui.homeModel.textContent = "خطا در بارگذاری مدل";
            ui.homeEngine.textContent = "خطا";
            ui.progressWrap.hidden = true;
            addMessage("error", message);
        },

        onToken: receiveToken,

        onGenerationComplete() {
            finishGeneration();
        },

        onGenerationError(message) {
            const unfinished = state.assistantContent;
            finishGeneration();
            if (unfinished && !unfinished.textContent) {
                unfinished.closest(".chat-message")?.remove();
            }
            state.assistantContent = null;
            addMessage("error", message);
        }
    });
})();