# Thiết kế: slideshow ảnh trên Android TV (Google TV)

## Kết luận nhanh

**Chỉ có slideshow, không có YouTube — theo đúng yêu cầu.** Chủ cửa hàng
chốt ngày 2026-12-10: app riêng trên TV chỉ chạy slide ảnh, không phát
YouTube. Hai app đã làm trước đó (bản Tizen trong
`~/workspace/clean-your-tv-tizen/` và bản Android TV trong
`~/workspace/clean-your-tv-androidtv/`) đều nhúng YouTube, nên app này
được viết lại từ đầu theo hướng slideshow-only, chỉ giữ lại phần khung
Android TV + logic slideshow đã chứng minh được.

## App làm gì

- Mở app là slide ảnh tự chạy toàn màn hình, 10 giây/ảnh, crossfade
  1 giây, lặp vô hạn.
- Ảnh lấy từ danh sách remote
  `https://raw.githubusercontent.com/hieuitcz/youtube-ads/main/ads.json`
  (đã kiểm tra live: `{"images": [...4 URL...], "version": 5}`). Tải lại
  mỗi 30 phút; tải lỗi hoặc danh sách rỗng thì giữ ảnh cũ.
- Remote: `←`/`→` đổi ảnh, `OK` tạm dừng/chạy tiếp, `BACK` 2 lần để
  thoát (bấm 1 lần chỉ hiện câu hỏi, tránh thoát nhầm).
- Giữ màn hình sáng (`FLAG_KEEP_SCREEN_ON`) khi app đang chạy.

## Kiến trúc

Một Activity + một WebView, giống khung của bản Android TV YouTube
nhưng gọn hơn nhiều:

- `MainActivity.kt` — WebView fullscreen, giữ màn hình sáng, chuyển
  phím remote sang web app. Không còn xử lý long-OK (không còn menu /
  cài đặt để mở bằng long-OK).
- `assets/www/` — slideshow: `app.js` (tải ads.json, crossfade 2 `<img>`,
  phím bấm), `util.js` (parse danh sách ảnh), `android.js` (cầu nối phím
  + thoát), `style.css` (CSS overlay). Logic/timing lấy từ slideshow
  của app LG (`src/features/ads/`): 2 ảnh crossfade, 10 giây/ảnh,
  preload ảnh kế, tải lại 30 phút, lỗi thì giữ ảnh cũ.
- `KeyMapper.kt` — chỉ map phím slideshow cần: mũi tên, BACK, phím
  media (play/pause = OK, next/prev = đổi ảnh). Bỏ phím màu, bỏ LONG_OK.
- `SlideBridge.kt` — cầu nối JS duy nhất: `exitApp()` (BACK 2 lần).
- `AssetHttpServer.kt` — phục vụ file web trên http://127.0.0.1 để
  trang có origin thật (fetch danh sách remote ổn định hơn file://).

Không có WebView YouTube, không có IFrame API, không có music.json,
không có menu, không có cài đặt trong app. Đổi ảnh = sửa ads.json trên
GitHub.

## Những gì chưa test (không có TV Xiaomi ở đây)

- Phát ảnh thật trên TV: WebView tải ảnh từ raw.githubusercontent.com,
  crossfade, giữ màn hình sáng cả ngày.
- Remote thật: OK tạm dừng, BACK 2 lần thoát, `←`/`→` đổi ảnh.
- Sideload: USB và adb (hướng dẫn trong INSTALL.md).
- Screensaver của TV có chen vào giữa chừng không (đã dặn tắt trong
  INSTALL.md, nhưng chưa kiểm chứng trên máy thật).
- App sideload có bị Google TV giấu khỏi màn hình chính không (đã ghi
  cách mở qua Cài đặt → Ứng dụng / Sideload Launcher trong INSTALL.md).

## Đã kiểm chứng ở đây

- `node tests/slideshow-smoke.test.js` — 9 kiểm tra đậu: parse đúng
  định dạng ads.json live, tự chạy khi mở app, đổi ảnh sau 10 giây,
  `←`/`→` có wrap-around, OK tạm dừng/chạy tiếp, BACK hỏi 1 lần rồi
  thoát lần 2, refresh 30 phút lỗi thì giữ ảnh cũ, retry thành công thì
  đổi danh sách mới không cần cài lại.
- JUnit: `KeyMapperTest` + `AssetHttpServerTest` (chạy trong build).
- APK build bằng `tools/build-manual.sh`, verify bằng `apksigner verify`
  và `aapt2 dump badging`.
