import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPolylinePoints,
  computeChartDomain
} from '../public/js/charts.js';

test('computeChartDomain honors fixed max and scales dynamic peaks cleanly', () => {
  assert.deepEqual(computeChartDomain([12, 48], { min: 0, max: 100 }), [0, 100]);
  assert.deepEqual(computeChartDomain([0, 0], { min: 0, floorMax: 10 }), [0, 10]);

  const [dMin, dMax] = computeChartDomain([15, 72], { min: 0, floorMax: 10 });
  assert.equal(dMin, 0);
  assert.ok(dMax >= 80);
});

test('buildPolylinePoints maps numeric points and skips null values without NaN', () => {
  const coords = buildPolylinePoints([0, null, 50, 100], {
    width: 200,
    height: 100,
    padX: 10,
    padY: 10,
    domainMin: 0,
    domainMax: 100
  });

  assert.equal(coords.length, 3);
  assert.equal(coords[0].x, 10);
  assert.equal(coords[0].y, 90);
  assert.equal(coords[2].x, 190);
  assert.equal(coords[2].y, 10);
  assert.ok(coords.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y)));
});
