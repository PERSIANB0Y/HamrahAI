(() => {
    "use strict";
    if (window.__hamrahLlamaLayer) { window.HamrahApp && window.HamrahApp.refresh(); return; }
    window.__hamrahLlamaLayer = true;

    const $ = (s, root = document) => root.querySelector(s);
    const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
    const native = () => window.HamrahAndroid || null;

    const sections = [
        { id: "chat", label: "Chat", hint: "Conversations" },
        { id: "models", label: "Model Manager", hint: "Local GGUF library" },
        { id: "network", label: "Network Jobs", hint: "Distributed work" },
        { id: "wallet", label: "Wallet", hint: "Tokens and pricing" },
        { id: "settings", label: "Settings", hint: "Engine and interface" }
    ];

    const icons = {
        chat: '<svg viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-5.5A7.5 7.5 0 1 1 20 11.5Z"/></svg>',
        models: '<svg viewBox="0 0 24 24"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.5 7.7 7.5 4.4 7.5-4.4M12 12.1V21"/></svg>',
        network: '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8.2 7.3 10.8 16M15.8 7.3 13.2 16M8.5 6h7"/></svg>',
        wallet: '<svg viewBox="0 0 24 24"><path d="M4 6.5h15a2 2 0 0 1 2 2V19H5a2 2 0 0 1-2-2V6.5Z"/><path d="M3 8V5a2 2 0 0 1 2-2h13M16 13h5"/><circle cx="16" cy="13" r=".7"/></svg>',
        settings: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="18" r="2"/></svg>'
    };

    const styleText = [
        '#hamrah-native-nav{display:flex;flex-direction:column;gap:3px;padding:12px 10px 14px;margin:6px 0 10px;border-bottom:1px solid var(--line-divider,var(--line-default,#30363b));font-family:var(--font-sans,system-ui,sans-serif)}',
        '#hamrah-native-nav .hamrah-nav-label{padding:0 10px 7px;color:var(--fg-muted,#9da6ac);font-size:10px;font-weight:650;letter-spacing:.09em;text-transform:uppercase}',
        '#hamrah-native-nav button{width:100%;min-height:40px;display:flex;align-items:center;gap:11px;padding:8px 10px;border:0;border-radius:9px;background:transparent;color:var(--fg-default,#e8ecef);text-align:left;font-size:13px;font-weight:520}',
        '#hamrah-native-nav button:hover{background:var(--surface-emphasis,rgba(255,255,255,.06))}',
        '#hamrah-native-nav button[aria-current="page"]{background:var(--surface-selected,rgba(188,230,212,.12));color:var(--fg-default,#e8ecef)}',
        '#hamrah-native-nav svg{width:17px;height:17px;flex:0 0 17px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;opacity:.9}',
        '#hamrah-native-nav .hamrah-nav-copy{min-width:0;display:flex;flex-direction:column;gap:1px}',
        '#hamrah-native-nav .hamrah-nav-copy small{color:var(--fg-muted,#9da6ac);font-size:10px;font-weight:400}',
        '#hamrah-overlay{position:fixed;inset:0;z-index:99990;overflow:auto;background:var(--surface-page,#111315);color:var(--fg-default,#e8ecef);font-family:var(--font-sans,system-ui,sans-serif);padding:calc(env(safe-area-inset-top,0px) + 20px) max(18px,env(safe-area-inset-right,0px)) calc(env(safe-area-inset-bottom,0px) + 24px) max(18px,env(safe-area-inset-left,0px))}',
        '#hamrah-overlay .hamrah-page{width:min(100%,880px);margin:0 auto}',
        '#hamrah-overlay .hamrah-page-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:0 0 18px;border-bottom:1px solid var(--line-divider,var(--line-default,#30363b))}',
        '#hamrah-overlay .hamrah-kicker{margin:0 0 8px;color:var(--fg-muted,#9da6ac);font-family:var(--font-mono,monospace);font-size:10px;letter-spacing:.1em;text-transform:uppercase}',
        '#hamrah-overlay h1{margin:0;color:var(--fg-default,#e8ecef);font-size:clamp(23px,5vw,32px);font-weight:620;letter-spacing:-.035em}',
        '#hamrah-overlay .hamrah-subtitle{margin:7px 0 0;color:var(--fg-muted,#9da6ac);font-size:13px;line-height:1.7}',
        '#hamrah-overlay button,.hamrah-settings-tabs button{font:inherit;cursor:pointer}',
        '.hamrah-icon-button{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line-default,#30363b);border-radius:9px;background:var(--surface-raised,#202428);color:var(--fg-default,#e8ecef)}',
        '.hamrah-icon-button svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}',
        '.hamrah-primary{min-height:38px;padding:8px 13px;border:1px solid var(--action-primary,var(--accent,#c7e4d7));border-radius:9px;background:var(--action-primary,var(--accent,#c7e4d7));color:var(--fg-on-action,#17211c);font-size:12px;font-weight:650}',
        '.hamrah-secondary{min-height:34px;padding:6px 11px;border:1px solid var(--line-default,#30363b);border-radius:8px;background:var(--surface-raised,#202428);color:var(--fg-default,#e8ecef);font-size:11px}',
        '.hamrah-danger{color:var(--fg-danger,#e9a6a6);border-color:#744b50}',
        '.hamrah-list{margin-top:20px;border-top:1px solid var(--line-divider,var(--line-default,#30363b))}',
        '.hamrah-model-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 0;border-bottom:1px solid var(--line-divider,var(--line-default,#30363b))}',
        '.hamrah-model-main{min-width:0;flex:1}',
        '.hamrah-model-name{overflow-wrap:anywhere;color:var(--fg-default,#e8ecef);font-size:13px;font-weight:580}',
        '.hamrah-model-meta{margin-top:5px;color:var(--fg-muted,#9da6ac);font-size:11px}',
        '.hamrah-model-actions{display:flex;align-items:center;gap:7px}',
        '.hamrah-active-pill{display:inline-block;margin-top:7px;color:var(--status-success,#93c9a7);font-size:10px}',
        '.hamrah-empty{margin-top:22px;padding:22px 4px;color:var(--fg-muted,#9da6ac);font-size:13px;line-height:1.8}',
        '.hamrah-empty strong{display:block;margin-bottom:7px;color:var(--fg-default,#e8ecef);font-size:14px}',
        '.hamrah-placeholder{margin-top:26px;padding:18px;border:1px solid var(--line-default,#30363b);border-radius:12px;background:var(--surface-raised,#202428)}',
        '.hamrah-placeholder p{margin:0;color:var(--fg-muted,#9da6ac);font-size:13px;line-height:1.8}',
        '.hamrah-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:18px}',
        '.hamrah-fact{padding:13px;border:1px solid var(--line-default,#30363b);border-radius:10px;background:var(--surface-raised,#202428)}',
        '.hamrah-fact small{display:block;margin-bottom:6px;color:var(--fg-muted,#9da6ac);font-size:10px}',
        '.hamrah-fact strong{font-size:13px;font-weight:560}',
        '.hamrah-error{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:100010;max-width:min(420px,calc(100vw - 32px));padding:11px 14px;border:1px solid var(--line-default,#30363b);border-radius:10px;background:var(--surface-raised,#202428);color:var(--fg-default,#e8ecef);font-size:12px;box-shadow:0 8px 35px rgba(0,0,0,.25)}',
        '.hamrah-settings-tabs{display:flex;gap:6px;align-items:center;margin:14px 0 18px;padding:4px;border:1px solid var(--line-default,#30363b);border-radius:10px;background:var(--surface-raised,#202428);width:max-content;max-width:100%}',
        '.hamrah-settings-tabs button{min-height:32px;padding:6px 13px;border:0;border-radius:7px;background:transparent;color:var(--fg-muted,#9da6ac);font-size:12px}',
        '.hamrah-settings-tabs button[aria-selected="true"]{background:var(--surface-selected,rgba(188,230,212,.13));color:var(--fg-default,#e8ecef)}',
        '#hamrah-engine-settings{margin:12px 0 30px;padding:18px;border:1px solid var(--line-default,#30363b);border-radius:12px;background:var(--surface-raised,#202428)}',
        '#hamrah-engine-settings h2{margin:0 0 6px;font-size:17px;font-weight:600}',
        '#hamrah-engine-settings .hamrah-engine-intro{margin:0 0 18px;color:var(--fg-muted,#9da6ac);font-size:12px;line-height:1.7}',
        '.hamrah-settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}',
        '.hamrah-field{display:flex;flex-direction:column;gap:6px;min-width:0}',
        '.hamrah-field label{color:var(--fg-muted,#9da6ac);font-size:11px}',
        '.hamrah-field input{width:100%;min-height:40px;padding:8px 10px;border:1px solid var(--line-field,var(--line-default,#30363b));border-radius:8px;outline:none;background:var(--surface-page,#111315);color:var(--fg-default,#e8ecef);font:12px var(--font-mono,monospace)}',
        '.hamrah-field input:focus{border-color:var(--line-focus,var(--accent,#c7e4d7));outline:1px solid var(--line-focus,var(--accent,#c7e4d7))}',
        '.hamrah-engine-actions{display:flex;flex-wrap:wrap;gap:9px;margin-top:20px;padding-top:16px;border-top:1px solid var(--line-divider,var(--line-default,#30363b))}',
        '.hamrah-engine-note{margin-top:14px;color:var(--fg-muted,#9da6ac);font-size:11px;line-height:1.8}',
        '@media(max-width:600px){#hamrah-overlay{padding-left:16px;padding-right:16px}.hamrah-settings-grid{grid-template-columns:1fr 1fr}.hamrah-model-row{align-items:flex-start;flex-direction:column}.hamrah-model-actions{width:100%;justify-content:flex-end}}',
        '@media(max-width:360px){.hamrah-settings-grid,.hamrah-facts{grid-template-columns:1fr}}'
    ].join("\n");

    function injectStyles() {
        if ($("#hamrah-native-style")) return;
        const style = document.createElement("style");
        style.id = "hamrah-native-style";
        style.textContent = styleText;
        document.head.appendChild(style);
    }

    function hideRedundantActions(aside) {
        const hiddenLabels = ["search", "models", "mcp", "settings"];
        for (const button of $$("button", aside)) {
            if (button.closest("#hamrah-native-nav")) continue;
            const aria = (button.getAttribute("aria-label") || "").trim().toLowerCase();
            const spanLabels = $$("span", button).map((span) => span.textContent.trim().toLowerCase()).filter(Boolean);
            const text = (button.innerText || button.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
            const matched = hiddenLabels.some((label) =>
                aria === label || aria.startsWith(label + " ") ||
                spanLabels.includes(label) || text === label || text.startsWith(label + "⌘") || text.startsWith(label + "⇧")
            );
            if (!matched) continue;
            const wrapper = button.parentElement;
            if (wrapper && wrapper.children.length === 1) wrapper.style.display = "none";
            else button.style.display = "none";
        }
    }

    function navMarkup() {
        return '<div class="hamrah-nav-label">HAMRAH AI</div>' + sections.map((item) =>
            '<button type="button" data-hamrah-nav="' + item.id + '" aria-current="false">' +
                icons[item.id] +
                '<span class="hamrah-nav-copy">' + item.label + '<small>' + item.hint + '</small></span>' +
            '</button>'
        ).join("");
    }

    function ensureNavigation() {
        const aside = $("aside");
        if (!aside) return false;
        hideRedundantActions(aside);

        let nav = $("#hamrah-native-nav", aside);
        if (!nav) {
            nav = document.createElement("nav");
            nav.id = "hamrah-native-nav";
            nav.setAttribute("aria-label", "Hamrah AI sections");
            nav.innerHTML = navMarkup();

            const logo = aside.querySelector(
                'button[aria-label*="navigation"],button[aria-label*="start"],button[aria-label*="Sidebar"]'
            );
            const header = logo?.closest(".px-2") || logo?.parentElement?.parentElement;
            if (header?.parentElement) header.insertAdjacentElement("afterend", nav);
            else aside.prepend(nav);
        }
        updateNavSelection();
        return true;
    }

    function updateNavSelection(active) {
        const nav = $("#hamrah-native-nav");
        if (!nav) return;
        const current = active || ($("#hamrah-overlay")?.dataset.section) ||
            (window.location.hash.includes("/settings") ? "settings" : "chat");
        $$("[data-hamrah-nav]", nav).forEach((button) => {
            button.setAttribute("aria-current", button.dataset.hamrahNav === current ? "page" : "false");
        });
    }

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[char]);
    }

    function formatBytes(value) {
        const bytes = Number(value) || 0;
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
        if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + " MB";
        return (bytes / 1024 / 1024 / 1024).toFixed(2) + " GB";
    }

    function showToast(message) {
        $("#hamrah-error")?.remove();
        const toast = document.createElement("div");
        toast.id = "hamrah-error";
        toast.className = "hamrah-error";
        toast.textContent = message;
        document.body.appendChild(toast);
        window.setTimeout(() => toast.remove(), 3500);
    }

    function closeOverlay() {
        $("#hamrah-overlay")?.remove();
        updateNavSelection();
    }

    function createOverlay(section, title, subtitle, actionMarkup) {
        closeOverlay();
        const overlay = document.createElement("section");
        overlay.id = "hamrah-overlay";
        overlay.dataset.section = section;
        overlay.innerHTML =
            '<div class="hamrah-page">' +
                '<header class="hamrah-page-head">' +
                    '<div><p class="hamrah-kicker">HAMRAH AI / ' + escapeHtml(title) + '</p>' +
                    '<h1>' + escapeHtml(title) + '</h1>' +
                    '<p class="hamrah-subtitle">' + escapeHtml(subtitle) + '</p></div>' +
                    '<div style="display:flex;gap:8px;align-items:center">' +
                        (actionMarkup || "") +
                        '<button class="hamrah-icon-button" type="button" data-hamrah-action="close" aria-label="Close section">' +
                            '<svg viewBox="0 0 24 24"><path d="m18 6-12 12M6 6l12 12"/></svg>' +
                        '</button>' +
                    '</div>' +
                '</header><div id="hamrah-page-content"></div>' +
            '</div>';
        document.body.appendChild(overlay);
        updateNavSelection(section);
        return $("#hamrah-page-content", overlay);
    }

    function renderModels() {
        const content = createOverlay(
            "models",
            "Model Manager",
            "Local GGUF files stored in this app. Loading a model restarts the embedded llama-server.",
            '<button class="hamrah-primary" type="button" data-hamrah-action="import">＋ Import GGUF</button>'
        );

        let models = [];
        try {
            const api = native();
            models = api && typeof api.getModelCatalog === "function"
                ? JSON.parse(api.getModelCatalog() || "[]")
                : [];
        } catch (_) {
            models = [];
        }

        if (!models.length) {
            content.innerHTML =
                '<div class="hamrah-empty"><strong>No local models yet</strong>' +
                'Import a single-file .gguf model. The app copies it into private storage and runs it through llama-server.</div>';
            return;
        }

        content.innerHTML = '<div class="hamrah-list">' + models.map((model) =>
            '<div class="hamrah-model-row"><div class="hamrah-model-main">' +
                '<div class="hamrah-model-name">' + escapeHtml(model.name) + '</div>' +
                '<div class="hamrah-model-meta">' + formatBytes(model.sizeBytes) + '</div>' +
                (model.active ? '<div class="hamrah-active-pill">● Active model</div>' : '') +
            '</div><div class="hamrah-model-actions">' +
                (model.active
                    ? '<button class="hamrah-secondary" type="button" disabled>Running</button>'
                    : '<button class="hamrah-secondary" type="button" data-hamrah-action="load-model" data-model="' + escapeHtml(model.name) + '">Load</button>') +
                '<button class="hamrah-secondary hamrah-danger" type="button" data-hamrah-action="delete-model" data-model="' + escapeHtml(model.name) + '">Delete</button>' +
            '</div></div>'
        ).join("") + '</div>';
    }

    function renderNetworkJobs() {
        const content = createOverlay("network", "Network Jobs", "Distributed inference and device scheduling.", "");
        content.innerHTML =
            '<div class="hamrah-placeholder"><p><strong style="color:var(--fg-default)">No network job service is connected.</strong></p>' +
            '<p style="margin-top:8px">There is no scheduler, authenticated coordinator, or job queue in this build. No jobs are being claimed or processed in the background.</p></div>';
    }

    function renderWallet() {
        const content = createOverlay("wallet", "Wallet", "Token balance, transactions and unit pricing.", "");
        content.innerHTML =
            '<div class="hamrah-facts">' +
                '<div class="hamrah-fact"><small>Token balance</small><strong>Not connected</strong></div>' +
                '<div class="hamrah-fact"><small>Unit price</small><strong>Not configured</strong></div>' +
                '<div class="hamrah-fact"><small>Verified rewards</small><strong>—</strong></div>' +
                '<div class="hamrah-fact"><small>Transactions</small><strong>—</strong></div>' +
            '</div><div class="hamrah-placeholder"><p>A real balance and price need a token definition, wallet/account integration, and a trusted price source. This screen intentionally does not invent a token, price, or balance.</p></div>';
    }

    function createSettingsTabs() {
        const title = $$("h1").find((node) => node.textContent.trim().toLowerCase() === "settings");
        if (!title || !title.parentElement) return false;
        const titleBlock = title.parentElement;

        let tabs = $("#hamrah-settings-tabs");
        if (!tabs) {
            tabs = document.createElement("div");
            tabs.id = "hamrah-settings-tabs";
            tabs.className = "hamrah-settings-tabs";
            tabs.innerHTML =
                '<button type="button" data-hamrah-settings-tab="engine">Engine Settings</button>' +
                '<button type="button" data-hamrah-settings-tab="ui">UI Settings</button>';
            titleBlock.insertAdjacentElement("afterend", tabs);

            const settingsContent = tabs.nextElementSibling;
            if (settingsContent) {
                if (!settingsContent.id) settingsContent.id = "hamrah-upstream-settings-content";
                tabs.dataset.contentId = settingsContent.id;
            }
        }

        let panel = $("#hamrah-engine-settings");
        if (!panel) {
            panel = document.createElement("section");
            panel.id = "hamrah-engine-settings";
            tabs.insertAdjacentElement("afterend", panel);
        }

        const storedTab = localStorage.getItem("hamrah.settingsTab") || "engine";
        selectSettingsTab(storedTab);
        return true;
    }

    function engineFormMarkup() {
        let config = {};
        let status = {};
        try {
            const api = native();
            config = JSON.parse(api?.getEngineSettings?.() || "{}");
            status = JSON.parse(api?.getEngineStatus?.() || "{}");
        } catch (_) { }

        const fields = [
            ["contextSize", "Context size", 8192, 512, 32768, 512],
            ["predictTokens", "Maximum output tokens", 6000, 1, 8192, 1],
            ["threads", "Generation threads", 4, 1, 16, 1],
            ["threadsBatch", "Prompt evaluation threads", 4, 1, 16, 1],
            ["temperature", "Temperature", 0.75, 0, 2, 0.01],
            ["topP", "Top-p", 0.9, 0.01, 1, 0.01],
            ["repeatPenalty", "Repeat penalty", 1.1, 1, 2, 0.01]
        ];

        return '<h2>Engine Settings</h2>' +
            '<p class="hamrah-engine-intro">These values are passed to the embedded llama-server at launch. Host and port stay on 127.0.0.1:' + (Number(status.port) || 8080) + '.</p>' +
            '<div class="hamrah-settings-grid">' + fields.map((field) =>
                '<div class="hamrah-field"><label for="hamrah-' + field[0] + '">' + field[1] + '</label>' +
                '<input id="hamrah-' + field[0] + '" type="number" data-engine-setting="' + field[0] + '"' +
                ' value="' + escapeHtml(config[field[0]] ?? field[2]) + '"' +
                ' min="' + field[3] + '" max="' + field[4] + '" step="' + field[5] + '" inputmode="decimal"></div>'
            ).join("") + '</div>' +
            '<div class="hamrah-engine-actions">' +
                '<button class="hamrah-primary" type="button" data-hamrah-action="save-engine">Save and restart server</button>' +
                '<button class="hamrah-secondary" type="button" data-hamrah-action="stop-server">Stop server</button>' +
            '</div>' +
            '<p class="hamrah-engine-note">Default profile mirrors your llama-server command: context 8192, output 6000, temperature 0.75, top-p 0.9 and repeat penalty 1.1. Thread counts can be tuned to the phone.</p>';
    }

    function selectSettingsTab(tab) {
        const selected = tab === "ui" ? "ui" : "engine";
        localStorage.setItem("hamrah.settingsTab", selected);

        $$("[data-hamrah-settings-tab]").forEach((button) => {
            button.setAttribute("aria-selected", String(button.dataset.hamrahSettingsTab === selected));
        });

        const tabs = $("#hamrah-settings-tabs");
        const contentId = tabs?.dataset.contentId;
        const upstreamContent = contentId ? document.getElementById(contentId) : null;
        const panel = $("#hamrah-engine-settings");

        if (selected === "engine") {
            if (upstreamContent) upstreamContent.style.display = "none";
            if (panel) {
                panel.innerHTML = engineFormMarkup();
                panel.style.display = "block";
            }
        } else {
            if (panel) panel.style.display = "none";
            if (upstreamContent) upstreamContent.style.display = "";
        }
    }

    function renderSettings() {
        closeOverlay();
        updateNavSelection("settings");
        if (!createSettingsTabs()) {
            window.setTimeout(createSettingsTabs, 120);
            window.setTimeout(createSettingsTabs, 350);
        }
    }

    function navigate(section, persist = true) {
        if (persist) localStorage.setItem("hamrah.section", section);
        if (section !== "settings") $("#hamrah-settings-tabs")?.remove();

        switch (section) {
            case "chat":
                closeOverlay();
                updateNavSelection("chat");
                if (!window.location.hash || !window.location.hash.startsWith("#/") ||
                    window.location.hash.includes("/settings")) {
                    window.location.hash = "#/";
                }
                break;
            case "models": renderModels(); break;
            case "network": renderNetworkJobs(); break;
            case "wallet": renderWallet(); break;
            case "settings":
                closeOverlay();
                if (!window.location.hash.includes("/settings")) window.location.hash = "#/settings";
                renderSettings();
                break;
        }
    }

    function onRouteChange() {
        if (window.location.hash.includes("/settings")) {
            localStorage.setItem("hamrah.section", "settings");
            updateNavSelection("settings");
            window.setTimeout(renderSettings, 50);
            window.setTimeout(renderSettings, 220);
            return;
        }

        if ($("#hamrah-overlay")) closeOverlay();
        $("#hamrah-settings-tabs")?.remove();

        const section = window.location.hash.includes("/models") ? "models" : "chat";
        localStorage.setItem("hamrah.section", section);
        updateNavSelection(section);
    }

    function onAction(event) {
        const target = event.target.closest("[data-hamrah-action]");
        if (!target) return;

        const action = target.dataset.hamrahAction;
        const api = native();

        if (action === "close") {
            navigate("chat");
        } else if (action === "import") {
            api?.pickModel?.();
        } else if (action === "load-model") {
            const result = api?.loadModel?.(target.dataset.model || "");
            showToast(result || "Model load requested.");
        } else if (action === "delete-model") {
            const result = api?.deleteModel?.(target.dataset.model || "");
            showToast(result || "Model removal requested.");
            window.setTimeout(() => {
                if ($("#hamrah-overlay")?.dataset.section === "models") renderModels();
            }, 500);
        } else if (action === "save-engine") {
            const config = {};
            $$("[data-engine-setting]").forEach((input) => {
                config[input.dataset.engineSetting] = Number(input.value);
            });
            const result = api?.restartEngine?.(JSON.stringify(config));
            showToast(result || "Engine settings submitted.");
        } else if (action === "stop-server") {
            const result = api?.stopServer?.();
            showToast(result || "Server shutdown requested.");
        }
    }

    document.addEventListener("click", (event) => {
        const navButton = event.target.closest("[data-hamrah-nav]");
        if (navButton) {
            event.preventDefault();
            navigate(navButton.dataset.hamrahNav);
            return;
        }

        const tabButton = event.target.closest("[data-hamrah-settings-tab]");
        if (tabButton) {
            selectSettingsTab(tabButton.dataset.hamrahSettingsTab);
            return;
        }

        onAction(event);
    });

    function restoreLastSection() {
        if (window.location.hash.includes("/settings")) {
            renderSettings();
            return;
        }
        const saved = localStorage.getItem("hamrah.section");
        if (saved && saved !== "chat") navigate(saved, false);
        else updateNavSelection("chat");
    }

    function refresh() {
        ensureNavigation();
        const section = $("#hamrah-overlay")?.dataset.section;
        if (section === "models") renderModels();
        if (window.location.hash.includes("/settings")) renderSettings();
    }

    window.HamrahApp = Object.freeze({ refresh, showError: showToast, navigate });

    injectStyles();
    ensureNavigation();

    const observer = new MutationObserver(() => {
        ensureNavigation();
        if (window.location.hash.includes("/settings") && !$("#hamrah-settings-tabs")) createSettingsTabs();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });

    window.addEventListener("hashchange", onRouteChange);
    restoreLastSection();
})();