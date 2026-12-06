# Antigravity Workspace Instructions & Project Scope

## 1. Skill Policy (Chính Sách Kỹ Năng Cho Dự Án)
- **CÁC SKILL ĐƯỢC PHÉP SỬ DỤNG**:
  1. **Built-in Skills** của Google Antigravity (`antigravity/builtin/skills/*` như `generative_ui`, `run-workflow`, `automation`, `antigravity_guide`, v.v.).
  2. **`unified-coding-standards`** (nằm tại `.ai/skills/unified-coding-standards/SKILL.md` hoặc `.agents/skills/unified-coding-standards/SKILL.md`): Tiêu chuẩn lập trình, kiến trúc React/Backend, an toàn và bắt buộc duyệt kế hoạch trước khi code.
  3. **`token-optimization`** (nằm tại `.ai/skills/token-optimization/SKILL.md` hoặc `.agents/skills/token-optimization/SKILL.md`): Tối ưu hóa chi phí token, giới hạn phạm vi đọc code và quản lý context.

- **TUYỆT ĐỐI KHÔNG SỬ DỤNG PLUGIN `xdtwin-dev`**:
  - Không kích hoạt, không gọi, không tham chiếu bất kỳ skill, rule, hoặc workflow nào từ plugin `xdtwin-dev` (bao gồm toàn bộ: `ticket-delivery`, `init-task`, `jira-api`, `redmine-api`, `redmine-from-jira`, `create-mr`, `review-mr`, `gitlab-glab`, `cleanup`, `devstats-onboard`, `dual-agent`, `figma-api`, `file-bug`, `playwright-cli`, `slack-api`, `slack-onboard`, `test-driven-development`, `wrapup`).
  - Dự án này là công cụ độc lập (*AI Video Production Pipeline Studio*), hoàn toàn không liên quan đến quy trình Jira, Redmine, GitLab hoặc Slack của `xdtwin-dev`.

## 2. Quy Trình Lập Trình Bắt Buộc (Mandatory Workflow)
1. **Kiểm tra và trình bày kế hoạch**:
   - Khảo sát các file liên quan trước mà không sửa code.
   - Trình bày hiểu biết và giải pháp cụ thể.
   - **Bắt buộc chờ người dùng duyệt kế hoạch trước khi chỉnh sửa file.**
2. **Quy tắc an toàn**:
   - Tuyệt đối không tự ý tạo branch hoặc commit git khi người dùng chưa yêu cầu.
   - Giữ thay đổi ở phạm vi tối thiểu, tái sử dụng các components, hooks và services sẵn có.
3. **Tối ưu hóa Token**:
   - Tuân thủ chế độ BALANCED của `token-optimization`: không đọc lan man toàn bộ thư mục `node_modules`, `dist`, file rác.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
