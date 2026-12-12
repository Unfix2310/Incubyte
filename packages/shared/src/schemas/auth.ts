import { z } from 'zod';

export const registerSchema = z.never();
export const loginSchema = z.never();

export type RegisterInput = { name: string; email: string; password: string };
export type LoginInput = { email: string; password: string };
