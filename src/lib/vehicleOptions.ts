const MIN_VEHICLE_YEAR = 1990;

/** Current calendar year, used as the default year on new vehicles. */
export const CURRENT_VEHICLE_YEAR = String(new Date().getFullYear());

/** Selectable vehicle years, newest first, up to next year (e.g. 2027 … 1990). */
export const VEHICLE_YEAR_OPTIONS: string[] = (() => {
  const maxYear = Number(CURRENT_VEHICLE_YEAR) + 1;
  const years: string[] = [];
  for (let year = maxYear; year >= MIN_VEHICLE_YEAR; year -= 1) {
    years.push(String(year));
  }
  return years;
})();
