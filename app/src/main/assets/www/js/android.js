// Slide Quảng Cáo TV — bridge between the Android Activity and the
// slideshow web app (js/app.js).
//
// Why this file exists: on a TV remote the app only sees Android KeyEvents
// (DPAD_UP = 19, BACK = 4, ...), while app.js speaks the Tizen-style key
// codes (arrows 37-40, ENTER 13, BACK 10009). The Activity translates
// Android -> those codes (see KeyMapper.kt) and calls window.__slideKey(code);
// this file turns that into a real keydown event so app.js handles it.
//
// This file must load BEFORE app.js (see index.html).
(function () {
  'use strict';

  function dispatchKey(code) {
    var evt;
    try {
      evt = new KeyboardEvent('keydown', {
        keyCode: code,
        charCode: code,
        bubbles: true,
        cancelable: true
      });
    } catch (e) {
      evt = document.createEvent('Event');
      evt.initEvent('keydown', true, true);
    }
    // KeyboardEvent's keyCode is read-only in some engines; make sure the
    // value app.js reads (evt.charCode || evt.keyCode) is really `code`.
    try {
      Object.defineProperty(evt, 'keyCode', { value: code });
      Object.defineProperty(evt, 'charCode', { value: code });
    } catch (e) { /* constructor already set them */ }
    document.dispatchEvent(evt);
  }

  // Called by the Activity for every translated remote key.
  window.__slideKey = function (code) {
    dispatchKey(code);
  };

  // Called by app.js's exitApp() (see the __slideExit hook in app.js):
  // double BACK exits the app instead of showing a browser message.
  window.__slideExit = function () {
    try {
      if (window.SlideBridge && SlideBridge.exitApp) {
        SlideBridge.exitApp();
        return true;
      }
    } catch (e) { /* no bridge (desktop test): fall through */ }
    return false;
  };
})();
