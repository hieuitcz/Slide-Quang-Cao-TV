// Fallback-image + visible-error test for Slide Quảng Cáo TV.
//
// The bug (2026-12-10): on the user's Android phone the app showed a pitch
// black screen — no photos, no message. The remote list / image fetch had
// failed silently, and the page only builds its overlay after the list
// loads, so nothing was ever on screen.
//
// This test proves the fix, in a fresh Node `vm` context per scenario so
// the app's once-only init() can be driven with a failing fetch:
//   1. the slideshow starts IMMEDIATELY with the bundled fallback photos
//      (before any fetch resolves),
//   2. a failed list fetch shows a big visible error with a retry
//      countdown, while the fallback photos keep playing,
//   3. the retry a minute later succeeds: the error hides and the remote
//      photos replace the fallback ones.
// Run: node tests/slideshow-fallback.test.js
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var JS_DIR = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'www', 'js');
var util = require(path.join(JS_DIR, 'util.js'));

// The fallback photos are relative URLs, so they resolve from the
// localhost server AND from file:///android_asset/ (MainActivity fallback).
assert.deepStrictEqual(
  util.DEFAULT_FALLBACK_IMAGES,
  ['img/fallback-1.jpg', 'img/fallback-2.jpg'],
  'fallback photos are relative asset URLs');
console.log('ok - fallback photos are relative URLs');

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
// Same minimal stub as tests/slideshow-smoke.test.js: className and
// classList stay in sync, like in a real DOM.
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

function buildSandbox(fetchMode) {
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
    overlay: function () {
      return bodyEl.children.filter(function (c) { return c.id === 'ads-overlay' && !c.removed; })[0] || null;
    },
    visibleImg: function () {
      var ov = this.overlay();
      if (!ov) return null;
      return ov.children.filter(function (c) {
        return c.className && c.className.indexOf('ads-visible') !== -1 && c.src;
      })[0] || null;
    },
    state: function () { return sandbox.__slideState(); }
  };
}

(async function () {
  // 1. The slideshow starts IMMEDIATELY with the bundled fallback photos,
  //    before any fetch resolves (fetch stubbed to never resolve here).
  var t = buildSandbox({ mode: 'pending' });
  assert.ok(t.overlay(), 'overlay exists right after init, before any fetch');
  assert.strictEqual(t.visibleImg().src, 'img/fallback-1.jpg', 'first fallback photo showing');
  assert.strictEqual(t.state().usingFallback, true, 'using fallback photos');
  assert.strictEqual(t.state().remoteLoaded, false, 'no remote list yet');
  assert.strictEqual(t.byId['prompt'].textContent, 'Đang tải ảnh quảng cáo…', 'loading message shown');
  assert.ok(!t.byId['prompt'].classList.contains('hidden'), 'loading message is actually visible (regression: show(node) was shadowed by show() in v1.0.0, so prompts never unhid)');
  // …and it keeps advancing through the fallback photos on its own.
  // The rate board is the last slide of each cycle, after the last photo.
  await runTimers(10000);
  assert.strictEqual(t.visibleImg().src, 'img/fallback-2.jpg', 'second fallback photo after 10 seconds');
  await runTimers(10000);
  assert.strictEqual(t.state().showingRateBoard, true, 'rate board shows after the last fallback photo');
  assert.strictEqual(t.visibleImg(), null, 'no photo visible while the board shows');
  await runTimers(10000);
  assert.strictEqual(t.visibleImg().src, 'img/fallback-1.jpg', 'fallback photos wrap around after the board');
  console.log('ok - fallback slideshow starts immediately, before any fetch');

  // 2. The list fetch fails: the fallback photos keep playing AND a big
  //    visible error with a retry countdown appears (no silent black).
  var fetchMode = { mode: 'fail' };
  t = buildSandbox(fetchMode);
  assert.strictEqual(t.visibleImg().src, 'img/fallback-1.jpg', 'fallback photo showing at launch');
  await flush(); // let the failed fetch resolve
  assert.ok(t.overlay(), 'overlay still showing after a failed fetch');
  assert.strictEqual(t.visibleImg().src, 'img/fallback-1.jpg', 'fallback photo still showing');
  assert.ok(!t.byId['error'].classList.contains('hidden'), 'error is visible');
  assert.ok(t.byId['error'].textContent.indexOf('Không tải được danh sách ảnh') !== -1,
    'error says the list could not be loaded, got: ' + t.byId['error'].textContent);
  assert.ok(t.byId['error'].textContent.indexOf('thử lại sau 60 giây') !== -1,
    'error counts down from 60 seconds, got: ' + t.byId['error'].textContent);
  assert.strictEqual(t.state().error.indexOf('Không tải được danh sách ảnh'), 0, 'error in state');
  // The countdown ticks down once a second.
  await runTimers(5000);
  assert.ok(t.byId['error'].textContent.indexOf('thử lại sau 55 giây') !== -1,
    'countdown ticks down, got: ' + t.byId['error'].textContent);
  assert.ok(t.overlay(), 'fallback slideshow still playing during the countdown');
  console.log('ok - failed fetch shows a big visible error with a retry countdown');

  // 3. The retry a minute later succeeds: the error hides and the remote
  //    photos replace the fallback ones — no reinstall.
  fetchMode.mode = 'ok';
  await runTimers(55000); // reaches the 60-second retry (countdown ends first)
  assert.ok(t.byId['error'].classList.contains('hidden'), 'error hidden after a successful retry');
  assert.strictEqual(t.state().error, '', 'error cleared in state');
  assert.strictEqual(t.state().remoteLoaded, true, 'remote list loaded');
  assert.strictEqual(t.state().usingFallback, false, 'no longer on fallback photos');
  assert.deepStrictEqual(Array.from(t.state().images),
    ['https://example.com/r1.jpg', 'https://example.com/r2.jpg'],
    'remote photos replaced the fallback ones');
  assert.strictEqual(t.visibleImg().src, 'https://example.com/r1.jpg', 'first remote photo showing');
  console.log('ok - successful retry replaces the fallback photos and hides the error');

  console.log('\nSlideshow fallback test passed.');
  process.exit(0);
})().catch(function (err) {
  console.error('SLIDESHOW FALLBACK TEST FAILED:', err);
  process.exit(1);
});
