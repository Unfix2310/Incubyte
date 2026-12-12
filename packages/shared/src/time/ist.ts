export interface IstDayBounds {
  start: Date;
  endExclusive: Date;
}

export function istLocalToIso(_date: string, _time: string): string {
  throw new Error('not implemented');
}

export function istDayBounds(_date: string): IstDayBounds {
  throw new Error('not implemented');
}

export function formatIst(_isoOrDate: string | Date): string {
  throw new Error('not implemented');
}
