import { describe, expect, it } from 'vitest';
import { formError, typedValues } from './form-state';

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
