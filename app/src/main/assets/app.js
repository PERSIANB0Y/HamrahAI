(() => {
    "use strict";

    const SERVER_URL = "http://127.0.0.1:8080/";
    const DEFAULTS = Object.freeze({
        contextSize: 8192,
        predictTokens: 6000,
        threads: 4,
        threadsBatch: 4,
        temperature: 0.75,
        topP: 0.9,
        repeatPenalty: 1.1
    });
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    const ui = {
        menu: $("#menuToggle"),
        drawer: $("#appDrawer"),
        drawerClose: $("#drawerClose"),
        backdrop: $("#drawerBackdrop"),
        badge: $("#serverBadge"),
        topImport: $("#topImportButton"),
        drawerModel: $("#drawerModelName"),
        drawerStatus: $("#drawerEngineStatus"),
        chatWelcome: $("#chatWelcome"),
        welcomeMessage: $("#welcomeMessage"),
        welcomeStart: $("#welcomeStartButton"),
        frame: $("#llamaFrame"),
        modelsScreen: $("#modelsScreen"),
        modelsList: $("#modelsList"),
        modelsEmpty: $("#modelsEmpty"),
        modelsStatus: $("#modelsStatus"),
        settingsScreen: $("#settingsScreen"),
        enginePane: $("#engineSettingsPane"),
        uiPane: $("#uiSettingsPane"),
        toast: $("#toast")
    };

    let currentSection = "chat";
    let settingsTab = "engine";
    let nativeReady = false;
    let engineReady = false;
    let engineLoading = false;
    let modelImporting = false;
    let selectedModel = "";
    let frameRoute = "";
    let toastTimer = 0;
    let menuOpen = false;

    function api() {
        return window.HamrahAndroid || null;
    }

    function safeStorageGet(key, fallback) {
        try {
            return window.localStorage.getItem(key) || fallback;
        } catch (_) {
            return fallback;
        }
    }

    function safeStorageSet(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch (_) {
            // The UI remains usable if WebView storage is unavailable.
        }
    }

    function parseNativeJson(method, fallback) {
        try {
            const bridge = api();
            if (!bridge || typeof bridge[method] !== "function") return fallback;
            const value = bridge[method]();
            return value ? JSON.parse(value) : fallback;
        } catch (error) {
            console.warn("HamrahAI bridge call failed:", method, error);
            return fallback;
        }
    }

    function setBadge(label, state) {
        ui.badge.querySelector("span").textContent = label;
        ui.badge.dataset.state = state || "idle";
        ui.drawerStatus.textContent = label;
    }

    function setMenu(open) {
        const desktop = window.matchMedia("(min-width: 769px)").matches;
        const upstreamMode = currentSection === "chat" ||
            (currentSection === "settings" && settingsTab === "ui" && engineReady);
        menuOpen = desktop && !upstreamMode ? true : Boolean(open);
        document.body.classList.toggle("upstream-mode", upstreamMode);
        ui.drawer.classList.toggle("is-open", menuOpen);
        ui.drawer.setAttribute("aria-hidden", String(!menuOpen));
        ui.drawer.inert = !menuOpen;
        ui.menu.hidden = desktop && !upstreamMode;
        ui.menu.setAttribute("aria-expanded", String(menuOpen));
        ui.menu.setAttribute("aria-label", menuOpen ? "Close app sections" : "Open app sections");
        ui.backdrop.hidden = (desktop && !upstreamMode) || !menuOpen;
    }

    function toast(message) {
        window.clearTimeout(toastTimer);
        ui.toast.textContent = String(message || "");
        ui.toast.hidden = false;
        toastTimer = window.setTimeout(() => {
            ui.toast.hidden = true;
        }, 3600);
    }

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    function formatBytes(value) {
        const bytes = Math.max(0, Number(value) || 0);
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
        if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + " MB";
        return (bytes / 1024 / 1024 / 1024).toFixed(2) + " GB";
    }

    function getModels() {
        const models = parseNativeJson("getModelCatalog", []);
        return Array.isArray(models) ? models : [];
    }

    function updateWelcomeActions() {
        const busy = engineLoading || modelImporting;
        ui.welcomeStart.hidden = engineReady || busy || !selectedModel;
        ui.welcomeStart.disabled = busy;
        [ui.topImport, $("#welcomeImportButton"), $("#modelsImportButton")].forEach((button) => {
            button.disabled = busy;
        });
    }

    function startSelectedModel() {
        const bridge = api();
        if (!selectedModel) {
            navigate("models");
            return;
        }
        if (!bridge || typeof bridge.loadModel !== "function") {
            toast("The native model loader is unavailable.");
            return;
        }
        ui.welcomeStart.disabled = true;
        const result = bridge.loadModel(selectedModel);
        toast(result || "Starting the selected model.");
        if (String(result || "").startsWith("Invalid")) {
            ui.welcomeStart.disabled = false;
        }
    }

    function updateDrawerModel() {
        updateWelcomeActions();
        ui.drawerModel.textContent = selectedModel || "No model loaded";
        if (!selectedModel) {
            ui.drawerStatus.textContent = nativeReady ? "Import a GGUF to begin" : "Native engine unavailable";
        } else if (engineReady) {
            ui.drawerStatus.textContent = "Server running · 127.0.0.1:8080";
        } else {
            ui.drawerStatus.textContent = "Model selected · engine stopped";
        }
    }

    function frameTarget(route) {
        const wanted = route === "settings" ? SERVER_URL + "#/settings" : SERVER_URL + "#/";
        if (!engineReady) return;
        if (frameRoute !== route || !ui.frame.getAttribute("src")) {
            frameRoute = route;
            ui.frame.src = wanted;
        }
    }

    function hideFrame() {
        ui.frame.hidden = true;
        ui.frame.classList.remove("frame-settings-ui");
        ui.settingsScreen.classList.remove("ui-mode");
    }

    function showChatFrame() {
        ui.chatWelcome.hidden = engineReady;
        if (!engineReady) {
            hideFrame();
            return;
        }

        ui.frame.classList.remove("frame-settings-ui");
        ui.settingsScreen.classList.remove("ui-mode");
        ui.frame.hidden = false;
        frameTarget("chat");
    }

    function showUiSettingsFrame() {
        if (!engineReady) {
            hideFrame();
            ui.uiPane.hidden = false;
            $("#uiSettingsLoading").hidden = false;
            return;
        }

        $("#uiSettingsLoading").hidden = true;
        ui.frame.hidden = false;
        ui.frame.classList.add("frame-settings-ui");
        ui.settingsScreen.classList.add("ui-mode");
        frameTarget("settings");
    }

    function updateNav() {
        $$("[data-section]").forEach((button) => {
            button.setAttribute("aria-current", button.dataset.section === currentSection ? "page" : "false");
        });
    }

    function renderCurrentSection() {
        setMenu(false);
        const sections = {
            models: ui.modelsScreen,
            network: $("#networkScreen"),
            wallet: $("#walletScreen"),
            settings: ui.settingsScreen
        };

        Object.values(sections).forEach((screen) => {
            screen.hidden = true;
        });

        if (currentSection === "chat") {
            showChatFrame();
        } else {
            ui.chatWelcome.hidden = true;
            if (currentSection === "settings") {
                ui.settingsScreen.hidden = false;
                renderSettingsTab();
            } else {
                hideFrame();
                if (sections[currentSection]) sections[currentSection].hidden = false;
                if (currentSection === "models") renderModels();
            }
        }

        updateNav();
    }

    function navigate(section, persist = true) {
        const valid = ["chat", "models", "network", "wallet", "settings"];
        if (!valid.includes(section)) return;
        currentSection = section;

        if (persist) safeStorageSet("hamrah.section", section);
        setMenu(false);
        renderCurrentSection();
    }

    function setSettingsTab(tab) {
        settingsTab = tab === "ui" ? "ui" : "engine";
        safeStorageSet("hamrah.settingsTab", settingsTab);
        renderSettingsTab();
    }

    function renderSettingsTab() {
        setMenu(false);
        const isEngine = settingsTab === "engine";
        $("#engineTab").setAttribute("aria-selected", String(isEngine));
        $("#uiTab").setAttribute("aria-selected", String(!isEngine));

        $("#openUiSettingsButton").disabled = !engineReady;

        if (isEngine) {
            hideFrame();
            ui.enginePane.hidden = false;
            ui.uiPane.hidden = true;
            populateEngineSettings();
        } else {
            ui.enginePane.hidden = true;
            ui.uiPane.hidden = !engineReady;
            if (engineReady) showUiSettingsFrame();
            else showUiSettingsFrame();
        }
    }

    function populateEngineSettings() {
        const config = parseNativeJson("getEngineSettings", DEFAULTS);
        const values = {
            contextSize: config.contextSize ?? DEFAULTS.contextSize,
            predictTokens: config.predictTokens ?? DEFAULTS.predictTokens,
            threads: config.threads ?? DEFAULTS.threads,
            threadsBatch: config.threadsBatch ?? DEFAULTS.threadsBatch,
            temperature: config.temperature ?? DEFAULTS.temperature,
            topP: config.topP ?? DEFAULTS.topP,
            repeatPenalty: config.repeatPenalty ?? DEFAULTS.repeatPenalty
        };

        $("#settingContextSize").value = values.contextSize;
        $("#settingPredictTokens").value = values.predictTokens;
        $("#settingThreads").value = values.threads;
        $("#settingThreadsBatch").value = values.threadsBatch;
        $("#settingTemperature").value = values.temperature;
        $("#settingTopP").value = values.topP;
        $("#settingRepeatPenalty").value = values.repeatPenalty;
    }

    function readEngineSettings() {
        const entries = [
            ["contextSize", "settingContextSize"],
            ["predictTokens", "settingPredictTokens"],
            ["threads", "settingThreads"],
            ["threadsBatch", "settingThreadsBatch"],
            ["temperature", "settingTemperature"],
            ["topP", "settingTopP"],
            ["repeatPenalty", "settingRepeatPenalty"]
        ];
        const result = {};

        for (const [key, id] of entries) {
            const input = $("#" + id);
            const value = input.valueAsNumber;
            if (!Number.isFinite(value) || !input.checkValidity() || value < Number(input.min) || value > Number(input.max)) {
                input.focus();
                throw new Error("Check the value for " + input.previousElementSibling.textContent + ".");
            }
            result[key] = value;
        }

        return result;
    }

    function importModel() {
        const bridge = api();
        if (!nativeReady || !bridge || typeof bridge.pickModel !== "function") {
            toast("The native model picker is unavailable. Restart the app and try again.");
            return;
        }
        bridge.pickModel();
    }

    function renderModels() {
        const models = getModels();
        ui.modelsList.innerHTML = "";
        ui.modelsEmpty.hidden = models.length > 0;
        ui.modelsStatus.textContent = models.length
            ? models.length + (models.length === 1 ? " model in private storage" : " models in private storage")
            : "";

        for (const model of models) {
            const row = document.createElement("article");
            row.className = "model-row";

            const main = document.createElement("div");
            main.className = "model-main";
            const name = document.createElement("div");
            name.className = "model-name";
            name.textContent = model.name;
            const meta = document.createElement("div");
            meta.className = "model-meta";
            meta.textContent = formatBytes(model.sizeBytes);
            main.append(name, meta);

            if (model.active) {
                const state = document.createElement("div");
                state.className = "model-current";
                state.textContent = engineLoading ? "● Loading" : engineReady ? "● Running" : "● Selected";
                main.appendChild(state);
            }

            const actions = document.createElement("div");
            actions.className = "model-actions";

            if (!(model.active && engineReady)) {
                const load = document.createElement("button");
                load.type = "button";
                load.className = "model-action";
                load.dataset.action = "load-model";
                load.dataset.model = model.name;
                load.textContent = engineLoading && model.active ? "Loading…" : "Load";
                load.disabled = engineLoading;
                actions.appendChild(load);
            }

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "model-action danger";
            remove.dataset.action = "delete-model";
            remove.dataset.model = model.name;
            remove.textContent = "Delete";
            actions.appendChild(remove);

            row.append(main, actions);
            ui.modelsList.appendChild(row);
        }
    }

    function refreshNativeState() {
        const status = parseNativeJson("getEngineStatus", {});
        nativeReady = Boolean(status.nativeReady);
        engineReady = Boolean(status.serverActive);
        engineLoading = false;
        modelImporting = false;
        selectedModel = status.model || "";

        if (engineReady) {
            setBadge("Server ready", "ready");
        } else if (!nativeReady) {
            setBadge("Native engine unavailable", "error");
        } else {
            setBadge("Engine stopped", "idle");
        }
        updateDrawerModel();
        updateWelcomeActions();
        $("#stopEngineButton").disabled = !engineReady;

        if (currentSection === "models") renderModels();
        if (currentSection === "chat" && engineReady) showChatFrame();
        if (currentSection === "chat" && !engineReady) ui.chatWelcome.hidden = false;
        if (currentSection === "settings" && settingsTab === "ui") renderSettingsTab();
    }

    function handleAction(button) {
        const action = button.dataset.action;
        const bridge = api();
        const modelName = button.dataset.model || "";

        if (action === "load-model") {
            if (!bridge || typeof bridge.loadModel !== "function") {
                toast("Model loading is unavailable.");
                return;
            }
            button.disabled = true;
            toast(bridge.loadModel(modelName));
        } else if (action === "delete-model") {
            if (button.dataset.confirm !== "yes") {
                button.dataset.confirm = "yes";
                button.textContent = "Confirm delete";
                button.setAttribute("aria-label", "Confirm deleting " + modelName);
                return;
            }
            if (!bridge || typeof bridge.deleteModel !== "function") {
                toast("Model removal is unavailable.");
                return;
            }
            button.disabled = true;
            toast(bridge.deleteModel(modelName));
        }
    }

    function onServerStarting(modelName) {
        engineReady = false;
        engineLoading = true;
        modelImporting = false;
        frameRoute = "";
        $("#stopEngineButton").disabled = true;
        if (modelName) selectedModel = modelName;
        setBadge("Loading model", "loading");
        updateDrawerModel();

        if (currentSection === "chat") {
            ui.frame.hidden = true;
            ui.chatWelcome.hidden = false;
            ui.welcomeMessage.textContent = "Starting " + (modelName || "the selected model") + " with llama-server…";
        } else if (currentSection === "settings" && settingsTab === "ui") {
            hideFrame();
            ui.uiPane.hidden = false;
            $("#uiSettingsLoading").hidden = false;
        }
        if (currentSection === "models") renderModels();
    }

    function onServerReady(modelName) {
        engineReady = true;
        engineLoading = false;
        modelImporting = false;
        nativeReady = true;
        $("#stopEngineButton").disabled = false;
        if (modelName) selectedModel = modelName;
        setBadge("Server ready", "ready");
        updateDrawerModel();
        renderModelsIfVisible();

        if (currentSection === "chat") showChatFrame();
        if (currentSection === "settings" && settingsTab === "ui") renderSettingsTab();
        toast("llama-server is ready.");
    }

    function renderModelsIfVisible() {
        if (currentSection === "models") renderModels();
    }

    function onServerStopped() {
        engineReady = false;
        engineLoading = false;
        modelImporting = false;
        frameRoute = "";
        $("#stopEngineButton").disabled = true;
        ui.frame.hidden = true;
        ui.frame.removeAttribute("src");
        ui.frame.classList.remove("frame-settings-ui");
        ui.settingsScreen.classList.remove("ui-mode");
        setBadge("Engine stopped", "idle");
        updateDrawerModel();
        if (currentSection === "chat") {
            ui.chatWelcome.hidden = false;
            ui.welcomeMessage.textContent = selectedModel
                ? "The model is selected, but the server is stopped. Start it here or from Model Manager."
                : "Import a GGUF model to start the embedded llama-server. Chat will open in the original Llama Chat interface.";
        }
        if (currentSection === "settings" && settingsTab === "ui") renderSettingsTab();
        renderModelsIfVisible();
    }

    function onNativeReady() {
        nativeReady = true;
        refreshNativeState();
    }

    function onModelLoading(message) {
        const detail = message || "Preparing model…";
        modelImporting = detail.startsWith("Importing GGUF");
        if (detail.startsWith("Starting ")) engineLoading = true;
        setBadge("Preparing model", "loading");
        updateDrawerModel();
        ui.modelsStatus.textContent = detail;
        if (currentSection === "chat") {
            ui.chatWelcome.hidden = false;
            ui.welcomeMessage.textContent = message || "Preparing the selected GGUF model…";
        }
    }

    function onModelCopyProgress(percent) {
        modelImporting = true;
        updateDrawerModel();
        const amount = Math.max(0, Math.min(100, Number(percent) || 0));
        setBadge("Importing " + amount + "%", "loading");
        ui.modelsStatus.textContent = "Copying model to private storage: " + amount + "%";
        if (currentSection === "chat") {
            ui.chatWelcome.hidden = false;
            ui.welcomeMessage.textContent = "Copying GGUF model into private app storage: " + amount + "%";
        }
    }

    function onError(message, modelError) {
        engineLoading = false;
        modelImporting = false;
        const status = parseNativeJson("getEngineStatus", {});
        engineReady = Boolean(status.serverActive);
        if (status.model !== undefined) selectedModel = status.model || "";
        if (engineReady) setBadge("Server ready", "ready");
        else setBadge(modelError ? "Model error" : "Server error", "error");
        $("#stopEngineButton").disabled = !engineReady;
        updateDrawerModel();
        toast(message || "An unexpected engine error occurred.");
        ui.modelsStatus.textContent = message || "An unexpected engine error occurred.";
        if (currentSection === "chat") {
            if (engineReady) {
                ui.chatWelcome.hidden = true;
                ui.frame.hidden = false;
                frameTarget("chat");
            } else {
                ui.frame.hidden = true;
                ui.chatWelcome.hidden = false;
                ui.welcomeMessage.textContent = message || "The local server could not be started.";
            }
        }
        if (currentSection === "settings" && settingsTab === "ui") renderSettingsTab();
        renderModelsIfVisible();
    }

    function restoreSection() {
        const requested = safeStorageGet("hamrah.section", "chat");
        const valid = ["chat", "models", "network", "wallet", "settings"];
        currentSection = valid.includes(requested) ? requested : "chat";
        settingsTab = safeStorageGet("hamrah.settingsTab", "engine") === "ui" ? "ui" : "engine";
        renderCurrentSection();
    }

    function bindEvents() {
        ui.menu.addEventListener("click", () => setMenu(!menuOpen));
        ui.drawerClose.addEventListener("click", () => setMenu(false));
        ui.backdrop.addEventListener("click", () => setMenu(false));

        $$("[data-section]").forEach((button) => {
            button.addEventListener("click", () => navigate(button.dataset.section));
        });

        [ui.topImport, $("#welcomeImportButton"), $("#modelsImportButton")].forEach((button) => {
            button.addEventListener("click", importModel);
        });

        $("#welcomeModelsButton").addEventListener("click", () => navigate("models"));
        ui.welcomeStart.addEventListener("click", startSelectedModel);
        $("#engineTab").addEventListener("click", () => setSettingsTab("engine"));
        $("#uiTab").addEventListener("click", () => setSettingsTab("ui"));
        $("#openUiSettingsButton").addEventListener("click", () => {
            if (engineReady) showUiSettingsFrame();
            else toast("Load a GGUF model before opening Llama Chat UI settings.");
        });

        ui.modelsList.addEventListener("click", (event) => {
            const button = event.target.closest("[data-action]");
            if (button) handleAction(button);
        });

        $("#saveEngineButton").addEventListener("click", () => {
            const bridge = api();
            if (!bridge || typeof bridge.restartEngine !== "function") {
                toast("The native engine settings bridge is unavailable.");
                return;
            }
            try {
                const config = readEngineSettings();
                const result = bridge.restartEngine(JSON.stringify(config));
                toast(result || "Engine settings submitted.");
                setBadge(engineReady ? "Restarting server" : "Settings saved", engineReady ? "loading" : "idle");
            } catch (error) {
                toast(error.message || "Please check the engine settings.");
            }
        });

        $("#stopEngineButton").addEventListener("click", () => {
            const bridge = api();
            if (!bridge || typeof bridge.stopServer !== "function") {
                toast("The native engine bridge is unavailable.");
                return;
            }
            toast(bridge.stopServer() || "Server shutdown requested.");
        });

        $("#resetEngineButton").addEventListener("click", () => {
            $("#settingContextSize").value = DEFAULTS.contextSize;
            $("#settingPredictTokens").value = DEFAULTS.predictTokens;
            $("#settingThreads").value = DEFAULTS.threads;
            $("#settingThreadsBatch").value = DEFAULTS.threadsBatch;
            $("#settingTemperature").value = DEFAULTS.temperature;
            $("#settingTopP").value = DEFAULTS.topP;
            $("#settingRepeatPenalty").value = DEFAULTS.repeatPenalty;
            toast("Default engine values restored. Save to apply them.");
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && menuOpen && !window.matchMedia("(min-width: 769px)").matches) setMenu(false);
        });
        window.addEventListener("resize", () => setMenu(false), { passive: true });
        setMenu(false);
    }

    window.HamrahApp = Object.freeze({
        refresh: refreshNativeState,
        showError: (message) => toast(message),
        onNativeReady,
        onServerStarting,
        onServerReady,
        onServerStopped,
        onModelLoading,
        onModelCopyProgress,
        onModelError: (message) => onError(message, true),
        onServerError: (message) => onError(message, false)
    });

    bindEvents();
    restoreSection();
})();