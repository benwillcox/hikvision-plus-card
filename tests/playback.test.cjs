const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = (name) =>
  fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");

test("Home Assistant API errors display their actual detail", () => {
  const text = source("base-card.js");
  const start = text.indexOf("const errText =");
  const end = text.indexOf("\nconst pad =", start);
  assert.ok(start >= 0 && end > start);
  const errText = vm.runInNewContext(`${text.slice(start, end)}; errText`);
  assert.equal(errText({ status_code: 400, error: "Response error: 400", body: "Invalid camera" }),
    "400 Invalid camera");
  assert.equal(errText({ status_code: 409, body: { message: "Reload before saving" } }),
    "409 Reload before saving");
  assert.equal(errText({ error: "Request error" }), "Request error");
  assert.doesNotMatch(errText({ message: { detail: "failure" } }), /\[object Object\]/);
  const circular = { status_code: 500 }; circular.body = circular;
  assert.equal(errText(circular), "500 unknown error");
});

test("alert settings validate camera-specific limits and enabled destinations", () => {
  const text = source("alert-editor.js");
  const start = text.indexOf("  const selected =");
  const end = text.indexOf("  const events =", start);
  assert.ok(start >= 0 && end > start);
  const validate = vm.runInNewContext(`${text.slice(start, end)}; validate`);
  const selection = (values) => ({
    querySelectorAll: () => values.map((value) => ({ value })),
  });
  const camera = {
    cooldown: { value: "30" }, window: { value: "120" }, enabled: { checked: true },
    phones: selection(["phone"]), events: selection(["vmd"]),
    dashboard: { value: "/lovelace/cameras" }, cardDashboard: "/dashboard/security", tap: {},
  };
  assert.equal(validate(camera), null);
  for (const value of ["", "9", "3601", "10.5"]) {
    camera.cooldown.value = value;
    assert.match(validate(camera).message, /between 10 and 3600/);
  }
  for (const value of ["10", "20", "3600"]) {
    camera.cooldown.value = value;
    assert.equal(validate(camera), null);
  }
  camera.window.value = "4";
  assert.match(validate(camera).message, /between 5 and 1800/);
  camera.window.value = "5";
  camera.phones = selection([]);
  assert.match(validate(camera).message, /phone/);
  camera.enabled.checked = false;
  assert.equal(validate(camera), null);
  camera.enabled.checked = true;
  camera.phones = selection(["phone"]);
  camera.events = selection([]);
  assert.match(validate(camera).message, /detection type/);
  camera.events = selection(["vmd"]);
  camera.dashboard.value = "//other-host";
  assert.match(validate(camera).message, /Dashboard path/);
  camera.dashboard.value = "/lovelace/cameras";
  camera.cardDashboard = "/\\other-host";
  assert.match(validate(camera).message, /card dashboard path/);
});

const alertLinkHandler = (location, warnings) => {
  const text = source("base-card.js");
  const start = text.indexOf("  _applyAlertLink()");
  const end = text.indexOf("\n  _stopTimers()", start);
  assert.ok(start >= 0 && end > start);
  return vm.runInNewContext(`class Card {${text.slice(start, end)}}; Card.prototype`, {
    window: { location }, URLSearchParams, console: { warn: (...args) => warnings.push(args) },
  });
};

test("alert links select a matching recorder camera in live mode without affecting other cards", () => {
  const location = { search: "?hikvision_plus_device=nvr1&hikvision_plus_channel=2" };
  const warnings = [];
  const proto = alertLinkHandler(location, warnings);
  const card = Object.assign(Object.create(proto), {
    _device: { id: "nvr1" }, _loading: false, _channels: [{ id: 1 }, { id: 2 }],
    _selected: 1, _mode: "playback", _muted: false, _playbackUrl: "clip",
    _render() { this.renders = (this.renders || 0) + 1; },
    scrollIntoView() { this.scrolled = true; }, isConnected: true,
  });
  card._applyAlertLink();
  assert.equal(card._selected, 2);
  assert.equal(card._mode, "live");
  assert.equal(card._muted, true);
  assert.equal(card._playbackUrl, null);
  assert.equal(card.renders, 1);
  assert.ok(card.scrolled);
  card._selected = 1;
  card._applyAlertLink();
  assert.equal(card._selected, 2);
  card._device = { id: "other" };
  card._selected = 1;
  card._applyAlertLink();
  assert.equal(card._selected, 1);
  assert.equal(warnings.length, 0);
});

test("alert links ignore invalid or unavailable cameras", () => {
  const location = { search: "?hikvision_plus_device=nvr1&hikvision_plus_channel=2" };
  const warnings = [];
  const proto = alertLinkHandler(location, warnings);
  const card = Object.assign(Object.create(proto), {
    _device: { id: "nvr1" }, _loading: false, _channels: [{ id: 1 }],
    _selected: 1, _mode: "live", isConnected: true,
    _render() { throw new Error("unexpected render"); },
    scrollIntoView() { throw new Error("unexpected scroll"); },
  });
  card._applyAlertLink();
  assert.equal(card._selected, 1);
  assert.equal(warnings.length, 1);
  location.search = "?hikvision_plus_device=nvr1&hikvision_plus_channel=2junk";
  card._applyAlertLink();
  assert.equal(card._selected, 1);
});

const detectionHelpers = () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const filterOf =");
  const end = text.indexOf("  const updateChips =", start);
  assert.ok(start >= 0 && end > start);
  return vm.runInNewContext(
    `${text.slice(start, end)}\n({ chipLabel, countDetections, groupDetections })`,
    { iconSvg: () => "" }
  );
};

const detectionPlayback = () => {
  const base = source("base-card.js");
  const start = base.indexOf("  async _playFrom(when,");
  const end = base.indexOf("\n  async _liveUrl()", start);
  assert.ok(start >= 0 && end > start);
  const proto = vm.runInNewContext(`({${base.slice(start, end)}})`, { errText: String });
  const extras = source("wall-extras.js");
  const wrapperStart = extras.indexOf("    const basePlayFrom = proto._playFrom;");
  const wrapperEnd = extras.indexOf("    // ---- 11. replays", wrapperStart);
  assert.ok(wrapperStart >= 0 && wrapperEnd > wrapperStart);
  vm.runInNewContext(extras.slice(wrapperStart, wrapperEnd), {
    proto, clock: () => "10:00:00",
  });
  return proto;
};

const downloadMethods = (document) => {
  const text = source("base-card.js");
  const start = text.indexOf("  _paintDownloadStatus()");
  const end = text.indexOf("  // ---------------------------------------------------------------- render", start);
  assert.ok(start >= 0 && end > start);
  return vm.runInNewContext(`class Card {${text.slice(start, end)}}; Card.prototype`, {
    document, hhmmss: () => "10:20:30", errText: String,
  });
};

