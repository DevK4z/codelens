// Tách khỏi examStore để trang chính kiểm tra được phiên thi mà không phải tải cả phòng thi.
// v2: đề và đồng hồ do máy chủ giữ. Phiên của v1 (đề nằm trong trang) không mở lại được.
export const EXAM_SESSION_KEY = 'codelens.exam-session.v2';

/** Có vẻ còn phiên thi chưa nộp. Phòng thi mới kiểm tra đầy đủ (loadSession). */
export function hasOpenExam(): boolean {
  try {
    const s = JSON.parse(window.localStorage.getItem(EXAM_SESSION_KEY) ?? 'null');
    return !!s && typeof s.endsAt === 'number' && typeof s.submittedAt !== 'number';
  } catch { return false; }
}
