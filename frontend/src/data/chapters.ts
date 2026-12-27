/** Tên chương và tuyến của chương, cùng cách chia màu với bản đồ ở trang Lộ trình. */
export type LineId = 'base' | 'rec' | 'ds' | 'algo' | 'graph';

export const CHAPTER_LINES: Record<string, { name: string; line: LineId }> = {
  L1: { name: 'Độ phức tạp', line: 'base' },
  L2: { name: 'Đệ quy', line: 'rec' },
  'L3.1': { name: 'Quy hoạch động', line: 'algo' },
  'L3.2': { name: 'Tham lam', line: 'algo' },
  L4: { name: 'Danh sách liên kết', line: 'ds' },
  L5: { name: 'Stack và Queue', line: 'ds' },
  L6: { name: 'Cây', line: 'ds' },
  L7: { name: 'Sắp xếp', line: 'base' },
  L8: { name: 'Merge Sort và Quick Sort', line: 'rec' },
  L9: { name: 'Tìm kiếm và bảng băm', line: 'base' },
};

export const chapterName = (id: string) => CHAPTER_LINES[id]?.name ?? 'Chương khác';
export const lineColor = (id: string) => `var(--line-${CHAPTER_LINES[id]?.line ?? 'graph'})`;

/** Bỏ dấu để gõ "sap xep" vẫn tìm ra "Sắp xếp". */
export const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
