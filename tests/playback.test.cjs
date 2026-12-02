const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = (name) =>
  fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");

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

test("Android live starts muted for autoplay and preserves a later user choice", () => {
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
  assert.equal(desktop._muted, false);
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
