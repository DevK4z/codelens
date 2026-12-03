// Ngân hàng câu hỏi lý thuyết (trắc nghiệm 4 lựa chọn) cho phần thi lý thuyết, soạn theo slide bài giảng.
// L8: Merge Sort (Bài 28) & Quick Sort (Bài 29). L9: Tìm kiếm tuần tự (Bài 24), Tìm kiếm nhị phân (Bài 25), Bảng băm (Bài 26).
// Câu có kết quả tính toán (trộn, phân hoạch, tìm nhị phân, băm) đã được kiểm tra bằng cách chạy đúng code trong slide.
import type { Difficulty } from './exams.ts';

export interface TheoryQuestion {
  id: string;
  chapter: string;
  difficulty: Difficulty;
  prompt: string;
  /** Đoạn code minh họa (Python như trong slide), nếu có. */
  code?: string;
  /** Đúng 4 lựa chọn; thứ tự hiển thị được xáo theo từng phiên thi. */
  options: string[];
  /** Chỉ số lựa chọn đúng trong `options`. */
  answer: number;
  explanation: string;
}

const MERGE_CODE = `def merge(A, B):
    i = j = 0
    out = []
    while i < len(A) and j < len(B):
        if A[i] <= B[j]:
            out.append(A[i]); i += 1
        else:
            out.append(B[j]); j += 1
    return out + A[i:] + B[j:]`;

const PARTITION_CODE = `def partition(S, low, high):
    pivotitem = S[low]
    j = low
    for i in range(low + 1, high + 1):
        if S[i] < pivotitem:
            j += 1
            S[i], S[j] = S[j], S[i]
    pivotpoint = j
    S[low], S[pivotpoint] = S[pivotpoint], S[low]
    return pivotpoint`;

const BIN_SEARCH_CODE = `def bin_search(nums, x):
    low, high = 0, len(nums) - 1
    while low <= high:
        mid = (low + high) // 2
        if nums[mid] == x:
            return mid
        elif nums[mid] > x:
            high = mid - 1
        else:
            low = mid + 1
    return -1

nums = [10, 12, 13, 14, 18, 20, 25, 27, 30, 35, 40, 45, 47]`;

const SEQ_SEARCH_CODE = `def seq_search(nums, x):
    for i in range(len(nums)):
        if nums[i] == x:
            return i
    return -1

nums = [10, 12, 13, 14, 18, 20, 25, 27, 30, 35, 40, 45, 47]
print(seq_search(nums, 77))`;

