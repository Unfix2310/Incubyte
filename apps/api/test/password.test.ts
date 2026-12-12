import { describe, expect, it } from 'vitest';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../src/modules/auth/password.js';

describe('auth/password', () => {
  it('password: stored as scrypt$… and never equals plaintext; verify uses timingSafeEqual', async () => {
    const hash = await hashPassword('CorrectHorseBattery99!');
    expect(hash).toMatch(/^scrypt\$32768\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hash).not.toContain('CorrectHorseBattery99!');

    await expect(verifyPassword('CorrectHorseBattery99!', hash)).resolves.toBe(true);
    await expect(verifyPassword('wrong-password', hash)).resolves.toBe(false);
    await expect(verifyPassword('anything', 'invalid-format')).resolves.toBe(false);
    await expect(verifyPassword('anything', 'scrypt$bad$8$1$aa$bb')).resolves.toBe(false);
    await expect(verifyPassword('anything', 'scrypt$32768$8$1$zz$zz')).resolves.toBe(false);
    await expect(verifyPassword('anything', DUMMY_PASSWORD_HASH)).resolves.toBe(false);
  });
});
