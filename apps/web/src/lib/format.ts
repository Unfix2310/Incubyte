import { formatIst } from '@ticketcraft/shared';

const inrIntFormatter = new Intl.NumberFormat('en-IN');

export function formatInr(paise: number): string {
  const safe = Math.trunc(paise);
  const absPaise = Math.abs(safe);
  const rupees = Math.trunc(absPaise / 100);
  const rem = absPaise % 100;
  const sign = safe < 0 ? '-' : '';
  const formattedRupees = inrIntFormatter.format(rupees);
  if (rem === 0) {
    return `${sign}₹${formattedRupees}`;
  }
  return `${sign}₹${formattedRupees}.${String(rem).padStart(2, '0')}`;
}

export function paiseToRupeesInput(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rem = Math.abs(paise % 100);
  if (rem === 0) {
    return String(rupees);
  }
  return `${rupees}.${String(rem).padStart(2, '0')}`;
}

export function formatIstTimestamp(iso: string): string {
  return formatIst(iso);
}

const istPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function isoToIstDateAndTime(iso: string): { date: string; time: string } {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { date: '', time: '' };
  }
  const parts = istPartsFormatter.formatToParts(parsed);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get('year') ?? '';
  const month = map.get('month') ?? '';
  const day = map.get('day') ?? '';
  const rawHour = map.get('hour') ?? '00';
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = map.get('minute') ?? '00';
  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
  };
}
