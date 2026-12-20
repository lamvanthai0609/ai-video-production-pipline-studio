---
name: video-pipeline-automation
description: Chạy quy trình sản xuất 1 video tự động trên AI Video Production Pipeline Studio (http://localhost:5173/project) theo kênh (Doodle Sapiens, Cortex Sketch), từ Bước 1 (kịch bản), Bước 2-3 (TTS audio & SRT), Bước 4 (prompt ảnh từ SRT) đến Bước 7 (tiêu đề, mô tả, tag, prompt thumbnail). Dùng khi người dùng yêu cầu chạy automation/quy trình làm video cho kênh.
---

# Quy Trình Tự Động Sản Xuất Video (1 Video / Lần Chạy)

Thực hiện tuần tự từng bước dưới đây. **Mỗi lần kích hoạt chỉ xử lý đúng 1 video** đang ở **Bước 1/7** (ưu tiên từ **cũ nhất tới mới nhất**).

---

## 1. Hỏi chọn kênh & Kiểm tra hỗ trợ

1. Nếu người dùng chưa chỉ định kênh, hãy hỏi:
   > Bạn muốn chạy quy trình cho kênh nào? (`Doodle Sapiens`, `Cortex Sketch`, `Cortex Sketch short`, `Heo Audio`)
2. Kiểm tra cấu hình kênh theo bảng sau:

| Kênh (Label) | Trạng thái | Tên Prompt Mẫu (`Kho Prompt Mẫu`) | Category | Mô hình Voice | Speaker ID | Khoảng nghỉ | Loudness | Chunking |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Doodle Sapiens` | Hỗ trợ | `Ng que by antigravity` | `CHUNG` (`GENERAL`) | `VITS (109 giọng nam/nữ tiếng Anh)` | `p226` | `0.3s` | Bật, `YouTube (-14)` (`-14.0 LUFS`) | Bật, `~2.500 từ (~10-12 phút - Khuyên dùng)` |
| `Cortex Sketch` | Hỗ trợ | `Cortex Sketch` | `CHUNG` (`GENERAL`) | `VITS (109 giọng nam/nữ tiếng Anh)` | `p243` | `0.3s` | Bật, `YouTube (-14)` (`-14.0 LUFS`) | Bật, `~2.500 từ (~10-12 phút - Khuyên dùng)` |
| `Cortex Sketch short` | Chưa hỗ trợ | — | — | — | — | — | — | — |
| `Heo Audio` | Chưa hỗ trợ | — | — | — | — | — | — | — |

3. Nếu người dùng chọn `Cortex Sketch short`, `Heo Audio`, hoặc kênh chưa có trong bảng:
   - Thông báo rõ: *"Kênh `<tên kênh>` hiện chưa được hỗ trợ trong quy trình tự động. Bạn có thể cập nhật cấu hình prompt và TTS cho kênh này sau nếu cần."* rồi **dừng lại**.

---

## 2. Lấy Prompt Mẫu của kênh

1. Đọc danh sách prompt mẫu từ API cục bộ (`http://localhost:5173/api/prompts`) bằng `curl`/`Invoke-RestMethod` hoặc xem trực tiếp trên trang `Kho Prompt Mẫu`.
2. Tìm đúng template theo **Tên Prompt Mẫu** và **Category** (`GENERAL` / `CHUNG`) trong bảng trên.
3. Đọc kỹ toàn bộ nội dung prompt mẫu để dùng cho các bước sinh **Kịch bản**, **Prompt ảnh từ SRT**, và **Thông tin Video (Tiêu đề, Mô tả, Tag, Prompt Thumbnail)**.

---

## 3. Chọn 1 Video ở Bước 1 (Từ cũ nhất tới mới nhất)

Dùng `browser` subagent thao tác trên `http://localhost:5173/project`:
1. Kiểm tra bộ lọc **Label**: chọn đúng tên kênh (`Doodle Sapiens` hoặc `Cortex Sketch`).
2. Kiểm tra bộ lọc **Sắp xếp**: chuyển từ `Mới nhất` sang **Cũ nhất** (nếu UI có tùy chọn sắp xếp cũ nhất; nếu không có, duyệt danh sách theo ngày tạo từ cũ nhất tới mới nhất).
3. Tìm **1 dự án đầu tiên (cũ nhất)** có trạng thái **Bước 1/7: File Kịch Bản (`script.txt`)** (`0%`) và bấm vào để mở trang chi tiết dự án.
4. Ghi nhận **Tên tiêu đề video** và **Đường dẫn thư mục dự án** hiển thị trên giao diện (ví dụ: `D:\YouTube_Projects\<slug>`).

---

## 4. Bước 1: Tạo, Dán, Lưu Kịch Bản & Tick Checkbox

1. Dựa vào **Prompt Mẫu** của kênh và **Tiêu đề video** đã chọn, viết hoàn chỉnh kịch bản (`script.txt`) ngay trong Antigravity.
2. Trên giao diện chi tiết dự án (dùng `browser` subagent):
   - Bấm **`Xem / Sửa Kịch Bản`** ở Bước 1.
   - Dán toàn bộ nội dung kịch bản vào ô soạn thảo và bấm **Lưu**.
   - Đóng modal (nếu chưa tự đóng) và **kiểm tra checkbox ở bên trái Bước 1**: nếu chưa được tick thì **tick vào** để đánh dấu hoàn thành Bước 1.

---

## 5. Bước 2 & 3: Tạo Audio TTS & File Phụ Đề SRT

Trên giao diện chi tiết dự án (dùng `browser` subagent):
1. Bấm **`Tạo Audio từ Kịch Bản`** ở Bước 2 để mở modal cấu hình TTS.
2. Kiểm tra danh sách **Mô hình Voice (Model)**:
   - **Lưu ý quan trọng**: Có trường hợp model chưa xuất hiện do hệ thống đang loading model. Nếu chưa thấy `VITS (109 giọng nam/nữ tiếng Anh)`, hãy **đợi và kiểm tra lại** (chờ 10–15 giây mỗi lần, lặp lại tối đa vài phút hoặc reload dropdown/modal nếu cần) cho đến khi model sẵn sàng.
3. Thiết lập đúng cấu hình theo kênh đã chọn:
   - **Mô hình Voice (Model)**: `VITS (109 giọng nam/nữ tiếng Anh)`
   - **Giọng đọc (Speaker ID)**: `p226` (cho `Doodle Sapiens`) hoặc `p243` (cho `Cortex Sketch`)
   - **Khoảng nghỉ giữa các câu**: `0.3s`
   - **Chuẩn hóa âm lượng (Loudness - EBU R128)**: Bật (checked), chọn mục tiêu **`YouTube (-14)`** (`-14.0 LUFS`)
   - **Tự động chia nhỏ kịch bản (Chunking) & Xuất MP3**: Bật (checked), độ dài phần **`~2.500 từ (~10-12 phút - Khuyên dùng)`**
4. Bấm **`Bắt Đầu Tạo Audio (Process)`**.
5. Đợi quá trình render audio & tạo phụ đề chạy xong, sau đó bấm **Lưu lại** để hệ thống lưu `audio.mp3` (Bước 2) và `subtitles.srt` (Bước 3) vào thư mục dự án.

---

## 6. Bước 4: Đọc `subtitles.srt`, Sinh Prompt Ảnh & Lưu

1. **Đọc trực tiếp file `subtitles.srt`** từ thư mục dự án (ví dụ `D:\YouTube_Projects\<slug>\subtitles.srt`) bằng công cụ đọc file/shell.
2. Dựa theo **Prompt Mẫu** của kênh, xử lý toàn bộ các mốc thời gian trong `subtitles.srt` theo từng đợt (batch) từ đầu đến cuối cho đến khi tổng hợp đủ **100% các phân cảnh** theo đúng định dạng chuẩn (`[MM:SS] ...` hoặc định dạng yêu cầu trong prompt mẫu).
   - Không bỏ sót cue/phân cảnh ở cuối file SRT.
3. Trên giao diện chi tiết dự án (dùng `browser` subagent):
   - Bấm **`Render Prompt Ảnh từ SRT`** ở Bước 4 để mở modal `Render Prompt Ảnh Theo Từng Đợt`.
   - Dán toàn bộ danh sách prompt ảnh vừa tổng hợp vào ô **`Nội dung image_prompts.txt (Đã gom sạch)`**.
   - Bấm **`Lưu Prompts Vào Dự Án (image_prompts.txt)`**.

---

## 7. Bước 7: Lưu Thông Tin Video & Prompt Thumbnail

1. Dựa theo **Prompt Mẫu** của kênh và kịch bản đã tạo, sinh đầy đủ:
   - **Tiêu đề** (`Tiêu đề`)
   - **Mô tả** (`Mô tả`)
   - **Tag** (`Tag`, cách nhau bằng dấu phẩy)
   - **Prompt Thumbnail** (prompt mô tả để tạo ảnh thumbnail)
2. **Quy tắc Thumbnail**: Ghép **Prompt Thumbnail** vào **cuối (bên dưới) phần `Mô tả`** (cách rõ ràng, ví dụ thêm tiêu đề nhỏ `--- THUMBNAIL PROMPT ---` rồi dán prompt), **không cần render/upload ảnh thumbnail** vì người dùng sẽ tự render và cập nhật sau.
3. Trên giao diện chi tiết dự án (dùng `browser` subagent):
   - Mở rộng mục **Bước 7: Thông Tin Video**.
   - Điền **`Tiêu đề`**, **`Mô tả`** (đã kèm prompt thumbnail ở dưới), và **`Tag (cách nhau bằng dấu phẩy)`**.
   - Bấm **`Lưu Thông Tin`**.

---

## 8. Báo cáo kết quả sau khi hoàn tất

Khi hoàn thành 1 video, báo cáo ngắn gọn cho người dùng:
- Tên kênh và tên video đã xử lý (kèm đường dẫn thư mục dự án).
- Trạng thái các bước đã hoàn tất (Bước 1 `script.txt` + checkbox, Bước 2 `audio.mp3`, Bước 3 `subtitles.srt`, Bước 4 `image_prompts.txt`, Bước 7 thông tin video + prompt thumbnail trong mô tả).
- Nhắc người dùng tự render và cập nhật ảnh Thumbnail từ prompt đã lưu ở cuối Mô tả.
