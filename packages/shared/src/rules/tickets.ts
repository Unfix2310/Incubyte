export interface ValidateTicketOptions {
  seatsAvailable: number;
  maxTickets?: number;
}

export function validateTicketCount(_tickets: unknown, _options: ValidateTicketOptions): number {
  throw new Error('not implemented');
}
