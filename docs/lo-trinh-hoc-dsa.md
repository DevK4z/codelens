# Lộ trình học Cấu trúc dữ liệu & Giải thuật trên CodeLens

Lộ trình 14 tuần, khoảng 8–10 giờ mỗi tuần, đi từ độ phức tạp đến đồ thị. Mỗi tuần dùng đúng nội dung có sẵn trong CodeLens:

- **Ví dụ (V)** và **Bài tập (G)** trong *Ngân hàng bài tập*, mã dạng `L2-07`.
- **Bài luyện có chấm điểm** trong *Chế độ thi / luyện tập*, mã dạng `P-L2-19`, có ba mức Dễ, Trung bình, Khó.
- **Bài mẫu** trong ô chọn bài: Tổng mảng, Tìm kiếm nhị phân, Sắp xếp nổi bọt, Giai thừa đệ quy, Hai con trỏ.

---

## 0. Cách học một bài trên CodeLens

Lặp lại năm bước này với mọi ví dụ và bài tập:

1. **Đoán trước.** Đọc code, tự ghi ra giấy giá trị các biến sau vài vòng lặp đầu tiên, hoặc thứ tự các lời gọi đệ quy.
2. **Chạy với input nhỏ.** Nhập STDIN có 4–7 phần tử. Input nhỏ cho trace ngắn và dễ theo dõi.
3. **Đi từng bước.** Dùng *Bước tiếp* / *Bước trước*, tốc độ 0.5×. So sánh với dự đoán ở bước 1. Bước nào sai thì dừng lại, đọc tab *Giải thích* rồi tìm lý do.
4. **Tự viết lại khi không nhìn code.** Dùng *Tự viết code (Trống)*, chạy với cùng input, kiểm tra trace giống bản gốc.
5. **Nộp bài luyện.** Làm bài `P-…` cùng chủ đề trong chế độ luyện tập để chấm với test ẩn.

### Hiện được gì, không hiện được gì

| Bạn viết | CodeLens hiện | Ghi chú |
| --- | --- | --- |
| Mảng `int a[10]`, `vector<int>` | Ô mảng, chỉ số, ô vừa đọc/ghi | Đặt tên biến chỉ số rõ ràng: `i`, `j`, `left`, `right`, `mid` |
| Mảng 2 chiều, `vector<vector<int>>` | Bảng, hàng/cột đang xét | Dùng cho bảng quy hoạch động và ma trận |
| Hàm đệ quy | Call stack, các tầng gọi và giá trị trả về | Giữ `n` nhỏ: giai thừa tối đa 12, Fibonacci tối đa khoảng 8 |
| `struct Node` có con trỏ | Các nút và mũi tên (tối đa 64 nút) | Đặt tên trường là `next`, `prev`, `left`, `right` (hoặc `sau`, `truoc`, `trai`, `phai`) để CodeLens vẽ đúng danh sách/cây |
| Class, lambda, macro phức tạp, nhiều hàm STL | Có thể không trace được | Dùng chế độ *Chạy C++* để chỉ kiểm tra kết quả |

> Mẹo: muốn xem trực quan các bài dùng `stack`, `queue`, `priority_queue` của STL, hãy tự cài chúng bằng mảng (`int st[100]; int top = -1;`). Cách này trace được, đồng thời buộc bạn hiểu cấu trúc bên trong.

---

## Tổng quan 14 tuần

