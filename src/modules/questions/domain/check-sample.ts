const SAMPLE_SHARE = 0.1;
const MIN_SAMPLE = 5;
const MAX_SAMPLE = 10;

/** SPEC-006 question i: 10% of the new questions rounded up, at least 5, at most 10, never more than n. */
export function sampleSize(newQuestionCount: number): number {
  const share = Math.ceil(newQuestionCount * SAMPLE_SHARE);
  return Math.min(newQuestionCount, Math.max(MIN_SAMPLE, Math.min(MAX_SAMPLE, share)));
}

/** Picks `size` items without repetition; the result keeps the original order (the JSON order). */
export function pickCheckSample<T>(
  items: ReadonlyArray<T>,
  size: number,
  random: () => number,
): ReadonlyArray<T> {
  const indexes = items.map((_, index) => index);
  const take = Math.max(0, Math.min(size, indexes.length));
  for (let position = 0; position < take; position += 1) {
    const remaining = indexes.length - position;
    const chosen = position + Math.min(remaining - 1, Math.floor(random() * remaining));
    [indexes[position], indexes[chosen]] = [indexes[chosen]!, indexes[position]!];
  }
  return indexes
    .slice(0, take)
    .sort((a, b) => a - b)
    .map((index) => items[index]!);
}