const timelineControls = () => {
  const text = source("base-card.js");
  const start = text.indexOf("  _wireTimeline(timeline,");
  const end = text.indexOf("\n  /** Does this subtree", start);
  assert.ok(start >= 0 && end > start);
  const proto = vm.runInNewContext(`class Card {${text.slice(start, end)}}; Card.prototype`);
  const elements = new Map();
  const element = () => ({
    handlers: {},
    classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ left: 0, width: 100 }),
    setPointerCapture() {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
    dispatch(type, props = {}) { this.handlers[type]({ preventDefault() {}, ...props }); },
  });
  const card = { querySelector(selector) {
    if (!elements.has(selector)) elements.set(selector, element());
    return elements.get(selector);
  } };
  const host = Object.assign(Object.create(proto), {
    _view: { from: 0, to: 1 }, _blocks: [], _dayStart: new Date(0),
    _dayEnd: new Date(86400000),
    _paintDownloadStatus() {}, _paintTimeline() {},
    _playFrom(time) { this.played = time; },
  });
  host._wirePlaybackControls(card);
  return { host, timeline: card.querySelector("#timeline") };
};

test("pinch zoom survives either finger releasing and continues panning from the zoomed view", () => {
  for (const [released, remaining, position] of [[1, 2, 80], [2, 1, 20]]) {
    const { host, timeline } = timelineControls();
    const pointer = (type, pointerId, clientX) => timeline.dispatch(type, { pointerId, clientX });
    pointer("pointerdown", 1, 30);
    pointer("pointerdown", 2, 70);
    pointer("pointermove", 1, 20);
    pointer("pointermove", 2, 80);
    const zoomed = { ...host._view };
    const span = zoomed.to - zoomed.from;
    assert.ok(span < 1);
    pointer("pointerup", released, released === 1 ? 20 : 80);
    pointer("pointermove", remaining, position);
    assert.equal(host._view.from, zoomed.from);
    assert.equal(host._view.to, zoomed.to);
    pointer("pointermove", remaining, position + 1);
    assert.ok(Math.abs((host._view.to - host._view.from) - span) < 1e-10);
    assert.ok(Math.abs(host._view.from - (zoomed.from - span / 100)) < 1e-10);
    pointer("pointerup", remaining, position + 1);
    timeline.dispatch("click", { clientX: position });
    assert.equal(host.played, undefined);
  }
});

test("cancelled pinch and capture loss preserve zoom and suppress seeking", () => {
  for (const release of ["pointercancel", "lostpointercapture"]) {
    const { host, timeline } = timelineControls();
    timeline.dispatch("pointerdown", { pointerId: 1, clientX: 30 });
    timeline.dispatch("pointerdown", { pointerId: 2, clientX: 70 });
    timeline.dispatch("pointermove", { pointerId: 2, clientX: 90 });
    const zoomed = { ...host._view };
    timeline.dispatch(release, { pointerId: 2, clientX: 90 });
    timeline.dispatch("pointermove", { pointerId: 1, clientX: 30 });
    assert.equal(host._view.from, zoomed.from);
    assert.equal(host._view.to, zoomed.to);
    timeline.dispatch("pointerup", { pointerId: 1, clientX: 30 });
    timeline.dispatch("click", { clientX: 30 });
    assert.equal(host.played, undefined);
  }
});

test("timeline still seeks on a tap and zooms with the wheel", () => {
  const { host, timeline } = timelineControls();
  timeline.dispatch("pointerdown", { pointerId: 1, clientX: 50 });
  timeline.dispatch("pointerup", { pointerId: 1, clientX: 50 });
  timeline.dispatch("click", { clientX: 50 });
  assert.equal(host.played.getTime(), 43200000);
  timeline.dispatch("wheel", { clientX: 50, deltaY: -1 });
  assert.ok(Math.abs(host._view.from - 0.1) < 1e-10);
  assert.ok(Math.abs(host._view.to - 0.9) < 1e-10);
});

test("live timeline zooms, survives repaint and pinch release, and seeks within the zoomed view", () => {
  const base = source("base-card.js");
  const gestureStart = base.indexOf("  _wireTimeline(timeline,");
  const gestureEnd = base.indexOf("\n  _wirePlaybackControls(card)", gestureStart);
  assert.ok(gestureStart >= 0 && gestureEnd > gestureStart);
  const proto = vm.runInNewContext(`class Card {${base.slice(gestureStart, gestureEnd)}}; Card.prototype`);
  const element = () => ({
    handlers: {}, classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ left: 0, width: 100 }),
    setPointerCapture() {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
    dispatch(type, props = {}) { this.handlers[type]({ preventDefault() {}, ...props }); },
  });
  const ruler = element();
  const reset = element();
  const wrap = { querySelector: (selector) => selector === "#livetl" ? ruler : reset };
  const host = Object.assign(Object.create(proto), {
    _selected: 1, _config: {}, _detLists: { 1: [{ kind: "person", time: 1 }] },
    shadowRoot: { querySelector: (selector) => selector === "#livetl" ? ruler : reset },
  });
  const text = source("fast-live.js");
  const start = text.indexOf("  const liveDay =");
  const end = text.indexOf("  const refreshLiveRuler", start);
  assert.ok(start >= 0 && end > start);
  const now = new Date(2026, 0, 1, 18).getTime();
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  let drawn, opened;
  const { wireLiveRuler, paintLiveRuler, liveDay } = vm.runInNewContext(
    `${text.slice(start, end)}; ({ wireLiveRuler, paintLiveRuler, liveDay })`,
    {
      Date: FixedDate,
      rulerHtml: (settings) => { drawn = settings; return "ruler"; },
      entryFor: () => ({}), goHistory: (...args) => { opened = args; },
    }
  );
  wireLiveRuler(host, wrap);
  paintLiveRuler(host);
  assert.equal(drawn.view.from, 0);
  assert.equal(drawn.detections.length, 1);
  ruler.dispatch("wheel", { clientX: 25, deltaY: -1 });
  assert.ok(Math.abs(host._liveView.from - 0.05) < 1e-10);
  assert.ok(Math.abs(host._liveView.to - 0.85) < 1e-10);
  assert.equal(reset.hidden, false);
  paintLiveRuler(host);
  assert.equal(drawn.view, host._liveView);
  ruler.dispatch("pointerdown", { pointerId: 1, clientX: 30 });
  ruler.dispatch("pointerdown", { pointerId: 2, clientX: 70 });
  ruler.dispatch("pointermove", { pointerId: 2, clientX: 90 });
  const zoomed = { ...host._liveView };
  ruler.dispatch("pointerup", { pointerId: 2, clientX: 90 });
  ruler.dispatch("pointermove", { pointerId: 1, clientX: 30 });
  assert.equal(host._liveView.from, zoomed.from);
  assert.equal(host._liveView.to, zoomed.to);
  ruler.dispatch("pointerup", { pointerId: 1, clientX: 30 });
  ruler.dispatch("click", { clientX: 30 });
  assert.equal(opened, undefined);
  ruler.dispatch("pointerdown", { pointerId: 3, clientX: 25 });
  ruler.dispatch("pointerup", { pointerId: 3, clientX: 25 });
  ruler.dispatch("click", { clientX: 25 });
  const { start: dayStart, end: dayEnd } = liveDay();
  assert.equal(opened[1], 1);
  assert.equal(opened[2], dayStart + (zoomed.from + 0.25 * (zoomed.to - zoomed.from)) * (dayEnd - dayStart));
  reset.dispatch("click");
  assert.equal(host._liveView.from, 0);
  assert.equal(host._liveView.to, 1);
  assert.equal(reset.hidden, true);
});

