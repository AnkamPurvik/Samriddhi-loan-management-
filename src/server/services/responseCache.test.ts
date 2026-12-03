import test from 'node:test';
import assert from 'node:assert/strict';
import { ResponseCache } from './responseCache';

test('ResponseCache returns cached values before TTL expiry and evicts after expiry', () => {
  const cache = new ResponseCache(10);
  cache.set('overview:inst-1', { activeLoans: 6 }, 5000, ['inst:inst-1'], 1000);

  assert.deepEqual(cache.get('overview:inst-1', 4000), { activeLoans: 6 });
  assert.equal(cache.get('overview:inst-1', 6001), undefined);
});

test('ResponseCache invalidates all entries matching a tenant tag while keeping others intact', () => {
  const cache = new ResponseCache(10);
  cache.set('overview:inst-1', { count: 1 }, 60_000, ['inst:inst-1'], 1000);
  cache.set('borrowers:inst-1', { count: 6 }, 60_000, ['inst:inst-1'], 1000);
  cache.set('overview:inst-2', { count: 2 }, 60_000, ['inst:inst-2'], 1000);

  const removed = cache.invalidateTag('inst:inst-1');
  assert.equal(removed, 2);
  assert.equal(cache.get('overview:inst-1', 2000), undefined);
  assert.equal(cache.get('borrowers:inst-1', 2000), undefined);
  assert.deepEqual(cache.get('overview:inst-2', 2000), { count: 2 });
});

test('ResponseCache enforces maxEntries bound via FIFO eviction', () => {
  const cache = new ResponseCache(2);
  cache.set('a', 1, 60_000, [], 1000);
  cache.set('b', 2, 60_000, [], 1000);
  cache.set('c', 3, 60_000, [], 1000);

  assert.equal(cache.size(), 2);
  assert.equal(cache.get('a', 2000), undefined);
  assert.equal(cache.get('b', 2000), 2);
  assert.equal(cache.get('c', 2000), 3);
});
