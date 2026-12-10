// Rate-board + settings test for Slide Quảng Cáo TV v1.0.2.
//
// What this proves, in fresh Node `vm` contexts per scenario:
//   1. the rate-board slide appears once per cycle, after the last photo,
//      showing the default rates (EUR 22/27, USD 19/25, GBP 24/29 — the
//      Doi-Tien defaults) and "SMĚNÁRNA" when no store is set;
//   2. BLUE (403) opens the settings panel and freezes the slideshow;
//   3. UP/DOWN moves focus, LEFT/RIGHT adjusts a rate by 0.1 and cycles
//      the store name, and every change is saved to localStorage at once;
//   4. OK / BACK in settings saves and closes (BACK never exits from
//      settings); the slideshow resumes afterwards;
//   5. rates + store name survive a restart (same localStorage);
//   6. garbage / out-of-range stored rates fall back to defaults / clamp.
// Run: node tests/rates.test.js
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var JS_DIR = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'www', 'js');
var util = require(path.join(JS_DIR, 'util.js'));

// --------------------------------------------------- pure rate helpers ---
assert.deepStrictEqual(
  util.defaultRates(),
  { EUR: { buy: 22, sell: 27 }, USD: { buy: 19, sell: 25 }, GBP: { buy: 24, sell: 29 } },
  'default rates match the Doi-Tien app');
assert.strictEqual(util.formatRate(22), '22.0', '22 formats as 22.0');
assert.strictEqual(util.formatRate(24.5), '24.5', '24.5 formats as 24.5');
assert.strictEqual(util.clampRate(-5), 0, 'negative clamps to 0');
assert.strictEqual(util.clampRate(1000), 999.9, 'over-max clamps to 999.9');
assert.strictEqual(util.clampRate(NaN), 0, 'NaN clamps to 0');
assert.strictEqual(util.clampRate(22.04), 22, 'rounds to 1 decimal (22.04 -> 22)');
assert.strictEqual(util.clampRate(22.05), 22.1, 'rounds to 1 decimal (22.05 -> 22.1)');
assert.deepStrictEqual(
  util.normalizeRates({ EUR: { buy: 5000 } }),
  { EUR: { buy: 999.9, sell: 27 }, USD: { buy: 19, sell: 25 }, GBP: { buy: 24, sell: 29 } },
  'partial rates: valid fields kept (clamped), missing ones default');
assert.deepStrictEqual(
  util.normalizeRates({ USD: { buy: 'abc', sell: 25 } }),
  util.defaultRates(),
  'non-numeric buy falls back to the default');
assert.deepStrictEqual(util.normalizeRates('junk'), util.defaultRates(), 'non-object rates fall back to defaults');
assert.deepStrictEqual(util.normalizeRates(null), util.defaultRates(), 'null rates fall back to defaults');
assert.strictEqual(util.STORE_NAMES[0], '', 'first store entry is empty (no store set)');
assert.ok(util.STORE_NAMES.indexOf('Legerova 27') !== -1, 'known stores are in the cycle list');
console.log('ok - rate helpers: defaults, clamp, format, normalize');

// ---------------------------------------------------------- fake clock ---
var realSetTimeout = setTimeout;
var now = 0;
var nextTimerId = 1;
var timers = []; // { id, fn, at }
function fakeSetTimeout(fn, ms) {
  var id = nextTimerId++;
  timers.push({ id: id, fn: fn, at: now + (ms || 0) });
  return id;
}
function fakeClearTimeout(id) {
  timers = timers.filter(function (t) { return t.id !== id; });
}
function flush() {
  return new Promise(function (resolve) { realSetTimeout(resolve, 0); });
}
// Advance virtual time by ms, firing every due timer in order (and flushing
// microtasks after each one, so stubbed fetch promises resolve before their
// 10-second fetch timeout can fire).
async function runTimers(ms) {
  var target = now + ms;
  for (;;) {
    var due = null;
    for (var i = 0; i < timers.length; i++) {
      if (timers[i].at <= target && (!due || timers[i].at < due.at)) due = timers[i];
    }
    if (!due) break;
    timers = timers.filter(function (t) { return t !== due; });
    now = due.at;
    due.fn();
    await flush();
  }
  now = target;
}

