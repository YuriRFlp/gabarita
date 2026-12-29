const SHARE = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/**
 * Priority, urgency, exam weights and contributions as a pt-BR percentage ("98%", "2,5%"): at most
 * one decimal, no trailing zeros. Display only; the domain keeps 0..1 and sorts on the exact value.
 */
export function formatShare(value: number): string {
  return SHARE.format(value);
}

/** 'YYYY-MM-DD' as dd/mm/aaaa, without going through a Date: a calendar day has no time zone. */
export function formatCalendarDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

/** "1 cargo", "3 cargos". */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