| Tuần | Chủ đề | Chương | Góc nhìn trực quan chính |
| --- | --- | --- | --- |
| 1 | Độ phức tạp, mảng, kỹ thuật cơ bản | L1 | Mảng, biến đếm |
| 2 | Sắp xếp cơ bản | L7 | Mảng: so sánh, hoán đổi |
| 3 | Tìm kiếm và băm | L9 | Mảng: `left`/`mid`/`right` |
| 4 | Đệ quy | L2 (phần 1) | Call stack |
| 5 | Quay lui | L2 (phần 2) | Call stack và mảng nghiệm |
| 6 | Chia để trị: Merge Sort, Quick Sort | L8 | Mảng và call stack |
| 7 | Danh sách liên kết | L4 | Nút và con trỏ |
| 8 | Stack và Queue | L5 | Mảng (top/front/rear) |
| 9 | Cây nhị phân và BST | L6 | Cây nút |
| 10 | Heap và hàng đợi ưu tiên | MR2 | Mảng heap |
| 11 | Tham lam | L3.2 | Mảng đã sắp xếp |
| 12 | Quy hoạch động | L3.1 | Bảng 1D/2D |
| 13 | Xâu ký tự và đồ thị | MR1, MR3 | Mảng, ma trận kề, hàng đợi BFS |
| 14 | Tổng ôn và thi thử | Tất cả | Chế độ thi |

---

## Giai đoạn 1: Nền tảng (Tuần 1–3)

### Tuần 1: Độ phức tạp và kỹ thuật trên mảng (L1)

**Mục tiêu:** đếm số phép toán, phân biệt O(n), O(n log n), O(n²); nắm mảng cộng dồn, mảng hiệu, hai con trỏ.

- **Bài mẫu:** *Tính tổng mảng* (`5\n1 2 3 4 5`), xem `sum` thay đổi theo từng phần tử. *Hai con trỏ: chuỗi đối xứng*, xem `left` và `right` tiến lại gần nhau.
- **Ví dụ:** `L1-01` phân tích Bubble Sort, `L1-02` nhân hai ma trận. Chạy với n = 3, 4, 5 và đếm số bước trên timeline để thấy số bước tăng theo n².
- **Luyện tập:**
  - Dễ: `P-L1-01` truy vấn tổng đoạn, `P-L1-02` đếm số nguyên tố, `P-L1-04` đếm ước, `P-L1-07` mảng hiệu, `P-L1-08` GCD/LCM.
  - Trung bình: `P-L1-03` đoạn con dài nhất có tổng ≤ S (hai con trỏ), `P-L1-05`, `P-L1-06` cộng dồn 2D (xem bảng trong MatrixViz), `P-L1-09`, `P-L1-10` duyệt xoắn ốc.
- **Kiểm tra cuối tuần:** giải thích được vì sao `P-L1-01` dùng mảng cộng dồn nhanh hơn cộng lại từng đoạn.

### Tuần 2: Sắp xếp cơ bản (L7)

**Mục tiêu:** cài được 4 thuật toán O(n²), biết thuật toán nào ổn định, biết trường hợp tốt/xấu nhất.

| Ngày | Ví dụ (xem trace) | Bài tập (tự viết và chạy) |
| --- | --- | --- |
| 1 | `L7-01` Interchange Sort | `L7-02` |
| 2 | `L7-03` Selection Sort | `L7-04` chạy từng bước |
| 3 | `L7-05` Bubble Sort, bài mẫu *Sắp xếp nổi bọt* (`5\n5 3 1 4 2`) | `L7-06`, `L7-07` |
| 4 | `L7-08` Insertion Sort | `L7-09` |
| 5 | `L7-10` Quick Sort pivot giữa (xem trước) | `L7-11` |

- **Thí nghiệm trên CodeLens:** chạy cả 4 thuật toán với cùng input đã sắp, input ngược, input ngẫu nhiên. So sánh tổng số bước trên timeline.
- **Luyện tập:** Dễ `P-L7-01`, `P-L7-03`, `P-L7-04`, `P-L7-05` Counting Sort, `P-L7-06`, `P-L7-08`. Trung bình `P-L7-02`, `P-L7-09` gộp đoạn. Khó (tùy chọn) `P-L7-07`, `P-L7-10`.

### Tuần 3: Tìm kiếm và bảng băm (L9)

**Mục tiêu:** tìm kiếm nhị phân không lỗi biên; dùng tìm kiếm nhị phân trên đáp án; dùng băm để đếm.