// ------------------------------------------------------------ DOM stub ---
// Same minimal stub as tests/slideshow-fallback.test.js, plus a
// localStorage stub and a recursive findById (the settings panel and the
// rate board are built by app.js with createElement, not getElementById).
function makeEl(id) {
  var classes = new Set();
  var el = {
    id: id || '',
    children: [],
    innerHTML: '',
    textContent: '',
    src: '',
    alt: '',
    removed: false,
    classList: {
      add: function (c) { classes.add(c); },
      remove: function (c) { classes.delete(c); },
      contains: function (c) { return classes.has(c); }
    },
    appendChild: function (c) { el.children.push(c); return c; },
    remove: function () { el.removed = true; },
    addEventListener: function () {},
    setAttribute: function () {}
  };
  Object.defineProperty(el, 'className', {
    get: function () { return Array.from(classes).join(' '); },
    set: function (v) {
      classes = new Set(String(v || '').split(/\s+/).filter(Boolean));
    },
    enumerable: true,
    configurable: true
  });
  return el;
}

function findById(root, id) {
  if (!root) return null;
  if (root.id === id) return root;
  for (var i = 0; i < (root.children || []).length; i++) {
    var found = findById(root.children[i], id);
    if (found) return found;
  }
  return null;
}

function makeStorage(seed) {
  var m = {};
  if (seed) {
    Object.keys(seed).forEach(function (k) { m[k] = seed[k]; });
  }
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem: function (k, v) { m[k] = String(v); },
    _dump: function () { return m; }
  };
}

function buildSandbox(fetchMode, storage) {
  var byId = {};
  ['prompt', 'error'].forEach(function (id) {
    byId[id] = makeEl(id);
    byId[id].classList.add('hidden'); // initial HTML state
  });
  var bodyEl = makeEl('body');
  var keyHandler = null;
  var sandbox = {
    console: console,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    Date: { now: function () { return now; } },
    Image: function () { this.src = ''; },
    KeyboardEvent: undefined, // android.js falls back to createEvent
    SlideBridge: { exitApp: function () {} },
    localStorage: storage,
    document: {
      readyState: 'complete',
      hidden: false,
      body: bodyEl,
      getElementById: function (id) { return byId[id] || null; },
      createElement: function (tag) { return makeEl(tag); },
      createEvent: function () {
        return {
          type: '',
          initEvent: function (t) { this.type = t; },
          preventDefault: function () {},
          stopPropagation: function () {}
        };
      },
      dispatchEvent: function (evt) {
        if (evt.type === 'keydown' && keyHandler) keyHandler(evt);
      },
      addEventListener: function (type, fn) {
        if (type === 'keydown') keyHandler = fn;
      }
    },
    fetch: function (url) {
      if (fetchMode.mode === 'fail') {
        return Promise.resolve({ ok: false, status: 0, json: function () { return Promise.resolve(null); } });
      }
      if (fetchMode.mode === 'pending') {
        return new Promise(function () { /* never resolves: list never loads */ });
      }
      if (String(url).indexOf('ads.json') !== -1) {
        return Promise.resolve({
          ok: true,
          json: function () {
            return Promise.resolve({
              images: ['https://example.com/r1.jpg', 'https://example.com/r2.jpg'],
              version: 5
            });
          }
        });
      }
      return Promise.reject(new Error('unexpected url ' + url));
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  ['android.js', 'util.js', 'app.js'].forEach(function (file) {
    vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), sandbox, { filename: file });
  });
  return {
    sandbox: sandbox,
    byId: byId,
    bodyEl: bodyEl,
    state: function () { return sandbox.__slideState(); },
    key: function (code) { sandbox.__slideKey(code); },
    overlay: function () { return findById(bodyEl, 'ads-overlay'); },
    visibleImg: function () {
      var ov = this.overlay();
      if (!ov) return null;
      return ov.children.filter(function (c) {
        return c.className && c.className.indexOf('ads-visible') !== -1 && c.src;
      })[0] || null;
    },
    rateBoard: function () { return findById(bodyEl, 'rate-board'); },
    boardStoreLine: function () {
      var b = this.rateBoard();
      return b ? b.children[1].textContent : null; // title, store line, table
    },
    boardRates: function () {
      var b = this.rateBoard();
      if (!b) return null;
      var table = b.children[2];
      var out = {};
      ['EUR', 'USD', 'GBP'].forEach(function (c, i) {
        var row = table.children[1 + i]; // header row first
        out[c] = [row.children[1].textContent, row.children[2].textContent];
      });
      return out;
    },
    settingsPanel: function () { return findById(bodyEl, 'settings'); },
    // Settings rows: title, row 0..6, hint. Row value = children[1].
    settingsRow: function (i) {
      var p = this.settingsPanel();
      return p ? p.children[1 + i] : null;
    },
    settingsValue: function (i) {
      var row = this.settingsRow(i);
      return row ? row.children[1].textContent : null;
    },
    settingsFocused: function (i) {
      var row = this.settingsRow(i);
      return row ? row.classList.contains('focused') : false;
    }
  };
}

