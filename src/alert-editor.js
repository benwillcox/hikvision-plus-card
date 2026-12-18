/* Administrator-only per-camera alert settings. */
customElements.whenDefined("hikvision-nvr-card").then(() => {
  const proto = customElements.get("hikvision-nvr-card").prototype;
  const render = proto._render;

  const field = (parent, label, input) => {
    const wrapper = document.createElement("label");
    wrapper.className = input.type === "checkbox" ? "toggle" : "field";
    const text = document.createElement("span");
    text.textContent = label;
    wrapper.append(text, input);
    parent.appendChild(wrapper);
    return input;
  };
  const input = (type, value) => {
    const el = document.createElement("input");
    el.type = type;
    if (type === "checkbox") el.checked = !!value;
    else el.value = value;
    return el;
  };
  const selectMany = (parent, label, options, values, dropdown = true) => {
    const group = document.createElement("fieldset");
    group.tabIndex = -1;
    const legend = document.createElement("legend");
    legend.textContent = label;
    group.appendChild(legend);
    let container = group;
    let summary;
    if (dropdown && options.length) {
      const details = document.createElement("details");
      details.className = "multi-select";
      summary = document.createElement("summary");
      container = document.createElement("div");
      container.className = "multi-options";
      details.append(summary, container);
      group.appendChild(details);
    }
    if (!options.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "None available";
      group.appendChild(empty);
    }
    for (const option of options) {
      const item = document.createElement("label");
      item.className = "option";
      const box = input("checkbox", values.includes(option.id));
      box.value = option.id;
      const text = document.createElement("span");
      text.textContent = option.name;
      item.append(box, text);
      container.appendChild(item);
    }
    if (summary) {
      const update = () => {
        const names = [...container.querySelectorAll("input:checked")]
          .map((box) => box.nextElementSibling.textContent);
        summary.textContent = names.length > 2 ? `${names.length} selected`
          : names.join(", ") || "None selected";
        summary.setAttribute("aria-label", `${label}: ${summary.textContent}`);
      };
      container.addEventListener("change", update);
      update();
    }
    parent.appendChild(group);
    return group;
  };
  const selected = (element) =>
    [...element.querySelectorAll("input:checked")].map((item) => item.value);
  const validate = (camera) => {
    for (const [control, label, min, max] of [
      [camera.cooldown, "Minimum seconds between alerts", 10, 3600],
      [camera.window, "Suppression window", 5, 1800],
    ]) {
      const value = control.value.trim();
      if (!value || !Number.isInteger(Number(value)) || Number(value) < min || Number(value) > max) {
        return { control, message: `${label} must be a whole number between ${min} and ${max}.` };
      }
    }
    if (camera.enabled.checked && !selected(camera.phones).length) {
      return { control: camera.phones, message: "Select at least one phone for enabled alerts." };
    }
    if (camera.enabled.checked && !selected(camera.events).length) {
      return { control: camera.events, message: "Select at least one detection type for enabled alerts." };
    }
    const localPath = (value) => /^\/(?!\/)[^\x00-\x1f\x7f\\]*$/.test(value);
    if (!localPath(camera.dashboard.value.trim())) {
      return { control: camera.tap, message: "Dashboard path must be a local path starting with /; select Dashboard to edit it." };
    }
    if (camera.cardDashboard && !localPath(camera.cardDashboard)) {
      return { control: camera.tap, message: "The card dashboard path is invalid. Select Hikvision Plus Card (live) and use this dashboard." };
    }
    return null;
  };
  const events = [
    { id: "linedetection", name: "Line crossing" },
    { id: "fielddetection", name: "Intrusion" },
    { id: "vmd", name: "Motion" },
  ];

  const open = async (host) => {
    if (host.shadowRoot.querySelector(".hp-alert-dialog")) return;
    const dialog = document.createElement("dialog");
    dialog.className = "hp-alert-dialog";
    dialog.innerHTML = `<style>
      .hp-alert-dialog { box-sizing:border-box; color:var(--primary-text-color, #212121);
        background:var(--ha-dialog-surface-background, var(--card-background-color, #fff));
        border:0; border-radius:12px; padding:24px; width:min(600px, calc(100vw - 32px));
        max-width:none; max-height:85vh; max-height:calc(100dvh - 32px);
        font-family:var(--paper-font-body1_-_font-family, Roboto, sans-serif);
        box-shadow:0 8px 24px #0004; }
      .hp-alert-dialog::backdrop { background:var(--mdc-dialog-scrim-color, #0008); }
      .hp-alert-dialog[open] { display:flex; flex-direction:column; overflow:hidden; }
      h2 { margin:0; font-size:20px; font-weight:500; line-height:28px; }
      .status { color:var(--secondary-text-color, #727272); font-size:14px; margin:8px 0 16px; }
      .content { min-height:0; overflow-y:auto; overscroll-behavior:contain; }
      .content > details { border-top:1px solid var(--divider-color, #ddd); }
      .content > details:last-child { border-bottom:1px solid var(--divider-color, #ddd); }
      .content > details > summary { cursor:pointer; font-size:16px; font-weight:500; padding:16px 0; }
      .settings { padding:0 4px 16px; display:grid; gap:18px; }
      .field { display:grid; gap:6px; color:var(--secondary-text-color, #727272); font-size:14px; }
      .field[hidden] { display:none; }
      .field input, .field select { box-sizing:border-box; width:100%; min-height:48px;
        color:var(--primary-text-color, #212121); background:var(--secondary-background-color, #f5f5f5);
        border:0; border-bottom:1px solid var(--secondary-text-color, #727272);
        border-radius:4px 4px 0 0; padding:10px 12px; font:inherit; font-size:16px; }
      .field input:focus, .field select:focus { outline:2px solid var(--primary-color, #03a9f4);
        outline-offset:-2px; }
      .hint, .empty { color:var(--secondary-text-color, #727272); font-size:12px; line-height:1.4; }
      .card-destination { font-size:14px; color:var(--secondary-text-color, #727272); }
      .card-destination button { display:block; padding:8px 0 0; font-size:14px; }
      .card-destination button[hidden] { display:none; }
      .toggle { display:flex; align-items:center; justify-content:space-between; gap:16px;
        min-height:40px; font-size:14px; cursor:pointer; }
      .toggle input { appearance:none; flex:none; position:relative; width:38px; height:22px;
        margin:0 2px; border-radius:12px; background:var(--disabled-text-color, #bdbdbd); cursor:pointer; }
      .toggle input::before { content:""; position:absolute; width:18px; height:18px; top:2px; left:2px;
        border-radius:50%; background:#fff; box-shadow:0 1px 3px #0005; transition:transform .15s; }
      .toggle input:checked { background:var(--primary-color, #03a9f4); }
      .toggle input:checked::before { transform:translateX(16px); }
      .toggle input:focus-visible, .option input:focus-visible { outline:2px solid var(--primary-color, #03a9f4);
        outline-offset:3px; }
      fieldset { border:0; margin:0; padding:0; min-width:0; }
      legend { padding:0 0 6px; color:var(--secondary-text-color, #727272); font-size:14px; }
      .multi-select > summary { box-sizing:border-box; min-height:48px; display:flex; align-items:center;
        gap:8px; padding:10px 12px; color:var(--primary-text-color, #212121);
        background:var(--secondary-background-color, #f5f5f5);
        border-bottom:1px solid var(--secondary-text-color, #727272); border-radius:4px 4px 0 0;
        cursor:pointer; font-size:16px; overflow-wrap:anywhere; }
      .multi-select > summary::-webkit-details-marker { display:none; }
      .multi-select > summary::after { content:""; flex:none; margin-left:auto; width:0; height:0;
        border-left:5px solid transparent; border-right:5px solid transparent;
        border-top:6px solid var(--secondary-text-color, #727272); }
      .multi-select[open] > summary::after { transform:rotate(180deg); }
      .multi-select > summary:focus-visible { outline:2px solid var(--primary-color, #03a9f4);
        outline-offset:-2px; }
      .multi-options { max-height:200px; overflow-y:auto; overscroll-behavior:contain;
        padding:4px 12px; background:var(--secondary-background-color, #f5f5f5); }
      .option { display:flex; align-items:center; gap:12px; min-height:40px; font-size:14px; cursor:pointer; }
      .option input { width:18px; height:18px; margin:0; accent-color:var(--primary-color, #03a9f4); }
      .buttons { display:flex; justify-content:flex-end; gap:8px; margin-top:20px; }
      button { border:0; border-radius:4px; background:transparent; color:var(--primary-color, #03a9f4);
        font:inherit; font-weight:500; cursor:pointer; padding:10px 16px; }
      button:hover { background:var(--secondary-background-color, #f5f5f5); }
      button:disabled { color:var(--disabled-text-color, #bdbdbd); cursor:default; }
      .error { color:var(--error-color, #db4437); font-size:14px; white-space:pre-wrap; }
    </style><h2>Camera alerts</h2><p class="status">Loading…</p>
    <div class="content"></div><div class="error" role="alert"></div>
    <div class="buttons"><button class="cancel" type="button">Cancel</button>
    <button class="save" type="button" disabled>Save</button></div>`;
    host.shadowRoot.appendChild(dialog);
    dialog.addEventListener("close", () => dialog.remove());
    dialog.querySelector(".cancel").addEventListener("click", () => dialog.close());
    dialog.showModal();
    const status = dialog.querySelector(".status");
    const error = dialog.querySelector(".error");
    const save = dialog.querySelector(".save");
    const content = dialog.querySelector(".content");
    try {
      const path = `${host._device.id}/alert_config`;
      const currentDashboard = window.location.pathname;
      const data = await host._api(path);
      status.textContent = "Choose alert settings for each camera.";
      const editors = [];
      for (const camera of data.channels) {
        const old = data.cameras[camera.id] || {};
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = camera.name;
        const settings = document.createElement("div");
        settings.className = "settings";
        details.append(summary, settings);
        const controls = {
          channel: camera.id, name: camera.name, details,
          enabled: field(settings, "Enable alerts", input("checkbox", old.enabled || false)),
          phones: selectMany(settings, "Phones", data.phones, old.phones || []),
          notificationChannel: field(settings, "Notification channel (Android)",
            input("text", old.notification_channel || "")),
          events: selectMany(settings, "Detection types", events, old.events || ["linedetection", "fielddetection"], false),
          snapshot: field(settings, "Include snapshot", input("checkbox", old.snapshot !== false)),
          cooldown: field(settings, "Minimum seconds between alerts", input("number", old.cooldown ?? 300)),
          tap: document.createElement("select"),
        };
        controls.notificationChannel.placeholder = "Use default";
        const hint = document.createElement("span");
        hint.className = "hint";
        hint.textContent = "Leave blank to keep the default channel. Set its sound in Android notification settings.";
        controls.notificationChannel.parentElement.appendChild(hint);
        for (const [value, name] of [
          ["camera", "Camera"], ["dashboard", "Dashboard"], ["card", "Hikvision Plus Card (live)"],
        ]) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = name;
          option.selected = value === (old.tap_action || "camera");
          controls.tap.appendChild(option);
        }
        field(settings, "Notification tap opens", controls.tap);
        controls.dashboard = field(settings, "Dashboard path", input("text", old.dashboard_url || "/lovelace/cameras"));
        controls.cardDashboard = old.card_dashboard_url || "";
        const destination = document.createElement("div");
        destination.className = "card-destination";
        const destinationText = document.createElement("span");
        const useCurrent = document.createElement("button");
        useCurrent.type = "button";
        useCurrent.textContent = "Use this dashboard instead";
        destination.append(destinationText, useCurrent);
        settings.appendChild(destination);
        const updateDestination = () => {
          controls.dashboard.parentElement.hidden = controls.tap.value !== "dashboard";
          destination.hidden = controls.tap.value !== "card";
          if (controls.tap.value === "card" && !controls.cardDashboard) {
            controls.cardDashboard = currentDashboard;
          }
          destinationText.textContent = `Opens the card on ${controls.cardDashboard}`;
          useCurrent.hidden = controls.cardDashboard === currentDashboard;
        };
        useCurrent.addEventListener("click", () => {
          controls.cardDashboard = currentDashboard;
          updateDestination();
        });
        controls.tap.addEventListener("change", updateDestination);
        updateDestination();
        controls.dark = field(settings, "Only when dark", input("checkbox", old.dark_only || false));
        controls.speakers = selectMany(settings, "Announcement speakers", data.speakers, old.speakers || []);
        controls.suppress = selectMany(settings, "Suppress after these cameras alert",
          data.channels.filter((item) => item.id !== camera.id), old.suppress_cameras || []);
        controls.window = field(settings, "Suppression window (seconds)", input("number", old.suppression_window ?? 120));
        controls.cooldown.min = 10; controls.cooldown.max = 3600;
        controls.window.min = 5; controls.window.max = 1800;
        for (const [control, text] of [
          [controls.cooldown, "Enter a whole number from 10 to 3600 seconds."],
          [controls.window, "Enter a whole number from 5 to 1800 seconds."],
        ]) {
          const hint = document.createElement("span");
          hint.className = "hint";
          hint.textContent = text;
          control.parentElement.appendChild(hint);
        }
        content.appendChild(details);
        editors.push(controls);
      }
      save.disabled = false;
      save.addEventListener("click", async () => {
        error.textContent = "";
        for (const camera of editors) {
          const invalid = validate(camera);
          if (invalid) {
            camera.details.open = true;
            error.textContent = `${camera.name}: ${invalid.message}`;
            invalid.control.focus();
            return;
          }
        }
        const cameras = editors.map((c) => ({
          channel: c.channel, enabled: c.enabled.checked, phones: selected(c.phones),
          notification_channel: c.notificationChannel.value.trim(),
          events: selected(c.events), snapshot: c.snapshot.checked, cooldown: Number(c.cooldown.value),
          tap_action: c.tap.value, dashboard_url: c.dashboard.value.trim(), dark_only: c.dark.checked,
          ...(c.cardDashboard ? { card_dashboard_url: c.cardDashboard } : {}),
          speakers: selected(c.speakers), suppress_cameras: selected(c.suppress),
          suppression_window: Number(c.window.value),
        }));
        save.disabled = true;
        try {
          await host._api(path, { method: "POST", body: {
            revision: data.revision, reset_legacy: true, cameras,
          } });
          dialog.close();
        } catch (err) {
          error.textContent = `Could not save alerts: ${host._errorText(err)}`;
          save.disabled = false;
        }
      });
    } catch (err) {
      status.textContent = "";
      error.textContent = `Could not load alerts: ${host._errorText(err)}`;
    }
  };

  proto._render = function (...args) {
    const result = render.apply(this, args);
    if (!this._hass?.user?.is_admin || !this._device) return result;
    const head = this.shadowRoot.querySelector(".fl-main > .head, ha-card > .head");
    if (!head || head.querySelector(".hp-alert-button")) return result;
    const button = document.createElement("button");
    button.className = "icon-btn hp-alert-button";
    button.type = "button";
    button.innerHTML = '<ha-icon icon="mdi:cog"></ha-icon>';
    button.title = "Configure camera alerts";
    button.setAttribute("aria-label", button.title);
    button.addEventListener("click", () => open(this));
    head.appendChild(button);
    return result;
  };
});
