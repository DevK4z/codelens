// Chạy trong Safe Exam Browser (SEB): SEB tự khóa máy ở chế độ kiosk (toàn màn hình, chặn chuyển ứng dụng,
// chặn phím tắt hệ thống), nên phòng thi không cần — và trong SEB thường không thể — gọi Fullscreen API.
// Nhận diện bằng JavaScript API mà SEB 3.x tiêm vào trang (window.SafeExamBrowser) hoặc đuôi "SEB/<phiên bản>"
// SEB thêm vào User-Agent. Cả hai giả được, nên bằng chứng nằm ở sebProof: máy chủ kiểm tra mã băm của khóa cấu hình.

export interface SebHost {
  navigator?: { userAgent?: string };
  SafeExamBrowser?: { version?: string } | unknown;
}

const SEB_UA = /\bSEB\/(\d[\w.]*)/;

export function isSafeExamBrowser(host: SebHost | undefined = typeof window === 'undefined' ? undefined : window as unknown as SebHost): boolean {
  if (!host) return false;
  return !!host.SafeExamBrowser || SEB_UA.test(host.navigator?.userAgent ?? '');
}

/** Phiên bản SEB nếu biết được, ví dụ "3.7.3". */
export function sebVersion(host: SebHost | undefined = typeof window === 'undefined' ? undefined : window as unknown as SebHost): string | null {
  if (!host) return null;
  const api = host.SafeExamBrowser as { version?: unknown } | undefined;
  if (api && typeof api.version === 'string' && api.version) return api.version.replace(/^SEB_\w+_/, '');
  return SEB_UA.exec(host.navigator?.userAgent ?? '')?.[1] ?? null;
}

interface SebSecurity {
  configKey?: unknown;
  browserExamKey?: unknown;
  updateKeys?: (done: () => void) => void;
}

/**
 * Bằng chứng gửi máy chủ khi bắt đầu thi: địa chỉ trang và SHA-256(địa chỉ + khóa) do SEB tính. Trang không
 * bao giờ thấy khóa nên trình duyệt thường giả làm SEB không tạo được mã băm đúng.
 * https://safeexambrowser.org/developer/seb-config-key.html
 */
export async function sebProof(host: (SebHost & { location?: { href: string } }) | undefined = typeof window === 'undefined' ? undefined : window as unknown as SebHost & { location: Location }) {
  if (!host?.location || !isSafeExamBrowser(host)) return undefined;
  const security = (host.SafeExamBrowser as { security?: SebSecurity } | undefined)?.security;
  // Bản SEB cũ chỉ điền khóa sau khi được gọi.
  if (security?.updateKeys) {
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, 2000);
      try { security.updateKeys!(() => { clearTimeout(timer); resolve(); }); } catch { clearTimeout(timer); resolve(); }
    });
  }
  const hashes = [security?.configKey, security?.browserExamKey].filter((x): x is string => typeof x === 'string' && x !== '');
  return { url: host.location.href.split('#')[0], hashes };
}

/**
 * Trang mà khi được mở, SEB tự thoát (khóa quitURL trong tệp cấu hình seb/codelens.seb). Phải khớp đúng
 * từng ký tự với quitURL trong tệp đó.
 */
export const SEB_QUIT_URL = 'https://devk4z.github.io/codelens/seb-quit.html';
