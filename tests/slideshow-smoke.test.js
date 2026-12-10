// Runtime smoke test for Slide Quảng Cáo TV (slideshow only, no YouTube):
// loads the SHIPPED web app (app/src/main/assets/www/js/android.js +
// util.js + app.js) in Node behind a minimal DOM stub and drives the real
// state machine through window.__slideKey — the same entry point
// MainActivity uses — including the Android-only bits: exit via SlideBridge.
// Timers are faked (virtual clock) so the 10-second advance, the 3-second
// BACK confirm and the 30-minute list refresh run deterministically.
// Run: node tests/slideshow-smoke.test.js
'use strict';
var assert = require('assert');
var util = require('../app/src/main/assets/www/js/util.js');

// ---------------------------------------------------------- fake clock ---
var realSetTimeout = setTimeout;
var realClearTimeout = clearTimeout;
var now = 0;
var nextTimerId = 1;
var timers = []; // { id, fn, at }
global.setTimeout = function (fn, ms) {
  var id = nextTimerId++;
  timers.push({ id: id, fn: fn, at: now + (ms || 0) });
  return id;
};
global.clearTimeout = function (id) {
  timers = timers.filter(function (t) { return t.id !== id; });
};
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
function makeEl(id) {
  // className and classList must stay in sync, like in a real DOM:
  // app.js sets className directly AND queries classList.contains().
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

var byId = {};
['prompt', 'error'].forEach(function (id) {
  byId[id] = makeEl(id);
  byId[id].classList.add('hidden'); // initial HTML state
});
var bodyEl = makeEl('body');
var keyHandler = null;

global.window = global;
global.Image = function () { this.src = ''; };
global.document = {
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
};
// No KeyboardEvent in Node: android.js falls back to createEvent (as it
// would in an old WebView), which is exactly the path this test exercises.
global.KeyboardEvent = undefined;

// SlideBridge stub: records the exit call MainActivity would perform.
var exitCalled = false;
global.SlideBridge = {
  exitApp: function () { exitCalled = true; }
};

// ---------------------------------------------------------- fetch stub ---
var fetchMode = 'ok'; // 'ok' | 'fail' | 'ok-v2'
global.fetch = function (url) {
  if (fetchMode === 'fail') {
    return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve(null); } });
  }
  if (String(url).indexOf('ads.json') !== -1) {
    var images = fetchMode === 'ok-v2'
      ? ['https://example.com/new1.jpg', 'https://example.com/new2.jpg']
      : ['https://example.com/a.jpg', 'https://example.com/b.jpg', 'https://example.com/c.jpg'];
    return Promise.resolve({
      ok: true,
      json: function () { return Promise.resolve({ images: images, version: 5 }); }
    });
  }
  return Promise.reject(new Error('unexpected url ' + url));
};

function overlay() {
  return bodyEl.children.filter(function (c) { return c.id === 'ads-overlay' && !c.removed; })[0] || null;
}
function visibleImg() {
  var ov = overlay();
  if (!ov) return null;
  return ov.children.filter(function (c) {
    return c.className && c.className.indexOf('ads-visible') !== -1 && c.src;
  })[0] || null;
}
function hintText() {
  var ov = overlay();
  if (!ov) return '';
  var hint = ov.children.filter(function (c) { return c.className && c.className.indexOf('ads-hint') === 0; })[0];
  return hint ? hint.textContent : '';
}
function state() { return global.__slideState(); }

