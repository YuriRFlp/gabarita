import { describe, expect, it } from 'vitest';
import { isAuthUnavailable } from './session';

describe('isAuthUnavailable (SPEC-021 § 11.6)', () => {
  it.each([
    ['a network failure', { name: 'AuthRetryableFetchError', status: 0 }],
    ['a gateway error', { name: 'AuthRetryableFetchError', status: 503 }],
    ['a server error', { name: 'AuthApiError', status: 500 }],
    ['an unreadable answer', { name: 'AuthUnknownError', status: undefined }],
  ])('is true for %s', (_case, error) => {
    expect(isAuthUnavailable(error)).toBe(true);
  });

  it.each([
    ['no error', null],
    ['a missing session', { name: 'AuthSessionMissingError', status: 400 }],
    ['an expired or invalid token', { name: 'AuthApiError', status: 403 }],
    ['an unauthorized token', { name: 'AuthApiError', status: 401 }],
    ['a revoked refresh token', { name: 'AuthApiError', status: 400 }],
  ])('is false for %s', (_case, error) => {
    expect(isAuthUnavailable(error)).toBe(false);
  });
});
