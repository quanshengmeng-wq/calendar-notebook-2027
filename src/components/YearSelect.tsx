import { MAX_YEAR, MIN_YEAR } from '../lib/date';

const YEARS = Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i);

interface YearSelectProps {
  value: number;
  onChange: (year: number) => void;
  ariaLabel?: string;
  className?: string;
}

/** Year picker covering every supported year (1900–2100). */
export function YearSelect({ value, onChange, ariaLabel, className = 'year-select' }: YearSelectProps) {
  return (
    <select className={className} aria-label={ariaLabel} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {YEARS.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  );
}
