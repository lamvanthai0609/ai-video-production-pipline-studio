# Cài đặt token-optimization trên Windows

Mặc định: **BALANCED**. Gói dùng định dạng Agent Skills (`SKILL.md`), không cần Python, Node, hook hay plugin riêng. Hướng dẫn dành cho các công cụ chạy trực tiếp trên Windows; nếu chạy trong WSL, cài vào home của môi trường Linux đó.

## 1. Giải nén bằng Windows PowerShell

Sửa đường dẫn ZIP nếu trình duyệt lưu ở nơi khác. Các lệnh này không tự được chạy khi AI đọc Skill.

```powershell
$tokenZip = Join-Path $env:USERPROFILE 'Downloads\token-optimization.zip'
$tokenStage = Join-Path ([System.IO.Path]::GetTempPath()) ('token-optimization-' + [guid]::NewGuid().ToString('N'))
if (-not (Test-Path -LiteralPath $tokenZip -PathType Leaf)) { throw 'Không tìm thấy ZIP; hãy sửa $tokenZip.' }
Expand-Archive -LiteralPath $tokenZip -DestinationPath $tokenStage
$tokenSource = Join-Path $tokenStage 'token-optimization'
if (-not (Test-Path -LiteralPath (Join-Path $tokenSource 'SKILL.md'))) { throw 'ZIP không có thư mục Skill đúng cấu trúc.' }
```

## 2. Chọn nơi cài

Chạy **một** trong hai lựa chọn sau trong cùng cửa sổ PowerShell. Lựa chọn A cài cho cả ba công cụ; có thể bỏ dòng của công cụ không dùng.

### A. Cài cá nhân

```powershell
$tokenDestinations = @(
    (Join-Path $env:USERPROFILE '.agents\skills\token-optimization')
    (Join-Path $env:USERPROFILE '.claude\skills\token-optimization')
    (Join-Path $env:USERPROFILE '.gemini\config\skills\token-optimization')
)
```

Thứ tự: Codex CLI, Claude Code, Google Antigravity. Không cần quyền quản trị.

### B. Cài theo dự án

```powershell
$tokenRepo = 'C:\duong-dan\repository-cua-ban'
if (-not (Test-Path -LiteralPath $tokenRepo -PathType Container)) { throw 'Hãy sửa $tokenRepo thành thư mục dự án có thật.' }
$tokenDestinations = @(
    (Join-Path $tokenRepo '.agents\skills\token-optimization')
    (Join-Path $tokenRepo '.claude\skills\token-optimization')
)
```

Codex và Antigravity dùng `.agents/skills/`; Claude Code dùng `.claude/skills/`. Tránh cài cùng tên ở cả phạm vi cá nhân và dự án nếu không cần, vì quy tắc ưu tiên khác nhau giữa các công cụ.

## 3. Sao chép và kiểm tra

Đoạn sau dừng nếu có bản cài tồn tại; không tự ghi đè. Khi cập nhật, tự sao lưu hoặc đổi tên bản cũ trước rồi chạy lại. Không tự chỉnh AGENTS.md, CLAUDE.md, GEMINI.md hoặc cài Skill khác.

```powershell
foreach ($tokenDestination in $tokenDestinations) {
    if (Test-Path -LiteralPath $tokenDestination) { throw "Đã tồn tại: $tokenDestination. Hãy sao lưu bản cũ trước." }
}
foreach ($tokenDestination in $tokenDestinations) {
    $tokenParent = Split-Path -Path $tokenDestination -Parent
    New-Item -ItemType Directory -Path $tokenParent -Force | Out-Null
    Copy-Item -LiteralPath $tokenSource -Destination $tokenDestination -Recurse -ErrorAction Stop
    Get-Item -LiteralPath (Join-Path $tokenDestination 'SKILL.md') | Select-Object FullName, Length
}
```

Mở phiên mới và kiểm tra Skill đã xuất hiện trong công cụ. Phiên bản cũ có thể dùng đường dẫn khác; nếu không phát hiện được, đối chiếu tài liệu chính thức của đúng phiên bản, không rải nhiều bản sao để thử.

## 4. Sử dụng

Codex CLI:

```text
$token-optimization Dùng BALANCED cùng unified-coding-standards. Khảo sát và trình kế hoạch cho lỗi sau; chờ tôi duyệt trước khi sửa code: ...
```

Claude Code:

```text
/token-optimization Dùng BALANCED cùng unified-coding-standards. Khảo sát và trình kế hoạch cho lỗi sau; chờ tôi duyệt trước khi sửa code: ...
```

Google Antigravity hoặc khi giao diện gọi Skill khác nhau:

```text
Áp dụng Skill token-optimization ở chế độ BALANCED cùng unified-coding-standards cho tác vụ này. Chỉ đọc phần liên quan, trình kế hoạch và chờ xác nhận trước khi sửa code. Không tự tạo branch, commit hay sub-agent. Tác vụ: ...
```

Có thể yêu cầu ECONOMY hoặc THOROUGH; không chỉ định thì dùng BALANCED. Đây là chế độ của Skill, không phải model hay cờ cấu hình của nhà cung cấp. Skill không tự đổi model, effort hoặc chế độ phê duyệt của công cụ.

## 5. Tích hợp unified-coding-standards

Gói không chứa bản sao Skill này để tránh lệch phiên bản. Giữ bản đang dùng trong danh mục Skill của công cụ, hoặc tại `<repo>/.ai/skills/unified-coding-standards/` với đủ `SKILL.md` và `references/agent-rules.md`, backend/frontend liên quan.

Vị trí `.ai/skills/` là nơi đọc tích hợp do Skill này chỉ dẫn, không mặc nhiên là thư mục tự phát hiện của mọi công cụ. Có thể cài unified-coding-standards vào các thư mục Skill tương ứng ở trên; giữ nguyên cấu trúc và không ghi đè bản đang dùng. Nếu thiếu, AI phải báo rõ và xin đường dẫn trước khi triển khai phụ thuộc quy tắc kiến trúc đó.

Lệnh “hãy sửa lỗi” chưa phải duyệt kế hoạch. Sau khi xem phạm vi, tệp và kiểm tra đề xuất, có thể trả lời: “Tôi duyệt kế hoạch này; hãy triển khai trong phạm vi đã nêu.” Sự đồng ý đó không cho phép tạo branch, commit hoặc sub-agent.

## Giới hạn và kiểm tra sau cài

Skill là hướng dẫn hành vi; không cưỡng chế giới hạn token, không đảm bảo phần trăm tiết kiệm và không thay thế quyền truy cập của công cụ. Số quota chỉ dùng khi có chỉ báo đáng tin cậy. Xem `VALIDATION.md` để chạy kiểm tra hành vi trên phiên bản bạn đang dùng.

## Nguồn đường dẫn và định dạng

Đối chiếu ngày 21/11/2026. Đường dẫn và khả năng phát hiện có thể thay đổi theo phiên bản.

- [Codex — Build skills](https://learn.chatgpt.com/docs/build-skills): cấu trúc Skill và thư mục `.agents/skills`.
- [Claude Code — Extend Claude with skills](https://code.claude.com/docs/en/skills): thư mục `.claude/skills` và gọi Skill bằng tên.
- [Google Antigravity — Agent skills](https://antigravity.google/docs/skills): thư mục `.agents/skills` theo workspace và `.gemini/config/skills` cá nhân.
