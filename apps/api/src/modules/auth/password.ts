export async function hashPassword(_password: string): Promise<string> {
  throw new Error('not implemented');
}

export async function verifyPassword(_password: string, _stored: string): Promise<boolean> {
  throw new Error('not implemented');
}

export const DUMMY_PASSWORD_HASH =
  'scrypt$32768$8$1$00000000000000000000000000000000$' + '00'.repeat(64);
