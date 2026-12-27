/** Một ga trên tuyến, cũng là chiếc kính lúp: vòng tròn là chỗ chương trình đang dừng, tay cầm là đường đi tiếp. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M2 27h5.2a4 4 0 0 0 2.8-1.2l4-4" stroke="var(--go)" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="19" cy="13" r="9.75" stroke="currentColor" strokeWidth="4.5" />
      <circle cx="19" cy="13" r="3.25" fill="var(--go)" />
    </svg>
  );
}