const L8: TheoryQuestion[] = [
  {
    id: 'T8-01', chapter: 'L8', difficulty: 'easy',
    prompt: 'Merge sort được xây dựng theo chiến lược thiết kế thuật toán nào?',
    options: ['Chia để trị (divide and conquer)', 'Tham lam (greedy)', 'Quy hoạch động', 'Quay lui (backtracking)'],
    answer: 0,
    explanation: 'Merge sort chia dãy làm hai nửa, sắp xếp đệ quy từng nửa (trị) rồi trộn hai nửa đã sắp (kết hợp).',
  },
  {
    id: 'T8-02', chapter: 'L8', difficulty: 'easy',
    prompt: 'Độ phức tạp thời gian của merge sort trong cả trường hợp tốt nhất, trung bình và xấu nhất là?',
    options: ['O(n log n)', 'O(n²)', 'O(n)', 'O(log n)'],
    answer: 0,
    explanation: 'Luôn có khoảng log n tầng chia, mỗi tầng trộn tổng cộng n phần tử, nên là O(n log n) với mọi dữ liệu vào.',
  },
  {
    id: 'T8-03', chapter: 'L8', difficulty: 'easy',
    prompt: 'Merge sort (cài đặt trộn vào mảng phụ) cần bao nhiêu bộ nhớ phụ?',
    options: ['O(n)', 'O(1)', 'O(log n)', 'O(n²)'],
    answer: 0,
    explanation: 'Bước trộn cần một mảng tạm có kích thước bằng đoạn đang trộn, tức O(n) — nhược điểm chính của merge sort so với quick sort.',
  },
  {
    id: 'T8-04', chapter: 'L8', difficulty: 'easy',
    prompt: 'Hàm mergesort đệ quy dừng chia khi nào?',
    options: ['Khi dãy có không quá 1 phần tử (len(S) <= 1)', 'Khi dãy có đúng 2 phần tử', 'Khi dãy đã được sắp xếp', 'Khi đã chia đủ log n lần'],
    answer: 0,
    explanation: 'Dãy rỗng hoặc chỉ có 1 phần tử thì đã được sắp xếp, đó là trường hợp cơ sở của đệ quy.',
  },
  {
    id: 'T8-05', chapter: 'L8', difficulty: 'medium',
    prompt: 'Trộn hai dãy đã sắp xếp có m và n phần tử thì số phép so sánh nhiều nhất là bao nhiêu?',
    options: ['m + n − 1', 'm × n', 'm + n + 1', 'max(m, n)'],
    answer: 0,
    explanation: 'Mỗi phép so sánh đưa đúng một phần tử vào kết quả; khi một dãy hết thì phần còn lại được chép thẳng. Xấu nhất chỉ còn 1 phần tử cuối không cần so sánh: m + n − 1.',
  },
  {
    id: 'T8-06', chapter: 'L8', difficulty: 'medium',
    prompt: 'Với hàm merge bên dưới, trộn A = [10, 12, 20, 27] và B = [13, 15, 22, 25]. Phần tử thứ 5 được đưa vào kết quả là?',
    code: MERGE_CODE,
    options: ['20', '15', '22', '13'],
    answer: 0,
    explanation: 'Thứ tự đưa vào: 10, 12, 13, 15, 20, 22, 25, 27. Phần tử thứ 5 là 20.',
  },
  {
    id: 'T8-07', chapter: 'L8', difficulty: 'medium',
    prompt: 'Với hàm merge bên dưới, trộn A = [10, 12, 20, 27] và B = [13, 15, 22, 25] thực hiện bao nhiêu phép so sánh A[i] <= B[j]?',
    code: MERGE_CODE,
    options: ['7', '8', '4', '6'],
    answer: 0,
    explanation: 'Sau 7 phép so sánh, B hết phần tử (đã đưa 25), còn 27 của A được chép thẳng — đúng bằng m + n − 1 = 7.',
  },
  {
    id: 'T8-08', chapter: 'L8', difficulty: 'hard',
    prompt: 'Với hàm merge bên dưới, trộn A = [1, 2, 3, 4] và B = [5, 6, 7, 8] cần bao nhiêu phép so sánh?',
    code: MERGE_CODE,
    options: ['4', '7', '8', '1'],
    answer: 0,
    explanation: 'Mọi phần tử của A đều nhỏ hơn B[0] = 5: 4 phép so sánh đưa hết A vào, rồi B được chép thẳng. Đây là trường hợp tốt nhất: min(m, n) phép so sánh.',
  },
  {
    id: 'T8-09', chapter: 'L8', difficulty: 'medium',
    prompt: 'Trong hàm merge, vì sao dùng điều kiện A[i] <= B[j] (thay vì <)?',
    code: MERGE_CODE,
    options: ['Để hai phần tử bằng nhau giữ nguyên thứ tự ban đầu (sắp xếp ổn định)', 'Để chạy nhanh hơn', 'Để tránh truy cập ra ngoài mảng', 'Dùng < sẽ cho kết quả sai thứ tự'],
    answer: 0,
    explanation: 'Khi bằng nhau, lấy phần tử của nửa trái trước nên thứ tự tương đối của các khóa bằng nhau được giữ — merge sort là thuật toán ổn định. Dùng < vẫn sắp đúng nhưng mất tính ổn định.',
  },
  {
    id: 'T8-10', chapter: 'L8', difficulty: 'medium',
    prompt: 'Phiên bản mergesort2(S, low, high) dùng chỉ số low/high thay vì cắt lát S[:mid], S[mid:] nhằm mục đích gì?',
    options: ['Không tạo các danh sách con mới ở mỗi lần gọi đệ quy, đỡ tốn bộ nhớ', 'Giảm độ phức tạp xuống O(n)', 'Biến merge sort thành thuật toán tại chỗ hoàn toàn, không cần mảng phụ', 'Để có thể chọn chốt ngẫu nhiên'],
    answer: 0,
    explanation: 'Cắt lát tạo bản sao ở mỗi tầng đệ quy. Làm việc trên đoạn [low, high] của cùng một danh sách chỉ cần mảng tạm khi trộn; độ phức tạp vẫn O(n log n).',
  },
  {
    id: 'T8-11', chapter: 'L8', difficulty: 'hard',
    prompt: 'Trong merge2(S, low, mid, high), vòng lặp trộn dừng khi i > mid (nửa trái đã hết). Bước tiếp theo đúng là?',
    options: ['Chép phần còn lại S[j..high] vào mảng tạm', 'Chép phần còn lại S[i..mid] vào mảng tạm', 'Kết thúc luôn, không cần chép gì', 'Đổi chỗ S[low] và S[high]'],
    answer: 0,
    explanation: 'i > mid nghĩa là nửa trái đã đưa hết, nên các phần tử còn lại của nửa phải S[j..high] (đã sắp) được chép nối vào cuối.',
  },
  {
    id: 'T8-12', chapter: 'L8', difficulty: 'medium',
    prompt: 'Sắp xếp n = 8 phần tử bằng merge sort: dãy được chia đôi qua bao nhiêu tầng thì mọi dãy con chỉ còn 1 phần tử?',
    options: ['3', '8', '4', '2'],
    answer: 0,
    explanation: '8 → 4 → 2 → 1: cần log₂ 8 = 3 tầng chia.',
  },
  {
    id: 'T8-13', chapter: 'L8', difficulty: 'hard',
    prompt: 'Hệ thức truy hồi mô tả thời gian chạy của merge sort là?',
    options: ['T(n) = 2T(n/2) + Θ(n)', 'T(n) = T(n − 1) + Θ(n)', 'T(n) = 2T(n − 1) + 1', 'T(n) = T(n/2) + Θ(1)'],
    answer: 0,
    explanation: 'Hai lời gọi đệ quy trên nửa dãy cộng chi phí trộn tuyến tính; giải ra T(n) = Θ(n log n).',
  },
  {
    id: 'T8-14', chapter: 'L8', difficulty: 'easy',
    prompt: 'Trong hàm partition của bài giảng, phần tử chốt (pivot) được chọn là?',
    code: PARTITION_CODE,
    options: ['Phần tử đầu tiên của đoạn, S[low]', 'Phần tử cuối cùng của đoạn, S[high]', 'Phần tử ở giữa đoạn', 'Phần tử nhỏ nhất của đoạn'],
    answer: 0,
    explanation: 'pivotitem = S[low]: chốt là phần tử đầu đoạn đang xét.',
  },
  {
    id: 'T8-15', chapter: 'L8', difficulty: 'easy',
    prompt: 'Độ phức tạp thời gian của quick sort trong trường hợp xấu nhất là?',
    options: ['O(n²)', 'O(n log n)', 'O(n)', 'O(2ⁿ)'],
    answer: 0,
    explanation: 'Khi chốt luôn là phần tử nhỏ nhất (hoặc lớn nhất), mỗi lần phân hoạch chỉ bớt 1 phần tử: n + (n−1) + … + 1 = O(n²).',
  },
  {
    id: 'T8-16', chapter: 'L8', difficulty: 'medium',
    prompt: 'Độ phức tạp thời gian trung bình của quick sort là?',
    options: ['O(n log n)', 'O(n²)', 'O(n)', 'O(log n)'],
    answer: 0,
    explanation: 'Với dữ liệu ngẫu nhiên, chốt chia dãy tương đối cân bằng nên trung bình là O(n log n) — thực tế quick sort thường nhanh nhất trong các thuật toán so sánh.',
  },
  {
    id: 'T8-17', chapter: 'L8', difficulty: 'medium',
    prompt: 'Với cách chọn chốt là phần tử đầu tiên, quick sort rơi vào trường hợp xấu nhất khi dữ liệu vào là?',
    options: ['Dãy đã được sắp xếp (tăng dần hoặc giảm dần)', 'Dãy ngẫu nhiên', 'Dãy có mọi phần tử khác nhau', 'Dãy có số phần tử lẻ'],
    answer: 0,
    explanation: 'Dãy đã sắp thì chốt S[low] luôn là phần tử nhỏ nhất (hoặc lớn nhất), một phía phân hoạch rỗng, phía kia còn n − 1 phần tử.',
  },
  {
    id: 'T8-18', chapter: 'L8', difficulty: 'medium',
    prompt: 'Cách nào giúp quick sort tránh rơi vào trường hợp xấu nhất với dãy đã sắp xếp?',
    options: ['Chọn chốt ngẫu nhiên (hoặc trung vị của ba phần tử)', 'Luôn chọn phần tử đầu tiên làm chốt', 'Dùng thêm một mảng phụ kích thước n', 'Gọi đệ quy cho nửa lớn hơn trước'],
    answer: 0,
    explanation: 'Chốt ngẫu nhiên làm cho không có dữ liệu vào cụ thể nào luôn gây phân hoạch lệch; kỳ vọng thời gian là O(n log n).',
  },
  {
    id: 'T8-19', chapter: 'L8', difficulty: 'medium',
    prompt: 'Ưu điểm của quick sort so với merge sort về bộ nhớ là gì?',
    options: ['Sắp xếp tại chỗ, không cần mảng phụ kích thước n', 'Không cần đệ quy', 'Luôn đạt O(n log n) kể cả trường hợp xấu nhất', 'Là thuật toán sắp xếp ổn định'],
    answer: 0,
    explanation: 'partition chỉ hoán đổi các phần tử trong chính mảng; bộ nhớ phụ chỉ là ngăn xếp đệ quy. Quick sort không ổn định và xấu nhất vẫn O(n²).',
  },
  {
    id: 'T8-20', chapter: 'L8', difficulty: 'hard',
    prompt: 'Chạy partition(S, 0, 6) với S = [15, 10, 12, 20, 25, 13, 22]. Sau khi hàm kết thúc, S và giá trị trả về là?',
    code: PARTITION_CODE,
    options: [
      'S = [13, 10, 12, 15, 25, 20, 22], trả về 3',
      'S = [10, 12, 13, 15, 20, 22, 25], trả về 3',
      'S = [13, 10, 12, 15, 20, 25, 22], trả về 3',
      'S = [12, 10, 13, 15, 25, 20, 22], trả về 2',
    ],
    answer: 0,
    explanation: 'Chốt 15. Các phần tử nhỏ hơn 15 (10, 12, 13) lần lượt được đổi lên đầu: [15, 10, 12, 13, 25, 20, 22], j = 3. Cuối cùng đổi S[0] với S[3]: [13, 10, 12, 15, 25, 20, 22], pivotpoint = 3.',
  },
  {
    id: 'T8-21', chapter: 'L8', difficulty: 'hard',
    prompt: 'Chạy partition(S, 0, 9) với S = [21, 15, 3, 9, 21, 6, 27, 4, 10, 16]. Hàm trả về pivotpoint bằng bao nhiêu?',
    code: PARTITION_CODE,
    options: ['7', '6', '8', '5'],
    answer: 0,
    explanation: 'Chốt 21; có 7 phần tử nhỏ hơn hẳn 21 (15, 3, 9, 6, 4, 10, 16), còn 21 thứ hai không < 21 nên ở lại phía phải. Kết quả S = [16, 15, 3, 9, 6, 4, 10, 21, 27, 21], pivotpoint = 7.',
  },
  {
    id: 'T8-22', chapter: 'L8', difficulty: 'medium',
    prompt: 'Sau khi partition trả về pivotpoint trên đoạn [low, high], quick sort gọi đệ quy thế nào?',
    options: [
      'quicksort(S, low, pivotpoint − 1) và quicksort(S, pivotpoint + 1, high)',
      'quicksort(S, low, pivotpoint) và quicksort(S, pivotpoint, high)',
      'quicksort(S, low, pivotpoint) và quicksort(S, pivotpoint + 1, high)',
      'Chỉ gọi quicksort(S, low, pivotpoint − 1)',
    ],
    answer: 0,
    explanation: 'Chốt đã nằm đúng vị trí cuối cùng nên bị loại khỏi cả hai lời gọi đệ quy.',
  },
  {
    id: 'T8-23', chapter: 'L8', difficulty: 'hard',
    prompt: 'Hệ thức truy hồi cho trường hợp xấu nhất của quick sort là?',
    options: ['T(n) = T(n − 1) + Θ(n)', 'T(n) = 2T(n/2) + Θ(n)', 'T(n) = T(n/2) + Θ(n)', 'T(n) = 2T(n − 1) + Θ(1)'],
    answer: 0,
    explanation: 'Phân hoạch tốn Θ(n) và một phía rỗng, phía kia còn n − 1 phần tử; giải ra Θ(n²).',
  },
  {
    id: 'T8-24', chapter: 'L8', difficulty: 'medium',
    prompt: 'Trong hai thuật toán merge sort và quick sort (cài đặt như bài giảng), thuật toán nào là sắp xếp ổn định?',
    options: ['Chỉ merge sort', 'Chỉ quick sort', 'Cả hai', 'Không thuật toán nào'],
    answer: 0,
    explanation: 'merge giữ thứ tự khóa bằng nhau nhờ <=; partition hoán đổi phần tử ở xa nhau nên có thể đảo thứ tự các khóa bằng nhau (như hai số 21 ở câu phân hoạch).',
  },
];

