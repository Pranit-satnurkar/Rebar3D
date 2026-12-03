const test = require('node:test');
const assert = require('node:assert/strict');
const { centerlineLength, helicalLayout, meshPositions } = require('../reinforcement-layout.js');

test('mesh bar positions stay symmetric within clear cover and maximum spacing', () => {
  const positions = meshPositions(3000, 20, 10, 150);
  assert.equal(positions.length, 21);
  assert.equal(positions[0], -1475);
  assert.equal(positions.at(-1), 1475);
  assert.ok(positions.slice(1).every((position, index) => position - positions[index] <= 150));
});

test('mesh bar positions evenly use a short span without exceeding spacing', () => {
  const positions = meshPositions(300, 20, 10, 150);
  assert.deepEqual(positions, [-125, 0, 125]);
});

test('straight bar cut length reaches the centerline clear of cover', () => {
  assert.equal(centerlineLength(5000, 25, 16), 4934);
});

test('an optional mesh direction with no bar diameter produces no positions', () => {
  assert.deepEqual(meshPositions(3000, 20, 0, 150), []);
});

test('a mesh that cannot clear cover and bar diameter is not placed', () => {
  assert.deepEqual(meshPositions(50, 20, 12, 150), []);
  assert.equal(centerlineLength(50, 20, 12), 0);
});

test('a circular helix is continuous, evenly pitched, and confined by cover', () => {
  const helix = helicalLayout(3000, 40, 450, 10, 50);
  assert.equal(helix.turns, 59);
  assert.equal(helix.axialSpan, 2910);
  assert.equal(helix.pitch, 2910 / 59);
  assert.equal(helix.centerlineDiameter, 360);
  assert.equal(helix.points.length, 59 * 24 + 1);
  assert.ok(Math.abs(helix.points[0][2] + helix.axialSpan / 2) < 1e-10);
  assert.ok(Math.abs(helix.points.at(-1)[2] - helix.axialSpan / 2) < 1e-10);
  assert.ok(Math.hypot(
    helix.points[0][0] - helix.points.at(-1)[0],
    helix.points[0][1] - helix.points.at(-1)[1]
  ) < 1e-10);
  assert.ok(helix.pitch <= 50);
  assert.ok(Math.abs(helix.length - 59 * Math.hypot(Math.PI * 360, 2910 / 59)) < 1e-8);
});

test('a helix that cannot fit the section returns no geometry', () => {
  assert.equal(helicalLayout(3000, 40, 80, 10, 50), null);
});
