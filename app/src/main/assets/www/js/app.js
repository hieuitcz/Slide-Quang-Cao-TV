// Slide Quảng Cáo TV — fullscreen photo slideshow ONLY. No YouTube,
// no music, no menu, no account, no sign-in.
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
// Slideshow behaviour mirrors the LG webOS app (src/features/ads): a
// fullscreen overlay of two crossfading <img>s, 10 seconds per image,
// next image preloaded. The only difference is that here the slideshow IS
// the whole app — it starts by itself on launch, there is no video
// underneath and no menu on top.
//
// Remote:  ← → previous / next photo, OK pause / resume,
//           BACK once = "press BACK again to exit", BACK twice = exit.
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
    RIGHT: 39,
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

  // ------------------------------------------------------- the slideshow ---
  var OVERLAY_ID = 'ads-overlay';

  var overlay = null;
  var imgA = null;
  var imgB = null;
  var hint = null;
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
    hint.textContent = '← → đổi ảnh  •  OK tạm dừng  •  BACK thoát';
    overlay.appendChild(imgA);
    overlay.appendChild(imgB);
    overlay.appendChild(hint);
    document.body.appendChild(overlay);
    imgA.src = images[index];
    preload((index + 1) % images.length);
    hintTimerId = setTimeout(function () {
      hintTimerId = null;
      if (hint) hint.classList.remove('ads-visible');
    }, HINT_MS);
    scheduleNext();
  }

  function preload(i) {
    if (images.length === 0) return;
    var preloader = new Image();
    preloader.src = images[i];
  }

  function scheduleNext() {
    if (timerId !== null) clearTimeout(timerId);
    if (paused) { timerId = null; return; }
    preload((index + 1) % images.length);
    timerId = setTimeout(function () { advance(1); }, secondsPerImage() * 1000);
  }

  // Move the slideshow by delta (+1 next, -1 previous), with the crossfade.
  function advance(delta) {
    timerId = null;
    if (!overlay || images.length === 0) return;
    var count = images.length;
    var next = (((index + delta) % count) + count) % count;
    var showing = imgA.classList.contains('ads-visible') ? imgA : imgB;
    var hidden = showing === imgA ? imgB : imgA;
    hidden.src = images[next];
    hidden.classList.add('ads-visible');
    showing.classList.remove('ads-visible');
    index = next;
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
      index = 0;
      remoteLoaded = true;
      stopRetryCountdown();
      hideError();
      hidePrompt();
      if (overlay) {
        imgA.src = images[0];
        imgA.classList.add('ads-visible');
        imgB.classList.remove('ads-visible');
        scheduleNext();
      } else {
        showOverlay();
      }
      // Next refresh in 30 minutes.
      setTimeout(function () { fetchList(true); }, LIST_REFRESH_MS);
    });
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
    // Desktop-test aliases: p = pause/resume.
    if (code === 80) code = KEY.ENTER; // 'p'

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
      paused: paused,
      showing: isShowing(),
      backArmed: backArmed,
      remoteLoaded: remoteLoaded,
      usingFallback: !remoteLoaded,
      error: errorText
    };
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
