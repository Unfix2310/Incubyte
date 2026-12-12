export function computeTotal(unitPricePaise: number, tickets: number): number {
  // BR-06 / D8: integer paise arithmetic; max 10^12 stays well below Number.MAX_SAFE_INTEGER
  return unitPricePaise * tickets;
}
