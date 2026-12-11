(function () {
    "use strict";

    const pages = document.querySelectorAll(".page");
    const navigationButtons = document.querySelectorAll("[data-page]");
    const chooseModelButton = document.getElementById("chooseModelButton");
    const chatForm = document.getElementById("chatForm");
    const chatInput = document.getElementById("chatInput");
    const chatMessages = document.getElementById("chatMessages");
    const sendButton = document.getElementById("sendButton");
    const stopButton = document.getElementById("stopButton");
    const chatEmpty = document.getElementById("chatEmpty");

    let modelReady = false;
    let generating = false;
    let currentAssistantNode = null;

    function showPage(pageName) {
        const target = document.getElementById(pageName);
        if (!target) return;

        pages.forEach(page => page.classList.toggle("active", page.id === pageName));
        document.querySelectorAll(".nav-item").forEach(button => {
            button.classList.toggle("active", button.dataset.page === pageName);
        });

        const scroller = document.getElementById("app-content");
        if (scroller) scroller.scrollTo({ top: 0, behavior: "auto" });
        window.setTimeout(() => { if (pageName === "local") keepChatVisible(); }, 80);
    }

    navigationButtons.forEach(button => {
        button.addEventListener("click", () => showPage(button.dataset.page));
    });

    function keepChatVisible() {
        if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function scrollFocusedInputIntoView() {
        window.setTimeout(() => {
            const scroller = document.getElementById("app-content");
            if (!scroller || !chatInput) return;
            const rect = chatInput.getBoundingClientRect();
            const viewportBottom = window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height : window.innerHeight;
            if (rect.bottom > viewportBottom - 16) scroller.scrollTop += rect.bottom - viewportBottom + 24;
        }, 180);
    }

    chatInput.addEventListener("focus", scrollFocusedInputIntoView);
    window.addEventListener("resize", scrollFocusedInputIntoView);
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", scrollFocusedInputIntoView);
        window.visualViewport.addEventListener("scroll", scrollFocusedInputIntoView);
    }

    function setModelState(title, details, state) {
        document.getElementById("modelTitle").textContent = title;
        document.getElementById("modelDetails").textContent = details;
        document.getElementById("engineState").textContent = state;
    }

    function setGenerating(value) {
        generating = value;
        sendButton.disabled = !modelReady || generating;
        stopButton.hidden = !generating;
        chatInput.disabled = generating;
    }

    function addMessage(role, text) {
        if (chatEmpty) chatEmpty.remove();
        const message = document.createElement("div");
        message.className = "chat-message " + role;
        const label = document.createElement("small");
        label.className = "message-label";
        label.textContent = role === "user" ? "شما" : (role === "error" ? "خطا" : "همراه AI");
        const content = document.createElement("div");
        content.className = "message-content";
        content.textContent = text || "";
        message.append(label, content);
        chatMessages.appendChild(message);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        return content;
    }

    function onSend(event) {
        event.preventDefault();
        if (!modelReady || generating) return;
        const prompt = chatInput.value.trim();
        if (!prompt) return;

        addMessage("user", prompt);
        currentAssistantNode = addMessage("assistant", "");
        chatInput.value = "";
        setGenerating(true);

        if (!window.HamrahAndroid || typeof window.HamrahAndroid.generate !== "function") {
            setGenerating(false);
            addMessage("error", "ارتباط با بخش Android برقرار نیست.");
            return;
        }
        window.HamrahAndroid.generate(prompt);
    }

    chatForm.addEventListener("submit", onSend);
    chooseModelButton.addEventListener("click", () => {
        if (window.HamrahAndroid && typeof window.HamrahAndroid.pickModel === "function") {
            window.HamrahAndroid.pickModel();
        } else {
            setModelState("پل Android در دسترس نیست", "برنامه را دوباره اجرا کن.", "خطا");
        }
    });

    stopButton.addEventListener("click", () => {
        if (window.HamrahAndroid) window.HamrahAndroid.stopGeneration();
        stopButton.disabled = true;
        stopButton.textContent = "در حال توقف…";
    });

    window.HamrahUI = {
        showPage,

        onNativeReady(info) {
            setModelState("موتور llama.cpp آماده است", info, "آماده");
        },

        onNativeError(message) {
            setModelState("موتور native در دسترس نیست", message, "خطا");
            document.getElementById("homeEngineStatus").textContent = "خطا";
        },

        onModelLoading(message) {
            modelReady = false;
            setGenerating(false);
            setModelState("در حال بارگذاری مدل", message, "در حال کار");
            document.getElementById("homeModelStatus").textContent = "در حال بارگذاری مدل…";
            document.getElementById("homeEngineStatus").textContent = "در حال بارگذاری";
            document.getElementById("modelProgressWrap").hidden = false;
            document.getElementById("modelProgressText").textContent = message;
            document.getElementById("modelProgressBar").style.width = "8%";
        },

        onModelCopyProgress(percentText) {
            const percent = Math.max(0, Math.min(100, Number(percentText) || 0));
            document.getElementById("modelProgressWrap").hidden = false;
            document.getElementById("modelProgressBar").style.width = percent + "%";
            document.getElementById("modelProgressText").textContent = "کپی مدل: " + percent + "%";
        },

        onModelLoaded(name, details) {
            modelReady = true;
            setGenerating(false);
            setModelState(name, details, "مدل آماده است");
            document.getElementById("homeModelStatus").textContent = "مدل آمادهٔ اجرا: " + name;
            document.getElementById("homeEngineStatus").textContent = "آماده";
            document.getElementById("modelProgressWrap").hidden = true;
            sendButton.disabled = false;
        },

        onModelError(message) {
            modelReady = false;
            setGenerating(false);
            setModelState("بارگذاری مدل ناموفق بود", message, "خطا");
            document.getElementById("homeModelStatus").textContent = "خطا در بارگذاری مدل";
            document.getElementById("homeEngineStatus").textContent = "خطا";
            document.getElementById("modelProgressWrap").hidden = true;
            addMessage("error", message);
        },

        onToken(token) {
            if (!currentAssistantNode) currentAssistantNode = addMessage("assistant", "");
            currentAssistantNode.textContent += token;
            chatMessages.scrollTop = chatMessages.scrollHeight;
        },

        onGenerationComplete() {
            setGenerating(false);
            stopButton.disabled = false;
            stopButton.textContent = "توقف";
            currentAssistantNode = null;
            chatInput.disabled = false;
            chatInput.focus();
        },

        onGenerationError(message) {
            setGenerating(false);
            stopButton.disabled = false;
            stopButton.textContent = "توقف";
            if (currentAssistantNode && !currentAssistantNode.textContent) {
                currentAssistantNode.parentElement.remove();
            }
            currentAssistantNode = null;
            addMessage("error", message);
            chatInput.disabled = false;
        }
    };
})();