// State objects come from the vm context, so their prototypes differ
// from this file's realm: deepStrictEqual would fail on identical values.
// Normalise through JSON first.
function plainRates(state) { return JSON.parse(JSON.stringify(state.rates)); }

(async function () {
  // 1. Fresh TV: defaults, board once per cycle after the last photo.
  var storage = makeStorage();
  var t = buildSandbox({ mode: 'pending' }, storage);
  assert.deepStrictEqual(plainRates(t.state()), util.defaultRates(), 'default rates on first launch');
  assert.strictEqual(t.state().storeName, '', 'no store name on first launch');
  assert.strictEqual(t.state().slideTotal, 3, '2 fallback photos + 1 rate board = 3 slides');
  await runTimers(20000); // photo 1 -> photo 2 -> board
  assert.strictEqual(t.state().showingRateBoard, true, 'rate board shows after the last photo');
  assert.strictEqual(t.visibleImg(), null, 'no photo visible while the board shows');
  assert.ok(t.rateBoard().classList.contains('ads-visible'), 'rate board element is visible');
  assert.strictEqual(t.boardStoreLine(), 'SMĚNÁRNA', 'board shows SMĚNÁRNA with no store set');
  assert.deepStrictEqual(
    t.boardRates(),
    { EUR: ['22.0', '27.0'], USD: ['19.0', '25.0'], GBP: ['24.0', '29.0'] },
    'board shows the default rates');
  await runTimers(10000); // board -> first photo again
  assert.strictEqual(t.state().showingRateBoard, false, 'board gives way to the first photo');
  assert.strictEqual(t.visibleImg().src, 'img/fallback-1.jpg', 'photos loop after the board');
  console.log('ok - rate board shows defaults once per cycle');

  // 2. Settings: BLUE opens it and freezes the slideshow; navigate,
  //    adjust, cycle the store name; every change saves immediately.
  t.key(403); // BLUE
  assert.strictEqual(t.state().settingsOpen, true, 'BLUE opens settings');
  assert.ok(!t.settingsPanel().classList.contains('hidden'), 'settings panel visible');
  assert.strictEqual(t.state().settingsFocus, 0, 'focus starts on the store row');
  assert.strictEqual(t.settingsValue(0), '(chưa đặt)', 'store row shows "not set"');
  assert.strictEqual(t.settingsValue(1), '22.0', 'EUR buy row shows 22.0');
  assert.ok(t.settingsFocused(0), 'store row is focused');
  await runTimers(10000);
  assert.strictEqual(t.state().showingRateBoard, false, 'slideshow frozen while settings is open');
  assert.strictEqual(t.state().index, 0, 'index frozen while settings is open');
  t.key(40); // DOWN -> EUR buy
  t.key(40); // DOWN -> EUR sell
  assert.strictEqual(t.state().settingsFocus, 2, 'DOWN moves focus to EUR sell');
  assert.ok(t.settingsFocused(2), 'EUR sell row is focused');
  t.key(39); t.key(39); t.key(39); // RIGHT x3 -> +0.3
  assert.strictEqual(t.state().rates.EUR.sell, 27.3, 'RIGHT raises EUR sell by 0.1 per press');
  assert.strictEqual(t.settingsValue(2), '27.3', 'settings row shows the new value');
  assert.strictEqual(
    JSON.parse(storage.getItem('slidequangcaotv.rates.v1')).EUR.sell, 27.3,
    'rate saved to localStorage immediately');
  t.key(37); // LEFT -> 27.2
  assert.strictEqual(t.state().rates.EUR.sell, 27.2, 'LEFT lowers the rate');
  t.key(38); t.key(38); // UP UP -> store row
  assert.strictEqual(t.state().settingsFocus, 0, 'UP moves focus back to the store row');
  t.key(39); // RIGHT cycles the store name
  assert.strictEqual(t.state().storeName, 'Celetna 12', 'RIGHT cycles the store name');
  assert.strictEqual(t.settingsValue(0), 'Celetna 12', 'store row shows the new name');
  assert.strictEqual(storage.getItem('slidequangcaotv.store.v1'), 'Celetna 12', 'store name saved');
  assert.strictEqual(t.boardStoreLine(), 'SMĚNÁRNA — Celetna 12', 'board store line updates');
  assert.deepStrictEqual(t.boardRates().EUR, ['22.0', '27.2'], 'board rates update live');
  // OK saves and closes; the slideshow resumes where it left off.
  t.key(13); // OK
  assert.strictEqual(t.state().settingsOpen, false, 'OK closes settings');
  assert.ok(t.settingsPanel().classList.contains('hidden'), 'settings panel hidden');
  await runTimers(10000);
  assert.strictEqual(t.state().index, 1, 'slideshow resumes after closing settings');
  console.log('ok - settings: open, navigate, adjust, cycle store, save, close');

  // 3. BACK in settings closes it without exiting the app.
  t.key(403); // BLUE opens again
  assert.strictEqual(t.state().settingsOpen, true, 'BLUE opens settings again');
  t.key(10009); // BACK
  assert.strictEqual(t.state().settingsOpen, false, 'BACK closes settings');
  assert.strictEqual(t.state().backArmed, false, 'BACK in settings does not arm the exit');
  console.log('ok - BACK in settings closes without exiting');

  // 4. BLUE again while settings is open closes it (toggle).
  t.key(403);
  assert.strictEqual(t.state().settingsOpen, true, 'BLUE opens settings');
  t.key(403);
  assert.strictEqual(t.state().settingsOpen, false, 'BLUE again closes settings');
  console.log('ok - BLUE toggles settings');

  // 5. Persistence: a fresh page load with the same storage keeps the
  //    rates and the store name.
  var t2 = buildSandbox({ mode: 'pending' }, storage);
  assert.strictEqual(t2.state().rates.EUR.sell, 27.2, 'rates survive a restart');
  assert.strictEqual(t2.state().storeName, 'Celetna 12', 'store name survives a restart');
  console.log('ok - rates and store name persist across restarts');

  // 6. Garbage stored rates fall back to defaults (store name still loads).
  var bad = makeStorage({
    'slidequangcaotv.rates.v1': 'not json{',
    'slidequangcaotv.store.v1': 'Legerova 27'
  });
  var t3 = buildSandbox({ mode: 'pending' }, bad);
  assert.deepStrictEqual(plainRates(t3.state()), util.defaultRates(), 'garbage stored rates fall back to defaults');
  assert.strictEqual(t3.state().storeName, 'Legerova 27', 'stored store name still loads');
  console.log('ok - garbage stored rates fall back to defaults');

  // 7. Out-of-range / non-numeric stored rates are clamped / defaulted.
  var clamped = makeStorage({
    'slidequangcaotv.rates.v1': JSON.stringify({
      EUR: { buy: 5000, sell: -3 },
      USD: { buy: 'abc', sell: 25 },
      GBP: { buy: 24, sell: 29 }
    })
  });
  var t4 = buildSandbox({ mode: 'pending' }, clamped);
  assert.strictEqual(t4.state().rates.EUR.buy, 999.9, 'buy clamped to 999.9');
  assert.strictEqual(t4.state().rates.EUR.sell, 0, 'sell clamped to 0');
  assert.strictEqual(t4.state().rates.USD.buy, 19, 'non-numeric buy falls back to default');
  console.log('ok - stored rates are clamped and validated');

  console.log('\nRates test passed.');
  process.exit(0);
})().catch(function (err) {
  console.error('RATES TEST FAILED:', err);
  process.exit(1);
});
