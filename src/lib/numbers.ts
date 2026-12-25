/** A number as a person types it: a point for the decimal, commas only between whole groups of three; NaN when it is none. */
export function readNumber(text: string): number {
  const t = text.trim().replace(/−/g, '-');
  const grouped = /^[-+]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t);
  return grouped || /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t.replace(/,/g, '')) : NaN;
}