test("download acknowledges the request without claiming browser completion", async () => {
  let resolveSigning;
  const anchors = [];
  const document = {
    createElement() {
      const anchor = { click() { this.clicked = true; }, remove() { this.removed = true; } };
      anchors.push(anchor);
      return anchor;
    },
    body: { appendChild() {} },
  };
  const statusText = {};
  const status = { querySelector: () => statusText };
  const button = {};
  const host = Object.assign(Object.create(downloadMethods(document)), {
    _downloadUrl: "/save/1", _channels: [{ id: 1, name: "Front Camera" }],
    _selected: 1, _date: "2026-01-02", _cursor: new Date(),
    _hass: { callWS: () => new Promise((resolve) => { resolveSigning = resolve; }) },
    shadowRoot: { querySelector: (selector) => selector === "#download-status" ? status : button },
  });
  const pending = host._download();
  assert.equal(button.disabled, true);
  assert.equal(status.hidden, false);
  assert.equal(statusText.textContent, "Requesting download…");
  await host._download();
  assert.equal(anchors.length, 0);
  host._selected = 2;
  host._date = "2026-01-03";
  resolveSigning({ path: "/signed" });
  await pending;
  assert.equal(button.disabled, false);
  assert.match(statusText.textContent, /Download requested.*take a moment/i);
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].download, "Front_Camera_2026-01-02_102030.mp4");
  assert.equal(anchors[0].href, "/signed");
  assert.equal(anchors[0].clicked, true);
  assert.equal(anchors[0].removed, true);
  host._downloadStatus = null;
  host._paintDownloadStatus();
  assert.equal(status.hidden, true);
});

test("download signing failure clears the waiting state and reports the error", async () => {
  const status = { querySelector: () => ({}) };
  const button = {};
  const host = Object.assign(Object.create(downloadMethods({})), {
    _downloadUrl: "/save/1", _channels: [], _date: "2026-01-02",
    _hass: { callWS: async () => { throw new Error("signing failed"); } },
    shadowRoot: { querySelector: (selector) => selector === "#download-status" ? status : button },
    _render() { this.rendered = true; },
  });
  await host._download();
  assert.equal(button.disabled, false);
  assert.equal(status.hidden, true);
  assert.match(host._error, /signing failed/);
  assert.equal(host.rendered, true);
});

test("recent unindexed detections request direct playback through now", async () => {
  const proto = detectionPlayback();
  const detectionTime = Date.now() - 2000;
  const start = new Date(detectionTime - 5000);
  const host = Object.assign(Object.create(proto), {
    _mode: "playback", _selected: 1, _date: "today",
    _device: { id: "nvr" }, _clipSeconds: 600, _view: { from: 0.2, to: 0.5 },
    _blocks: [{ start: new Date(detectionTime - 60000), end: new Date(detectionTime - 1000) }],
    _render() {},
    async _loadTimeline() { this._view = { from: 0, to: 1 }; this._error = null; },
    async _api(path) {
      this.request = path;
      return { mp4_url: "clip", download_url: "save" };
    },
  });
  const before = Date.now();
  await host._playFrom(start, { detectionTime });
  const params = new URLSearchParams(host.request.split("?")[1]);
  assert.equal(new Date(params.get("start")).getTime(), start.getTime());
  assert.ok(new Date(params.get("end")).getTime() >= before);
  assert.ok(new Date(params.get("end")).getTime() <= Date.now());
  assert.equal(host._playbackUrl, "clip");
  assert.equal(host._downloadUrl, null);
  assert.equal(host._flUnindexedUrl, "clip");
  assert.equal(host._view.from, 0.2);
});

test("indexed detections keep normal playback and old missing detections report an error", async () => {
  const proto = detectionPlayback();
  const detectionTime = Date.now() - 600000;
  const start = new Date(detectionTime - 5000);
  const host = Object.assign(Object.create(proto), {
    _mode: "playback", _selected: 1, _date: "today",
    _device: { id: "nvr" }, _clipSeconds: 600,
    _blocks: [{ start: new Date(detectionTime - 60000), end: new Date(detectionTime + 30000) }],
    _render() {},
    async _loadTimeline() { this._error = null; },
    async _api(path) { this.request = path; return { mp4_url: "clip", download_url: "save" }; },
  });
  await host._playFrom(start, { detectionTime });
  assert.equal(host._downloadUrl, "save");
  assert.equal(new Date(new URLSearchParams(host.request.split("?")[1]).get("end")).getTime(),
    detectionTime + 30000);
  host._blocks = [];
  host.request = null;
  await host._playFrom(start, { detectionTime });
  assert.equal(host.request, null);
  assert.match(host._error, /No recording of this one/);
  assert.equal(host._playbackUrl, null);
});

test("detection playback skips a preceding block that ends before the event", async () => {
  const proto = detectionPlayback();
  const detectionTime = Date.now() - 600000;
  const host = Object.assign(Object.create(proto), {
    _mode: "playback", _selected: 1, _date: "today",
    _device: { id: "nvr" }, _clipSeconds: 600,
    _blocks: [
      { start: new Date(detectionTime - 30000), end: new Date(detectionTime - 1000) },
      { start: new Date(detectionTime + 1000), end: new Date(detectionTime + 30000) },
    ],
    _render() {},
    async _api(path) { this.request = path; return { mp4_url: "clip" }; },
  });
  await host._playFrom(new Date(detectionTime - 5000), { detectionTime });
  const params = new URLSearchParams(host.request.split("?")[1]);
  assert.equal(new Date(params.get("start")).getTime(), detectionTime + 1000);
});

