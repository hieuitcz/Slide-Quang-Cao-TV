# Slide Quảng Cáo TV — Android TV (Google TV)

Fullscreen photo slideshow for a shop TV. **Slideshow only — no YouTube,
no music, no account, no sign-in.** Open the app and the photos start
playing by themselves.

Built for a Xiaomi TV A Pro 32" 2nd gen (Google TV), and it runs on any
Android TV / Google TV.

## What it does

- Shows the ad photos fullscreen, one after another, 10 seconds each,
  with a 1-second crossfade. The screen stays on while the app is open.
- Photos come from a remote list, so they change without reinstalling:
  [`ads.json`](https://raw.githubusercontent.com/hieuitcz/youtube-ads/main/ads.json)
  (same list the LG CleanYourTV app uses). Edit that file on GitHub and
  the TV picks the new photos up on its next refresh (every 30 minutes;
  a failed refresh keeps showing the old photos).
- Never a black screen: two fallback photos are bundled inside the APK,
  so the slideshow starts the moment the app opens — even with no
  network at all — and the remote photos replace them as soon as the
  list loads. If the list cannot be fetched, a big centred error is
  shown on top of the fallback photos ("Không tải được danh sách ảnh —
  kiểm tra mạng, đang thử lại sau N giây…") instead of silence.
- Remote control:
  - `←` / `→` — previous / next photo
  - `OK` — pause / resume
  - `BACK` twice — exit the app (the first press just asks)

## Install

See [INSTALL.md](INSTALL.md). In short: copy the APK to a USB stick and
install it on the TV, or `adb install` it from a PC. No Google account,
no Play Store, no root needed.

APK: `dist/SlideQuangCaoTV-AndroidTV-debug.apk` (build it first, see below).

## Change the photos

Edit
[`ads.json`](https://github.com/hieuitcz/youtube-ads/blob/main/ads.json)
in the `youtube-ads` repo — it is a JSON object with an `images` array of
photo URLs and a `version` number:

```json
{
  "images": [
    "https://example.com/ad1.jpg",
    "https://example.com/ad2.jpg"
  ],
  "version": 5
}
```

The TV re-reads the list every 30 minutes. A bad or empty list is ignored
and the old photos keep showing.

## Build

Normal path (needs JDK 17 + Android SDK, same as any Android project):

```sh
sh tools/build-apk.sh            # Gradle: tests + debug APK
```

On a machine where Gradle cannot reach the internet, the manual path
builds the same APK without Gradle (kotlinc + aapt2 + d8 + zipalign +
apksigner, fetched with curl):

```sh
sh tools/build-manual.sh         # same APK, same tests, no Gradle
```

Both land the APK in `dist/SlideQuangCaoTV-AndroidTV-debug.apk`.

## Tests

- `node tests/slideshow-smoke.test.js` — drives the shipped web app in
  Node behind a DOM stub and a fake clock: auto-start, 10-second advance,
  LEFT/RIGHT wrap-around, OK pause/resume, double-BACK exit, failed
  30-minute refresh keeping the old photos, successful retry replacing
  the list.
- `node tests/slideshow-fallback.test.js` — the black-screen fix: the
  slideshow starts immediately on the bundled fallback photos, a failed
  list fetch shows a big visible error with a 60-second retry countdown
  while the fallback photos keep playing, and a successful retry hides
  the error and swaps in the remote photos.
- `./gradlew testDebugUnitTest` (or the manual build) — JUnit tests for
  `KeyMapper` and `AssetHttpServer`.

## Project layout

```
app/src/main/java/com/hieule/slidequangcaotv/
  MainActivity.kt     fullscreen WebView shell, keeps the screen on,
                      forwards remote keys to the web app
  KeyMapper.kt        Android remote keys -> codes the web app understands
  SlideBridge.kt      JS bridge: only exitApp() (double BACK)
  AssetHttpServer.kt  serves assets/www on http://127.0.0.1
app/src/main/assets/www/
  index.html  js/app.js  js/util.js  js/android.js  css/style.css
  The slideshow itself: fetches ads.json, crossfades two <img>s.
  No YouTube code anywhere in this repo — that was a deliberate choice:
  the shop TVs only show photos.
app/src/main/res/     icon, banner, theme, strings
tests/                Node smoke test (see above)
tools/                build-apk.sh (Gradle) and build-manual.sh (no Gradle)
```

## How it differs from the LG / Tizen / YouTube apps

The LG webOS app (CleanYourTV) and its Samsung Tizen and Android TV ports
play YouTube music underneath the slideshow. This app is a separate,
deliberately smaller thing: the shop owner asked for photos only, so the
YouTube player, the music list and the menu were all removed instead of
being hidden. The slideshow logic and timing (two crossfading images,
10 seconds each, 30-minute list refresh, keep-old-on-error) are the same
proven code from the LG app's `src/features/ads/`.
