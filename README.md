# CodeLens

**Trực quan hóa thuật toán C++ từng bước để học cấu trúc dữ liệu và giải thuật.**

CodeLens kết hợp trình soạn thảo, dữ liệu đầu vào, bản ghi thực thi và vùng trực quan trong một giao diện. Bạn có thể quan sát biến, mảng, ngăn xếp lời gọi và kết quả chương trình để hiểu thuật toán đang làm gì ở mỗi bước.

[Website](https://devk4z.github.io/codelens/) · [Báo lỗi](https://github.com/DevK4z/codelens/issues) · [Mã nguồn](https://github.com/DevK4z/codelens)

> **Trạng thái dự án:** đang phát triển. Website GitHub Pages và mã nguồn trên `main` có thể khác phiên bản. Xem [giới hạn hiện tại](#giới-hạn-hiện-tại).

## Nội dung

- [Tính năng](#tính-năng)
- [Cách hoạt động](#cách-hoạt-động)
- [Chạy trên máy cá nhân](#chạy-trên-máy-cá-nhân)
- [App máy tính](#app-máy-tính)
- [Sử dụng CodeLens](#sử-dụng-codelens)
- [STDIN và STDOUT](#stdin-và-stdout)
- [AI hỗ trợ học thuật toán](#ai-hỗ-trợ-học-thuật-toán)
- [API và cấu hình](#api-và-cấu-hình)
- [Triển khai](#triển-khai)
- [Kiểm thử](#kiểm-thử)
- [Giới hạn hiện tại](#giới-hạn-hiện-tại)
- [Đóng góp](#đóng-góp)
- [Giấy phép](#giấy-phép)

## Tính năng

| Thành phần | Chức năng trong mã nguồn |
| --- | --- |
| Trình soạn thảo Monaco | Viết C++, tô màu cú pháp và đánh dấu dòng đang xem; đóng gói cùng trang, không tải từ CDN |
| STDIN | Nhập dữ liệu đầu vào trước khi chạy |
| Execution trace | Ghi trạng thái thực thi từ chương trình được chèn mã theo dõi |
| Kiểm tra bằng test | Sinh test, chấm code, rồi trực quan nếu đúng hoặc hướng dẫn sửa ngay trên code của bạn nếu sai |
| Trace player | Phát/tạm dừng, tiến/lùi, kéo timeline; tốc độ 0.25×–4× |
| Mảng và biến | Quan sát giá trị, chỉ số và các thao tác được trace ghi nhận |
| Call stack | Theo dõi lời gọi và trả về của hàm, hỗ trợ học đệ quy |
| Giải thích từng bước | Diễn giải sự kiện bằng các quy tắc trong ứng dụng |
| Console / stdout | Xem đầu ra chương trình và thông báo lỗi |
| Bài mẫu | Tổng mảng, tìm kiếm nhị phân, sắp xếp nổi bọt, giai thừa |
| Ngân hàng bài tập | 104 bài xếp theo chương; tìm theo tên hoặc mã (gõ không dấu cũng được), lọc và đánh dấu bài đã xong |
| App máy tính | Bản cài cho macOS và Windows, cùng giao diện với trang web, thêm menu và phím tắt |
| AI giải thích | Tùy chọn: Gemini diễn giải bước hiện tại bằng API key của người dùng |

## Cách hoạt động

1. Frontend gửi mã C++ và stdin đến `POST /api/v1/runs`.
2. Backend tách token, phân tích cú pháp và chèn mã theo dõi vào chương trình.
3. Runner biên dịch bằng `g++`, chạy chương trình và thu thập stdout cùng trace.
4. Backend trả kết quả JSON; frontend phát lại trace để trực quan hóa từng bước.

**Trace được thu thập từ quá trình chạy, không do AI tạo.** Nút lùi đọc lại trạng thái đã ghi, không chạy ngược chương trình. Luồng API hiện trả kết quả sau khi hoàn tất yêu cầu; không phải truyền stdout trực tiếp bằng WebSocket/SSE.

### Công nghệ và cấu trúc

Frontend sử dụng React, TypeScript, Vite, Tailwind CSS và Monaco Editor. Backend sử dụng Node.js, Express, TypeScript; việc biên dịch dùng GCC C++17. DockerRunner là hướng chạy cách ly cho production.

| Đường dẫn | Vai trò |
| --- | --- |
| [`frontend/src/components/`](frontend/src/components/) | Editor, console, bảng biến, call stack, trực quan và giải thích |
| [`frontend/src/engine/`](frontend/src/engine/) | API client, kiểu dữ liệu, giải thích và file tích hợp AI |
| [`frontend/src/data/`](frontend/src/data/) | Bài mẫu, trace mẫu, bài tập và tên chương |
| [`frontend/src/styles/globals.css`](frontend/src/styles/globals.css) | Bảng màu và bố cục chung cho nền sáng, nền tối |
| [`frontend/src-tauri/`](frontend/src-tauri/) | Vỏ app máy tính (Tauri 2, Rust): cửa sổ, menu, chính sách bảo mật |
| [`backend/src/engine/`](backend/src/engine/) | Lexer, parser và instrumentation |
| [`backend/src/routes/runs.ts`](backend/src/routes/runs.ts) | Resource `/api/v1/runs`: kiểm tra request, chạy C++, lưu run |
| [`backend/src/app.ts`](backend/src/app.ts) | Khai báo route, CORS, rate limit và lỗi RFC 9457 |
| [`backend/src/runner/`](backend/src/runner/) | LocalRunner và DockerRunner |
| [`runner/`](runner/) | Image/script sandbox được workflow CI build |
| [`scripts/`](scripts/) | Công cụ kiểm tra cấu hình backend |
| [`.github/workflows/`](.github/workflows/) | CI, triển khai GitHub Pages và dựng app máy tính |

## Chạy trên máy cá nhân

### Yêu cầu

- Git, Node.js 22.12+ và npm.
- `g++` hỗ trợ C++17, có trong `PATH` nếu sử dụng LocalRunner.
- Docker nếu sử dụng DockerRunner. Cần build image `codelens-sandbox` trước khi chạy.

> `npm test` và chế độ local cần GCC thật (có `bits/stdc++.h`). Trên macOS, `g++` mặc định là Apple Clang nên các test dùng header này sẽ lỗi.

```bash
git clone https://github.com/DevK4z/codelens.git
cd codelens
```

**Terminal 1 — backend:**

```bash
cd backend
npm ci
npm run dev
```

Backend mặc định lắng nghe tại `http://127.0.0.1:3001`. Chế độ local chỉ dành cho code bạn tin cậy trên máy phát triển.

**Terminal 2 — frontend, bắt đầu từ thư mục gốc repository:**

```bash
cd frontend
npm ci
npm run dev
```

Mở `http://localhost:5173`. Khi chạy local và không đặt biến API, frontend mặc định dùng `http://localhost:3001/api`.

Để chỉ định backend khác, tạo `frontend/.env.local`:

```dotenv
VITE_API_BASE_URL=http://localhost:3001/api
```

Khởi động lại Vite sau khi đổi biến môi trường. Không đặt API key hoặc secret trong biến `VITE_*`.

## App máy tính

App dùng chính giao diện của trang web, đóng gói bằng [Tauri 2](https://tauri.app). Phần chạy C++ vẫn ở máy chủ CodeLens nên **app cần mạng**; máy bạn không cần cài GCC hay Docker.

### Cài đặt

Tải bộ cài ở trang [Releases](https://github.com/DevK4z/codelens/releases): `.dmg` cho macOS 12 trở lên (cả Apple silicon và Intel), `.exe` cho Windows 10 trở lên.

Bộ cài chưa ký bằng chứng chỉ trả phí của Apple và Microsoft nên lần mở đầu tiên máy sẽ cảnh báo:

- **macOS**: mở app một lần cho hiện cảnh báo, rồi vào **Cài đặt hệ thống > Quyền riêng tư & Bảo mật** và bấm **Vẫn mở**.
- **Windows**: ở màn hình SmartScreen, bấm **Thông tin thêm** rồi **Vẫn chạy**.

App chưa tự cập nhật; khi có bản mới, tải bộ cài và cài đè. Code, tiến độ và lịch sử thi của app lưu riêng, không dùng chung với trình duyệt.

| Phím | Lệnh |
| --- | --- |
| ⌘ Enter, Ctrl + Enter | Chạy chương trình |
| ⌘ B, Ctrl + B | Ngân hàng bài tập |
| ⌘ L, Ctrl + L | Lộ trình học |
| ⌘ J, Ctrl + J | Trợ lý DSA |
| ⌘ + / − / 0, Ctrl + / − / 0 | Phóng to, thu nhỏ, cỡ gốc |

Trong lúc làm bài thi, menu **Học** không có tác dụng để tránh lỡ tay rời phòng thi.

### Tự dựng app

Cần [Rust](https://rustup.rs) và [các gói Tauri yêu cầu](https://tauri.app/start/prerequisites/) (macOS chỉ cần Command Line Tools). Từ thư mục `frontend`:

```bash
npm ci
npm run app:build
```

Bộ cài nằm trong `frontend/src-tauri/target/release/bundle/`. Địa chỉ máy chủ lấy từ [`frontend/.env.desktop`](frontend/.env.desktop); nếu đổi, sửa cả `connect-src` trong [`tauri.conf.json`](frontend/src-tauri/tauri.conf.json). Khi phát triển, chạy backend rồi dùng `npm run app:dev`.

Workflow **Desktop app** dựng cả hai hệ điều hành: chạy tay để lấy bộ cài thử ở mục Artifacts, hoặc phát hành như sau:

1. Tăng `version` trong `frontend/package.json` và đưa vào `main`.
2. Đẩy tag cùng số, ví dụ `app-v1.0.0`. Workflow tạo bản phát hành kèm bộ cài và mã kiểm SHA-256.

## Sử dụng CodeLens

1. Chọn **Bài mẫu**, mở **Ngân hàng bài tập** hoặc nhập mã C++ của bạn.
2. Nhập dữ liệu vào ô **Dữ liệu nhập (stdin)**.
3. Nhấn **Chạy** để yêu cầu backend biên dịch và thực thi.
4. Dùng **Bước tiếp**, **Bước trước**, **Phát** và timeline để quan sát trace.
5. Mở **Biến**, **Lời gọi hàm** hoặc **Đầu ra** ở thanh dưới cùng để xem chi tiết; phần giải thích của bước nằm ngay dưới vùng trực quan.

Chọn bài mẫu có thể phát bản ghi có sẵn. Đây không phải bằng chứng backend đang kết nối. Sau khi sửa code hoặc stdin, cần chạy lại để có kết quả tương ứng.

| Bài mẫu | STDIN, ký hiệu `\n` là xuống dòng | Điều cần quan sát |
| --- | --- | --- |
| Tổng mảng | `5\n1 2 3 4 5` | Giá trị `sum` thay đổi theo từng phần tử |
| Tìm kiếm nhị phân | `7\n1 3 5 7 9 11 13\n7` | Vùng tìm kiếm và các chỉ số `left`, `right`, `mid` |
| Sắp xếp nổi bọt | `5\n5 3 1 4 2` | So sánh và hoán đổi hai phần tử |
| Giai thừa | `5` | Các tầng gọi hàm và giá trị trả về |

Các bài mảng dùng `arr[10]`: nhập `0 <= n <= 10`. Bài giai thừa dùng `int`: nhập `0 <= n <= 12`.

### Kiểm tra bằng test

Nút **Kiểm tra** cạnh nút Chạy chấm code như một trang lập trình thi đấu, ngay trong chế độ Trực quan hóa:

1. Sinh tối đa 20 test ngẫu nhiên (test nhỏ trước), tính đáp án bằng code đúng, rồi chạy code của bạn trên các test đó.
2. **Đúng hết:** trực quan hóa code của bạn với input đang nhập, hoặc input ví dụ của bài nếu ô STDIN trống.
3. **Có test sai:** trực quan hóa code của bạn trên test sai nhỏ nhất, cho biết output khác ở đâu và các test sai có điểm chung gì. Sau đó ứng dụng thử các sửa đổi nhỏ (một hoặc hai chỗ) trên chính code đó. Gợi ý mở dần: loại lỗi → dòng cần xem kèm câu hỏi → thay đổi cụ thể. **Sửa vào code và kiểm tra lại** áp dụng thay đổi; **Hoàn tác sửa** trả lại code cũ.

Một cách sửa chỉ được đưa ra sau khi code đã sửa qua hết test ban đầu và một bộ test mới (nếu bài có sinh test). Đây vẫn là kết quả chạy test, không phải chứng minh code đúng.

**Bài trong ngân hàng** dùng code mẫu để tính đáp án, và chỉ yêu cầu in kết quả cuối cùng, một lần. Nếu kết quả đã đúng nhưng code còn in thêm các bước trung gian, ứng dụng nói rõ và chỉ ra lệnh in cần bỏ hoặc dời ra sau vòng lặp. Bài không đọc input chỉ có một test; hai mục `L3.1-09` và `L4-05` không chấm được và ứng dụng nói rõ lý do. **Code tự do** cần bạn cung cấp nguồn đáp án: một code chắc chắn đúng (có thể chậm) cùng mẫu input, hoặc một input kèm đáp án. Mẫu input, ví dụ:

```text
{n:1..8}
{-20..20 * n}
```

là số `n` từ 1 đến 8, dòng sau có `n` số từ -20 đến 20. Thêm `tăng` để dãy tăng dần, `khác nhau` để không trùng; `{abc * n}` là xâu `n` ký tự.

Giới hạn: nếu code thiếu cả một bước xử lý hoặc dùng sai thuật toán, ứng dụng nói rõ là chưa tìm được cách sửa và chỉ đưa gợi ý chung. Bài mã đi tuần và mê cung (`L2-11`, `L2-13`) có nhiều đáp án nên chỉ chấm, không tự tìm cách sửa. Mỗi lần kiểm tra gửi khoảng 3–12 yêu cầu tới backend; khi chạm giới hạn mỗi phút, ứng dụng tự chờ rồi chạy tiếp.

## STDIN và STDOUT

**STDIN** là dữ liệu chương trình đọc, chẳng hạn qua `cin`. **STDOUT** là đầu ra chương trình in, chẳng hạn qua `cout`; nó khác với bảng biến và thông báo lỗi.

Ví dụ minh họa:

```cpp
#include <iostream>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
    cout << a + b << endl;
    return 0;
}
```

STDIN:

```text
3 5
```

STDOUT mong đợi:

```text
8
```

### Hiển thị trong ứng dụng

- API trả đầu ra tổng trong trường `stdout`.
- Trong khi xem trace, `App.tsx` lấy stdout của bước hiện tại; nếu không có snapshot, ứng dụng ghép những sự kiện stdout đến bước đó.
- `ConsolePanel` giữ khoảng trắng và xuống dòng để hiển thị kết quả.
- Khi có lỗi biên dịch hoặc runtime, Console hiển thị thông báo lỗi cùng với stdout đã có.
- Không có lệnh in thì Console có thể hiển thị “Không có dữ liệu đầu ra”; điều này không tự động có nghĩa chương trình bị lỗi.

Theo dõi đầy đủ mọi cách xuất dữ liệu trong C++ nằm ngoài phạm vi đã xác nhận. Hãy đối chiếu stdout thực tế khi dùng cú pháp ngoài các bài mẫu.

## AI hỗ trợ học thuật toán

Trong phần giải thích từng bước, mục **Giải thích dễ hơn bằng AI** nhờ Gemini diễn giải lại bước hiện tại. Tính năng này là tùy chọn:

- Người dùng nhập Gemini API key của mình. Key chỉ giữ trong bộ nhớ của mục này, không lưu trên máy.
- Chỉ khi nhấn **Hỏi AI về bước này**, đoạn code quanh dòng hiện tại và tóm tắt bước mới được gửi đến Google Gemini. Có thể phát sinh phí theo tài khoản Google.
- Phần giải thích theo quy tắc hoạt động độc lập, không cần AI.

AI chỉ hỗ trợ giải thích. Đầu ra và trạng thái thực thi lấy từ runner; không dùng câu trả lời AI thay thế trace hoặc làm bằng chứng chương trình đúng.

## CurriPath

CurriPath (lập lộ trình CTĐT) đã được tách sang repo riêng: [DevK4z/curripath-app](https://github.com/DevK4z/curripath-app).

## API và cấu hình

### Các endpoint

API theo kiểu REST, có phiên bản `/api/v1`. Body request và response là JSON.

| Endpoint | Kết quả |
| --- | --- |
| `GET /api/v1/health` | `200 {"status":"ok","runner":"docker"}`; `503` nếu Docker/image chưa sẵn sàng hoặc LocalRunner bị truy cập qua proxy |
| `POST /api/v1/runs` | Tạo một lần chạy: `201 Created`, header `Location: /api/v1/runs/{id}`, body là run |
| `GET /api/v1/runs/{id}` | Đọc lại run vừa tạo: `200`; `404` nếu không có hoặc đã quá 15 phút (lưu trong bộ nhớ, không lưu source code) |
| `POST /api/v1/judge` | Chấm một bài nộp với nhiều test (tối đa 30) trong **một** request: `200`, verdict từng test. Dùng cho phòng thi |

Ví dụ tạo run:

```http
POST /api/v1/runs
Content-Type: application/json

{ "language": "cpp", "mode": "run", "standard": "gnu++17", "stdin": "5",
  "code": "#include <iostream>\nint main(){int n;std::cin>>n;std::cout<<n*n;}" }
```

```http
HTTP/1.1 201 Created
Location: /api/v1/runs/1f0c…

{ "id": "1f0c…", "status": "succeeded", "language": "cpp", "mode": "run", "standard": "gnu++17",
  "createdAt": "2026-11-01T05:00:00.000Z", "durationMs": 41, "stdout": "25", "stderr": "",
  "error": null, "stepCount": 0, "trace": [], "warnings": { "visualization": "…" } }
```

`mode` mặc định `visualize`, `standard` mặc định `gnu++17`. `status` là kết quả của lần chạy: `succeeded`, `compile_error`, `runtime_error`, `time_limit_exceeded` hoặc `step_limit_exceeded`. Lỗi biên dịch hay chương trình crash **vẫn là `201`**, vì run đã được tạo và chạy; thông báo nằm ở `error`, trace một phần (nếu có) vẫn được trả về.

Chấm bài (phòng thi dùng endpoint này thay vì gửi một run cho mỗi test):

```http
POST /api/v1/judge
Content-Type: application/json

{ "language": "cpp", "standard": "gnu++17", "code": "…",
  "tests": [ { "stdin": "21", "expected": "42" }, { "stdin": "5", "expected": "11" } ] }
```

```http
HTTP/1.1 200 OK

{ "status": "completed", "error": null, "durationMs": 812,
  "tests": [ { "verdict": "accepted", "durationMs": 9, "stdout": "42", "stderr": "" },
             { "verdict": "wrong_answer", "durationMs": 8, "stdout": "10", "stderr": "" } ] }
```

Code được biên dịch một lần (SandboxRunner dùng lại bản build cho các test sau) và mọi test chạy tuần tự trong cùng một suất của hàng đợi, nên cả bài chỉ tính **một** lượt vào `RATE_LIMIT_PER_MIN`. `verdict` là `accepted`, `wrong_answer`, `runtime_error`, `time_limit_exceeded` (giới hạn mỗi test `JUDGE_TIMEOUT_MS`, mặc định 5000) hoặc `finished` khi test không có `expected`. So sánh output bỏ qua khoảng trắng cuối dòng và dòng trống cuối. Lỗi biên dịch trả `status: "compile_error"`, `error` là thông báo của compiler và `tests` rỗng. Frontend tự chờ theo `Retry-After` và thử lại khi gặp `429`/`503 runner_busy`, đánh thức backend đang ngủ qua `/api/v1/health`, và quay về cách chấm từng run nếu backend chưa có endpoint này (`404`).

Mã HTTP lỗi chỉ dùng khi request không được thực hiện, kèm body `application/problem+json` theo [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), có `code` ổn định để client xử lý:

| HTTP | `code` | Khi nào |
| --- | --- | --- |
| 400 | `malformed_json` | Body không phải JSON hợp lệ |
| 404 | `run_not_found`, `not_found` | Run không tồn tại/hết hạn; đường dẫn API không có |
| 405 | `method_not_allowed` | Sai method; header `Allow` cho biết method đúng |
| 413 | `body_too_large` | Body vượt 1MB |
| 415 | `unsupported_media_type` | Không gửi `Content-Type: application/json` |
| 422 | `invalid_run`, `invalid_judge`, `mode_unavailable` | Trường sai/vượt giới hạn; `mode: "run"` khi backend không dùng Docker |
| 429 | `rate_limited` | Vượt rate limit; header `Retry-After` |
| 503 | `runner_busy`, `runner_unavailable`, `local_runner_not_public` | Hàng đợi đầy (`Retry-After`), Docker chưa sẵn sàng, LocalRunner bị gọi qua proxy |

```json
{ "type": "about:blank", "title": "Unprocessable Content", "status": 422,
  "code": "invalid_run", "detail": "standard phải là \"gnu++17\" hoặc \"gnu++20\"." }
```

`GET /api/health` và `POST /api/execute` là alias **deprecated** giữ dạng phản hồi cũ (`success`, `compilationError`…) để bản frontend build trước v1 vẫn chạy khi backend được cập nhật trước. Response có header `Deprecation: true` và `Link` trỏ tới endpoint v1; client mới không nên dùng.

Health thành công chưa chứng minh biên dịch và thu trace đã hoạt động.

### Biến môi trường

| Biến | Nơi sử dụng | Ý nghĩa |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Frontend, lúc build | URL API gồm đuôi `/api` |
| `VITE_API_URL` | Frontend | Tên cũ, được giữ để tương thích |
| `HOST` | Backend | Địa chỉ bind; mặc định `127.0.0.1` |
| `PORT` | Backend | Cổng HTTP; mặc định `3001` |
| `CORS_ORIGINS` | Backend | Các origin cho phép, cách nhau bằng dấu phẩy |
| `NODE_ENV` | Backend | `production` chọn DockerRunner nếu không đặt `RUNNER` |
| `RUNNER` | Backend | `docker`: container mới cho mỗi run (VPS); `sandbox`: jail trong container của service (Render, xem [DEPLOYMENT.md](DEPLOYMENT.md)); để trống ngoài production: LocalRunner chỉ phục vụ localhost |
| `RUN_TIMEOUT_MS` | Backend (`sandbox`) | Giới hạn chạy mỗi chương trình; mặc định `5000`, tối đa `20000` (gói free của Render cần `20000`) |
| `SANDBOX_MEMORY_MB` | Backend (`sandbox`) | Giới hạn bộ nhớ ảo mỗi tiến trình trong jail; mặc định `512` |
| `SANDBOX_VM_MEMORY_MB` | Backend (`sandbox`) | Giới hạn bộ nhớ ảo cho bài Java và JavaScript (JVM/V8 giữ trước nhiều bộ nhớ ảo, heap vẫn bị giới hạn 192 MB bằng cờ); mặc định `2048` |
| `RATE_LIMIT_PER_MIN` | Backend | Số lần tạo run mỗi phút cho mỗi khách; mặc định `20` |
| `MAX_CONCURRENT_RUNS` | Backend | Số run chạy cùng lúc; mặc định `2` |
| `MAX_QUEUED_RUNS` | Backend | Số run chờ tối đa, quá thì `503`; mặc định `8` |

Backend hiện đọc `process.env`; không tự động nạp `.env`. Hãy đặt biến trong shell hoặc cấu hình của hosting (trên Render: `render.yaml`). URL backend của frontend lấy từ repository variable `VITE_API_BASE_URL` lúc build.

## Triển khai

### Frontend trên GitHub Pages

GitHub Pages phục vụ frontend tĩnh, không chạy Express hoặc biên dịch C++.

1. Chuẩn bị backend có HTTPS và hỗ trợ cơ chế runner của dự án.
2. Đặt `CORS_ORIGINS=https://devk4z.github.io` trên backend. Origin không gồm `/codelens/`.
3. Trong GitHub → **Settings → Secrets and variables → Actions → Variables**, đặt `VITE_API_BASE_URL` thành URL backend thật, gồm `/api`.
4. Chạy workflow **Deploy to GitHub Pages** sau khi build và kiểm thử thành công.
5. Kiểm tra kết nối và chạy một chương trình mẫu trên website vừa triển khai.

Ví dụ định dạng URL: `https://backend.example/api`. Đây chỉ là ví dụ, không phải máy chủ có sẵn. Thay biến Vite phải build lại; chỉ reload trang không thay đổi cấu hình đã đóng gói.

### Backend và Docker

Build TypeScript trong `backend` bằng `npm ci` và `npm run build`; chạy bản build bằng `npm start` với các biến môi trường phù hợp. Nếu triển khai trong container cần nhận kết nối ngoài, đặt `HOST=0.0.0.0`; nếu reverse proxy chạy cùng máy, có thể giữ `127.0.0.1`.

Production cần Docker daemon và image `codelens-sandbox`. Workflow hiện build image bằng:

```bash
docker build -t codelens-sandbox ./runner
```

DockerRunner gửi một payload JSON (mã, stdin, ngôn ngữ, chuẩn) cho `runner/run.sh`. Sau khi sửa `runner/`, cần build lại image.

Không chuyển API công khai sang LocalRunner để vượt lỗi Docker. Cần kiểm chứng cách ly, giới hạn tài nguyên và dọn container trước khi nhận code không tin cậy.

### Xử lý lỗi thường gặp

| Triệu chứng | Điều cần kiểm tra |
| --- | --- |
| Chưa cấu hình backend | Giá trị `VITE_API_BASE_URL` và bản build đã triển khai |
| HTTP 405 hoặc phản hồi HTML | Request có đang gửi đến trang tĩnh thay vì API không? |
| HTTP 404 | URL có đúng tiền tố `/api` và route không? |
| Không fetch được | Backend có chạy không, HTTPS, URL và CORS; không mặc định mọi lỗi là CORS |
| HTTP 503 từ health | Docker daemon và image `codelens-sandbox` trên máy backend |
| Health thành công nhưng không chạy được code | Image `codelens-sandbox` đã build lại chưa, compiler và phản hồi `POST /api/v1/runs` |
| AI không hoạt động | Gemini API key, tên model và hạn mức của tài khoản Google |

## Kiểm thử

Từ thư mục `backend`:

```bash
npm ci
npm run build
npm test
npm run test:regression
```

`npm test` đã bao gồm bộ regression; lệnh cuối dùng khi chỉ muốn chạy lại riêng bộ này. Tái tạo trace mẫu bằng `npm run traces` khi thay đổi code/input hoặc instrumentation; không sửa tay `demoTraces.ts` để che lỗi.

Từ thư mục `frontend`:

```bash
npm ci
npm test
npm run build
```

Vỏ app máy tính có test riêng: `cargo test` trong `frontend/src-tauri`, chạy sau `npm run build:desktop`.

Phần kiểm tra bằng test cần GCC có `bits/stdc++.h`. Trên macOS, chỉ tới GCC bằng biến `CXX`, ví dụ `CXX=g++-16 npm test`; nếu không, các test cần trình biên dịch sẽ được bỏ qua.

Từ thư mục gốc:

```bash
node --test scripts/check-backend.test.mjs
```

Có thể dùng `scripts/check-backend.mjs` với biến `VITE_API_BASE_URL` để kiểm tra health và CORS. Workflow Pages gọi script này trước khi build và dừng deploy nếu thiếu URL, health chưa sẵn sàng hoặc CORS/preflight không hợp lệ.

Các lệnh trên là hướng dẫn kiểm tra, không phải tuyên bố phiên bản hiện tại đã vượt qua tất cả kiểm thử.

## Làm bài thi (lý thuyết + bài lập trình)

- Nút **Làm bài thi** trên thanh tiêu đề mở phòng thi. Ngân hàng đề có 159 bài lập trình (`backend/src/exam/problemBank.ts`), không trùng ngân hàng 104 bài tập: ít nhất 10 bài cho mỗi chương L1–L9 theo bài giảng (L2 Đệ quy & quay lui có 27, L3.1 Quy hoạch động có 22, L4 Danh sách liên kết có 19) và 7 bài cho mỗi chương mở rộng MR1 Xâu ký tự, MR2 Heap & hàng đợi ưu tiên, MR3 Đồ thị. Mỗi bài có độ khó Dễ / Trung bình / Khó.
- **Tạo đề theo chương**: chọn các chương muốn kiểm tra, độ khó (một hoặc nhiều mức), số bài và thời gian (gợi ý 20 phút/bài). Bài được rải đều qua các chương đã chọn, thang 10 chia đều cho các bài. Có sẵn Đề A (60 phút) và Đề B (75 phút), mỗi đề 3 bài.
- **Phần lý thuyết** (trắc nghiệm 4 lựa chọn): ngân hàng 168 câu (`backend/src/exam/theoryBank.ts`) phủ cả 13 chương, mỗi chương 10–25 câu, đủ ba mức độ khó. L8/L9 soạn theo slide Python (Bài 24–29); các chương khác dùng code C++ và bám ngân hàng bài tập của chương. Các câu có tính toán (trộn, phân hoạch, tìm kiếm, băm, quay lui, QHĐ, heap, đồ thị…) đã được kiểm tra bằng cách chạy code. Khi tạo đề, chọn **Số câu lý thuyết** cạnh **Số bài lập trình**, có thể đặt một trong hai bằng 0. Đề có cả hai phần thì lý thuyết 4 điểm, lập trình 6 điểm; chỉ một phần thì phần đó 10 điểm. Câu sai không bị trừ điểm. Thứ tự lựa chọn được xáo cố định theo từng phiên thi; trong dữ liệu, đáp án đúng được rải đều ở cả bốn vị trí và không dài hẳn các lựa chọn khác (`exam-bank.test.ts` kiểm tra). Màn kết quả và lịch sử hiện lựa chọn theo đúng thứ tự A–D như lúc làm bài, kèm đáp án đúng và lời giải thích.
- Hai chế độ: **thi có giám sát** và **luyện tập** (không giám sát). Hết giờ thì tự nộp. Cả hai đều cần backend.
- **Máy chủ giữ quyền quyết định** (`backend/src/exam/service.ts`, API `/api/v1/exams`): bốc đề ngẫu nhiên, giữ đồng hồ, đếm vi phạm, chấm và ký kết quả. Trang chỉ nhận đề bài và test ví dụ; đáp án, giải thích, test ẩn và lời giải chỉ rời máy chủ sau khi nộp. Trang chỉ có danh mục mã, chương, độ khó và tên bài (`frontend/src/data/examCatalog.ts`). Sửa ngân hàng đề thì chạy `npm run catalog` trong `backend`; `examCatalog.test.tsx` báo lỗi nếu quên, hoặc nếu có nội dung đề lọt vào mã nguồn của trang.
- Trạng thái phiên thi được mã hóa (AES-256-GCM, khóa sinh từ `EXAM_SECRET`) và giao trình duyệt giữ hộ, nên bài thi sống qua lần máy chủ khởi động lại mà không cần cơ sở dữ liệu. Phiên bị sửa thì máy chủ từ chối; dùng lại phiên cũ không xóa được vi phạm.
- Thi có giám sát: bắt buộc toàn màn hình, một màn hình, một tab. Bị tính vi phạm: thoát toàn màn hình hoặc chuyển tab/ứng dụng (cộng thêm mỗi 15 giây chưa quay lại, đề bị che trong lúc đó), tải lại trang, mở DevTools hoặc thanh bên, cắm thêm màn hình hoặc rê chuột ra ngoài màn hình thi quá 3 giây, mở bài thi ở tab thứ hai (tab đó bị khóa), chụp hoặc in màn hình. Dán, sao chép, cắt, kéo thả, chuột phải và phím tắt DevTools bị chặn; chèn một khối code lớn bất thường (≥ 60 ký tự không có sẵn trong bài) bị tính vi phạm và tự hoàn tác. Khi tạo đề có thể chọn tự nộp sau 1, 2, 3 hoặc 5 lần vi phạm.
- Máy chủ tự phát hiện thêm: mất tín hiệu quá 45 giây (một vi phạm; tổng cộng quá 3 phút thì kết quả ghi là chưa xác minh), code dài ra nhanh hơn tốc độ gõ tay (`backend/src/exam/pace.ts`), nộp sau hạn quá 60 giây, code gửi chấm khác code đã nộp. Chỉnh giờ máy không có tác dụng.
- **Mã xác nhận kết quả**: nộp bài thi có giám sát xong, máy chủ ký (HMAC-SHA256) tên thí sinh, đề, điểm, thời gian, số vi phạm và trạng thái SEB thành một mã. Giảng viên dán mã vào ô **Dành cho giảng viên** ở phòng chờ để kiểm tra; đừng chấm theo ảnh chụp màn hình. Mã phiên 6 ký tự khớp với watermark trên màn hình thi.
- Đánh dấu bài cần xem lại; trang kết quả có điểm theo chương và gợi ý chương nên ôn; lịch sử 30 lần làm gần nhất kèm tỉ lệ điểm từng chương.
- **Xem lại bài làm**: sau khi nộp và trong lịch sử (nút **Xem lại**), mỗi bài hiện code đã nộp, kết quả từng test và **lời giải tối ưu** kèm ý tưởng, độ phức tạp thời gian/bộ nhớ. Lịch sử lưu code đã nộp (tối đa 20.000 ký tự mỗi bài; nếu bộ nhớ trình duyệt đầy thì bỏ code của các lần làm cũ nhất, vẫn giữ điểm).
- Lời giải tối ưu có hai bản cho mỗi bài: `backend/src/exam/solutions/<id>.cpp` và `<id>.py` (ghi chú ý tưởng/độ phức tạp chung ở `solutionNotes.ts`). Màn xem lại có nút chuyển C++ / Python; bài làm bằng Python thì mở sẵn bản Python. `exam-bank.test.ts` biên dịch từng file C++ bằng g++ với `-Wall -Wextra -Werror`, chạy từng file Python bằng `python3`, và kiểm tra cả hai với mọi test của bài.
- Bài lập trình chấm theo test ví dụ + test ẩn trên máy chủ; điểm mỗi bài tính theo tỉ lệ test đúng. Mất kết nối khi nộp thì bài làm được giữ nguyên và tự nộp lại; chấm lỗi thì có nút **Chấm lại**.
- Bài làm lưu trong `localStorage` nên tải lại trang không mất bài và đồng hồ vẫn chạy tiếp. Làm lại một đề đã xem đáp án thì chỉ còn ở chế độ luyện tập (trừ Đề A và Đề B). Lần làm từ trước khi có chấm ở máy chủ chỉ còn điểm, code và kết quả từng test.
- **Kỳ thi chính thức**: đặt `EXAM_REVIEW=off` trong lúc thi. Máy chủ chỉ trả điểm và khóa chế độ luyện tập, để không ai mở máy thứ hai nộp thử rồi lấy đáp án.
- **Thi trong Safe Exam Browser (SEB)**: cài [Safe Exam Browser](https://safeexambrowser.org) rồi bấm đúp tệp [`seb/codelens.seb`](seb/codelens.seb). SEB khóa máy ở chế độ kiosk và mở thẳng phòng thi (`https://devk4z.github.io/codelens/#thi`). Bộ lọc URL chỉ cho mở CodeLens, máy chủ chấm bài (`codelens-api-tpkh.onrender.com`) và CDN tải trình soạn thảo Monaco (`cdn.jsdelivr.net/npm/monaco-editor`), nên Trợ lý AI và các trang khác bị chặn. Trong SEB, phòng thi coi như đã toàn màn hình (SEB không có Fullscreen API) và vẫn giữ các quy tắc giám sát khác. Sau khi nộp bài, nút **Thoát Safe Exam Browser** mở `seb-quit.html` (khóa `quitURL`) để đóng SEB. Mặc định không có mật khẩu thoát; muốn đặt thì mở tệp bằng SEB Config Tool. Đổi địa chỉ triển khai hoặc backend thì sửa cả `startURL`/`quitURL`/`URLFilterRules` trong tệp `.seb` lẫn `SEB_QUIT_URL` trong `frontend/src/engine/seb.ts`. Muốn **bắt buộc** dùng SEB thì đặt `SEB_KEYS` và `SEB_REQUIRED=true` ở backend, xem [DEPLOYMENT.md](DEPLOYMENT.md#bảo-mật-phòng-thi).
- Giới hạn: mã nguồn này công khai nên ngân hàng đề và lời giải vẫn đọc được trên GitHub; muốn giữ bí mật đề thì phải để repo riêng tư và thay câu hỏi. Trình duyệt không thấy được điện thoại hay người ngồi cạnh, và người sửa được trang có thể ngừng báo vi phạm. Thi quan trọng nên dùng SEB và có người coi thi.

## Giới hạn hiện tại

- Parser/instrumentation của chế độ trực quan hóa hỗ trợ một tập con C++, không phải toàn bộ ngôn ngữ và STL. Xem [phạm vi trực quan hóa](docs/visualization-support.md).
- LocalRunner chỉ dành cho code tin cậy trên máy phát triển. Các giới hạn thời gian, output và số bước không phải bảo đảm cách ly.
- Phòng thi do máy chủ quyết định, nhưng việc phát hiện rời màn hình vẫn dựa vào báo cáo của trình duyệt; không thay thế người coi thi hoặc Safe Exam Browser.

### Lộ trình

- [ ] Mở rộng tập cú pháp C++ và STL có thể trực quan hóa.
- [ ] Mở rộng trực quan hóa cây, đồ thị và bảng quy hoạch động.
- [ ] Bổ sung kiểm thử giao diện mobile và luồng kết nối lại.

## Đóng góp

Tạo nhánh riêng, mô tả vấn đề và gửi pull request với thay đổi có thể kiểm chứng. Khi báo lỗi thực thi, hãy kèm đoạn C++ tối giản, stdin, kết quả mong đợi, kết quả thực tế và thông báo lỗi. Không đưa API key hoặc dữ liệu riêng tư vào issue, log hay commit.

README này mô tả những gì mã nguồn thể hiện; không xác nhận trạng thái hoạt động của backend hay website đang triển khai.


### Khắc phục lỗi thiếu máy chủ chạy code

1. Triển khai backend: Render qua [`render.yaml`](render.yaml), hoặc máy chủ có Docker và HTTPS; xem [DEPLOYMENT.md](DEPLOYMENT.md). GitHub Pages không chạy backend C++.
2. Đặt `CORS_ORIGINS=https://devk4z.github.io` trong môi trường backend.
3. Khi dùng `backend/deploy.sh`, PM2 đọc `backend/.env` bằng `--env-file=.env` (Node 22+). Script giữ cấu hình `.env` đã có. Đảm bảo upstream Nginx dùng cùng `PORT` trong file này.
4. Trong repository: Settings → Secrets and variables → Actions → Variables, đặt `VITE_API_BASE_URL` bằng URL backend thật có đuôi `/api`.
5. Chạy lại workflow **Deploy to GitHub Pages**. Biến Vite được đóng gói lúc build, nên chỉ tải lại trang không cập nhật URL.

Không còn URL tunnel mặc định trong `.env.production`. Nếu chưa có máy chủ, cần triển khai backend trước; thay URL hoặc CORS trong frontend không tạo ra backend.

Kiểm tra độc lập (URL dưới đây chỉ là ví dụ định dạng):

```bash
VITE_API_BASE_URL=https://backend.example/api node scripts/check-backend.mjs
node --test scripts/check-backend.test.mjs
```

Script xác thực URL HTTPS, health JSON và CORS cho GET/POST JSON; không gửi code hay thực thi chương trình. Health thành công không thay thế kiểm thử Docker thực thi C++.


### Chạy C++ / lập trình thi đấu

Chọn **Chạy C++** và **C++17** hoặc **C++20** (GNU++17, GNU++20) trên thanh công cụ.
Code gốc được GCC trong Docker biên dịch trực tiếp, không đi qua parser trực quan hóa.
Hỗ trợ cú pháp mà GCC/libstdc++ trong image cung cấp, bao gồm `bits/stdc++.h`, macro
(kể cả `#define int long long` với `signed main()`), template, lambda, structured
bindings, STL, GNU PBDS, `__int128`, builtins, và các tính năng C++20 đã được compiler
triển khai. Không cam kết mọi phiên bản C++, thư viện bên ngoài, module nhiều file,
interactive judge, CPU-specific pragmas hoặc extension riêng của MSVC.

Kết quả STDOUT/STDERR được hiển thị riêng; chế độ này **không tạo trace**. Chọn
**Trực quan hóa từng bước** khi học các thuật toán dùng tập cú pháp parser hỗ trợ.
Lỗi parser/instrumentation không có nghĩa code C++ gốc không hợp lệ. Không tự động
chạy lại bằng chế độ khác để tránh thực thi chương trình hai lần.

Khi tự chạy backend bằng Docker (VPS hoặc máy cá nhân), sau khi cập nhật code cần build lại sandbox và backend:

```powershell
# Từ thư mục gốc repository; Docker Desktop phải đang chạy
 docker build -t codelens-sandbox ./runner
 cd backend
 npm ci
 npm run build
 $env:RUNNER="docker"
 npm start
```

Dừng tiến trình backend cũ trước khi chạy lại. Trên Render, push lên `main` là đủ: service tự build lại.
Frontend cần build/deploy lại để có thanh chọn chế độ. API `POST /api/v1/runs` nhận
thêm `mode: "run" | "visualize"` và `standard: "gnu++17" | "gnu++20"`; client cũ
không gửi mode vẫn dùng visualize. Chạy native bắt buộc runner cô lập (`docker` hoặc `sandbox`), kể cả development.
Giới hạn: code 50.000 ký tự, stdin 10.000 ký tự, compile 25 giây, chạy 5 giây,
RAM container 256 MiB, 64 tiến trình, không network và không mount thư mục host.
Code chỉ đọc/ghi file tạm bên trong container; nhập/xuất bài thi nên dùng stdin/stdout.

Kiểm thử: `npm --prefix backend run test:native` dùng GCC local với fixtures tin cậy;
CI đặt `TEST_DOCKER=1` để kiểm tra cùng bộ fixtures qua DockerRunner và HTTP API.

### Xem code mẫu mà không mất code chính

- Ngân hàng có code C++ tham khảo cho đủ 104 mục, kèm input, output đã kiểm tra và ghi chú giả định/giới hạn. Các mục chỉ nêu tên hoặc thiếu hình được ghi rõ là minh họa bổ sung, không phải bản chép slide.
- **Xem đề**, **Xem code mẫu** và chọn mẫu nhanh chỉ mở nội dung xem trước; không thay code/input hoặc kết quả hiện tại.
- **Thử mẫu riêng** lưu code/input chính (kể cả sửa dở chưa chạy), rồi mở vùng thử. Chạy mẫu không ghi đè bản lưu chính. **Quay về code chính** khôi phục bản đang làm; tải lại trang cũng mở bản chính.
- Chỉnh sửa trong vùng mẫu chỉ giữ trong phiên; hãy sao chép trước khi rời vùng mẫu nếu muốn giữ. Nếu trình duyệt không lưu được bản chính, ứng dụng chặn mở vùng thử để tránh mất dữ liệu.
- Mẫu dùng GNU++17. Code/input hợp lệ trong ghi chú; mẫu quay lui có thể chạm giới hạn trace. Biên dịch được không có nghĩa mọi cấu trúc dữ liệu đều có hình trực quan chuyên biệt.

Kiểm tra thư viện: `python3 scripts/check-exercise-samples.py` (cần g++). Script biên dịch toàn bộ mẫu, so output và kiểm tra thêm biên/biến thể quan trọng. `npm --prefix frontend test` kiểm tra cả luồng xem/thử/khôi phục code và trường hợp bộ nhớ trình duyệt đầy.

## Giấy phép

CodeLens được phát hành theo [giấy phép MIT](LICENSE).
