import bcrypt from "bcryptjs";

const ROUNDS = 12;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/**
 * Constant-ish work even when the account does not exist, so signin timing does
 * not reveal whether an email is registered.
 */
const DUMMY_HASH = "$2a$12$C6UzMDM.H6dfI/f/IKcEeO1u5g8VfEeoJ8ZQ0dJb5eXHqDXFT3ULu";

export async function burnPasswordTime(): Promise<void> {
  await bcrypt.compare("not-a-real-password", DUMMY_HASH);
}
