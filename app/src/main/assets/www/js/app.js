// Slide Quảng Cáo TV — fullscreen photo slideshow ONLY, plus a live
// exchange-rate board. No YouTube, no music, no menu, no account, no
// sign-in.
//
// Images come from ads.json (same public list the LG CleanYourTV app uses):
//   https://raw.githubusercontent.com/hieuitcz/youtube-ads/main/ads.json
// Edit that file to change the images; the TV picks them up on its next
// refresh (every 30 minutes), no reinstall needed.
//
// The slideshow starts IMMEDIATELY with two photos bundled inside the app
// (img/fallback-1.jpg, img/fallback-2.jpg), so the screen is never black
// even with no network at all; the remote list replaces them as soon as it
// loads. If the remote list cannot be fetched, a big centred error with a
// retry countdown is shown on top of the fallback photos — never a silent
// black screen.
//
// Once per cycle, after the last ad photo, the slideshow shows a live
// "BẢNG TỶ GIÁ" board rendered from rates set INSIDE the app (settings
// screen): buy/sell rates for EUR, USD, GBP, stored locally on the TV in
// localStorage — each store's TV is set once with its own rates. No rate
// is edited in a file on the network.
//
// Slideshow behaviour mirrors the LG webOS app (src/features/ads): a
// fullscreen overlay of two crossfading <img>s, 10 seconds per image,
// next image preloaded. The only difference is that here the slideshow IS
// the whole app — it starts by itself on launch, there is no video
// underneath and no menu on top.
//
// Remote:  ← → previous / next photo, OK pause / resume,
//           hold OK (~0.7s) or BLUE = rate settings,
//           BACK once = "press BACK again to exit", BACK twice = exit.
// In settings: ↑ ↓ pick a row, ← → adjust the rate by 0.1 (or cycle the
// store name), OK or BACK saves and returns to the slideshow.
(function () {
  'use strict';

  // ---------------------------------------------------------------- keys ---
  // Codes app.js understands. The Android Activity translates the TV
  // remote's KeyEvents into these (see KeyMapper.kt) and forwards them
  // via window.__slideKey(code) (see js/android.js).
  var KEY = {
    ENTER: 13,
    BACK: 10009,
    BACK_WEBOS: 461,
    ESC: 27,
    BACKSPACE: 8,
    LEFT: 37,
    UP: 38,
    RIGHT: 39,
    DOWN: 40,
    SETTINGS: 403, // BLUE colour key; long-press OK is translated to this too
    MEDIA_PLAY: 415,
    MEDIA_PAUSE: 19,
    MEDIA_PLAY_PAUSE: 10252,
    MEDIA_TRACK_PREV: 10232,
    MEDIA_TRACK_NEXT: 10233
  };

  function keyCodeOf(evt) {
    return evt.charCode || evt.keyCode;
  }

  function isBack(code) {
    return code === KEY.BACK || code === KEY.BACK_WEBOS ||
      code === KEY.ESC || code === KEY.BACKSPACE;
  }

  function isPauseResume(code) {
    return code === KEY.ENTER || code === KEY.MEDIA_PLAY_PAUSE ||
      code === KEY.MEDIA_PLAY || code === KEY.MEDIA_PAUSE;
  }

  // -------------------------------------------------------------- fetches ---
  var LIST_TIMEOUT_MS = 10000;
  var LIST_REFRESH_MS = 30 * 60 * 1000;
  var FETCH_RETRY_MS = 60 * 1000;
  var HINT_MS = 8000;
  var BACK_CONFIRM_MS = 3000;

  function fetchJson(url, timeoutMs) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (!done) { done = true; resolve({ ok: false, status: 0 }); }
      }, timeoutMs);
      fetch(url, { cache: 'no-store' })
        .then(function (resp) {
          if (done) return;
          if (!resp.ok) { done = true; clearTimeout(timer); resolve({ ok: false, status: resp.status }); return; }
          return resp.json().then(function (data) {
            if (done) return;
            done = true; clearTimeout(timer); resolve({ ok: true, data: data });
          });
        })
        .catch(function () {
          if (done) return;
          done = true; clearTimeout(timer); resolve({ ok: false, status: 0 });
        });
    });
  }

  // --------------------------------------------------- rates + store name ---
  // In-memory fallback when localStorage is unavailable (Node test
  // sandbox, locked-down WebView): rates then live in memory this run.
  function memoryStorage() {
    var m = {};
    return {
      getItem: function (k) {
        return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null;
      },
      setItem: function (k, v) { m[k] = String(v); }
    };
  }

  var storage = null; // localStorage, or the memory fallback
  var rates = defaultRates();
  var storeName = '';

  // ------------------------------------------------------- the slideshow ---
  // The slideshow is a list of slides: the ad photos, then ONE rate-board
  // slide at the end of each cycle (index == images.length), then it loops
  // back to the first photo. `index` is the slide index (0..slideTotal-1),
  // so state().index == images.length means the rate board is showing.
  var OVERLAY_ID = 'ads-overlay';

  var overlay = null;
  var imgA = null;
  var imgB = null;
  var hint = null;
  var rateBoard = null;
  var rateStoreLine = null;
  var rateCells = {}; // { EUR: { buy: el, sell: el }, ... }
  var images = [];
  var index = 0;
  var paused = false;
  var listFetchedAt = 0;
  var lastFetchAt = 0;
  var listLoading = false;
  // True once a remote list has loaded successfully. Until then the
  // slideshow runs on the bundled fallback photos (never a black screen)
  // and a failed fetch shows a big visible error instead of silence.
  var remoteLoaded = false;
  var retryCountdownId = null;
  var retryInSeconds = 0;
  var errorText = '';
  var timerId = null;
  var hintTimerId = null;
  var backTimerId = null;
  var backArmed = false;

  function el(id) { return document.getElementById(id); }
  function show(node) { if (node) node.classList.remove('hidden'); }
  function hide(node) { if (node) node.classList.add('hidden'); }

  function showPrompt(text) {
    var p = el('prompt');
    if (!p) return;
    p.textContent = text;
    show(p);
  }

  function hidePrompt() {
    hide(el('prompt'));
  }

  function showError(text) {
    var p = el('error');
    if (!p) return;
    errorText = text;
    p.textContent = text;
    show(p);
  }

  function hideError() {
    errorText = '';
    hide(el('error'));
  }

  // Big visible error while the remote list has never loaded: the bundled
  // fallback photos keep showing behind it, and the text counts down to
  // the next retry so the user can see the app is alive and retrying —
  // never a silent black screen. A setTimeout chain (not setInterval) so
  // the Node smoke test's fake clock can drive it.
  var ERROR_RETRY_PREFIX = 'Không tải được danh sách ảnh — kiểm tra mạng, đang thử lại sau ';

  function startRetryCountdown(seconds) {
    stopRetryCountdown();
    retryInSeconds = seconds;
    var tick = function () {
      if (remoteLoaded) { stopRetryCountdown(); return; }
      if (retryInSeconds <= 0) { stopRetryCountdown(); return; }
      showError(ERROR_RETRY_PREFIX + retryInSeconds + ' giây…');
      retryInSeconds -= 1;
      retryCountdownId = setTimeout(tick, 1000);
    };
    tick();
  }

  function stopRetryCountdown() {
    if (retryCountdownId !== null) { clearTimeout(retryCountdownId); retryCountdownId = null; }
    hideError();
  }

  function secondsPerImage() {
    return DEFAULT_SECONDS_PER_IMAGE;
  }

  function isShowing() { return !!overlay; }

  function slideTotal() { return images.length + 1; } // photos + rate board

  // ------------------------------------------------------- the rate board ---
  // A live view (not an image): store line + EUR/USD/GBP buy/sell table.
  // Re-rendered every time it is shown, so a rate changed in settings
  // appears on the board at its next turn in the cycle.
  function buildRateBoard() {
    rateBoard = document.createElement('div');
    rateBoard.id = 'rate-board';
    rateBoard.className = 'rate-board';
    var title = document.createElement('div');
    title.className = 'rate-title';
    title.textContent = 'BẢNG TỶ GIÁ';
    rateBoard.appendChild(title);
    rateStoreLine = document.createElement('div');
    rateStoreLine.className = 'rate-store';
    rateBoard.appendChild(rateStoreLine);
    var table = document.createElement('table');
    table.className = 'rate-table';
    var head = document.createElement('tr');
    var thEmpty = document.createElement('th');
    head.appendChild(thEmpty);
    var thBuy = document.createElement('th');
    thBuy.textContent = 'MUA';
    var thBuySub = document.createElement('span');
    thBuySub.className = 'rate-sub';
    thBuySub.textContent = 'WE BUY';
    thBuy.appendChild(thBuySub);
    head.appendChild(thBuy);
    var thSell = document.createElement('th');
    thSell.textContent = 'BÁN';
    var thSellSub = document.createElement('span');
    thSellSub.className = 'rate-sub';
    thSellSub.textContent = 'WE SELL';
    thSell.appendChild(thSellSub);
    head.appendChild(thSell);
    table.appendChild(head);
    for (var i = 0; i < RATE_CURRENCIES.length; i++) {
      var c = RATE_CURRENCIES[i];
      var tr = document.createElement('tr');
      var tdCur = document.createElement('td');
      tdCur.className = 'rate-cur';
      tdCur.textContent = c;
      tr.appendChild(tdCur);
      var tdBuy = document.createElement('td');
      tdBuy.className = 'rate-num';
      tr.appendChild(tdBuy);
      var tdSell = document.createElement('td');
      tdSell.className = 'rate-num';
      tr.appendChild(tdSell);
      table.appendChild(tr);
      rateCells[c] = { buy: tdBuy, sell: tdSell };
    }
    rateBoard.appendChild(table);
    renderRateBoard();
  }

  function renderRateBoard() {
    if (!rateBoard) return;
    rateStoreLine.textContent = storeName ? 'SMĚNÁRNA — ' + storeName : 'SMĚNÁRNA';
    for (var i = 0; i < RATE_CURRENCIES.length; i++) {
      var c = RATE_CURRENCIES[i];
      rateCells[c].buy.textContent = formatRate(rates[c].buy);
      rateCells[c].sell.textContent = formatRate(rates[c].sell);
    }
  }

  function showRateBoard() {
    if (rateBoard) rateBoard.classList.add('ads-visible');
  }

  function hideRateBoard() {
    if (rateBoard) rateBoard.classList.remove('ads-visible');
  }

  // NOTE: the slideshow builder used to be called show(), which shadowed
  // the show(node) helper above (function declarations hoist, last one
  // wins) — so showPrompt()/showError() never actually unhid anything and
  // a failed fetch left a silent black screen (v1.0.0 bug). It is
  // showOverlay() now; show(node) stays the unhide helper.
  function showOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    imgA = document.createElement('img');
    imgA.className = 'ads-visible';
    imgA.alt = '';
    imgB = document.createElement('img');
    imgB.alt = '';
    hint = document.createElement('div');
    hint.className = 'ads-hint ads-visible';
    hint.textContent = '← → đổi ảnh  •  OK tạm dừng  •  Giữ OK: Cài đặt tỉ giá  •  BACK thoát';
    overlay.appendChild(imgA);
    overlay.appendChild(imgB);
    buildRateBoard();
    overlay.appendChild(rateBoard);
    overlay.appendChild(hint);
    document.body.appendChild(overlay);
    imgA.src = images[index];
    hintTimerId = setTimeout(function () {
      hintTimerId = null;
      if (hint) hint.classList.remove('ads-visible');
    }, HINT_MS);
    scheduleNext();
  }

  function preload(i) {
    if (images.length === 0) return;
    if (i < 0 || i >= images.length) return; // the rate board needs no preload
    var preloader = new Image();
    preloader.src = images[i];
  }

  function scheduleNext() {
    if (timerId !== null) clearTimeout(timerId);
    if (paused) { timerId = null; return; }
    if (settingsOpen) { timerId = null; return; } // frozen while in settings
    preload((index + 1) % slideTotal());
    timerId = setTimeout(function () { advance(1); }, secondsPerImage() * 1000);
  }

  // Show slide i: a photo (crossfade the two <img>s) or the rate board
  // (fade both photos out, fade the live board in).
  function showSlide(i) {
    index = i;
    if (i < images.length) {
      var showing = imgA.classList.contains('ads-visible') ? imgA : imgB;
      var hidden = showing === imgA ? imgB : imgA;
      hidden.src = images[i];
      hidden.classList.add('ads-visible');
      showing.classList.remove('ads-visible');
      hideRateBoard();
    } else {
      imgA.classList.remove('ads-visible');
      imgB.classList.remove('ads-visible');
      renderRateBoard();
      showRateBoard();
    }
  }

  // Move the slideshow by delta (+1 next, -1 previous), with the crossfade.
  // The rate board is the last slide of each cycle, before looping.
  function advance(delta) {
    timerId = null;
    if (!overlay || images.length === 0) return;
    var total = slideTotal();
    var next = (((index + delta) % total) + total) % total;
    showSlide(next);
    scheduleNext();
  }

  // Manual step from the remote: jump and restart the 10-second timer.
  function goTo(delta) {
    if (!overlay || images.length === 0) return;
    if (timerId !== null) { clearTimeout(timerId); timerId = null; }
    advance(delta);
  }

  function pause() {
    if (paused) return;
    paused = true;
    if (timerId !== null) { clearTimeout(timerId); timerId = null; }
    showPrompt('⏸ Đã tạm dừng — nhấn OK để chạy tiếp');
  }

  function resume() {
    if (!paused) return;
    paused = false;
    hidePrompt();
    scheduleNext();
  }

  function togglePause() {
    if (paused) resume();
    else pause();
  }

  // Loads the image list (at most every 30 minutes unless forced, at most
  // once a minute after a failure). A failed or empty list keeps the previous
  // images, so the slideshow never blanks the screen for a network error.
  // Until a remote list has ever loaded, the bundled fallback photos are
  // showing and a failure also shows the big retry-countdown error.
  function fetchList(force) {
    if (listLoading) return;
    if (!force && images.length > 0 && Date.now() - listFetchedAt < LIST_REFRESH_MS) return;
    if (!force && Date.now() - lastFetchAt < FETCH_RETRY_MS) return;
    lastFetchAt = Date.now();
    listLoading = true;
    fetchJson(DEFAULT_ADS_LIST_URL, LIST_TIMEOUT_MS).then(function (result) {
      listLoading = false;
      if (!result || !result.ok) {
        // No remote list yet and nothing to show but the bundled photos:
        // say so loudly and retry in a minute; with a remote list already
        // showing, stay silent and retry in a minute too, so a short
        // network blip recovers quickly instead of waiting for the next
        // 30-minute refresh.
        if (!remoteLoaded) {
          hidePrompt(); // the big error supersedes the loading message
          startRetryCountdown(FETCH_RETRY_MS / 1000);
        }
        setTimeout(function () { fetchList(true); }, FETCH_RETRY_MS);
        return;
      }
      var list = parseImageList(result.data);
      if (list.length === 0) {
        // Empty list: keep the old images (fallback or previous remote)
        // and retry in a minute instead of stalling the refresh forever.
        if (!remoteLoaded) {
          hidePrompt();
          startRetryCountdown(FETCH_RETRY_MS / 1000);
        }
        setTimeout(function () { fetchList(true); }, FETCH_RETRY_MS);
        return;
      }
      images = list;
      listFetchedAt = Date.now();
      remoteLoaded = true;
      stopRetryCountdown();
      hideError();
      hidePrompt();
      if (overlay) {
        // Back to the first photo of the new list (hides the rate board
        // if it was showing) and restart the 10-second timer.
        showSlide(0);
        scheduleNext();
      } else {
        showOverlay();
      }
      // Next refresh in 30 minutes.
      setTimeout(function () { fetchList(true); }, LIST_REFRESH_MS);
    });
  }

  // ------------------------------------------------------------ settings ---
  // Rate settings, stored locally on the TV (localStorage). Rows: store
  // name first, then EUR/USD/GBP buy/sell. Fully D-pad navigable:
  // UP/DOWN picks a row, LEFT/RIGHT adjusts the rate by 0.1 (hold to keep
  // going) or cycles the store name, OK or BACK saves and returns to the
  // slideshow. Every change is saved immediately, so a power cut cannot
  // lose the rates.
  var SETTINGS_ROWS = [
    { kind: 'store', label: 'Tên cửa hàng' },
    { kind: 'rate', currency: 'EUR', field: 'buy', label: 'EUR — Mua' },
    { kind: 'rate', currency: 'EUR', field: 'sell', label: 'EUR — Bán' },
    { kind: 'rate', currency: 'USD', field: 'buy', label: 'USD — Mua' },
    { kind: 'rate', currency: 'USD', field: 'sell', label: 'USD — Bán' },
    { kind: 'rate', currency: 'GBP', field: 'buy', label: 'GBP — Mua' },
    { kind: 'rate', currency: 'GBP', field: 'sell', label: 'GBP — Bán' }
  ];

  var settingsOpen = false;
  var settingsFocus = 0;
  var settingsEl = null;
  var settingsRows = []; // [{ row, value, def }]

  function buildSettingsPanel() {
    if (settingsEl) return;
    settingsEl = document.createElement('div');
    settingsEl.id = 'settings';
    settingsEl.className = 'settings hidden';
    var title = document.createElement('div');
    title.className = 'settings-title';
    title.textContent = 'Cài đặt tỉ giá';
    settingsEl.appendChild(title);
    for (var i = 0; i < SETTINGS_ROWS.length; i++) {
      var row = document.createElement('div');
      row.className = 'settings-row';
      var label = document.createElement('span');
      label.className = 'settings-label';
      label.textContent = SETTINGS_ROWS[i].label;
      row.appendChild(label);
      var value = document.createElement('span');
      value.className = 'settings-value';
      row.appendChild(value);
      settingsEl.appendChild(row);
      settingsRows.push({ row: row, value: value, def: SETTINGS_ROWS[i] });
    }
    var hintEl = document.createElement('div');
    hintEl.className = 'settings-hint';
    hintEl.textContent = '↑ ↓ chọn dòng  •  ← → đổi giá 0.1 / đổi tên cửa hàng  •  OK lưu & quay lại  •  BACK lưu & quay lại';
    settingsEl.appendChild(hintEl);
    document.body.appendChild(settingsEl);
  }

  function renderSettings() {
    if (!settingsEl) return;
    for (var i = 0; i < settingsRows.length; i++) {
      var entry = settingsRows[i];
      if (entry.def.kind === 'store') {
        entry.value.textContent = storeName === '' ? '(chưa đặt)' : storeName;
      } else {
        entry.value.textContent = formatRate(rates[entry.def.currency][entry.def.field]);
      }
      if (i === settingsFocus) entry.row.classList.add('focused');
      else entry.row.classList.remove('focused');
    }
  }

  function focusSettingsRow(i) {
    if (i < 0) i = 0;
    if (i > SETTINGS_ROWS.length - 1) i = SETTINGS_ROWS.length - 1;
    settingsFocus = i;
    renderSettings();
  }

  function adjustFocusedRate(delta) {
    var def = SETTINGS_ROWS[settingsFocus];
    if (!def || def.kind !== 'rate') return;
    rates[def.currency][def.field] = clampRate(rates[def.currency][def.field] + delta * RATE_STEP);
    saveRates(storage, rates);
    renderSettings();
    renderRateBoard();
  }

  function cycleStoreName(delta) {
    var i = STORE_NAMES.indexOf(storeName);
    if (i < 0) i = 0;
    i = (((i + delta) % STORE_NAMES.length) + STORE_NAMES.length) % STORE_NAMES.length;
    storeName = STORE_NAMES[i];
    saveStoreName(storage, storeName);
    renderSettings();
    renderRateBoard();
  }

  function openSettings() {
    if (settingsOpen) return;
    settingsOpen = true;
    if (timerId !== null) { clearTimeout(timerId); timerId = null; }
    if (backArmed) {
      backArmed = false;
      if (backTimerId !== null) { clearTimeout(backTimerId); backTimerId = null; }
    }
    hidePrompt();
    buildSettingsPanel();
    settingsFocus = 0;
    renderSettings();
    show(settingsEl);
  }

  function closeSettings() {
    if (!settingsOpen) return;
    settingsOpen = false;
    hide(settingsEl);
    scheduleNext(); // resumes the slideshow timer unless the user paused it
  }

  function handleSettingsKey(code, evt) {
    if (isBack(code) || code === KEY.SETTINGS) {
      closeSettings();
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
    if (isPauseResume(code)) {
      // OK (or a media play/pause key) saves and returns to the slideshow.
      closeSettings();
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
    if (code === KEY.UP) {
      focusSettingsRow(settingsFocus - 1);
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
    if (code === KEY.DOWN) {
      focusSettingsRow(settingsFocus + 1);
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
    if (code === KEY.LEFT) {
      if (SETTINGS_ROWS[settingsFocus].kind === 'rate') adjustFocusedRate(-1);
      else cycleStoreName(-1);
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
    if (code === KEY.RIGHT) {
      if (SETTINGS_ROWS[settingsFocus].kind === 'rate') adjustFocusedRate(1);
      else cycleStoreName(1);
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
    // Anything else (media next/prev, ...) is ignored in settings.
  }

  // ------------------------------------------------------------ key input ---
  function exitApp() {
    try {
      if (window.__slideExit && window.__slideExit()) return;
    } catch (e) { /* no bridge (desktop test): fall through */ }
    showPrompt('Nhấn nút Home trên remote để thoát.');
  }

  function onKeyDown(evt) {
    var code = keyCodeOf(evt);
    // Desktop-test aliases: p = pause/resume, b = settings.
    if (code === 80) code = KEY.ENTER; // 'p'
    if (code === 66) code = KEY.SETTINGS; // 'b'

    // Settings mode owns every key until it closes.
    if (settingsOpen) {
      handleSettingsKey(code, evt);
      return;
    }

    if (code === KEY.SETTINGS) {
      openSettings();
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }

    if (isBack(code)) {
      if (!backArmed) {
        backArmed = true;
        showPrompt('Nhấn BACK lần nữa để thoát');
        backTimerId = setTimeout(function () {
          backArmed = false;
          backTimerId = null;
          hidePrompt();
        }, BACK_CONFIRM_MS);
        evt.preventDefault();
        evt.stopPropagation();
        return;
      }
      if (backTimerId !== null) { clearTimeout(backTimerId); backTimerId = null; }
      backArmed = false;
      hidePrompt();
      evt.preventDefault();
      evt.stopPropagation();
      exitApp();
      return;
    }

    // Any other key cancels a pending BACK-exit.
    if (backArmed) {
      backArmed = false;
      if (backTimerId !== null) { clearTimeout(backTimerId); backTimerId = null; }
      hidePrompt();
    }

    if (!isShowing()) return; // nothing to control until the first list loads

    if (code === KEY.LEFT || code === KEY.MEDIA_TRACK_PREV) {
      goTo(-1);
      return;
    }
    if (code === KEY.RIGHT || code === KEY.MEDIA_TRACK_NEXT) {
      goTo(1);
      return;
    }
    if (isPauseResume(code)) {
      togglePause();
      return;
    }
  }

  // ---------------------------------------------------------------- init ----
  function init() {
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && isShowing() && !paused) scheduleNext();
    });
    // Rates + store name live on the TV (localStorage); defaults when
    // nothing was ever set (or the stored value is garbage).
    storage = storageOrNull() || memoryStorage();
    rates = loadRates(storage);
    storeName = loadStoreName(storage);
    // Start with the bundled fallback photos IMMEDIATELY, so the screen is
    // never black — even with no network at all, the slideshow is already
    // running. The remote list replaces them as soon as it loads.
    images = DEFAULT_FALLBACK_IMAGES.slice();
    showOverlay();
    showPrompt('Đang tải ảnh quảng cáo…');
    fetchList(true);
  }

  // Small read-only state hook for debugging and for the Node smoke test.
  window.__slideState = function () {
    return {
      images: images.slice(),
      index: index,
      slideTotal: slideTotal(),
      showingRateBoard: !!overlay && index >= images.length,
      paused: paused,
      showing: isShowing(),
      backArmed: backArmed,
      remoteLoaded: remoteLoaded,
      usingFallback: !remoteLoaded,
      error: errorText,
      settingsOpen: settingsOpen,
      settingsFocus: settingsFocus,
      rates: JSON.parse(JSON.stringify(rates)),
      storeName: storeName
    };
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
