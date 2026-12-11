(() => {
    "use strict";

    const $ = (selector) => document.querySelector(selector);
    const ui = {
        state: $("#serverState"),
        modelTitle: $("#modelTitle"),
        modelSubtitle: $("#modelSubtitle"),
        modelState: $("#modelState"),
        choose: $("#chooseModelButton"),
        status: $("#statusMessage"),
        progress: $("#progressBlock"),
        progressLabel: $("#progressLabel"),
        progressPercent: $("#progressPercent"),
        progressBar: $("#progressBar")
    };

    function setState(label, state) {
        ui.state.querySelector("span").textContent = label;
        ui.state.dataset.state = state || "idle";
    }

    function setProgress(percent, label) {
        const value = Math.max(0, Math.min(100, Number(percent) || 0));
        ui.progress.hidden = false;
        ui.progressLabel.textContent = label || "Importing model";
        ui.progressPercent.textContent = value + "%";
        ui.progressBar.style.width = value + "%";
    }

    function bridge() {
        return window.HamrahAndroid || null;
    }

    function refreshModel() {
        const api = bridge();
        if (!api || typeof api.getModelCatalog !== "function") return;
        try {
            const models = JSON.parse(api.getModelCatalog() || "[]");
            const active = models.find((model) => model.active);
            if (active) {
                ui.modelTitle.textContent = active.name;
                ui.modelSubtitle.textContent = "Stored in app-private model storage.";
                ui.modelState.textContent = "Selected";
            }
        } catch (_) {
            // The empty state remains useful when there is no model yet.
        }
    }

    ui.choose.addEventListener("click", () => {
        const api = bridge();
        if (api && typeof api.pickModel === "function") {
            ui.choose.disabled = true;
            ui.status.textContent = "Choose a .gguf file in the Android file picker.";
            api.pickModel();
        } else {
            ui.status.textContent = "The Android bridge is unavailable. Restart the app.";
        }
    });

    window.HamrahBoot = Object.freeze({
        onServerStarting(modelName) {
            setState("Starting llama-server", "idle");
            ui.modelTitle.textContent = modelName;
            ui.modelSubtitle.textContent = "Loading model and starting the local HTTP server…";
            ui.modelState.textContent = "Loading";
            ui.choose.disabled = true;
            ui.progress.hidden = true;
            ui.status.textContent = "Loading can take a while for large GGUF files.";
        },
        onModelLoading(message) {
            setState("Preparing model", "idle");
            ui.modelSubtitle.textContent = message;
            ui.status.textContent = message;
            ui.choose.disabled = true;
        },
        onModelCopyProgress(percent) {
            setProgress(percent, "Copying GGUF to app-private storage");
        },
        onServerReady() {
            setState("Server ready", "ready");
        },
        onModelError(message) {
            setState("Import failed", "error");
            ui.modelSubtitle.textContent = message;
            ui.status.textContent = message;
            ui.choose.disabled = false;
            ui.progress.hidden = true;
        },
        onServerError(message) {
            setState("Server error", "error");
            ui.modelSubtitle.textContent = message;
            ui.status.textContent = message;
            ui.choose.disabled = false;
            ui.progress.hidden = true;
        }
    });

    refreshModel();
})();