- **Bài mẫu:** *Tìm kiếm nhị phân* (`7\n1 3 5 7 9 11 13\n7`). Thử thêm target không tồn tại (8) và target ở hai đầu (1, 13).
- **Bài tập:** `L9-02`, `L9-03` tìm tuần tự; `L9-04`; `L9-07`, `L9-08`, `L9-09` tìm nhị phân và đo số bước; chuỗi bài thả trứng `L9-01` → `L9-05` → `L9-06` → `L9-10`; `L9-11` số La Mã.
- **Băm:** đọc `L9-12` (băm tên sách vào 8 ngăn) và `L9-13` (lớp HashTable). Tự cài lại bằng mảng các danh sách, rồi xem các ngăn đầy dần.
- **Luyện tập:**
  - Dễ: `P-L9-01`, `P-L9-02` căn bậc hai nguyên (tìm nhị phân trên đáp án), `P-L9-03`, `P-L9-07`.
  - Trung bình: `B-P2`, `P-L9-04` dãy bị xoay, `P-L9-05`, `P-L9-06`, `P-L9-08`.
  - Khó: `P-L9-09`.
- **Kiểm tra:** chạy tìm nhị phân với n = 7 và n = 15, so số vòng lặp với log₂n.

---

## Giai đoạn 2: Đệ quy và chia để trị (Tuần 4–6)

Đây là giai đoạn tab **Call Stack** có ích nhất. Luôn bật tab này khi học.

### Tuần 4: Đệ quy (L2, phần 1)

**Mục tiêu:** viết được điều kiện dừng và lời gọi đệ quy; theo dõi được call stack; biết khi nào cần ghi nhớ kết quả.

- **Bài mẫu:** *Giai thừa đệ quy* (`5`). Đếm số tầng khi stack sâu nhất và xem giá trị trả về đi ngược lên.
- **Ví dụ:** `L2-01` GCD, `L2-02` giai thừa, `L2-03` Fibonacci (chạy n = 6, đếm số lần gọi `fib(2)`), `L2-04` Tháp Hà Nội (n = 3), `L2-05` đệ quy hỗ tương.
- **Luyện tập:** `P-L2-10` → `P-L2-15` (cả 6 bài Dễ), `A-P1`, `P-L2-03`, `P-L2-05`. Sau đó `P-L2-16`, `P-L2-17` (Trung bình).
- **Thí nghiệm:** chạy Fibonacci thường và `P-L2-13` (có ghi nhớ) với cùng n. So sánh số bước trên timeline.

### Tuần 5: Quay lui (L2, phần 2)

**Mục tiêu:** dùng một khung chung cho mọi bài liệt kê: *thử, đánh dấu, gọi đệ quy, bỏ đánh dấu*.

- **Ví dụ có lời giải mẫu:** `L2-06` dãy nhị phân, `L2-07` hoán vị, `L2-08` tổ hợp. Chạy với n = 3, quan sát mảng nghiệm `x[]` và mảng đánh dấu thay đổi cùng call stack.
- **Bài tập:** `L2-10` tập con tổng M, `L2-12` chia hai dãy tổng bằng nhau, `L2-14` phân tích số, `L2-13` chuột trong mê cung (xem lưới 2D), `L2-09` N quân hậu (n = 4), `L2-11` mã đi tuần (bàn 5×5).
- **Luyện tập:**
  - Dễ/Trung bình: `P-L2-18`, `P-L2-19`, `P-L2-20`, `P-L2-01`, `P-L2-02`, `P-L2-21`, `P-L2-22`, `P-L2-23`, `P-L2-25`, `P-L2-04`, `P-L2-06`, `P-L2-07`, `P-L2-08`.
  - Khó: `P-L2-24`, `P-L2-26`, `P-L2-09` Sudoku.
- **Kiểm tra:** tự viết khung quay lui cho hoán vị mà không nhìn tài liệu, rồi sửa thành tổ hợp chỉ bằng 1–2 dòng.

### Tuần 6: Merge Sort và Quick Sort (L8)

**Mục tiêu:** hiểu chia để trị; cài được hàm trộn và hàm phân hoạch; biết vì sao Quick Sort có trường hợp xấu.

