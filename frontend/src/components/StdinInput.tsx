interface StdinInputProps {
  value: string;
  onChange: (value: string) => void;
}

export function StdinInput({ value, onChange }: StdinInputProps) {
  return <>
    <label htmlFor="stdin">Dữ liệu nhập (stdin)</label>
    <textarea id="stdin" placeholder="Nhập dữ liệu cho cin, đúng thứ tự chương trình đọc" spellCheck={false} value={value} onChange={e => onChange(e.target.value)} />
  </>;
}
