import { describe, expect, it } from 'vitest';
import { tutorAvailability } from './get-tutor-availability';

describe('tutorAvailability (CA-13)', () => {
  it('makes the tutor available only in manual mode', () => {
    expect(tutorAvailability('manual')).toEqual({ available: true, mode: 'manual' });
    expect(tutorAvailability('off')).toEqual({
      available: false,
      mode: 'off',
      message: 'A IA está desligada. O tutor de erros não está disponível.',
    });
    expect(tutorAvailability('api')).toEqual({
      available: false,
      mode: 'api',
      message: 'O modo API ainda não está disponível.',
    });
  });
});
