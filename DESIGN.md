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
- **Không bao giờ màn hình đen (sửa lỗi v1.0.0, 2026-12-10):** bản 1.0.0
  trên điện thoại Android của anh chỉ hiện màn hình đen, không ảnh,
  không chữ. Nguyên nhân thật tìm ra khi sửa: trong `app.js` có HAI
  hàm tên `show` — `show(node)` (bỏ class `hidden` để hiện chữ
  báo/tải/lỗi) và `show()` (dựng overlay slideshow). Function
  declaration bị hoist nên hàm sau thắng, `show(p)` trong `showPrompt`
  / `showError` thực ra gọi nhầm hàm dựng overlay, không bao giờ bỏ
  `hidden` — chữ báo không bao giờ hiện, và khi tải danh sách lỗi thì
  overlay đã dựng với `imgA.src = undefined`, đen xì hoàn toàn. Sửa
  bằng cách đổi tên hàm dựng overlay thành `showOverlay()` (test
  regression trong `tests/slideshow-fallback.test.js` kiểm tra chữ
  báo thực sự hiện, không chỉ `textContent` được gán). Ngoài ra, để
  màn hình không bao giờ đen kể cả khi mạng lỗi:
  - Hai ảnh dự phòng đóng gói sẵn trong APK
    (`assets/www/img/fallback-1.jpg`, `fallback-2.jpg`, lấy từ repo
    youtube-ads) — slideshow chạy ngay khi mở app, kể cả không có mạng;
    danh sách remote tải được thì thay thế ảnh dự phòng.
  - Tải danh sách lỗi thì hiện chữ lỗi LỚN giữa màn hình, trên nền ảnh
    dự phòng đang chạy: "Không tải được danh sách ảnh — kiểm tra mạng,
    đang thử lại sau N giây…", đếm ngược tới lần thử lại (60 giây).
  - `MainActivity` tải trang từ `file:///android_asset/` nếu server
    localhost không khởi động được, hoặc tải từ localhost lỗi thì thử
    lại một lần từ `file://` — server lỗi không bao giờ làm đen màn hình.
- Remote: `←`/`→` đổi ảnh, `OK` tạm dừng/chạy tiếp, `BACK` 2 lần để
  thoát (bấm 1 lần chỉ hiện câu hỏi, tránh thoát nhầm).
- Giữ màn hình sáng (`FLAG_KEEP_SCREEN_ON`) khi app đang chạy.

## v1.0.2 — bảng tỉ giá từng cửa hàng (2026-12-10)

Chủ cửa hàng chốt: slide quảng cáo hiện bảng tỉ giá, mỗi cửa hàng giá
khác nhau, tỉ giá **cài trong app** (phương án 2, nhưng đặt trong app
chứ không sửa file trên mạng). Vì vậy app có thêm:

- **Bảng tỉ giá (rate board):** một slide "BẢNG TỶ GIÁ" vẽ trực tiếp
  bằng HTML/CSS (không phải ảnh), hiện một lần mỗi vòng slide, sau ảnh
  quảng cáo cuối rồi mới lặp lại. Bảng có tên cửa hàng (hoặc chỉ
  "SMĚNÁRNA" nếu chưa đặt) và 3 dòng EUR/USD/GBP, 2 cột MUA (WE BUY) /
  BÁN (WE SELL), số lớn đọc được từ xa. Vẽ lại mỗi lần hiện nên đổi giá
  trong cài đặt là vòng sau đã thấy, không cần cài lại app.
- **Cài đặt tỉ giá trong app:** mở bằng **giữ OK ~0,7 giây** (remote
  Xiaomi không có nút màu; nút `BLUE` cũng mở được nếu remote có).
  `OkPressTracker.kt` phân biệt OK ngắn (tạm dừng/chạy tiếp) với OK dài
  (mở cài đặt) — quyết định khi nhả phím (hoặc ngay khi giữ đủ lâu nếu
  remote lặp phím), nên giữ OK không bao giờ vừa mở cài đặt vừa tạm
  dừng. Màn cài đặt: `↑`/`↓` chọn dòng (tên cửa hàng, rồi EUR/USD/GBP
  mua/bán), `←`/`→` đổi giá 0.1 (giữ để chạy nhanh) hoặc đổi tên cửa
  hàng, `OK`/`BACK` lưu và quay lại slide. Mọi thay đổi lưu ngay vào
  localStorage (mỗi lần bấm), mất điện cũng không mất giá.
- **Lưu trữ:** tỉ giá + tên cửa hàng trong localStorage của WebView
  (key `slidequangcaotv.rates.v1` / `slidequangcaotv.store.v1`), mặc
  định EUR 22/27, USD 19/25, GBP 24/29 (giống app Đổi tiền). Giá lưu
  sai/vượt khoảng thì về mặc định / kẹp 0–999.9 khi đọc lại, không bao
  giờ làm hỏng bảng.
- **Tên cửa hàng:** chọn bằng `←`/`→` trong danh sách cửa hàng đã biết
  (trong `util.js`, thêm cửa hàng mới là một dòng). Không dùng ô nhập
  chữ vì bàn phím ảo không mở tin cậy được qua đường phím giả lập của
  app.
- Không có YouTube, không có nhạc, không sửa file tỉ giá trên mạng.
  Ảnh quảng cáo vẫn lấy từ ads.json như trước (tải lại 30 phút, ảnh dự
  phòng, lỗi hiện rõ).

