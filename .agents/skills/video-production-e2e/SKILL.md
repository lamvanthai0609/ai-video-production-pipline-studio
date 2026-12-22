---
name: video-production-e2e
description: Quy trình sản xuất 1 video hoàn chỉnh từ A đến Z trên AI Video Production Pipeline Studio (http://localhost:5173/project), bao gồm đề xuất/chọn chủ đề, tạo dự án, Bước 1-7 (kịch bản, TTS/SRT, prompt ảnh, Google Flow + xóa logo AI, ghép FFmpeg kèm ảnh thương hiệu, thông tin video + thumbnail bằng image-generator) và đăng lên YouTube (mặc định private, có bước duyệt bắt buộc). Dùng khi người dùng nói "start project today" hoặc yêu cầu chạy full quy trình làm 1 video từ A đến Z.
---

# Quy Trình Sản Xuất & Đăng Video A → Z (`video-production-e2e`)

Thực hiện tuần tự từng giai đoạn dưới đây. **Mỗi lần kích hoạt chỉ xử lý đúng 1 video.**
Skill này bổ sung hoàn chỉnh cho `video-pipeline-automation` (vốn chỉ cover Bước 1–4 và text Bước 7) bằng cách tích hợp đầy đủ: chọn chủ đề, tạo dự án, Bước 5 (Flow + xóa logo AI), Bước 6 (FFmpeg + logo thương hiệu), Thumbnail (`image-generator`), và bước đăng YouTube (Hướng B — YouTube Data API v3, mặc định `private`).

---

## 1. Hỏi chọn kênh & Bảng cấu hình chuẩn

1. Nếu người dùng chưa chỉ định kênh, hãy hỏi:
   > Bạn muốn chạy quy trình cho kênh nào? (`Doodle Sapiens`, `Cortex Sketch`, `Cortex Sketch short`, `Heo Audio`)
2. Áp dụng bảng cấu hình sau:

| Kênh (Label) | Trạng thái | Loại dự án (`projectType`) | Prompt Mẫu (`Kho Prompt Mẫu`) | Category | Voice Model | Speaker | Pause | Loudness | Chunking | Flow Profile | Ảnh thương hiệu (Bước 6) | YouTube MCP Server |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Doodle Sapiens` | Hỗ trợ | `ai_stickman` | `Ng que by antigravity` | `CHUNG` (`GENERAL`) | `VITS (109 giọng nam/nữ tiếng Anh)` | `p226` | `0.3s` | `-14.0 LUFS` (`YouTube (-14)`) | Bật, `~2.500 từ` | `Profile 1 (:8001)` | `D:\work\content-social\Doodle Sapiens\anhnen-removebg-preview.png` (`bottom-right`, `X:24px`, `Y:40px`, `8%`, `100%`) | `youtube-mcp-doodle-sapiens` |
| `Cortex Sketch` | Hỗ trợ | `ai_stickman` | `Cortex Sketch` | `CHUNG` (`GENERAL`) | `VITS (109 giọng nam/nữ tiếng Anh)` | `p243` | `0.3s` | `-14.0 LUFS` (`YouTube (-14)`) | Bật, `~2.500 từ` | `Profile 1 (:8001)` | `D:\work\content-social\CortexSketch\CortexSketch.png` (`bottom-right`, `X:24px`, `Y:40px`, `9%`, `100%`) | `youtube-mcp-cortex-sketch` |
| `Cortex Sketch short` | Chưa hỗ trợ | — | — | — | — | — | — | — | — | — | — | — |
| `Heo Audio` | Chưa hỗ trợ | — | — | — | — | — | — | — | — | — | — | — |

3. Nếu người dùng chọn kênh **Chưa hỗ trợ** hoặc chưa có trong bảng:
   - Thông báo rõ kênh chưa được hỗ trợ trong quy trình tự động và **dừng lại**.

---

## 2. Giai đoạn 0 — Chọn chủ đề & Khởi tạo dự án

Hỏi người dùng chọn **1 trong 2 phương án**:

### Lựa chọn 1: AI đề xuất 5 chủ đề mới (tự tạo dự án mới)
1. Đọc danh sách dự án hiện có từ `http://localhost:5173/project` (hoặc API cục bộ) để **loại trừ chủ đề trùng lặp**.
2. Nếu kênh đã kết nối `youtube-mcp` tương ứng, gọi `youtube_analytics_report` (và `youtube_search` / `youtube_get_channel` nếu cần) để nắm các chủ đề đang hiệu quả trên kênh.
   - Nếu kênh chưa có `youtube-mcp` kết nối riêng, thông báo ngắn gọn rằng đang đề xuất dựa trên niche kênh + danh sách dự án hiện có (không dùng analytics của kênh khác).
3. Đề xuất **đúng 5 chủ đề** sát niche, hấp dẫn, không trùng dự án cũ, rồi **dừng chờ người dùng chọn 1 chủ đề**.
4. Sau khi người dùng chọn, tự tạo dự án mới trên app (`http://localhost:5173/project`) bằng `browser` subagent theo đúng luồng:
   - `Quản lý dự án` → `Tạo dự án mới`
   - **Tên dự án**: tiêu đề chủ đề đã chọn
   - **Loại dự án**: `ai_stickman`
   - **Tên kênh (Label)**: đúng kênh người dùng chọn
   - **Kịch bản mẫu**: **để rỗng**
   - Bấm **Tạo dự án**, sau đó mở trang chi tiết dự án mới.

### Lựa chọn 2: Chọn dự án có sẵn trong app (làm tiếp các bước còn thiếu)
1. Trên `http://localhost:5173/project`, lọc theo đúng **Label/Kênh**, sắp xếp **Cũ nhất → Mới nhất**.
2. Tìm **1 dự án đầu tiên (cũ nhất)** có tiến độ **chưa đạt `100%`** và mở chi tiết dự án.
3. **Nếu không có dự án nào chưa hoàn thành**, báo lại rõ cho người dùng và dừng (hoặc hỏi có muốn chuyển sang Lựa chọn 1).
4. **Kiểm tra trạng thái từng bước (1 → 7) rồi chỉ chạy tiếp các bước còn thiếu/chưa xong** (tuyệt đối không làm lại hoặc ghi đè các bước đã hoàn tất):
   - Ví dụ thực tế: nếu dự án đã có `script.txt` (B1), `audio.mp3` (B2), `subtitles.srt` (B3), `image_prompts.txt` (B4), và đã render đủ ảnh trong `scenes/` (B5) thì **bỏ qua B1–B4 & render Flow**, vào thẳng **Xóa logo AI ở Bước 5** *(nếu chưa xóa)* → **Bước 6 ghép video FFmpeg kèm ảnh thương hiệu** → **Bước 7 tạo/upload thumbnail `image-generator` & tách sạch prompt khỏi `Mô tả`** → **Cổng duyệt & đăng YouTube**.
   - Nếu Bước 5 mới có một phần ảnh (vd `76/92`) → chỉ render tiếp các ảnh còn thiếu trên Google Flow rồi mới xóa logo AI.
   - Nếu Bước 7 đã có `Tiêu đề` / `Mô tả` / `Tag` nhưng chưa có Thumbnail (hoặc `Mô tả` còn dính `--- THUMBNAIL PROMPT ---`) → giữ nguyên nội dung tốt, chỉ tách sạch prompt khỏi `Mô tả`, tạo & upload Thumbnail 16:9 rồi lưu lại.

Ghi nhận **Tên dự án**, **Project ID**, **Đường dẫn thư mục dự án** (vd: `D:\YouTube_Projects\<slug>`), và **danh sách các bước còn thiếu** (khi đi từ Lựa chọn 2). Chỉ thực thi các mục dưới đây tương ứng với bước chưa hoàn tất.

---

## 3. Lấy Prompt Mẫu của kênh

1. Đọc danh sách prompt mẫu từ `http://localhost:5173/api/prompts` (hoặc trang `Kho Prompt Mẫu`).
2. Lấy đúng template theo **Tên Prompt Mẫu** và **Category** (`CHUNG` / `GENERAL`) trong bảng cấu hình ở Mục 1.

---

## 4. Bước 1 — Kịch Bản (`script.txt`)

1. Dựa vào Prompt Mẫu và tiêu đề dự án, viết hoàn chỉnh kịch bản (`script.txt`).
2. Trên UI chi tiết dự án: bấm **`Xem / Sửa Kịch Bản`**, dán toàn bộ kịch bản, bấm **Lưu**.
3. Đảm bảo **checkbox Bước 1** đã được tick hoàn thành.

---

## 5. Bước 2 & 3 — Voiceover (`audio.mp3`) & Phụ Đề (`subtitles.srt`)

1. Bấm **`Tạo Audio từ Kịch Bản`** ở Bước 2.
2. Nếu model `VITS (109 giọng nam/nữ tiếng Anh)` chưa load xong, chờ `10–15s` và kiểm tra lại cho đến khi sẵn sàng.
3. Thiết lập đúng cấu hình kênh:
   - **Model**: `VITS (109 giọng nam/nữ tiếng Anh)`
   - **Speaker ID**: `p226` (`Doodle Sapiens`) / `p243` (`Cortex Sketch`)
   - **Khoảng nghỉ**: `0.3s`
   - **Loudness (EBU R128)**: Bật, `YouTube (-14)` (`-14.0 LUFS`)
   - **Chunking & Xuất MP3**: Bật, `~2.500 từ (~10-12 phút - Khuyên dùng)`
4. Bấm **`Bắt Đầu Tạo Audio (Process)`**, đợi hoàn tất, sau đó bấm **Lưu lại** để ghi `audio.mp3` (Bước 2) và `subtitles.srt` (Bước 3).

---

## 6. Bước 4 — Danh Sách Prompt Ảnh (`image_prompts.txt`)

1. Đọc trực tiếp file `<thư mục dự án>\subtitles.srt`.
2. Sinh prompt ảnh theo từng đợt (batch) từ đầu đến cuối file SRT theo Prompt Mẫu cho đến khi đủ **100% số cues/phân cảnh** (không bỏ sót phần cuối).
3. Mở **`Render Prompt Ảnh từ SRT`** ở Bước 4, dán vào ô **`Nội dung image_prompts.txt (Đã gom sạch)`**, bấm **`Lưu Prompts Vào Dự Án (image_prompts.txt)`**.

---

## 7. Bước 5 — Tạo Ảnh (`Google Flow`) & Xóa Logo AI (`scenes/`)

1. Trên `StepScenesCard`, chọn mặc định **`Profile 1 (:8001)`**.
2. Kiểm tra trạng thái Flow (`Online :8001`); nếu chưa chạy thì khởi động Flow.
3. Bắt đầu tạo ảnh phân cảnh còn thiếu:
   - **Gặp yêu cầu đăng nhập / CAPTCHA**: **Dừng ngay**, báo người dùng thao tác thủ công trên cửa sổ Chrome của Flow, chờ người dùng xác nhận xong mới chạy tiếp.
   - **Thiếu ảnh / lỗi sinh ảnh**: tự động **retry tối đa 2 lần**.
   - **Sau 2 lần retry vẫn thiếu ảnh**: **Dừng lại và báo người dùng** (nêu rõ số ảnh đã có / còn thiếu và các cảnh lỗi), **không tự ý bỏ qua**.
4. Khi đã đủ **100% ảnh phân cảnh**:
   - Bấm nút **`Xóa logo AI (Gemini / Flow)`** trên thẻ Bước 5 để mở `WatermarkRemoverModal`.
   - Đảm bảo chế độ đầu ra là **`overwrite-project`** (ghi đè trực tiếp các ảnh đã xóa logo vào thư mục `scenes/` — mặc định khi mở trong dự án).
   - Chạy xóa logo hàng loạt cho toàn bộ ảnh và đợi hoàn tất.

---

## 8. Bước 6 — Ghép Video Thô (`raw_slideshow.mp4`)

1. Mở **`Mở trình ghép video FFmpeg`** (`TabVideoTools` nhúng trong Bước 6).
2. Xác nhận nguồn ảnh là thư mục `scenes/` của dự án (chính là **các ảnh đã xóa logo AI ở Bước 5**).
3. Giữ nguyên **cấu hình ghép mặc định** (`16:9 Ngang (1920x1080)`, `30 FPS (Chuẩn mượt)`).
4. **Ảnh thương hiệu (Brand Watermark / Logo chân video)** — **LƯU Ý CACHE `localStorage`**:
   - `TabVideoTools` lưu cấu hình ảnh thương hiệu chung trong 1 key `localStorage` (`ai_video_studio_brand_watermark_v1`). Khi chuyển giữa `Doodle Sapiens` và `Cortex Sketch` trên cùng trình duyệt, giao diện sẽ **tự nhớ ảnh & `scale%` của kênh trước đó**.
   - **Bắt buộc kiểm tra tên file ảnh đang hiển thị và `scale%` trước khi bấm render**; nếu đang khác kênh hiện tại thì bấm **`Thay ảnh`**, upload lại đúng file ảnh và chỉnh lại đúng thông số của kênh đang làm rồi mới render:
   - **`Doodle Sapiens`**:
     - Đường dẫn: `D:\work\content-social\Doodle Sapiens\anhnen-removebg-preview.png` (`anhnen-removebg-preview.png`)
     - Vị trí: `Dưới - Phải (Chân video)` (`bottom-right`)
     - Tịnh tiến: `Trục X (Cách mép): 24px`, `Trục Y (Độ cao): 40px`
     - Kích thước: `8%`, Độ rõ nét: `100%`
   - **`Cortex Sketch`**:
     - Đường dẫn: `D:\work\content-social\CortexSketch\CortexSketch.png` (`CortexSketch.png`)
     - Vị trí: `Dưới - Phải (Chân video)` (`bottom-right`)
     - Tịnh tiến: `Trục X (Cách mép): 24px`, `Trục Y (Độ cao): 40px`
     - Kích thước: `9%`, Độ rõ nét: `100%`
   - Tick **`Chèn vào video`**. Nếu không tìm thấy file ảnh theo đường dẫn trên, **dừng lại hỏi người dùng** cung cấp lại đường dẫn/kéo ảnh vào.
5. Render video ra `raw_slideshow.mp4` và lưu vào dự án.

---

## 9. Bước 7 — Thông Tin Video & Thumbnail (`image-generator`)

1. Dựa vào Prompt Mẫu của kênh và `script.txt`, sinh:
   - **Tiêu đề** (`videoTitle`)
   - **Mô tả** (`videoDescription`) — **TUYỆT ĐỐI KHÔNG đưa Prompt Thumbnail vào phần Mô tả** (phải tách riêng để tránh lọt prompt ra mô tả public trên YouTube).
   - **Tag** (`tags`, phân cách bằng dấu phẩy)
   - **Prompt Thumbnail** (giữ riêng để tạo ảnh, không lưu vào `Mô tả`).
2. Dùng công cụ **`image-generator`** (tạo ảnh sạch **không dính logo Google Flow**) để sinh ảnh **Thumbnail 16:9** theo Prompt Thumbnail.
   - Nếu ảnh thumbnail (trong trường hợp khác) có logo AI, xử lý xóa logo trước khi upload.
3. Trên Bước 7 (`StepVideoInfoCard`):
   - Điền `Tiêu đề`, `Mô tả` (đã sạch prompt), `Tag`.
   - Upload ảnh **Thumbnail 16:9** vừa tạo.
   - Bấm **`Lưu Thông Tin`**.

---

## 10. Cổng Xác Nhận & Đăng YouTube (Hướng B — API v3, `private`)

1. **Bắt buộc dừng lại sau Bước 6 & 7**: gửi bản tóm tắt đầy đủ cho người dùng và hỏi xác nhận **có muốn upload lên YouTube không**:
   - Kênh đích
   - Đường dẫn file video (`raw_slideshow.mp4`) & dung lượng/thời lượng
   - Ảnh Thumbnail đã tạo
   - **Tiêu đề**
   - **Mô tả** (xác nhận đã tách sạch Prompt Thumbnail)
   - **Tag**
   - Chế độ hiển thị mặc định: **`private`**
2. **Chỉ khi người dùng xác nhận đồng ý upload**:
   - Ghi phần `Mô tả` (đã tách sạch Prompt Thumbnail) vào file tạm (vd: `<thư mục dự án>\youtube_description.txt`), sau đó chạy script upload:
     ```powershell
     node scripts/youtube-upload.mjs `
       --channel <doodle-sapiens|cortex-sketch> `
       --video "<thư mục dự án>\raw_slideshow.mp4" `
       --thumbnail "<đường dẫn thumbnail 16:9>" `
       --title "<Tiêu đề>" `
       --description-file "<thư mục dự án>\youtube_description.txt" `
       --tags "<tag1,tag2,...>" `
       --privacy private
     ```
   - Có thể chạy kèm `--dry-run` trước khi upload thật để kiểm tra credential và file đầu vào.
3. Báo cáo kết quả thành công gồm: **Kênh**, **Video ID / Link YouTube (`url` & `studioUrl`)**, **trạng thái `private`**, **trạng thái thumbnail**, và danh sách toàn bộ file đầu ra trong thư mục dự án.