- **Merge:** `L8-01` trộn hai dãy đã sắp, `L8-02` ví dụ 8 phần tử, `L8-05` Merge Sort dùng chỉ số (dễ trace hơn `L8-04`), `L8-03` bài tự viết.
- **Quick:** `L8-06` phân hoạch 7 viên bi, `L8-07` ví dụ 7 phần tử, `L8-08` bài tự viết, `L8-09` pivot đầu và input đã sắp (đếm số tầng call stack), `L8-10` pivot ngẫu nhiên.
- **Ôn liên chương:** `L5-04` khử đệ quy Quick Sort bằng stack (học lại ở tuần 8).
- **Luyện tập:**
  - Dễ: `P-L8-01` Lomuto, `P-L8-03`, `P-L8-04`, `P-L8-08`.
  - Trung bình: `P-L8-02` đếm nghịch thế (sửa từ Merge Sort), `P-L8-05`, `P-L8-07` cờ Hà Lan, `P-L8-09`.
  - Khó: `P-L8-06`, `P-L8-10`.

**Mốc giữa lộ trình:** làm **Đề A** trong chế độ thi (đệ quy, stack, DSLK; có thể để lại bài DSLK đến tuần 7).

---

## Giai đoạn 3: Cấu trúc dữ liệu (Tuần 7–10)

### Tuần 7: Danh sách liên kết (L4)

**Mục tiêu:** thao tác con trỏ không bị mất nút; cài được DSLK đơn, đôi, vòng.

> Khai báo `struct Node { int data; Node* next; };` với tên trường `next` / `prev` để CodeLens vẽ được các nút và mũi tên. Giữ danh sách dưới 64 nút.

- **Ví dụ theo thứ tự:** `L4-02` khởi tạo, `L4-03` chèn đầu/cuối/sau q, `L4-04` duyệt và tìm, `L4-05` xóa và trích nút, `L4-06` / `L4-07` DSLK đôi, `L4-08` DSLK vòng.
- **Bài tổng hợp:** `L4-01` chương trình menu.
- **Luyện tập:**
  - Dễ: `P-L4-10` → `P-L4-13`, `A-P3` đảo ngược DSLK (xem từng mũi tên đổi chiều), `P-L4-01`, `P-L4-02`, `P-L4-04` (con trỏ nhanh/chậm), `P-L4-07`.
  - Trung bình: `P-L4-14`, `P-L4-16`, `P-L4-17`, `P-L4-05`, `P-L4-06`, `P-L4-08`, `P-L4-03` Josephus.
  - Khó: `P-L4-09`, `P-L4-15`, `P-L4-18`.
- **Kiểm tra:** trước khi chạy `A-P3`, vẽ trạng thái 3 con trỏ `prev`, `cur`, `next` ra giấy, rồi so với trace.

### Tuần 8: Stack và Queue (L5)

**Mục tiêu:** cài stack/queue bằng mảng và bằng DSLK; nhận ra bài nào cần stack đơn điệu hoặc hàng đợi hai đầu.

- **Stack:** `L5-01` mô phỏng, `L5-02` bằng mảng (xem `top` di chuyển), `L5-03` bằng DSLK, `L5-05` đổi cơ số, `L5-04` khử đệ quy Quick Sort.
- **Biểu thức:** `L5-06` → `L5-07` lượng giá hậu tố → `L5-08`, `L5-09` chuyển infix sang postfix.
- **Queue:** `L5-10` mô phỏng, `L5-11` mảng vòng (xem `front`/`rear` quay vòng), `L5-12` bằng DSLK, `L5-13` ứng dụng.
- **Luyện tập:**
  - Dễ: `A-P2` dãy ngoặc, `P-L5-06`.
  - Trung bình: `P-L5-01` phần tử lớn hơn kế tiếp (stack đơn điệu), `P-L5-04` cửa sổ trượt (deque), `P-L5-05`, `P-L5-07`, `P-L5-02` và `B-P3` (BFS bằng queue, chuẩn bị cho đồ thị).
  - Khó: `P-L5-03` biểu đồ cột, `P-L5-08`.

### Tuần 9: Cây nhị phân và BST (L6)

