// Pure helpers for the Slide Quảng Cáo TV app (slideshow only, no YouTube).
// Kept free of DOM APIs so `node tests/slideshow-smoke.test.js` can test them.
//
// The image list comes from ads.json — the same public list the LG
// CleanYourTV app uses:
//   https://raw.githubusercontent.com/hieuitcz/youtube-ads/main/ads.json
// Edit that file to change the images; the TV picks them up on its next
// refresh, no reinstall needed.
'use strict';

/** Default image-list URL — the same public list the LG app uses. */
var DEFAULT_ADS_LIST_URL =
  'https://raw.githubusercontent.com/hieuitcz/youtube-ads/main/ads.json';

/** Default seconds each image stays on screen (same as the LG app). */
var DEFAULT_SECONDS_PER_IMAGE = 10;

/**
 * Bundled fallback photos, shipped INSIDE the APK (assets/www/img/).
 * The slideshow starts with these immediately on launch, so the screen
 * is never black even with zero network; the remote list replaces them
 * as soon as it loads. Relative URLs, so they resolve from the localhost
 * server AND from file:///android_asset/ (the MainActivity fallback).
 */
var DEFAULT_FALLBACK_IMAGES = ['img/fallback-1.jpg', 'img/fallback-2.jpg'];

/**
 * Parse an ad image list: a bare array of URLs, or an object with an
 * `images` array of URLs (or { url } entries). Anything else is no list.
 * (Same rules as parseImageList in the webOS app, src/features/ads/index.js.)
 */
function parseImageList(data) {
  var raw = Array.isArray(data) ? data : data && data.images;
  if (!Array.isArray(raw)) return [];
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var entry = raw[i];
    var url = typeof entry === 'string' ? entry : entry && entry.url;
    if (typeof url === 'string' && /^https?:\/\//.test(url)) out.push(url);
  }
  return out;
}

// Also expose the helpers as globals: the TV loads this file with a plain
// <script> (where top-level `var` is already global, but being explicit
// costs nothing), and the Node smoke test requires it (where `var` stays
// module-scoped, so app.js would otherwise not see the names).
(function (root) {
  root.DEFAULT_ADS_LIST_URL = DEFAULT_ADS_LIST_URL;
  root.DEFAULT_SECONDS_PER_IMAGE = DEFAULT_SECONDS_PER_IMAGE;
  root.DEFAULT_FALLBACK_IMAGES = DEFAULT_FALLBACK_IMAGES;
  root.parseImageList = parseImageList;
})(typeof globalThis !== 'undefined' ? globalThis : this);

// Export for node tests; in the TV the file is loaded with a plain <script>.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_ADS_LIST_URL: DEFAULT_ADS_LIST_URL,
    DEFAULT_SECONDS_PER_IMAGE: DEFAULT_SECONDS_PER_IMAGE,
    DEFAULT_FALLBACK_IMAGES: DEFAULT_FALLBACK_IMAGES,
    parseImageList: parseImageList
  };
}
