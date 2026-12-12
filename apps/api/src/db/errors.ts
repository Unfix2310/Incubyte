export function isPgUniqueViolation(err: unknown, constraintName?: string): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const record = err as {
    code?: unknown;
    constraint?: unknown;
    cause?: { code?: unknown; constraint?: unknown };
  };
  const code = record.code ?? record.cause?.code;
  if (code !== '23505') return false;
  if (constraintName === undefined) return true;
  const constraint = record.constraint ?? record.cause?.constraint;
  return constraint === constraintName;
}