test("a failed timeline refresh does not start speculative playback", async () => {
  const proto = detectionPlayback();
  const host = Object.assign(Object.create(proto), {
    _mode: "playback", _selected: 1, _date: "today", _blocks: [],
    _render() { this.rendered = true; },
    async _loadTimeline() { this._error = "Timeline failed: unavailable"; },
    async _api() { throw new Error("unexpected playback request"); },
  });
  const detectionTime = Date.now() - 1000;
  await host._playFrom(new Date(detectionTime - 5000), { detectionTime });
  assert.equal(host._error, "Timeline failed: unavailable");
  assert.equal(host.rendered, true);
});

test("unindexed playback surfaces video errors without affecting a newer selection", () => {
  const text = source("base-card.js");
  const start = text.indexOf("  _watchUnindexedPlayback(");
  const end = text.indexOf("\n  /**", start);
  assert.ok(start >= 0 && end > start);
  const { _watchUnindexedPlayback } = vm.runInNewContext(`({${text.slice(start, end)}})`);
  const listeners = {};
  const video = { addEventListener(name, callback) { listeners[name] = callback; } };
  const stage = { isConnected: true };
  const host = {
    _flUnindexedUrl: "clip", _playbackUrl: "clip",
    _render() { this.rendered = true; },
  };
  _watchUnindexedPlayback.call(host, video, stage, "clip");
  host._playbackUrl = "another";
  listeners.error();
  assert.equal(host._playbackUrl, "another");
  host._playbackUrl = "clip";
  listeners.error();
  assert.equal(host._playbackUrl, null);
  assert.match(host._error, /not available yet/i);
  assert.equal(host.rendered, true);
});

test("live stage rendered while detached starts on connection", async () => {
  const text = source("base-card.js");
  const connectStart = text.indexOf("  connectedCallback() {");
  const connectEnd = text.indexOf("\n  disconnectedCallback()", connectStart);
  const stageStart = text.indexOf("  _deferLiveStage(stage) {");
  const stageEnd = text.indexOf("\n  /** An error", stageStart);
  assert.ok(connectStart >= 0 && connectEnd > connectStart && stageStart >= 0 && stageEnd > stageStart);
  const methods = vm.runInNewContext(
    `class Card {${text.slice(connectStart, connectEnd)}${text.slice(stageStart, stageEnd)}}; Card.prototype`,
    { document: { addEventListener() {} }, window: { addEventListener() {} } }
  );
  const stage = { isConnected: false, dataset: { url: "stale" } };
  const host = Object.assign(Object.create(methods), {
    _mode: "live", _selected: 1, _hass: {}, _loading: false,
    shadowRoot: { querySelector: () => stage },
    _startSnapshots() {},
    _applyAlertLink() {},
    _renderLive(actual) { this.started = actual; },
  });
  await host._renderStage(stage);
  assert.equal(host.started, undefined);
  assert.equal(host._liveStagePending, true);
  assert.equal(stage.dataset.url, "");
  stage.isConnected = true;
  host.connectedCallback();
  assert.equal(host.started, stage);
  assert.equal(host._liveStagePending, false);
  host.started = null;
  host.connectedCallback();
  assert.equal(host.started, null);
  stage.isConnected = false;
  stage.dataset.url = "fast:1";
  assert.equal(host._deferLiveStage(stage), true);
  assert.equal(host._liveStagePending, true);
  assert.equal(stage.dataset.url, "");
  host._liveStagePending = false;
  host.shadowRoot.querySelector = () => ({});
  assert.equal(host._deferLiveStage(stage), true);
  assert.equal(host._liveStagePending, false);
});

test("advanced live player uses the stage still instead of its own loading image", async () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const subStream =");
  const end = text.indexOf("  // ---- next / previous camera", start);
  assert.ok(start >= 0 && end > start);
  const configs = [];
  const buildCard = vm.runInNewContext(`${text.slice(start, end)}\nbuildCard`, {
    window: { loadCardHelpers: async () => ({
      createCardElement: async (config) => {
        configs.push(config);
        return { style: { setProperty() {} } };
      },
    }) },
    navigator: { userAgent: "" },
    isWall: () => true,
  });
  const host = { _config: {}, _hass: {}, _muted: true };
  await buildCard(host, { entity: "camera.test" }, false);
  await buildCard(host, { entity: "camera.test" }, true);
  assert.equal(configs[0].live.show_image_during_load, false);
  assert.equal(configs[0].live.auto_unmute.length, 0);
  assert.equal(configs[0].cameras_global.dimensions.layout.fit, "contain");
  assert.equal(configs[1].live.show_image_during_load, false);
});

test("loading still preserves its aspect ratio until live video or an MJPEG image is ready", () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const hasLiveImage =");
  const end = text.indexOf("  // ---- fit the big picture", start);
  assert.ok(start >= 0 && end > start);
  let tick;
  let now = 0;
  const element = (tagName) => ({
    tagName: tagName.toUpperCase(), style: {}, attributes: {}, children: [], isConnected: true,
    setAttribute(name, value) { this.attributes[name] = value; },
    appendChild(child) { this.children.push(child); },
    remove() { this.isConnected = false; },
  });
  const { showLoadingStill } = vm.runInNewContext(
    `${text.slice(start, end)}\n({ showLoadingStill })`,
    {
      document: { createElement: element, createElementNS: (_, name) => element(name) },
      setInterval: (callback) => { tick = callback; return 1; },
      clearInterval() {},
      Date: { now: () => now },
    }
  );
  const stage = element("div");
  const host = { _selected: 1, _mode: "live", _snapshotUrls: new Map([[1, "/snapshot"]]),
    _hasLiveVideo: () => false };
  showLoadingStill(host, stage);
  const cover = stage.children[0];
  const svg = cover.children[0];
  assert.equal(svg.attributes.viewBox, "0 0 16 9");
  assert.equal(svg.attributes.preserveAspectRatio, "xMidYMid meet");
  assert.equal(svg.children[0].attributes.preserveAspectRatio, "xMidYMid meet");
  tick();
  assert.equal(cover.isConnected, true);
  host._hasLiveVideo = () => true;
  tick();
  assert.equal(cover.isConnected, false);

  host._hasLiveVideo = () => false;
  showLoadingStill(host, stage);
  const mjpegCover = stage.children[1];
  stage.children.push({ tagName: "IMG", complete: true, naturalWidth: 640, src: "/poster.jpg" });
  tick();
  assert.equal(mjpegCover.isConnected, true);
  stage.children.push({ tagName: "IMG", complete: true, naturalWidth: 640,
    src: "/api/camera_proxy_stream/camera.test" });
  tick();
  assert.equal(mjpegCover.isConnected, false);

  stage.children.pop();
  showLoadingStill(host, stage);
  const timedCover = stage.children[stage.children.length - 1];
  now = 12001;
  tick();
  assert.equal(timedCover.isConnected, false);
});

