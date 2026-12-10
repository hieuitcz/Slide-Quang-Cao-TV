# Cài đặt Slide Quảng Cáo TV lên TV Google TV / Android TV

File cần: `dist/SlideQuangCaoTV-AndroidTV-debug.apk` (build theo README.md).
Không cần tài khoản Google, không cần Play Store, không cần root TV.

## Cách 1: USB (dễ nhất)

1. Copy file APK vào USB (định dạng FAT32 hoặc exFAT).
2. Cắm USB vào TV.
3. Trên TV, mở ứng dụng quản lý file (File Manager / File Commander —
   nếu chưa có thì cài từ Play Store trên TV).
4. Tìm file APK trên USB, bấm vào, chọn **Cài đặt**.
5. Nếu TV hỏi, bật **Cho phép cài đặt ứng dụng không rõ nguồn gốc**
   cho ứng dụng quản lý file đó.
6. Mở app **Slide Quảng Cáo TV** — ảnh tự chạy ngay, không cần bấm gì.

## Cách 2: adb từ máy tính

1. Trên TV: **Cài đặt → Giới thiệu → bấm 7 lần vào "Build"** để bật
   Developer options.
2. **Cài đặt → Developer options → bật Gỡ lỗi USB** (USB debugging)
   hoặc **Gỡ lỗi qua mạng** (Wireless debugging).
3. Trên máy tính (cùng mạng Wi-Fi với TV):
   ```sh
   adb connect <địa-chỉ-IP-của-TV>:5555
   adb install -r dist/SlideQuangCaoTV-AndroidTV-debug.apk
   ```
   TV sẽ hỏi có cho phép gỡ lỗi từ máy tính này không — bấm **Cho phép**.
4. Mở app **Slide Quảng Cáo TV** trên TV.

## Sau khi cài

- App sideload có thể bị Google TV giấu khỏi màn hình chính. Nếu không
  thấy icon, mở qua **Cài đặt → Ứng dụng → Slide Quảng Cáo TV → Mở**,
  hoặc cài app **Sideload Launcher** từ Play Store trên TV để thấy nó
  trên màn hình chính.
- **Tắt screensaver của TV** (Cài đặt → Màn hình / Trình bảo vệ màn
  hình) và tắt hẹn giờ tự tắt màn hình, nếu không TV sẽ tắt slide giữa
  chừng. App đã giữ màn hình sáng khi đang chạy, nhưng screensaver của
  hệ thống vẫn có thể chen vào trên một số TV.
- Ảnh lấy từ mạng: TV phải có mạng. Mất mạng thì app vẫn chạy ảnh cũ
  đã tải (danh sách ảnh được tải lại mỗi 30 phút; tải lỗi thì giữ ảnh cũ).

## Điều khiển

- `←` / `→`: ảnh trước / ảnh sau (bảng tỉ giá là slide cuối mỗi vòng)
- `OK`: tạm dừng / chạy tiếp
- **Giữ `OK` khoảng 0,7 giây** (hoặc bấm `BLUE` nếu remote có nút màu):
  mở Cài đặt tỉ giá
- `BACK` 2 lần: thoát app (bấm 1 lần chỉ hiện câu hỏi)

## Cài đặt tỉ giá (mỗi cửa hàng đặt một lần)

Tỉ giá nằm trong app trên từng tivi (không sửa file trên mạng), mỗi
tivi giữ giá riêng của cửa hàng đó.

1. **Giữ `OK` khoảng 0,7 giây** — màn hình Cài đặt tỉ giá hiện lên,
   slide tạm dừng phía sau.
2. `↑` / `↓`: chọn dòng (Tên cửa hàng, rồi EUR/USD/GBP mua/bán).
3. `←` / `→`: đổi giá 0.1 mỗi lần bấm (giữ để chạy nhanh), hoặc đổi tên
   cửa hàng ở dòng đầu tiên. Giá lưu ngay mỗi lần đổi.
4. `OK` hoặc `BACK`: lưu và quay lại slide. Giá mặc định ban đầu:
   EUR mua 22 / bán 27, USD mua 19 / bán 25, GBP mua 24 / bán 29.
5. Bảng tỉ giá hiện một lần mỗi vòng slide (sau ảnh quảng cáo cuối),
   giá mới đổi sẽ hiện ở vòng sau — không cần cài lại app.

## Đổi ảnh quảng cáo

Không cần cài lại app. Sửa file
[`ads.json`](https://github.com/hieuitcz/youtube-ads/blob/main/ads.json)
trong repo `youtube-ads` (mảng `images` là các link ảnh). TV sẽ tự lấy
danh sách mới trong vòng 30 phút.