**Mục tiêu:** duyệt cây bằng đệ quy theo 3 thứ tự và theo mức; chèn, tìm, xóa trên BST.

> Đặt tên trường `left` / `right` để CodeLens vẽ cây theo tầng. Kết hợp tab Call Stack khi duyệt đệ quy.

- **Khái niệm:** `L6-01`, `L6-02` biểu diễn cây.
- **Duyệt:** `L6-03` NLR/LNR/LRN (đánh số thứ tự thăm trên hình cây trước khi chạy), `L6-04` cây biểu thức, `L6-05` đếm nút, lá, chiều cao.
- **BST:** `L6-06` tìm, `L6-07` / `L6-08` tạo cây, `L6-09` → `L6-11` xóa 3 trường hợp, `L6-12` hủy cây, `L6-13` cây lệch (so chiều cao khi chèn dãy đã sắp).
- **Luyện tập:**
  - Dễ: `P-L6-01`, `P-L6-02` LCA, `P-L6-08`.
  - Trung bình: `P-L6-03`, `P-L6-04`, `P-L6-06` đường kính, `P-L6-07`, `P-L6-09` zigzag.
  - Khó: `P-L6-05` dựng cây, `P-L6-10`.

### Tuần 10: Heap và hàng đợi ưu tiên (MR2, chương mở rộng)

**Mục tiêu:** cài heap bằng mảng; hiểu thao tác vun lên/vun xuống; biết khi nào dùng `priority_queue`.

- **Lý thuyết:** đọc `L7-12` Heap Sort.
- **Trên CodeLens:** cài min-heap bằng `int h[64]` (`P-MR2-01`). Xem phần tử mới đi lên qua các chỉ số `i → (i-1)/2`. Vẽ heap dạng cây ra giấy bên cạnh mảng.
- **Luyện tập:** Dễ `P-MR2-01`, `P-MR2-02`. Trung bình `P-MR2-03`, `P-MR2-04`, `P-MR2-05`, `P-MR2-06`. Khó `P-MR2-07` trung vị động (hai heap).

---

## Giai đoạn 4: Thiết kế thuật toán (Tuần 11–13)

### Tuần 11: Tham lam (L3.2)

**Mục tiêu:** chọn tiêu chí sắp xếp đúng; biết dùng phản ví dụ để thấy tham lam sai.

- **Bài tập:** `L3.2-01` / `L3.2-04` chọn hoạt động; `L3.2-02`, `L3.2-03` đổi tiền; `L3.2-06` phản ví dụ xu 400; `L3.2-07`, `L3.2-08` đổi tiền hữu hạn; `L3.2-05` ba lô (so sánh với tuần 12).
- **Luyện tập:**
  - Dễ: `P-L32-01`, `P-L32-05`.
  - Trung bình: `P-L32-02`, `P-L32-03`, `P-L32-04`, `P-L32-06` (dùng heap), `P-L32-08`, `P-L32-09`.
  - Khó: `P-L32-07` (stack đơn điệu), `P-L32-10`.

### Tuần 12: Quy hoạch động (L3.1)

**Mục tiêu:** định nghĩa trạng thái, công thức truy hồi, thứ tự điền bảng, cách truy vết nghiệm.

> Khai báo bảng là mảng 2 chiều (`int dp[20][20]`) để CodeLens hiện bảng và tô ô đang đọc/ghi. Giữ kích thước nhỏ, khoảng 6×6, khi xem trace.

| Ngày | Chủ đề | Ví dụ / Bài tập | Luyện tập |
| --- | --- | --- | --- |
| 1 | DP 1 chiều | `L3.1-03` Fibonacci có lưu trữ | `P-L31-13`, `P-L31-14`, `P-L31-01`, `P-L31-15`, `P-L31-06` |
| 2 | Đếm cách | `L3.1-01` bottom-up và `L3.1-02` top-down | `P-L31-16`, `P-L31-05` lưới có vật cản |
| 3 | Đoạn con / LIS | `L3.1-04` LIS, `L3.1-09` | `B-P1` (Kadane), `P-L31-18` |
| 4 | Ba lô | `L3.1-05` ba lô 0/1 (xem bảng 2D) | `P-L31-10`, `P-L31-11` truy vết, `P-L31-17`, `P-L31-02`, `P-L31-04` |
| 5 | Hai xâu | `L3.1-06` LCS, `L3.1-10` | `P-L31-12`, `P-L31-03` edit distance |
| 6 | Bảng 2D nâng cao | `L3.1-07` RobotCam, `L3.1-08` | `P-L31-07`, `P-L31-08`, `P-L31-09` |
| 7 | Nâng cao (tùy chọn) | `L3.1-11` nhân ma trận | `P-L31-19`, `P-L31-20`, `P-L31-21` |

