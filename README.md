# CodeLens

**Trực quan hóa thuật toán C++ từng bước để học cấu trúc dữ liệu và giải thuật.**

CodeLens kết hợp trình soạn thảo, dữ liệu đầu vào, bản ghi thực thi và vùng trực quan trong một giao diện. Bạn có thể quan sát biến, mảng, ngăn xếp lời gọi và kết quả chương trình để hiểu thuật toán đang làm gì ở mỗi bước.

[Website](https://devk4z.github.io/codelens/) · [Báo lỗi](https://github.com/DevK4z/codelens/issues) · [Mã nguồn](https://github.com/DevK4z/codelens)

> **Trạng thái dự án:** đang phát triển. Website GitHub Pages và mã nguồn trên `main` có thể khác phiên bản. Mã nguồn được đối chiếu tại commit `72aa246`: stdout đã có phần xử lý; tích hợp AI chưa hoàn chỉnh; còn lỗi cú pháp và sự không thống nhất của runner cần xử lý trước khi triển khai. Xem [giới hạn hiện tại](#giới-hạn-hiện-tại).

## Nội dung

- [Tính năng](#tính-năng)
- [Cách hoạt động](#cách-hoạt-động)
- [Chạy trên máy cá nhân](#chạy-trên-máy-cá-nhân)
- [Sử dụng CodeLens](#sử-dụng-codelens)
- [STDIN và STDOUT](#stdin-và-stdout)
- [AI hỗ trợ học thuật toán](#ai-hỗ-trợ-học-thuật-toán)
- [CurriPath: lộ trình CTĐT](#curripath-lộ-trình-ctđt)
- [API và cấu hình](#api-và-cấu-hình)
- [Triển khai](#triển-khai)
- [Kiểm thử](#kiểm-thử)
- [Giới hạn hiện tại](#giới-hạn-hiện-tại)
- [Đóng góp](#đóng-góp)

## Tính năng

| Thành phần | Chức năng trong mã nguồn |
| --- | --- |
| Trình soạn thảo Monaco | Viết C++, tô màu cú pháp và đánh dấu dòng đang xem |
| STDIN | Nhập dữ liệu đầu vào trước khi chạy |
| Execution trace | Ghi trạng thái thực thi từ chương trình được chèn mã theo dõi |
| Trace player | Phát/tạm dừng, tiến/lùi, kéo timeline; tốc độ 0.25×–4× |
| Mảng và biến | Quan sát giá trị, chỉ số và các thao tác được trace ghi nhận |
| Call stack | Theo dõi lời gọi và trả về của hàm, hỗ trợ học đệ quy |
| Giải thích từng bước | Diễn giải sự kiện bằng các quy tắc trong ứng dụng |
| Console / stdout | Xem đầu ra chương trình và thông báo lỗi |
| Bài mẫu | Tổng mảng, tìm kiếm nhị phân, sắp xếp nổi bọt, giai thừa |
| AI giải thích | Có giao diện dự kiến dùng Gemini; phần gọi dịch vụ **chưa được hiện thực đầy đủ** |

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
| [`frontend/src/data/`](frontend/src/data/) | Bài mẫu và trace mẫu |
| [`backend/src/engine/`](backend/src/engine/) | Lexer, parser và instrumentation |
| [`backend/src/routes/runs.ts`](backend/src/routes/runs.ts) | Resource `/api/v1/runs`: kiểm tra request, chạy C++, lưu run |
| [`backend/src/app.ts`](backend/src/app.ts) | Khai báo route, CORS, rate limit và lỗi RFC 9457 |
| [`backend/src/runner/`](backend/src/runner/) | LocalRunner và DockerRunner |
| [`runner/`](runner/) | Image/script sandbox được workflow CI build |
| [`scripts/`](scripts/) | Công cụ kiểm tra cấu hình backend |
| [`.github/workflows/`](.github/workflows/) | CI và triển khai GitHub Pages |

## Chạy trên máy cá nhân

### Yêu cầu

- Git, Node.js 22.12+ và npm.
- `g++` hỗ trợ C++17, có trong `PATH` nếu sử dụng LocalRunner.
- Docker nếu sử dụng DockerRunner. Việc có Docker chưa đủ để xác nhận sandbox hoạt động; xem giới hạn bên dưới.

> Các lệnh dưới đây mô tả quy trình của dự án. Phiên bản được đối chiếu còn lỗi mã nguồn cần sửa; nếu build thất bại, xem mục giới hạn thay vì bỏ qua kiểm tra.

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

## Sử dụng CodeLens

1. Chọn bài mẫu hoặc nhập mã C++ của bạn.
2. Nhập dữ liệu vào ô STDIN.
3. Nhấn **Chạy** để yêu cầu backend biên dịch và thực thi.
4. Dùng **Bước tiếp**, **Bước trước**, **Phát** và timeline để quan sát trace.
5. Mở **Biến**, **Call Stack**, **Giải thích** hoặc **Console** để xem chi tiết.

Chọn bài mẫu có thể phát bản ghi có sẵn. Đây không phải bằng chứng backend đang kết nối. Sau khi sửa code hoặc stdin, cần chạy lại để có kết quả tương ứng.

| Bài mẫu | STDIN, ký hiệu `\n` là xuống dòng | Điều cần quan sát |
| --- | --- | --- |
| Tổng mảng | `5\n1 2 3 4 5` | Giá trị `sum` thay đổi theo từng phần tử |
| Tìm kiếm nhị phân | `7\n1 3 5 7 9 11 13\n7` | Vùng tìm kiếm và các chỉ số `left`, `right`, `mid` |
| Sắp xếp nổi bọt | `5\n5 3 1 4 2` | So sánh và hoán đổi hai phần tử |
| Giai thừa | `5` | Các tầng gọi hàm và giá trị trả về |

Các bài mảng dùng `arr[10]`: nhập `0 <= n <= 10`. Bài giai thừa dùng `int`: nhập `0 <= n <= 12`.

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
- Khi có lỗi biên dịch hoặc runtime, Console hiện ưu tiên lỗi đó. Giao diện hiện chưa bảo đảm hiển thị đồng thời stdout trước lỗi và thông báo lỗi.
- Không có lệnh in thì Console có thể hiển thị “Không có dữ liệu đầu ra”; điều này không tự động có nghĩa chương trình bị lỗi.

Theo dõi đầy đủ mọi cách xuất dữ liệu trong C++ nằm ngoài phạm vi đã xác nhận. Hãy đối chiếu stdout thực tế khi dùng cú pháp ngoài các bài mẫu.

## AI hỗ trợ học thuật toán

### Trạng thái hiện tại

`ExplanationPanel.tsx` đã có giao diện **AI Giải thích**, ô nhập Gemini API key và các vùng kết quả: tổng quan, độ phức tạp, phân tích chi tiết. Giao diện dự kiến chuyển `code` và `stdout` vào `explainCodeWithAI`.

Tuy nhiên, [`frontend/src/engine/ai.ts`](frontend/src/engine/ai.ts) đang trống tại phiên bản đối chiếu. Hàm `explainCodeWithAI` và kiểu `AIExplanationResult` chưa được cung cấp. Vì vậy **chưa thể kích hoạt AI chỉ bằng cách nhập API key**, và các import liên quan cần được hoàn thiện để build.

Mục giải thích từng bước dựa trên `generateExplanation` là chức năng theo quy tắc, độc lập với dịch vụ AI.

### Hướng hoàn thiện

- [ ] Hiện thực API giải thích và kiểm tra định dạng phản hồi.
- [ ] Giải thích thuật toán, stdout, độ phức tạp thời gian và bộ nhớ dựa trên code được gửi.
- [ ] Thêm timeout, thông báo lỗi và ngăn kết quả cũ ghi đè sau khi code thay đổi.
- [ ] Dùng backend quản lý khóa dịch vụ khi triển khai công khai; không nhúng khóa vào frontend.
- [ ] Cho người dùng biết code và stdout nào sẽ được gửi đến dịch vụ AI.
- [ ] Bổ sung kiểm thử cho lỗi dịch vụ, phản hồi không hợp lệ và các kết luận sai.

Giao diện hiện lưu khóa dưới tên `gemini_api_key` trong `localStorage`; đây không phải kho bí mật an toàn cho khóa dịch vụ dùng chung. Thiết kế này cần được xem xét trước khi hoàn thiện tích hợp.

AI chỉ hỗ trợ giải thích. Đầu ra và trạng thái thực thi phải lấy từ runner; không dùng câu trả lời AI thay thế trace hoặc làm bằng chứng chương trình đúng.

## CurriPath: lộ trình CTĐT

Nút **Lộ trình CTĐT** trên thanh menu (hoặc mở thẳng [`#ctdt`](https://devk4z.github.io/codelens/#ctdt)) xếp lộ trình học theo quan hệ tiên quyết của chương trình đào tạo:

- **CTĐT & Hasse:** chọn một trong 4 chương trình có sẵn hoặc tải tệp `.csv`/`.xlsx` (có tệp mẫu), đánh dấu môn đã học trên sơ đồ hoặc nhập bảng điểm `.csv`/`.xlsx`, báo chu trình tiên quyết.
- **Lập lộ trình:** xếp ít học kỳ nhất theo giới hạn môn, tín chỉ, kỳ chẵn/lẻ, song hành và nhóm tự chọn; lưu lộ trình, xuất PDF.
- **Gợi ý nghề nghiệp:** chọn kỹ năng, nhận tập môn tự chọn ít tín chỉ nhất phủ các kỹ năng đó.
- **Phân tích trượt môn:** xem trượt một môn thì tốt nghiệp chậm mấy kỳ và dùng luôn lộ trình mới.

**Không cần máy chủ.** Trang chạy nguyên API Python (`api/` và `core/`) trong trình duyệt bằng [Pyodide](https://pyodide.org) trong một Web Worker (`frontend/src/curripath/engine/`). Lần đầu tải khoảng 10 MB từ jsDelivr và PyPI. Bảng điểm, lộ trình và tài khoản chỉ nằm trong trình duyệt đang dùng.

Muốn dùng chung dữ liệu giữa nhiều máy thì triển khai `curripath-api` trong `render.yaml`, đặt biến `VITE_CURRIPATH_API_URL` rồi chạy lại workflow Pages. Gói Render miễn phí xóa dữ liệu SQLite mỗi khi khởi động lại, và tài khoản mẫu `staff`/`staff123` ai cũng đăng nhập được, nên hãy đổi cả hai trước khi dùng thật. Máy chủ không phản hồi thì trang tự chuyển sang chạy trong trình duyệt.

```bash
python3 -m venv .venv && .venv/bin/pip install -e "./core[dev]" -e "./api[dev]"
.venv/bin/uvicorn curripath_api.main:app --reload --port 8000   # http://localhost:8000/docs
.venv/bin/pytest core/tests api/tests
```

Cơ sở toán học và kết quả thực nghiệm: [`docs/math-notes.md`](docs/math-notes.md), chứng minh các định lý T1–T7: [`docs/chung-minh.md`](docs/chung-minh.md), [`benchmarks/`](benchmarks/), [`lean/`](lean/); nguồn dữ liệu: [`data/SOURCES.md`](data/SOURCES.md).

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

**Cần thống nhất giao thức trước khi dùng:** DockerRunner hiện gửi JSON chứa `code` và `stdin`, nhưng `runner/run.sh` đọc toàn bộ stdin như mã C++ thuần. Build image thành công chưa xác nhận chạy code thành công.

Không chuyển API công khai sang LocalRunner để vượt lỗi Docker. Cần kiểm chứng cách ly, giới hạn tài nguyên và dọn container trước khi nhận code không tin cậy.

### Xử lý lỗi thường gặp

| Triệu chứng | Điều cần kiểm tra |
| --- | --- |
| Chưa cấu hình backend | Giá trị `VITE_API_BASE_URL` và bản build đã triển khai |
| HTTP 405 hoặc phản hồi HTML | Request có đang gửi đến trang tĩnh thay vì API không? |
| HTTP 404 | URL có đúng tiền tố `/api` và route không? |
| Không fetch được | Backend có chạy không, HTTPS, URL và CORS; không mặc định mọi lỗi là CORS |
| HTTP 503 từ health | Docker daemon và image `codelens-sandbox` trên máy backend |
| Health thành công nhưng không chạy được code | Giao thức DockerRunner/script, compiler và phản hồi `POST /api/v1/runs` |
| AI không hoạt động | Module AI chưa hoàn thiện; nhập key không giải quyết được phần thiếu code |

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
npm run build
```

Từ thư mục gốc:

```bash
node --test scripts/check-backend.test.mjs
```

Có thể dùng `scripts/check-backend.mjs` với biến `VITE_API_BASE_URL` để kiểm tra health và CORS. Workflow Pages gọi script này trước khi build và dừng deploy nếu thiếu URL, health chưa sẵn sàng hoặc CORS/preflight không hợp lệ.

Các lệnh trên là hướng dẫn kiểm tra, không phải tuyên bố phiên bản hiện tại đã vượt qua tất cả kiểm thử.

## Làm bài thi (lý thuyết + bài lập trình)

- Nút **Làm bài thi** trên thanh tiêu đề mở phòng thi. Ngân hàng đề có 159 bài lập trình (`frontend/src/data/examBank.ts`), không trùng ngân hàng 104 bài tập: ít nhất 10 bài cho mỗi chương L1–L9 theo bài giảng (L2 Đệ quy & quay lui có 27, L3.1 Quy hoạch động có 22, L4 Danh sách liên kết có 19) và 7 bài cho mỗi chương mở rộng MR1 Xâu ký tự, MR2 Heap & hàng đợi ưu tiên, MR3 Đồ thị. Mỗi bài có độ khó Dễ / Trung bình / Khó.
- **Tạo đề theo chương**: chọn các chương muốn kiểm tra, độ khó (một hoặc nhiều mức), số bài và thời gian (gợi ý 20 phút/bài). Bài được rải đều qua các chương đã chọn, thang 10 chia đều cho các bài. Có sẵn Đề A (60 phút) và Đề B (75 phút), mỗi đề 3 bài.
- **Phần lý thuyết** (trắc nghiệm 4 lựa chọn): ngân hàng 168 câu (`frontend/src/data/theoryBank.ts`) phủ cả 13 chương, mỗi chương 10–25 câu, đủ ba mức độ khó. L8/L9 soạn theo slide Python (Bài 24–29); các chương khác dùng code C++ và bám ngân hàng bài tập của chương. Các câu có tính toán (trộn, phân hoạch, tìm kiếm, băm, quay lui, QHĐ, heap, đồ thị…) đã được kiểm tra bằng cách chạy code. Khi tạo đề, chọn **Số câu lý thuyết** cạnh **Số bài lập trình**, có thể đặt một trong hai bằng 0. Đề có cả hai phần thì lý thuyết 4 điểm, lập trình 6 điểm; chỉ một phần thì phần đó 10 điểm. Câu sai không bị trừ điểm. Thứ tự lựa chọn được xáo cố định theo từng phiên thi; trong dữ liệu, đáp án đúng được rải đều ở cả bốn vị trí và không dài hẳn các lựa chọn khác (`theory.test.ts` kiểm tra). Màn kết quả và lịch sử hiện lựa chọn theo đúng thứ tự A–D như lúc làm bài, kèm đáp án đúng và lời giải thích. Đổi thứ tự lựa chọn của câu đã phát hành thì tăng `THEORY_VERSION` và ghi bảng chuyển đổi như `LEGACY_OPTION_ORDER`, để đề và lịch sử đã lưu vẫn chấm đúng.
- Hai chế độ: **thi có giám sát** và **luyện tập** (không giám sát). Hết giờ thì tự nộp.
- Thi có giám sát: bắt buộc toàn màn hình, một màn hình, một tab. Bị tính vi phạm: thoát toàn màn hình (cộng thêm mỗi 15 giây chưa quay lại), chuyển tab/ứng dụng, tải lại trang, mở DevTools gắn trong cửa sổ, cắm thêm màn hình hoặc rê chuột ra ngoài màn hình thi quá 3 giây, mở bài thi ở tab thứ hai (tab đó bị khóa, không ghi đè bài làm), phím chụp màn hình. Dán, sao chép, cắt, kéo thả, chuột phải và phím tắt DevTools bị chặn; chèn một khối code lớn bất thường (≥ 60 ký tự không có sẵn trong bài) bị tính vi phạm và tự hoàn tác, còn hoàn tác/nhân đôi dòng/format lại thì không. Khi tạo đề có thể chọn tự nộp sau 1, 2, 3 hoặc 5 lần vi phạm. Logic phát hiện nằm ở `frontend/src/engine/proctoring.ts`.
- Chống sửa dữ liệu và chỉnh giờ: phiên thi và lịch sử trong localStorage được ký (`sealOf`). Sửa tay rồi tải lại trang thì bài thi có giám sát bị nộp ngay (`submitReason: 'tampered'`) và kết quả ghi là chưa xác minh. Giờ kết thúc bị kéo dài cũng bị cắt về đúng thời lượng đề. Sửa localStorage trong lúc thi (sự kiện `storage`) bị tính vi phạm. Đồng hồ thi (`ExamClock`) so giờ máy với `performance.now()`: chỉnh lùi giờ, kể cả lúc trang đang đóng, sẽ được bù và bị tính vi phạm. Màn hình thi có watermark mờ ghi mã phiên và giờ. Chữ ký dùng khóa nằm ngay trong mã nguồn, nên chỉ để phát hiện việc sửa tay, không chống được người đọc code.
- Đánh dấu bài cần xem lại; trang kết quả có điểm theo chương và gợi ý chương nên ôn; lịch sử 30 lần làm gần nhất kèm tỉ lệ điểm từng chương.
- **Xem lại bài làm**: sau khi nộp và trong lịch sử (nút **Xem lại**), mỗi bài hiện code đã nộp, kết quả từng test và **lời giải tối ưu** kèm ý tưởng, độ phức tạp thời gian/bộ nhớ. Lịch sử lưu code đã nộp (tối đa 20.000 ký tự mỗi bài; nếu bộ nhớ trình duyệt đầy thì bỏ code của các lần làm cũ nhất, vẫn giữ điểm).
- Lời giải tối ưu có hai bản cho mỗi bài: `frontend/src/data/solutions/<id>.cpp` và `<id>.py` (ghi chú ý tưởng/độ phức tạp chung ở `examSolutions.ts`). Màn xem lại có nút chuyển C++ / Python; bài làm bằng Python thì mở sẵn bản Python. Lời giải nằm trong một chunk chỉ tải khi xem lại, không có trong trang lúc đang thi. `exams.test.ts` biên dịch từng file C++ bằng g++ với `-Wall -Wextra -Werror`, chạy từng file Python bằng `python3`, và kiểm tra cả hai với mọi test của bài.
- Bài lập trình chấm theo test ví dụ + test ẩn qua backend (`mode: run`); điểm mỗi bài tính theo tỉ lệ test đúng. Nếu mất kết nối khi nộp, bài làm vẫn được lưu và có nút **Chấm lại**.
- Phiên thi lưu trong `localStorage` nên tải lại trang không mất bài và đồng hồ vẫn chạy tiếp.
- **Thi trong Safe Exam Browser (SEB)**: cài [Safe Exam Browser](https://safeexambrowser.org) rồi bấm đúp tệp [`seb/codelens.seb`](seb/codelens.seb). SEB khóa máy ở chế độ kiosk và mở thẳng phòng thi (`https://devk4z.github.io/codelens/#thi`). Bộ lọc URL chỉ cho mở CodeLens, máy chủ chấm bài (`codelens-api-tpkh.onrender.com`) và CDN tải trình soạn thảo Monaco (`cdn.jsdelivr.net/npm/monaco-editor`), nên Trợ lý AI và các trang khác bị chặn. Trong SEB, phòng thi coi như đã toàn màn hình (SEB không có Fullscreen API) và vẫn giữ các quy tắc giám sát khác. Sau khi nộp bài, nút **Thoát Safe Exam Browser** mở `seb-quit.html` (khóa `quitURL`) để đóng SEB. Mặc định không có mật khẩu thoát; muốn đặt thì mở tệp bằng SEB Config Tool. Đổi địa chỉ triển khai hoặc backend thì sửa cả `startURL`/`quitURL`/`URLFilterRules` trong tệp `.seb` lẫn `SEB_QUIT_URL` trong `frontend/src/engine/seb.ts`. Việc nhận diện SEB (`window.SafeExamBrowser` hoặc đuôi `SEB/<phiên bản>` trong User-Agent) chạy phía trình duyệt nên giả mạo được; muốn bắt buộc dùng SEB phải kiểm tra Browser Exam Key ở máy chủ.
- Đây là chế độ luyện thi phía trình duyệt: test ẩn nằm trong bundle và các biện pháp chống gian lận chỉ mang tính ngăn chặn, không thay thế giám sát thật.

## Giới hạn hiện tại

- **Lỗi build đang thấy trong mã nguồn:** `backend/src/server.ts`, `frontend/src/engine/api.ts` và `ExplanationPanel.tsx` có chuỗi/template bị hỏng; `App.tsx` còn sử dụng kết quả boolean trong khi `healthCheck` khai báo trả `void`. Cần sửa trước khi phát hành.
- **AI chưa hoàn chỉnh:** file `ai.ts` trống dù giao diện đã import hàm và kiểu từ file này.
- **Docker chưa được xác nhận end-to-end:** giao thức đầu vào giữa runner và script đang không khớp.
- Parser/instrumentation hỗ trợ một tập con C++, không phải toàn bộ ngôn ngữ và STL. Trace ngoài phạm vi đã kiểm thử có thể không đầy đủ.
- LocalRunner mặc định giới hạn chạy 5 giây và bộ đệm output 10 MiB; instrumentation có giới hạn bước. Không diễn giải các giới hạn này thành bảo đảm cách ly an toàn hoặc chống mọi vòng lặp vô hạn.
- Console hiện ưu tiên lỗi thay vì hiển thị đồng thời lỗi và stdout trước lỗi.

### Lộ trình

- [ ] Sửa lỗi build và thống nhất hợp đồng health check.
- [ ] Thống nhất DockerRunner với script sandbox, kiểm thử thực thi end-to-end.
- [ ] Hoàn thiện stdout theo bước và hiển thị stdout cùng lỗi runtime.
- [ ] Hoàn thiện AI giải thích với cách quản lý khóa phù hợp.
- [ ] Bổ sung kiểm thử giao diện desktop/mobile và luồng kết nối lại.
- [ ] Mở rộng trực quan hóa cây, đồ thị và bảng quy hoạch động khi có trace tương ứng.

## Đóng góp

Tạo nhánh riêng, mô tả vấn đề và gửi pull request với thay đổi có thể kiểm chứng. Khi báo lỗi thực thi, hãy kèm đoạn C++ tối giản, stdin, kết quả mong đợi, kết quả thực tế và thông báo lỗi. Không đưa API key hoặc dữ liệu riêng tư vào issue, log hay commit.

README này mô tả những gì mã nguồn thể hiện và các phần còn thiếu; không xác nhận trạng thái hoạt động của backend hay website đang triển khai.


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

Chọn **Chạy C++ / thi đấu** và **GNU++17** hoặc **GNU++20** trên thanh công cụ.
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
