import { describe, expect, it } from 'vitest';
import { isLocalUrl, parseSupabaseStatus } from './local-supabase';

describe('isLocalUrl', () => {
  it.each(['http://127.0.0.1:54321', 'http://localhost:54321', 'http://[::1]:54321'])(
    'accepts %s',
    (url) => {
      expect(isLocalUrl(url)).toBe(true);
    },
  );

  it.each([
    'https://abc.supabase.co',
    'http://127.0.0.1.example.com',
    'http://localhost.example.com',
    'not a url',
  ])('refuses %s', (url) => {
    expect(isLocalUrl(url)).toBe(false);
  });
});

describe('parseSupabaseStatus', () => {
  const API_URL = 'http://127.0.0.1:54321';

  it('prefers the new keys over the legacy ones', () => {
    const output = JSON.stringify({
      API_URL,
      ANON_KEY: 'anon',
      PUBLISHABLE_KEY: 'publishable',
      SERVICE_ROLE_KEY: 'service',
      SECRET_KEY: 'secret',
    });
    expect(parseSupabaseStatus(output)).toEqual({
      url: API_URL,
      publishableKey: 'publishable',
      secretKey: 'secret',
    });
  });

  it('falls back to the legacy keys and ignores text before the JSON', () => {
    const output = `Stopped services: [studio]\n${JSON.stringify({
      API_URL,
      ANON_KEY: 'anon',
      SERVICE_ROLE_KEY: 'service',
    })}`;
    expect(parseSupabaseStatus(output)).toEqual({
      url: API_URL,
      publishableKey: 'anon',
      secretKey: 'service',
    });
  });

  it.each([
    ['publishable', { API_URL, SECRET_KEY: 'secret' }],
    ['secret', { API_URL, PUBLISHABLE_KEY: 'publishable' }],
  ])('fails without the %s key', (name, status) => {
    expect(() => parseSupabaseStatus(JSON.stringify(status))).toThrow(`local ${name} key`);
  });
});
