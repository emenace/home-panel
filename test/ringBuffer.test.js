import test from 'node:test';
import assert from 'node:assert/strict';
import { createRingBuffer } from '../src/store/ringBuffer.js';

test('createRingBuffer stores items up to capacity in chronological order', () => {
  const buf = createRingBuffer(3);
  assert.equal(buf.size(), 0);
  assert.equal(buf.latest(), null);
  assert.deepEqual(buf.toArray(), []);

  buf.push('a');
  buf.push('b');
  buf.push('c');
  assert.equal(buf.size(), 3);
  assert.equal(buf.latest(), 'c');
  assert.deepEqual(buf.toArray(), ['a', 'b', 'c']);

  buf.push('d');
  buf.push('e');
  assert.equal(buf.size(), 3);
  assert.equal(buf.latest(), 'e');
  assert.deepEqual(buf.toArray(), ['c', 'd', 'e']);
});
