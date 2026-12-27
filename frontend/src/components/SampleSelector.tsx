import { Sample, SAMPLES } from '../data/samples';

/** Chọn một mẫu chỉ mở bản xem trước, không đụng tới code đang viết. */
export function SampleSelector({ onSelect }: { onSelect: (sample: Sample) => void }) {
  return (
    <select aria-label="Chọn bài mẫu" className="nav-link" value=""
      onChange={e => {
        const sample = SAMPLES.find(s => s.id === e.target.value);
        if (sample) onSelect(sample);
      }}>
      <option value="" disabled hidden>Bài mẫu</option>
      {SAMPLES.map(s => <option key={s.id} value={s.id} title={s.description}>{s.name}</option>)}
    </select>
  );
}