## Kiến trúc

Một Activity + một WebView, giống khung của bản Android TV YouTube
nhưng gọn hơn nhiều:

- `MainActivity.kt` — WebView fullscreen, giữ màn hình sáng, chuyển
  phím remote sang web app. OK ngắn/lâu qua `OkPressTracker` (ngắn =
  tạm dừng/chạy tiếp, lâu = mở cài đặt tỉ giá).
- `assets/www/` — slideshow: `app.js` (tải ads.json, crossfade 2 `<img>`,
  bảng tỉ giá 1 lần/vòng, màn cài đặt tỉ giá, phím bấm), `util.js`
  (parse danh sách ảnh + tỉ giá/tên cửa hàng + localStorage),
  `android.js` (cầu nối phím + thoát), `style.css` (CSS overlay, bảng
  tỉ giá, màn cài đặt). Logic/timing lấy từ slideshow của app LG
  (`src/features/ads/`): 2 ảnh crossfade, 10 giây/ảnh, preload ảnh kế,
  tải lại 30 phút, lỗi thì giữ ảnh cũ.
- `KeyMapper.kt` — chỉ map phím slideshow cần: mũi tên, BACK, phím
  media (play/pause = OK, next/prev = đổi ảnh), `BLUE` (403) mở cài đặt
  tỉ giá. Các phím màu khác vẫn bỏ qua.
- `SlideBridge.kt` — cầu nối JS duy nhất: `exitApp()` (BACK 2 lần).
- `AssetHttpServer.kt` — phục vụ file web trên http://127.0.0.1 để
  trang có origin thật (fetch danh sách remote ổn định hơn file://).
  `MainActivity` dùng nó làm đường chính, `file:///android_asset/` làm
  đường dự phòng khi server không chạy được hoặc trang tải lỗi.

Không có WebView YouTube, không có IFrame API, không có music.json,
không có menu. Đổi ảnh = sửa ads.json trên GitHub; đổi tỉ giá = mở cài
đặt trong app trên từng TV (giữ OK).

## Những gì chưa test (không có TV Xiaomi ở đây)

- Phát ảnh thật trên TV: WebView tải ảnh từ raw.githubusercontent.com,
  crossfade, giữ màn hình sáng cả ngày.
- Remote thật: OK tạm dừng, BACK 2 lần thoát, `←`/`→` đổi ảnh, giữ OK
  mở cài đặt tỉ giá, đổi giá/tên cửa hàng bằng remote, bảng tỉ giá hiện
  đúng mỗi vòng.
- localStorage của WebView trên TV thật có giữ tỉ giá sau khi tắt/mở
  lại app không (theo thiết kế Android thì có, nhưng chưa kiểm chứng
  trên Xiaomi TV A Pro).
- Sideload: USB và adb (hướng dẫn trong INSTALL.md).
- Screensaver của TV có chen vào giữa chừng không (đã dặn tắt trong
  INSTALL.md, nhưng chưa kiểm chứng trên máy thật).
- App sideload có bị Google TV giấu khỏi màn hình chính không (đã ghi
  cách mở qua Cài đặt → Ứng dụng / Sideload Launcher trong INSTALL.md).
- Test lại trên điện thoại Android của anh (v1.0.0 bị đen xì ở đó):
  v1.0.1 phải hiện ngay 2 ảnh dự phòng khi mở app, kể cả tắt mạng.

## Đã kiểm chứng ở đây

- `node tests/slideshow-smoke.test.js` — 9 kiểm tra đậu: parse đúng
  định dạng ads.json live, tự chạy khi mở app, đổi ảnh sau 10 giây,
  `←`/`→` có wrap-around, OK tạm dừng/chạy tiếp, BACK hỏi 1 lần rồi
  thoát lần 2, refresh 30 phút lỗi thì giữ ảnh cũ, retry thành công thì
  đổi danh sách mới không cần cài lại.
- `node tests/slideshow-fallback.test.js` — kiểm tra sửa lỗi màn hình
  đen v1.0.1: slideshow chạy ngay bằng ảnh dự phòng trước khi fetch
  xong, fetch lỗi thì hiện lỗi lớn có đếm ngược 60 giây trong khi ảnh
  dự phòng vẫn chạy, retry thành công thì lỗi biến mất và ảnh remote
  thay ảnh dự phòng.
- `node tests/rates.test.js` — bảng tỉ giá + cài đặt: mặc định đúng
  (EUR 22/27, USD 19/25, GBP 24/29), bảng hiện 1 lần/vòng sau ảnh cuối,
  BLUE mở cài đặt và đóng băng slide, `↑`/`↓` chọn dòng, `←`/`→` đổi
  giá 0.1 và lưu ngay vào localStorage, đổi tên cửa hàng, OK/BACK đóng
  cài đặt mà không thoát, giá + tên còn sau khi "khởi động lại", giá lưu
  sai/vượt khoảng thì về mặc định / kẹp 0–999.9.
- JUnit: `KeyMapperTest` + `OkPressTrackerTest` (OK ngắn/dài, ngưỡng
  0,7 giây, không lặp, hủy phím) + `AssetHttpServerTest` (chạy trong build).
- APK build bằng `tools/build-manual.sh`, verify bằng `apksigner verify`
  và `aapt2 dump badging`.