- **Kiểm tra:** với mỗi bài DP, viết ra 4 dòng *trạng thái, truy hồi, giá trị khởi đầu, đáp án nằm ở ô nào* trước khi code.

### Tuần 13: Xâu ký tự và đồ thị (MR1, MR3, chương mở rộng)

**Xâu (3 ngày):** Dễ `P-MR1-01`, `P-MR1-02`, `P-MR1-03`. Trung bình `P-MR1-04`, `P-MR1-05` tìm mẫu, `P-MR1-06` nhân số lớn. Khó `P-MR1-07` (prefix function / KMP).

**Đồ thị (4 ngày):**

- Biểu diễn đồ thị bằng **ma trận kề** `int a[10][10]` khi muốn xem trên CodeLens. Ma trận được vẽ như bảng. Tự cài queue bằng mảng cho BFS.
- Dễ: `P-MR3-01` thành phần liên thông (DFS), `P-MR3-02` BFS.
- Trung bình: `P-MR3-03` đồ thị hai phía, `P-MR3-04` sắp xếp tô-pô, `P-MR3-05` Dijkstra, `P-MR3-06` cây khung nhỏ nhất.
- Khó: `P-MR3-07` đếm cầu.
- Ôn lại `B-P3` (đếm đảo) và `P-L5-02` (quân mã) theo góc nhìn BFS/DFS trên lưới.

---

## Tuần 14: Tổng ôn và thi thử

1. **Đề A** và **Đề B** ở chế độ thi có giám sát (toàn màn hình, tính giờ). Ghi lại bài sai.
2. Dùng ô chọn chương và độ khó để tạo đề luyện tập ngẫu nhiên: 3 bài Trung bình trộn các chương, 90 phút.
3. Với mỗi bài sai: mở lại bằng chế độ trực quan, chạy với test nhỏ nhất làm sai, đi từng bước tìm dòng sai.
4. Làm hết các bài **Khó** còn lại, mỗi ngày 1–2 bài.

---

## Theo dõi tiến độ

Đánh dấu khi hoàn thành:

- [ ] Tuần 1: L1, tối thiểu 6 bài `P-L1`
- [ ] Tuần 2: L7, 4 thuật toán tự viết lại được
- [ ] Tuần 3: L9, tìm nhị phân đúng mọi biên
- [ ] Tuần 4: Đệ quy, 6 bài Dễ `P-L2-10…15`
- [ ] Tuần 5: Quay lui, hoán vị/tổ hợp/N hậu
- [ ] Tuần 6: Merge/Quick, thi thử Đề A
- [ ] Tuần 7: DSLK, `A-P3` không xem lời giải
- [ ] Tuần 8: Stack/Queue, stack đơn điệu
- [ ] Tuần 9: Cây/BST, xóa nút 3 trường hợp
- [ ] Tuần 10: Heap tự cài bằng mảng
- [ ] Tuần 11: Tham lam, 1 phản ví dụ tự tìm
- [ ] Tuần 12: Quy hoạch động, ba lô và LCS có truy vết
- [ ] Tuần 13: Xâu và đồ thị, BFS/DFS/Dijkstra
- [ ] Tuần 14: Đề A + Đề B ≥ 80% điểm

**Tiêu chí qua mỗi tuần:** làm xong toàn bộ bài Dễ, ít nhất 60% bài Trung bình, và tự viết lại được ít nhất một ví dụ chính mà không xem code mẫu.
