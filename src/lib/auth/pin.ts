/**
 * The host password is a short number PIN, typed into a row of boxes on /admin/login.
 * Client-safe (no secrets): the login form draws this many boxes, and `npm run seed` refuses a
 * host password setting that doesn't fit, so the boxes and the stored password can never disagree.
 */
export const ADMIN_PIN_LENGTH = 5;

export function isAdminPin(value: string): boolean {
  return new RegExp(`^\\d{${ADMIN_PIN_LENGTH}}$`).test(value);
}
