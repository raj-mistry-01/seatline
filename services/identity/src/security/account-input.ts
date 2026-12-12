import { BadRequestException } from '@nestjs/common';

const emailPattern = /^[^\s@\u0000]+@[^\s@\u0000]+\.[^\s@\u0000]+$/u;
const maximumPasswordLength = 128;

export function normalizeEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !emailPattern.test(email)) {
    throw new BadRequestException('Enter a valid email address.');
  }
  return email;
}

export function validPasswordInput(value: unknown): value is string {
  return typeof value === 'string' && !!value && Array.from(value).length <= maximumPasswordLength;
}

export function validateNewPassword(value: unknown) {
  if (!validPasswordInput(value) || Array.from(value).length < 15) {
    throw new BadRequestException('Password must be between 15 and 128 characters.');
  }
  return value;
}
