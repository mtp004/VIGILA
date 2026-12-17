// Firebase enforces 12+ characters with a number; it can't require "any letter", so that part is checked here
export const PASSWORD_RULES = [
  { label: 'At least 12 characters', test: (p: string) => p.length >= 12 },
  { label: 'A letter and a number', test: (p: string) => /[A-Za-z]/.test(p) && /\d/.test(p) },
];
export const PASSWORD_MIN_LENGTH = 12;
export const isStrongPassword = (p: string) => PASSWORD_RULES.every((r) => r.test(p));
export const PASSWORD_ERROR = 'Password needs at least 12 characters, with a letter and a number.';
