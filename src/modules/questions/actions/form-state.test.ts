import { describe, expect, it } from 'vitest';
import {
  AI_API_MESSAGE,
  AI_OFF_MESSAGE,
  START_FAILED_MESSAGE,
  formError,
  startFailure,
  typedValues,
} from './form-state';

describe('formError', () => {
  it('carries the message, the field errors and the typed values', () => {
    expect(formError('Erro', { a: 'x' }, { a: '1' })).toEqual({
      status: 'error',
      message: 'Erro',
      fieldErrors: { a: 'x' },
      values: { a: '1' },
    });
  });
});

describe('typedValues', () => {
  it('keeps the string entries of the asked names and skips files and absent fields', () => {
    const data = new FormData();
    data.set('a', '1');
    data.set('file', new Blob(['x']), 'x.txt');

    expect(typedValues(data, ['a', 'file', 'missing'])).toEqual({ a: '1' });
  });
});

describe('startFailure', () => {
  it('names each way the AI provider can refuse, in Portuguese', () => {
    expect(startFailure({ ok: false, error: 'ai_off' })).toMatchObject({ message: AI_OFF_MESSAGE });
    expect(startFailure({ ok: false, error: 'api_not_available' })).toMatchObject({
      message: AI_API_MESSAGE,
    });
    expect(startFailure({ ok: false, error: 'write_failed' }, { a: '1' })).toMatchObject({
      message: START_FAILED_MESSAGE,
      values: { a: '1' },
    });
  });
});