(async function () {
  // parseImageList: the live ads.json shape and the tolerant variants.
  assert.deepStrictEqual(
    util.parseImageList({ images: ['https://example.com/a.jpg', 'https://example.com/b.jpg'], version: 5 }),
    ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
    'live ads.json shape parses');
  assert.deepStrictEqual(
    util.parseImageList(['https://example.com/a.jpg', { url: 'https://example.com/b.jpg' }, 'ftp://x', 42]),
    ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
    'bare array / {url} entries parse, junk filtered');
  assert.deepStrictEqual(util.parseImageList({}), [], 'empty object parses to no images');
  assert.strictEqual(util.DEFAULT_SECONDS_PER_IMAGE, 10, '10 seconds per image');
  console.log('ok - parseImageList handles the live ads.json shape');

  require('../app/src/main/assets/www/js/android.js');
  require('../app/src/main/assets/www/js/util.js');
  require('../app/src/main/assets/www/js/app.js');
  assert.strictEqual(typeof global.__slideKey, 'function', '__slideKey defined by android.js');
  assert.strictEqual(typeof global.__slideExit, 'function', '__slideExit defined by android.js');
  assert.strictEqual(typeof global.__slideState, 'function', '__slideState defined by app.js');
  console.log('ok - bridge functions defined');

  // init() shows the loading message, then the fetch resolves and the
  // slideshow starts by itself — no keypress needed.
  assert.strictEqual(byId['prompt'].textContent, 'Đang tải ảnh quảng cáo…', 'loading message shown');
  await flush();
  assert.ok(overlay(), 'slideshow overlay appears after the list loads');
  assert.strictEqual(visibleImg().src, 'https://example.com/a.jpg', 'first image showing');
  assert.strictEqual(state().index, 0, 'index starts at 0');
  assert.ok(byId['prompt'].classList.contains('hidden'), 'loading message hidden');
  assert.ok(hintText().indexOf('OK tạm dừng') !== -1, 'hint shows the controls, got: ' + hintText());
  console.log('ok - slideshow auto-starts on launch with the first image');

  // 10 seconds pass -> crossfade to the next image.
  await runTimers(10000);
  assert.strictEqual(state().index, 1, 'advanced after 10 seconds');
  assert.strictEqual(visibleImg().src, 'https://example.com/b.jpg', 'second image showing');
  console.log('ok - auto-advance after 10 seconds');

  // RIGHT / LEFT step through photos, wrapping at the ends. The rate
  // board is the last slide of each cycle (index 3 with 3 photos).
  global.__slideKey(39); // RIGHT
  assert.strictEqual(state().index, 2, 'RIGHT goes to the next photo');
  global.__slideKey(39); // RIGHT -> rate board
  assert.strictEqual(state().index, 3, 'RIGHT from the last photo shows the rate board');
  assert.strictEqual(state().showingRateBoard, true, 'rate board showing');
  assert.strictEqual(visibleImg(), null, 'no photo visible while the board shows');
  global.__slideKey(39); // RIGHT wraps to the first photo
  assert.strictEqual(state().index, 0, 'RIGHT wraps from the board to the first photo');
  assert.strictEqual(state().showingRateBoard, false, 'board hidden again');
  global.__slideKey(37); // LEFT wraps to the board
  assert.strictEqual(state().index, 3, 'LEFT wraps from the first photo to the rate board');
  global.__slideKey(37); // LEFT
  assert.strictEqual(state().index, 2, 'LEFT goes to the previous photo');
  global.__slideKey(37); // LEFT
  assert.strictEqual(state().index, 1, 'LEFT goes to the previous photo');
  console.log('ok - LEFT / RIGHT step through photos and the rate board with wrap-around');

  // OK pauses: the timer stops, the prompt says so; OK again resumes.
  global.__slideKey(13); // ENTER
  assert.strictEqual(state().paused, true, 'paused after OK');
  assert.ok(byId['prompt'].textContent.indexOf('tạm dừng') !== -1, 'pause prompt shown');
  await runTimers(10000);
  assert.strictEqual(state().index, 1, 'no advance while paused');
  global.__slideKey(13); // ENTER again
  assert.strictEqual(state().paused, false, 'resumed after OK');
  assert.ok(byId['prompt'].classList.contains('hidden'), 'pause prompt hidden after resume');
  await runTimers(10000);
  assert.strictEqual(state().index, 2, 'advance resumes after OK');
  console.log('ok - OK pauses and resumes the slideshow');

  // BACK once arms the exit; letting the 3 seconds pass disarms it.
  global.__slideKey(10009); // BACK
  assert.strictEqual(exitCalled, false, 'exit not called on first BACK');
  assert.ok(byId['prompt'].textContent.indexOf('BACK lần nữa') !== -1, 'exit confirm shown');
  await runTimers(3000);
  assert.strictEqual(exitCalled, false, 'exit still not called after the confirm expires');
  assert.ok(byId['prompt'].classList.contains('hidden'), 'exit confirm hidden after timeout');
  // BACK twice in a row exits via the SlideBridge.
  global.__slideKey(10009); // BACK
  global.__slideKey(10009); // BACK again
  assert.strictEqual(exitCalled, true, 'double BACK calls SlideBridge.exitApp');
  console.log('ok - BACK asks once, then exits on the second press');

  // 30-minute refresh: a failed fetch keeps the old images showing.
  var before = state().images.slice();
  fetchMode = 'fail';
  await runTimers(30 * 60 * 1000);
  assert.deepStrictEqual(state().images, before, 'failed refresh keeps the old images');
  assert.ok(overlay(), 'overlay still showing after a failed refresh');
  console.log('ok - failed 30-minute refresh keeps the old images');

  // The retry a minute later succeeds with a new list: images replaced,
  // index reset to the first image. Step in 10-second chunks and stop as
  // soon as the new list lands, so the slideshow's own 10-second advance
  // does not move the index again before we check it.
  fetchMode = 'ok-v2';
  for (var i = 0; i < 6; i++) {
    await runTimers(10 * 1000);
    if (state().images[0] === 'https://example.com/new1.jpg') break;
  }
  assert.deepStrictEqual(
    state().images,
    ['https://example.com/new1.jpg', 'https://example.com/new2.jpg'],
    'new list replaces the old one');
  assert.strictEqual(state().index, 0, 'index resets to the first image of the new list');
  assert.strictEqual(visibleImg().src, 'https://example.com/new1.jpg', 'new first image showing');
  console.log('ok - successful retry replaces the image list without reinstall');

  console.log('\nSlideshow smoke test passed.');
  process.exit(0);
})().catch(function (err) {
  console.error('SLIDESHOW SMOKE TEST FAILED:', err);
  process.exit(1);
});
