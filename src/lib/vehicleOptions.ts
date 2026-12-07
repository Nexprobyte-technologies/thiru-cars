/** Text pre-filled in the Add Car year field; the rest of the year is typed manually. */
export const DEFAULT_VEHICLE_YEAR = '20';

/** Owner choices used by the Add / Edit Car forms and ownership filters. */
export const OWNER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '1', label: '1st Owner' },
  { value: '2', label: '2nd Owner' },
  { value: '3', label: '3rd Owner' },
  { value: '4', label: '4th Owner' },
  { value: '5', label: '5th Owner' },
];

/** Converts a stored owner value such as "4" into "4th Owner". */
export function formatOwnerLabel(owner: string | number | null | undefined): string {
  const raw = String(owner ?? '').trim();
  if (!raw) return '—';
  const option = OWNER_OPTIONS.find((item) => item.value === raw);
  return option ? option.label : raw;
}

/** Tyre condition choices used by the Add / Edit Car forms. */
export const TYRE_CONDITION_OPTIONS: string[] = ['New', 'Good', 'Average', 'Flat'];

/** Insurance status choices used by the Add / Edit Car forms. */
export const INSURANCE_STATUS_OPTIONS: string[] = ['Live', 'Lapse', 'Third Party'];
