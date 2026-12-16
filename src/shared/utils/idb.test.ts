import { describe, expect, it } from 'vitest';
import { createFakeIdb } from '#factories/fake-idb';
import { deleteDb, openDb } from './idb';

const options = (factory: IDBFactory) => ({
  name: 'test',
  version: 1,
  stores: ['review', 'other'],
  factory,
});

describe('idb', () => {
  it('reads what was written and returns undefined for a missing key', async () => {
    const db = await openDb(options(createFakeIdb()));

    expect(await db.get('review', 'a')).toBeUndefined();
    await db.put('review', 'a', { n: 1, at: new Date('2026-12-15T12:00:00Z') });

    expect(await db.get('review', 'a')).toEqual({ n: 1, at: new Date('2026-12-15T12:00:00Z') });
    expect(await db.get('other', 'a')).toBeUndefined();
  });

  it('removes a key', async () => {
    const db = await openDb(options(createFakeIdb()));
    await db.put('review', 'a', 1);

    await db.delete('review', 'a');

    expect(await db.get('review', 'a')).toBeUndefined();
  });

  it('updates from the current value, and removes the key when the change returns undefined', async () => {
    const db = await openDb(options(createFakeIdb()));

    await db.update<number>('review', 'count', (current) => (current ?? 0) + 1);
    await db.update<number>('review', 'count', (current) => (current ?? 0) + 1);
    expect(await db.get('review', 'count')).toBe(2);

    await db.update('review', 'count', () => undefined);
    expect(await db.get('review', 'count')).toBeUndefined();
  });

  it('serializes concurrent updates without losing one', async () => {
    const db = await openDb(options(createFakeIdb()));

    await Promise.all([
      db.update<number[]>('review', 'list', (current) => [...(current ?? []), 1]),
      db.update<number[]>('review', 'list', (current) => [...(current ?? []), 2]),
    ]);

    expect(await db.get<number[]>('review', 'list')).toHaveLength(2);
  });

  it('aborts the update and keeps the old value when the change throws', async () => {
    const db = await openDb(options(createFakeIdb()));
    await db.put('review', 'a', 'old');

    await expect(
      db.update('review', 'a', () => {
        throw new Error('boom');
      }),
    ).rejects.toBeDefined();

    expect(await db.get('review', 'a')).toBe('old');
  });

  it('changes several keys in one transaction, or none', async () => {
    const db = await openDb(options(createFakeIdb()));
    await db.put('review', 'a', 1);
    await db.put('review', 'b', 2);

    await db.updateMany('review', ['a', 'b'], ([a, b]) => [undefined, Number(a) + Number(b)]);
    expect(await db.get('review', 'a')).toBeUndefined();
    expect(await db.get('review', 'b')).toBe(3);

    await expect(
      db.updateMany('review', ['a', 'b'], () => {
        throw new Error('boom');
      }),
    ).rejects.toBeDefined();
    expect(await db.get('review', 'b')).toBe(3);
  });

  it('keeps data across connections and deletes the whole database', async () => {
    const factory = createFakeIdb();
    const first = await openDb(options(factory));
    await first.put('review', 'a', 1);
    first.close();

    const second = await openDb(options(factory));
    expect(await second.get('review', 'a')).toBe(1);

    await deleteDb('test', factory);
    expect(factory.names()).toEqual([]);
    expect(await (await openDb(options(factory))).get('review', 'a')).toBeUndefined();
  });

  it('fails clearly when there is no IndexedDB', async () => {
    await expect(openDb({ name: 'x', version: 1, stores: ['s'] })).rejects.toThrow(
      'IndexedDB is not available',
    );
  });
});