test("fullscreen live player fills the box and retains fitted status bounds", () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const fitFull =");
  const end = text.indexOf("  const unfitFull =", start);
  assert.ok(start >= 0 && end > start);
  const fitFull = vm.runInNewContext(`${text.slice(start, end)}\nfitFull`, { window: {}, console });
  for (const [width, height] of [[1024, 768], [1920, 800], [375, 812]]) {
    const properties = {};
    const box = {
      clientWidth: width, clientHeight: height,
      style: { setProperty(name, value) { properties[name] = parseFloat(value); } },
    };
    const card = { style: {} };
    fitFull({ _fastFull: {} }, box, { card });
    assert.equal(card.style.width, "100%");
    assert.equal(card.style.height, "100%");
    const pictureWidth = Math.floor(Math.min(width, height * 16 / 9));
    const pictureHeight = Math.floor(pictureWidth * 9 / 16);
    assert.equal(properties["--fl-full-top"], (height - pictureHeight) / 2);
    assert.equal(properties["--fl-full-right"], (width - pictureWidth) / 2);
  }
});

test("plain live player gets a fullscreen layer again when its player changes", async () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const renderPlainLive =");
  const end = text.indexOf("  proto._renderLive = async function", start);
  assert.ok(start >= 0 && end > start);
  let observer;
  const stage = {
    isConnected: true,
    player: { tagName: "HA-CAMERA-STREAM" },
    querySelector(selector) { return selector.includes("ha-camera-stream") ? this.player : null; },
    appendChild(layer) { layer.parentElement = this; layer.isConnected = true; },
  };
  const host = { _mode: "live" };
  const layers = [];
  const renderPlainLive = vm.runInNewContext(`${text.slice(start, end)}\nrenderPlainLive`, {
    originalLive: async () => {},
    isWall: () => false,
    makeLayer: (owner, parent, player, options) => {
      const layer = {
        card: player, options,
        fullButton: { remove() {} },
        remove() { this.parentElement = null; this.isConnected = false; },
      };
      layers.push(layer);
      return layer;
    },
    renderStatus() {},
    showLoadingStill() {},
    MutationObserver: class {
      constructor(callback) { observer = callback; }
      observe() {}
      disconnect() {}
    },
    console,
  });
  await renderPlainLive(host, stage);
  assert.equal(layers.length, 1);
  assert.equal(layers[0].options.noSwap, true);
  assert.notEqual(layers[0].options.passThrough, true);
  observer();
  assert.equal(layers.length, 1);

  stage.player = { tagName: "HA-HLS-PLAYER" };
  observer();
  assert.equal(layers.length, 2);
  assert.equal(layers[0].isConnected, false);
  assert.equal(layers[1].card, stage.player);

  let exited = 0;
  host._fastFull = { exit() { exited++; host._fastFull = null; } };
  layers[1].remove();
  stage.player = null;
  observer();
  assert.equal(exited, 1);
});

test("clicking a live picture opens fullscreen", () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const makeLayer =");
  const end = text.indexOf("  // ---- full screen ", start);
  assert.ok(start >= 0 && end > start);
  let entered;
  const createElement = () => ({
    style: {}, handlers: {},
    setAttribute() {},
    appendChild() {},
    addEventListener(name, callback) { this.handlers[name] = callback; },
  });
  const makeLayer = vm.runInNewContext(`${text.slice(start, end)}\nmakeLayer`, {
    document: { createElement },
    enterFull: (...args) => { entered = args; },
    swapCamera() {},
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    MAX_ZOOM: 8,
  });
  const host = {}, stage = {}, player = {};
  const layer = makeLayer(host, stage, player, { noSwap: true });
  layer.handlers.click({ stopPropagation() {} });
  assert.equal(entered[0], host);
  assert.equal(entered[1], stage);
  assert.equal(entered[2], layer);
});

test("history chips and camera badges count the same 20-second groups", async () => {
  const text = source("fast-live.js");
  const countsStart = text.indexOf("  const loadCounts =");
  const countsEnd = text.indexOf("  if (proto._loadTimeline", countsStart);
  assert.ok(countsStart >= 0 && countsEnd > countsStart);
  const { chipLabel, countDetections, groupDetections } = detectionHelpers();
  const base = Date.parse("2026-01-01T10:00:00Z");
  const detections = [
    { kind: "vehicle", time: base + 30000 },
    { kind: "person", time: base + 20000 },
    { kind: "vehicle", time: base },
    { kind: "vehicle", time: base + 15000 },
    { kind: "vehicle", time: base + 20000 },
    { kind: "vehicle", time: base + 90000 },
    { kind: "person", time: base },
    { kind: "person", time: base + 20001 },
  ];
  assert.match(chipLabel({ _detections: detections }, "vehicle"), /class="fl-n">3</);
  assert.match(chipLabel({ _detections: detections }, "person"), /class="fl-n">2</);
  assert.equal(chipLabel({ _detections: detections }, "all"), "All");
  const channels = groupDetections([
    { ch: 1, kind: "vehicle", time: base },
    { ch: 2, kind: "vehicle", time: base },
    { ch: 1, kind: "vehicle", time: base + 20000 },
  ]);
  assert.equal(channels.length, 2);

  const host = {
    _device: { id: "recorder" },
    _channels: [{ id: 1 }],
    _api: async () => ({
      detections: detections.map((d) => ({ ...d, time: new Date(d.time).toISOString() })),
    }),
  };
  const loadCounts = vm.runInNewContext(`${text.slice(countsStart, countsEnd)}\nloadCounts`, {
    countDetections, isWall: () => true, entryFor: () => ({}), hook() {},
    applyActivity() {}, wallData() {},
  });
  await loadCounts(host);
  assert.equal(host._counts[1].vehicle, 3);
  assert.equal(host._counts[1].person, 2);
});