const L9: TheoryQuestion[] = [
  {
    id: 'T9-01', chapter: 'L9', difficulty: 'easy',
    prompt: 'Tìm kiếm tuần tự trên danh sách n phần tử, trường hợp xấu nhất cần bao nhiêu phép so sánh?',
    options: ['n', 'n/2', 'log₂ n', '1'],
    answer: 0,
    explanation: 'Phần tử cần tìm nằm cuối danh sách hoặc không có trong danh sách: phải so sánh với cả n phần tử.',
  },
  {
    id: 'T9-02', chapter: 'L9', difficulty: 'easy',
    prompt: 'Trường hợp tốt nhất của tìm kiếm tuần tự có độ phức tạp là?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'],
    answer: 0,
    explanation: 'Phần tử cần tìm nằm ngay vị trí đầu tiên: chỉ cần 1 phép so sánh.',
  },
  {
    id: 'T9-03', chapter: 'L9', difficulty: 'medium',
    prompt: 'Giả sử phần tử cần tìm chắc chắn có trong danh sách N phần tử và nằm ở mỗi vị trí với xác suất như nhau. Số phép so sánh trung bình của tìm kiếm tuần tự là?',
    options: ['(N + 1) / 2', 'N', 'N / 4', 'log₂ N'],
    answer: 0,
    explanation: 'Trung bình (1 + 2 + … + N) / N = (N + 1) / 2, vẫn là O(N).',
  },
  {
    id: 'T9-04', chapter: 'L9', difficulty: 'medium',
    prompt: 'Đoạn code bên dưới in ra gì?',
    code: SEQ_SEARCH_CODE,
    options: ['-1', '13', '12', 'None'],
    answer: 0,
    explanation: '77 không có trong danh sách: vòng lặp duyệt hết 13 phần tử rồi hàm trả về -1.',
  },
  {
    id: 'T9-05', chapter: 'L9', difficulty: 'easy',
    prompt: 'Điều kiện bắt buộc để áp dụng tìm kiếm nhị phân là?',
    options: ['Danh sách đã được sắp xếp', 'Danh sách không có phần tử trùng', 'Số phần tử là số chẵn', 'Danh sách được cài bằng danh sách liên kết'],
    answer: 0,
    explanation: 'Chỉ khi dãy đã sắp, so sánh x với phần tử giữa mới cho biết nên bỏ nửa trái hay nửa phải.',
  },
  {
    id: 'T9-06', chapter: 'L9', difficulty: 'easy',
    prompt: 'Độ phức tạp thời gian của tìm kiếm nhị phân là?',
    options: ['O(log n)', 'O(n)', 'O(1)', 'O(n log n)'],
    answer: 0,
    explanation: 'Mỗi bước loại một nửa số phần tử còn lại nên sau khoảng log₂ n bước là xong.',
  },
  {
    id: 'T9-07', chapter: 'L9', difficulty: 'medium',
    prompt: 'Trong bin_search, khi nums[mid] > x thì cập nhật thế nào?',
    code: BIN_SEARCH_CODE,
    options: ['high = mid − 1', 'low = mid + 1', 'high = mid', 'low = mid'],
    answer: 0,
    explanation: 'nums[mid] lớn hơn x nên x (nếu có) nằm bên trái mid; bỏ cả mid vì đã so sánh xong.',
  },
  {
    id: 'T9-08', chapter: 'L9', difficulty: 'hard',
    prompt: 'Gọi bin_search(nums, 18) với code bên dưới. Dãy giá trị của mid qua các vòng lặp là?',
    code: BIN_SEARCH_CODE,
    options: ['6, 2, 4', '6, 3, 4', '6, 2, 3, 4', '6, 4'],
    answer: 0,
    explanation: 'low=0, high=12 → mid=6 (25 > 18) → high=5 → mid=2 (13 < 18) → low=3 → mid=4 (18 = 18), trả về 4.',
  },
  {
    id: 'T9-09', chapter: 'L9', difficulty: 'hard',
    prompt: 'Gọi bin_search(nums, 37) với code bên dưới. Dãy giá trị của mid qua các vòng lặp là?',
    code: BIN_SEARCH_CODE,
    options: ['6, 9, 11, 10', '6, 9, 10', '6, 9, 11, 12', '6, 10, 11'],
    answer: 0,
    explanation: 'mid=6 (25 < 37) → low=7, mid=9 (35 < 37) → low=10, mid=11 (45 > 37) → high=10, mid=10 (40 > 37) → high=9 < low, trả về -1.',
  },
  {
    id: 'T9-10', chapter: 'L9', difficulty: 'medium',
    prompt: 'Tìm kiếm nhị phân trên danh sách đã sắp xếp có 1000 phần tử cần nhiều nhất bao nhiêu vòng lặp?',
    options: ['10', '1000', '500', '100'],
    answer: 0,
    explanation: 'Số vòng nhiều nhất là ⌊log₂ n⌋ + 1 = ⌊9,97⌋ + 1 = 10 (2¹⁰ = 1024 ≥ 1000).',
  },
  {
    id: 'T9-11', chapter: 'L9', difficulty: 'medium',
    prompt: 'Vì sao tìm kiếm nhị phân không hiệu quả trên danh sách liên kết đơn?',
    options: [
      'Không truy cập được phần tử giữa trong O(1), phải duyệt từ đầu',
      'Danh sách liên kết không thể sắp xếp được',
      'Danh sách liên kết không lưu được số nguyên',
      'Tìm kiếm nhị phân cần đúng 2ⁿ phần tử',
    ],
    answer: 0,
    explanation: 'Mỗi lần lấy phần tử giữa trên danh sách liên kết tốn O(n) bước duyệt, làm mất lợi thế O(log n).',
  },
  {
    id: 'T9-12', chapter: 'L9', difficulty: 'medium',
    prompt: 'Hàm find_largest tìm phần tử lớn nhất trong danh sách n phần tử (chưa sắp xếp) bằng cách duyệt một lượt. Số phép so sánh là?',
    options: ['n − 1', 'n', 'n / 2', 'log₂ n'],
    answer: 0,
    explanation: 'Lấy phần tử đầu làm giá trị lớn nhất tạm thời rồi so sánh với n − 1 phần tử còn lại.',
  },
  {
    id: 'T9-13', chapter: 'L9', difficulty: 'medium',
    prompt: 'Bài toán thả trứng: tòa nhà có n tầng và chỉ có 1 quả trứng. Chiến lược duy nhất chắc chắn tìm được tầng cao nhất không vỡ là?',
    options: [
      'Thả lần lượt từ tầng 1 lên trên — O(n) lần thử',
      'Thả ở tầng giữa rồi chia đôi — O(log n) lần thử',
      'Thả cách 10 tầng một lần — O(√n) lần thử',
      'Thả ngẫu nhiên — O(1) lần thử',
    ],
    answer: 0,
    explanation: 'Chỉ có 1 quả trứng: vỡ là hết trứng nên không được bỏ qua tầng nào, phải thử tuần tự từ dưới lên.',
  },
  {
    id: 'T9-14', chapter: 'L9', difficulty: 'medium',
    prompt: 'Bài toán thả trứng với tòa nhà 100 tầng và không giới hạn số trứng. Dùng chiến lược tìm kiếm nhị phân, trường hợp xấu nhất cần bao nhiêu lần thử?',
    options: ['7', '10', '14', '50'],
    answer: 0,
    explanation: 'Có 101 khả năng (tầng an toàn cao nhất từ 0 đến 100); mỗi lần thử chia đôi nên cần ⌈log₂ 101⌉ = 7 lần.',
  },
  {
    id: 'T9-15', chapter: 'L9', difficulty: 'hard',
    prompt: 'Bài toán thả trứng với 100 tầng và 2 quả trứng: số lần thử tối thiểu trong trường hợp xấu nhất là?',
    options: ['14', '7', '10', '50'],
    answer: 0,
    explanation: 'Quả thứ nhất thả ở các tầng 14, 27, 39, … (bước giảm dần 14, 13, 12, …); quả thứ hai thử tuần tự trong khoảng còn lại. Cần k nhỏ nhất với k(k+1)/2 ≥ 100, tức k = 14.',
  },
  {
    id: 'T9-16', chapter: 'L9', difficulty: 'easy',
    prompt: 'Bảng băm cho phép tìm kiếm, thêm theo khóa với thời gian trung bình là?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    answer: 0,
    explanation: 'Hàm băm tính thẳng vị trí ô chứa khóa; khi ít đụng độ, mỗi thao tác chỉ tốn thời gian hằng số.',
  },
  {
    id: 'T9-17', chapter: 'L9', difficulty: 'easy',
    prompt: 'Vai trò của hàm băm (hash function) trong bảng băm là?',
    options: ['Biến khóa thành chỉ số ô (bucket) trong bảng', 'Sắp xếp các khóa trong bảng', 'Mã hóa dữ liệu để bảo mật', 'Đếm số phần tử trong bảng'],
    answer: 0,
    explanation: 'Hàm băm ánh xạ khóa sang một chỉ số trong khoảng [0, kích thước bảng − 1]; put và get đều dùng chỉ số này.',
  },
  {
    id: 'T9-18', chapter: 'L9', difficulty: 'medium',
    prompt: 'Hàm băm cộng mã ASCII các ký tự rồi lấy dư cho 8. Tổng mã ASCII của chuỗi "The Little Prince" là 1584. Chuỗi này vào ô số mấy?',
    options: ['0', '4', '1', '8'],
    answer: 0,
    explanation: '1584 = 8 × 198, nên 1584 % 8 = 0. (Không có ô 8 vì chỉ số chạy từ 0 đến 7.)',
  },
  {
    id: 'T9-19', chapter: 'L9', difficulty: 'medium',
    prompt: 'Bảng băm 8 ô với h(k) = k % 8. Thêm lần lượt các khóa 1837 và 1133. Điều gì xảy ra?',
    options: [
      'Cả hai cùng vào ô 5 — xảy ra đụng độ (collision)',
      '1837 vào ô 5, 1133 vào ô 3',
      '1837 vào ô 7, 1133 vào ô 3',
      'Cả hai cùng vào ô 1 — xảy ra đụng độ (collision)',
    ],
    answer: 0,
    explanation: '1837 = 8 × 229 + 5 và 1133 = 8 × 141 + 5: hai khóa khác nhau có cùng giá trị băm 5.',
  },
  {
    id: 'T9-20', chapter: 'L9', difficulty: 'medium',
    prompt: 'Cách xử lý đụng độ mà mỗi ô của bảng băm giữ một danh sách các phần tử có cùng giá trị băm gọi là?',
    options: ['Nối chuỗi (separate chaining)', 'Dò tuyến tính (linear probing)', 'Tìm kiếm nhị phân', 'Băm lại toàn bộ bảng sau mỗi lần thêm'],
    answer: 0,
    explanation: 'Với chaining, các khóa đụng độ được nối vào danh sách của cùng một ô; tìm kiếm duyệt danh sách ngắn đó.',
  },
  {
    id: 'T9-21', chapter: 'L9', difficulty: 'hard',
    prompt: 'Điểm yếu của hàm băm "cộng mã ASCII các ký tự" là gì?',
    options: [
      'Các chuỗi là hoán vị của nhau (ví dụ "abc" và "cab") luôn có cùng giá trị băm',
      'Không tính được với chuỗi có chữ hoa',
      'Có thể cho kết quả âm',
      'Chạy mất O(n²) với chuỗi dài n',
    ],
    answer: 0,
    explanation: 'Phép cộng không phụ thuộc thứ tự ký tự nên mọi hoán vị đều đụng độ; hàm băm tốt nên gán trọng số theo vị trí ký tự.',
  },
  {
    id: 'T9-22', chapter: 'L9', difficulty: 'easy',
    prompt: 'Dùng từ điển (bảng băm) tra giá trị các ký hiệu La Mã, số XLIX có giá trị bao nhiêu?',
    options: ['49', '51', '59', '41'],
    answer: 0,
    explanation: 'XL = 50 − 10 = 40, IX = 10 − 1 = 9, tổng 49.',
  },
  {
    id: 'T9-23', chapter: 'L9', difficulty: 'medium',
    prompt: 'Khi đổi số La Mã sang số nguyên bằng cách duyệt từ trái sang phải, quy tắc đúng là?',
    options: [
      'Ký hiệu nhỏ hơn ký hiệu đứng ngay sau thì trừ, ngược lại thì cộng',
      'Luôn cộng giá trị mọi ký hiệu',
      'Ký hiệu lớn hơn ký hiệu đứng ngay sau thì trừ, ngược lại thì cộng',
      'Chỉ cộng ký hiệu đầu tiên và cuối cùng',
    ],
    answer: 0,
    explanation: 'Ví dụ IV: I (1) < V (5) nên trừ 1, rồi cộng 5 → 4.',
  },
  {
    id: 'T9-24', chapter: 'L9', difficulty: 'hard',
    prompt: 'Số La Mã MCMXCIX có giá trị bao nhiêu?',
    options: ['1999', '2199', '1899', '2001'],
    answer: 0,
    explanation: 'M = 1000, CM = 900, XC = 90, IX = 9: 1000 + 900 + 90 + 9 = 1999.',
  },
  {
    id: 'T9-25', chapter: 'L9', difficulty: 'hard',
    prompt: 'Số La Mã MCDXLIV có giá trị bao nhiêu?',
    options: ['1444', '1644', '1446', '1464'],
    answer: 0,
    explanation: 'M = 1000, CD = 400, XL = 40, IV = 4: 1444.',
  },
];

export const THEORY_BANK: TheoryQuestion[] = [...L8, ...L9];

export const THEORY_MAP = new Map(THEORY_BANK.map(q => [q.id, q]));
