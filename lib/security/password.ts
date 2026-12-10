import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';

if (typeof window !== 'undefined') {
  throw new Error('lib/security/password must never be imported in client-side code.');
}

const ARGON2ID_OPTIONS = {
  // 2 = Algorithm.Argon2id (const enum cannot be referenced directly under isolatedModules)
  algorithm: 2,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

export const usernameSchema = z
  .string()
  .transform((val) => val.trim().toLowerCase())
  .pipe(
    z
      .string()
      .min(3, 'Username must be between 3 and 32 characters')
      .max(32, 'Username must be between 3 and 32 characters')
      .regex(
        /^[a-z0-9._-]+$/,
        'Username may only contain lowercase letters, numbers, dots, underscores, and hyphens'
      )
  );

// Passwords are never trimmed or modified silently and allow spaces and special characters.
export const loginPasswordSchema = z
  .string()
  .min(1, 'Password is required')
  .max(128, 'Password exceeds maximum length');

export const strongPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters');

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2ID_OPTIONS);
}

export async function verifyPassword(
  storedHash: string,
  candidatePassword: string
): Promise<boolean> {
  if (!storedHash || !candidatePassword) return false;
  try {
    return await verify(storedHash, candidatePassword, ARGON2ID_OPTIONS);
  } catch {
    return false;
  }
}
