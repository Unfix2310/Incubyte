import { AppError, ERROR_CODES } from '../errors.js';

export const MIN_PRICE_PAISE = 1;
export const MAX_PRICE_PAISE = 10_000_000;

const RUPEE_RE = /^(\d+)(?:\.(\d{1,2}))?$/;

export function rupeesToPaise(input: string): number {
  const cleaned = input.trim().replaceAll(',', '');
  const match = RUPEE_RE.exec(cleaned);
  if (!match) {
    throw new AppError(
      'VALIDATION_ERROR',
      ERROR_CODES.VALIDATION_ERROR,
      'Price must be a positive amount with at most 2 decimal places.',
      [{ path: 'price', message: 'Invalid rupee amount' }],
    );
  }
  const rupees = Number(match[1]);
  const frac = (match[2] ?? '').padEnd(2, '0');
  const paise = rupees * 100 + Number(frac);
  if (paise < MIN_PRICE_PAISE || paise > MAX_PRICE_PAISE) {
    throw new AppError(
      'VALIDATION_ERROR',
      ERROR_CODES.VALIDATION_ERROR,
      'Price must be between ₹0.01 and ₹1,00,000.00.',
      [{ path: 'price', message: 'Price out of allowed range' }],
    );
  }
  return paise;
}
