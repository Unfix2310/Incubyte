export type BookingRefGenerator = () => string;

export function defaultGenerateBookingRef(): string {
  throw new Error('not implemented');
}
