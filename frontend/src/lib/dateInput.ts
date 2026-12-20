const GU_DIGITS = ['૦', '૧', '૨', '૩', '૪', '૫', '૬', '૭', '૮', '૯'];

export function toAsciiDigits(str: string): string {
  return str.replace(/[૦-૯]/g, (d) => String(GU_DIGITS.indexOf(d)));
}

export function formatDigitsLocale(str: string, lang: 'gu' | 'en'): string {
  if (lang !== 'gu') return str;
  return str.replace(/[0-9]/g, (d) => GU_DIGITS[Number(d)]);
}

export function isoToDisplayDDMMYYYY(iso: string, lang: 'gu' | 'en'): string {
  const clean = (iso || '').split('T')[0];
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const raw = `${m[3]}/${m[2]}/${m[1]}`;
  return formatDigitsLocale(raw, lang);
}

export function applyDateMask(raw: string): string {
  const digits = toAsciiDigits(raw).replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function parseDDMMYYYYToIso(
  input: string,
  minDate?: string,
  maxDate?: string
): { iso: string | null; error?: 'format' | 'range' } {
  const ascii = toAsciiDigits(input).trim();
  const m = ascii.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return { iso: null, error: 'format' };
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || yyyy < 1900 || yyyy > 2100) {
    return { iso: null, error: 'format' };
  }
  const daysInMonth = new Date(yyyy, mm, 0).getDate();
  if (dd > daysInMonth) return { iso: null, error: 'format' };
  const iso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  if (minDate && iso < minDate) return { iso: null, error: 'range' };
  if (maxDate && iso > maxDate) return { iso: null, error: 'range' };
  return { iso };
}

export function getIstTodayIso(): string {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return `${ist.getFullYear()}-${String(ist.getMonth() + 1).padStart(2, '0')}-${String(ist.getDate()).padStart(2, '0')}`;
}

export function getIstYesterdayIso(): string {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  ist.setDate(ist.getDate() - 1);
  return `${ist.getFullYear()}-${String(ist.getMonth() + 1).padStart(2, '0')}-${String(ist.getDate()).padStart(2, '0')}`;
}