test("timeline renders groups at the first detection time", () => {
  const text = source("fast-live.js");
  const start = text.indexOf("    rulerHtml = (s) => {");
  const end = text.lastIndexOf("    };", text.indexOf("  // Filter chips", start));
  assert.ok(start >= 0 && end > start);
  const ruler = vm.runInNewContext(
    `let rulerHtml;\n${text.slice(start, end + "    };".length)}\nrulerHtml`,
    { window: { innerWidth: 1000 }, skyGradient: () => "", iconSvg: () => "",
      clock: () => "", groupDetections: detectionHelpers().groupDetections }
  );
  const detections = [
    { kind: "person", time: 36000000 },
    { kind: "person", time: 36015000 },
    { kind: "person", time: 36020000 },
    { kind: "person", time: 36030000 },
    { kind: "vehicle", time: 36001000 },
  ];
  const settings = { dayStart: 0, dayEnd: 86400000, view: { from: 0, to: 1 }, detections };
  const html = ruler(settings);
  const people = [...html.matchAll(/class="fl-pin person" style="left:([^%]+)%"/g)];
  assert.equal(people.length, 2);
  assert.notEqual(people[0][1], people[1][1]);
  assert.equal((html.match(/class="fl-pin vehicle"/g) || []).length, 1);
  assert.equal((ruler({ ...settings, filter: "vehicle" }).match(/class="fl-pin /g) || []).length, 1);
  const zoomed = ruler({ ...settings, view: { from: 9 / 24, to: 11 / 24 } });
  assert.match(zoomed, /class="fl-pin person icon" style="left:50\.000000%"/);
  assert.match(zoomed, /class="fl-pin vehicle icon"/);
});

test("detection list groups events without dropping groups without images", () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  function paintSide(host) {");
  const end = text.indexOf("\n  // The Live timeline:", start);
  assert.ok(start >= 0 && end > start);
  const list = {
    dataset: {}, children: [], querySelectorAll: () => [],
    appendChild(child) { this.children.push(child); },
    set innerHTML(value) { if (!value) this.children = []; },
  };
  const head = {};
  const root = { querySelector: (selector) => selector === ".fl-side-list" ? list : head };
  const detections = Array.from({ length: 45 }, (_, i) => [0, 15000].map((offset) => ({
    kind: "vehicle", time: 100000 + i * 21000 + offset, picture: null,
  }))).flat();
  const host = {
    _mode: "playback", _selected: 1, _channels: [{ id: 1, name: "Camera" }],
    _detections: detections, shadowRoot: root,
  };
  let opened;
  const createElement = () => ({
    dataset: {}, classList: { add() {} }, lastChild: {}, handlers: {},
    addEventListener(name, callback) { (this.handlers[name] ||= []).push(callback); },
  });
  const paintSide = vm.runInNewContext(`${text.slice(start, end)}\npaintSide`, {
    isWall: () => true, filterOf: (value) => value._detectionFilter || "all", iconSvg: () => "",
    CHIP_WORD_ONE: { person: "Person", vehicle: "Vehicle" }, clock: () => "10:00:00",
    document: { createElement }, console, groupDetections: detectionHelpers().groupDetections,
    goHistory: (...args) => { opened = args; },
  });
  paintSide(host);
  assert.equal(list.children.length, 45);
  assert.match(list.children[0].innerHTML, /No image/);
  assert.equal(new Set(list.children.map((row) => row.dataset.key)).size, 45);
  list.children[0].handlers.click[1]();
  assert.equal(opened[1], 1);
  assert.equal(opened[2], opened[3] - 5000);
  assert.equal(opened[3], 100000 + 44 * 21000);
  detections[0].kind = "person";
  detections[1].kind = "person";
  host._detectionFilter = "vehicle";
  paintSide(host);
  assert.equal(list.children.length, 44);
  host._mode = "live";
  host._detLists = { 1: detections };
  paintSide(host);
  assert.equal(list.children.length, 45);
});

test("linked PTZ timeline retains closely spaced detections", async () => {
  const text = source("wall-extras.js");
  const start = text.indexOf("    const originalApi = proto._api;");
  const end = text.indexOf("    // ---- 5. PERSON", start);
  assert.ok(start >= 0 && end > start);
  const time = "2026-01-01T10:00:00.000Z";
  const proto = {
    _api: async (path) => ({ detections: [{ kind: "person", time, picture: path }] }),
  };
  vm.runInNewContext(text.slice(start, end), { proto });
  const endOfDay = new Date("2026-01-01T23:59:59.000Z");
  const host = Object.assign(Object.create(proto), {
    _config: { ptz: { channel: 1, linked: [2] } },
    _dayEnd: endOfDay,
  });
  const day = await host._api(`rec/1/detections?end=${encodeURIComponent(endOfDay.toISOString())}`);
  assert.equal(day.detections.length, 2);
  const today = await host._api("rec/1/detections?end=now");
  assert.equal(today.detections.length, 1);
});

test("built card registers the new type and uses the renamed integration API", async () => {
  const bundle = fs.readFileSync(
    path.join(__dirname, "..", "dist", "hikvision-plus-card.js"), "utf8"
  );
  const definitions = new Map();
  const customElements = {
    get: (name) => definitions.get(name),
    define: (name, value) => definitions.set(name, value),
    whenDefined: (name) => Promise.resolve(definitions.get(name)),
    upgrade() {},
  };
  const window = {
    customElements,
    addEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  vm.runInNewContext(bundle, {
    window, customElements, HTMLElement: class {}, navigator: { userAgent: "", vendor: "" },
    document: { createElement: () => ({ canPlayType: () => "" }), addEventListener() {} },
    console: { info() {}, warn() {} }, setTimeout, clearTimeout, URL, Promise,
  });
  const Card = definitions.get("hikvision-plus-card");
  assert.ok(Card);
  assert.equal(Card.getStubConfig().type, "custom:hikvision-plus-card");
  assert.equal(definitions.has("ultimate-nvr-card"), false);
  assert.equal(definitions.has("hikvision-card"), false);
  const Editor = definitions.get("hikvision-plus-card-editor");
  let called;
  const editor = Object.create(Editor.prototype);
  editor._hass = { callApi: async (method, endpoint) => {
    called = [method, endpoint];
    return { devices: [] };
  } };
  editor._render = () => {};
  await editor._load();
  assert.deepEqual(called, ["GET", "hikvision_plus/devices"]);
  assert.ok(bundle.includes('callService("hikvision_plus", "ptz"'));
});

test("native HLS playback is limited to Apple rather than desktop or Android", () => {
  const code = source("fast-live.js").match(
    /const nativeHls = \(\(\) => \{[\s\S]*?\n  \}\)\(\);/
  );
  assert.ok(code);
  const route = (vendor, userAgent, supported) => vm.runInNewContext(
    `${code[0]}\nnativeHls`,
    {
      document: { createElement: () => ({ canPlayType: () => supported }) },
      navigator: { vendor, userAgent },
    }
  );

  assert.equal(route("Google Inc.", "Windows Chrome", "maybe"), false);
  assert.equal(route("Apple Computer, Inc.", "iPhone", "probably"), true);
  assert.equal(route("Google Inc.", "Android Chrome", "maybe"), false);
  assert.equal(route("Apple Computer, Inc.", "Android", "maybe"), false);
  assert.equal(route("Apple Computer, Inc.", "iPhone", ""), false);
});

test("Android uses paced replay regardless of native HLS support", () => {
  const code = source("wall-extras.js").match(/const PLAIN_FAST =[^;]+;/);
  assert.ok(code);
  const plainFast = (userAgent, nativeHls, apple) => vm.runInNewContext(
    `${code[0]}\nPLAIN_FAST`,
    { navigator: { userAgent }, NATIVE_HLS: nativeHls, APPLE: apple }
  );
  assert.equal(plainFast("Android Chrome", true, false), false);
  assert.equal(plainFast("Android WebView", false, false), false);
  assert.equal(plainFast("Windows Firefox", false, false), true);
  assert.equal(plainFast("Windows Edge", true, false), true);
  assert.equal(plainFast("iPhone", true, true), false);
});

test("live starts muted for autoplay and preserves a later user choice", () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const originalRender = proto._render;");
  const end = text.indexOf("  // ---- thumbnails for cameras", start);
  assert.ok(start >= 0 && end > start);
  const noop = () => {};
  const hostFor = (userAgent) => {
    const proto = { _render() {} };
    vm.runInNewContext(text.slice(start, end), {
      proto, navigator: { userAgent }, window: { addEventListener: noop },
      applyColumns: noop, releaseReplays: noop, ensureLook: noop, dressMute: noop,
      wallAfterRender: noop, armRecording: noop, paintStatus: noop, pollRecording: noop,
      applyActivity: noop, loadCounts: noop, fitStage: noop, wireTiles: noop,
      syncTiles: noop,
    });
    return Object.assign(Object.create(proto), { _muted: true, _channels: [], _mode: "live" });
  };
  const android = hostFor("Android WebView");
  android._render();
  assert.equal(android._muted, true);
  android._muted = false;
  android._render();
  assert.equal(android._muted, false);
  const desktop = hostFor("Windows Chrome");
  desktop._render();
  assert.equal(desktop._muted, true);
  desktop._muted = false;
  desktop._render();
  assert.equal(desktop._muted, false);
  const playback = hostFor("Windows Chrome");
  playback._mode = "playback";
  playback._render();
  assert.equal(playback._muted, false);
});

test("switching Android live cameras resets mute without resetting it on rerender", () => {
  const text = source("fast-live.js");
  const code = text.match(/  const prepareAndroidLive = \(host\) => \{[\s\S]*?\n  \};/);
  assert.ok(code);
  let painted = 0;
  const prepare = (userAgent) => vm.runInNewContext(`${code[0]}\nprepareAndroidLive`, {
    navigator: { userAgent }, paintMuteButton: () => painted++,
  });
  const android = { _selected: 1, _muted: false };
  const prepareAndroid = prepare("Android WebView");
  prepareAndroid(android);
  assert.equal(android._muted, true);
  android._muted = false;
  prepareAndroid(android);
  assert.equal(android._muted, false);
  android._selected = 2;
  prepareAndroid(android);
  assert.equal(android._muted, true);
  assert.equal(painted, 2);
  const desktop = { _selected: 1, _muted: false };
  prepare("Windows Chrome")(desktop);
  assert.equal(desktop._muted, false);
});

test("the live speaker enables sound after muted autoplay", () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const toggleMute =");
  const end = text.indexOf("  const paintMuteButton =", start);
  assert.ok(start >= 0 && end > start);
  const toggleMute = vm.runInNewContext(`${text.slice(start, end)}\ntoggleMute`, {
    paintMuteButton() {}, flashLabel() {},
  });
  const video = { tagName: "VIDEO", muted: true };
  const host = { _muted: true };
  toggleMute(host, { children: [video] });
  assert.equal(host._muted, false);
  assert.equal(video.muted, false);
});

test("fast playback fallback stays paced through rerenders and resets for another clip", async () => {
  const text = source("wall-extras.js");
  const start = text.indexOf("    const pacedPlayback = proto._renderPlayback;");
  const end = text.indexOf("    // ... or on its next state update.", start);
  assert.ok(start >= 0 && end > start);
  const timers = [];
  const routes = [];
  const video = () => ({
    readyState: 0,
    currentTime: 0,
    src: "http://example.test/video",
    addEventListener() {},
  });
  const stage = { isConnected: true, dataset: {}, querySelector: () => video() };
  const proto = {
    _renderPlayback() {
      routes.push(this._playbackUrl);
      return Promise.resolve();
    },
  };
  vm.runInNewContext(text.slice(start, end), {
    proto,
    PLAIN_FAST: true,
    CHROME_PACED: false,
    appleFast: () => false,
    setTimeout: (callback) => (timers.push(callback), timers.length),
    clearTimeout() {},
  });
  const host = Object.assign(Object.create(proto), {
    _playbackUrl: "/1/clip/100/200.mp4",
    _downloadUrl: "/1/save/100/200.mp4",
  });

  host._renderPlayback(stage);
  await new Promise(setImmediate);
  assert.equal(routes.at(-1), "/1/save/100/200.mp4");
  timers[0]();
  await new Promise(setImmediate);
  assert.equal(routes.at(-1), "/1/clip/100/200.mp4");
  host._renderPlayback(stage);
  await new Promise(setImmediate);
  assert.equal(routes.at(-1), "/1/clip/100/200.mp4");

  host._playbackUrl = "/1/clip/300/400.mp4";
  host._downloadUrl = "/1/save/300/400.mp4";
  host._renderPlayback(stage);
  await new Promise(setImmediate);
  assert.equal(routes.at(-1), "/1/save/300/400.mp4");
});

test("Chrome and Android use paced playback without changing the download", async () => {
  const text = source("wall-extras.js");
  const browserCode = text.match(/const CHROME_PACED =[\s\S]*?;/);
  assert.ok(browserCode);
  const isChromePaced = (vendor, userAgent) => vm.runInNewContext(
    `${browserCode[0]}\nCHROME_PACED`, { navigator: { vendor, userAgent } }
  );
  assert.equal(isChromePaced("Google Inc.", "Windows Chrome/156.0"), true);
  assert.equal(isChromePaced("Google Inc.", "Android Chrome/156.0"), false);
  assert.equal(isChromePaced("Google Inc.", "Chrome/156.0 Edg/156.0"), false);
  assert.equal(isChromePaced("Google Inc.", "Chrome/156.0 OPR/100.0"), false);
  assert.equal(isChromePaced("Apple Computer, Inc.", "Safari"), false);
  assert.equal(isChromePaced("", "Firefox"), false);

  const start = text.indexOf("    const pacedPlayback = proto._renderPlayback;");
  const end = text.indexOf("    // ... or on its next state update.", start);
  assert.ok(start >= 0 && end > start);
  for (const [plainFast, chromePaced] of [[true, true], [false, false]]) {
    const routes = [];
    const proto = {
      _renderPlayback() {
        routes.push(this._playbackUrl);
        return Promise.resolve();
      },
    };
    vm.runInNewContext(text.slice(start, end), {
      proto, PLAIN_FAST: plainFast, CHROME_PACED: chromePaced,
      appleFast: () => false, setTimeout, clearTimeout,
    });
    const host = Object.assign(Object.create(proto), {
      _playbackUrl: "/1/clip/100/200.mp4",
      _downloadUrl: "/1/save/100/200.mp4",
    });
    const stage = { isConnected: true, dataset: {}, querySelector: () => null };
    host._renderPlayback(stage);
    await new Promise(setImmediate);
    assert.deepEqual(routes, ["/1/clip/100/200.mp4"]);
    assert.equal(host._downloadUrl, "/1/save/100/200.mp4");
  }
});

test("replay transport and fullscreen tap share pause state, including buffering", async () => {
  const text = source("fast-live.js");
  const start = text.indexOf("  const dressReplay = (host, stage) => {");
  const end = text.indexOf("  const originalPlayback = proto._renderPlayback;", start);
  assert.ok(start >= 0 && end > start);
  const handlers = new Map();
  const timers = [];
  let rejectInitial;
  let plays = 0;
  const button = {
    setAttribute(name, value) { this[name] = value; },
  };
  const video = {
    paused: true, ended: false, isConnected: true, currentTime: 0, src: "/clip/test",
    buffered: { length: 0 },
    setAttribute() {},
    addEventListener(name, callback, options) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push({ callback, once: options && options.once });
    },
    emit(name) {
      for (const listener of [...(handlers.get(name) || [])]) {
        if (listener.once) {
          handlers.set(name, handlers.get(name).filter((entry) => entry !== listener));
        }
        listener.callback();
      }
    },
    play() {
      this.paused = false;
      this.emit("play");
      plays += 1;
      return plays === 1 ? new Promise((_resolve, reject) => { rejectInitial = reject; }) : Promise.resolve();
    },
    pause() { this.paused = true; this.emit("pause"); },
  };
  const stage = {
    isConnected: true, style: {},
    querySelector: () => video,
    querySelectorAll: () => [],
    append() {},
  };
  const host = { shadowRoot: { querySelector: () => button } };
  let fullscreenTap;
  const scope = {
    document: { createElement: () => ({ style: {}, setAttribute() {}, addEventListener() {} }) },
    symbol: (name) => name,
    makeLayer: (_host, _stage, _video, options) => { fullscreenTap = options.onTap; return {}; },
    movePlayhead() {},
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: (callback) => (timers.push(callback), timers.length),
    clearInterval() {},
    console,
  };
  vm.runInNewContext(`${text.slice(start, end)}\ndressReplay(host, stage);`, { ...scope, host, stage });
  assert.equal(button["aria-label"], "Pause");
  video._flToggleReplay();
  assert.equal(video.paused, true);
  assert.equal(button["aria-label"], "Play");
  rejectInitial(new Error("play interrupted by pause"));
  await new Promise(setImmediate);
  assert.equal(plays, 1);
  assert.equal(video.paused, true);
  fullscreenTap();
  assert.equal(video.paused, false);
  assert.equal(button["aria-label"], "Pause");

  video.emit("playing");
  assert.equal(video.paused, true);
  assert.equal(button["aria-label"], "Pause");
  video._flToggleReplay();
  assert.equal(button["aria-label"], "Play");
  timers[0]();
  assert.equal(video.paused, true);
  video._flToggleReplay();
  assert.equal(video.paused, false);
  assert.equal(button["aria-label"], "Pause");
  video.pause();
  video.ended = true;
  video.emit("ended");
  assert.equal(button["aria-label"], "Play");
});

test("wall fill keeps camera row heights proportional to their width", () => {
  const text = source("wall-extras.js");
  const start = text.indexOf("    const FILL_COLUMNS =");
  const end = text.indexOf("    const watchFill =", start);
  assert.ok(start >= 0 && end > start);
  for (const mode of ["focus", "grid"]) {
    const properties = {};
    const attrs = { lm: mode };
    const stage = { classList: { contains: () => false } };
    const tile = { classList: { contains: (name) => name === "tile" } };
    const summary = { style: {}, classList: { contains: (name) => name === "fl-sum" } };
    const header = { classList: { contains: () => false }, getBoundingClientRect: () => ({ height: 40 }) };
    const main = {
      clientWidth: 1008, children: [stage, header],
      querySelectorAll: () => Array(9).fill(tile),
      querySelector: (selector) => selector === ".fl-sum" ? summary : null,
    };
    const host = {
      _config: {},
      shadowRoot: { querySelector: (selector) => selector === ".fl-main" ? main : stage },
      getAttribute: (name) => attrs[name],
      setAttribute: (name, value) => { attrs[name] = value; },
      removeAttribute: (name) => { delete attrs[name]; },
      toggleAttribute() {},
      getBoundingClientRect: () => ({ top: 0 }),
      style: { setProperty: (name, value) => { properties[name] = value; } },
    };
    vm.runInNewContext(`${text.slice(start, end)}\nfillScreen(host);`, {
      host, layoutOf: () => mode, orderCells() {}, paintLayoutSwitch() {},
      NARROW: { matches: false }, SHORT: { matches: false }, W: {},
      scrollParent: () => null, window: { innerHeight: 900, scrollY: 0 },
      getComputedStyle: () => ({ display: "block" }), console,
    });
    assert.ok(Object.hasOwn(attrs, "flx-fill"));
    const rowHeight = Number(/repeat\(\d+, ([\d.]+)px\)/.exec(properties["--flx-rows"])[1]);
    const columns = Number(properties["--flx-cols"]);
    const cellWidth = (1000 - (columns - 1) * 4) / columns;
    assert.ok(Math.abs(cellWidth / rowHeight - 16 / 9) < 0.001);
  }
});
