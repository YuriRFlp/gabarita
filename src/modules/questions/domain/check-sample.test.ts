import { describe, expect, it } from 'vitest';
import { pickCheckSample, sampleSize } from './check-sample';
import { seededRandom } from './seeded-random';

describe('sampleSize — CA-18 (rule i)', () => {
  it.each([
    [0, 0],
    [4, 4],
    [5, 5],
    [8, 5],
    [50, 5],
    [60, 6],
    [61, 7],
    [100, 10],
    [120, 10],
  ])('sampleSize(%i) = %i', (count, expected) => {
    expect(sampleSize(count)).toBe(expected);
  });
});

describe('pickCheckSample — CA-18', () => {
  const items = Array.from({ length: 40 }, (_, index) => index + 1);

  it('picks the requested size without repetition, in the original order', () => {
    const sample = pickCheckSample(items, 6, seededRandom('request-1'));
    expect(sample).toHaveLength(6);
    expect(new Set(sample).size).toBe(6);
    expect([...sample].sort((a, b) => a - b)).toEqual(sample);
  });

  it('shows the same sample when reloaded with the same request id', () => {
    const first = pickCheckSample(items, 6, seededRandom('8a3c0e1e-0000-4000-8000-000000000001'));
    const again = pickCheckSample(items, 6, seededRandom('8a3c0e1e-0000-4000-8000-000000000001'));
    expect(again).toEqual(first);
  });

  it('returns every item when the size is not smaller than the list', () => {
    expect(pickCheckSample([1, 2, 3], 5, () => 0.99)).toEqual([1, 2, 3]);
  });

  it('stays in range when random returns its upper edge', () => {
    expect(pickCheckSample([1, 2, 3, 4], 2, () => 0.9999999999)).toHaveLength(2);
  });
});

describe('seededRandom', () => {
  it('is deterministic per seed, varies between seeds and stays in [0, 1)', () => {
    const a = seededRandom('a');
    const values = Array.from({ length: 1000 }, () => a());
    const again = seededRandom('a');
    expect(Array.from({ length: 1000 }, () => again())).toEqual(values);
    expect(seededRandom('b')()).not.toBe(values[0]);
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
  });
});
