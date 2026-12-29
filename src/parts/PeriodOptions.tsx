import type { periodsOf } from '../filters.ts';

/** The periods to pick from, for the race and the recap. */
export function PeriodOptions({ entries, past }: ReturnType<typeof periodsOf>) {
  const options = (some: typeof entries) => some.map(([value, name]) => <option key={value} value={value}>{name}</option>);
  return <>{options(entries)}{past.length > 0 && <optgroup label="Earlier seasons">{options(past)}</optgroup>}</>;
}
