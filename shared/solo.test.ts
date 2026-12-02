import assert from 'node:assert/strict';
import { SoloGame } from './solo.js';
import { MAX_SPEED } from './constants.js';

const game = new SoloGame(() => 0.2);
assert.equal(game.phase, 'menu');
game.start();
assert.equal(game.phase, 'playing');
assert.equal(game.state.dinos.length, 1);
game.jump();
game.advance(1 / 60);
assert.ok(game.state.dinos[0]!.y > 0, 'jump works on first simulation step');
const upwardSpeed = game.state.dinos[0]!.vy;
game.jump();
game.advance(1 / 60);
assert.ok(game.state.dinos[0]!.vy < upwardSpeed, 'no midair double jump');
game.pause();
const paused = JSON.stringify(game.state);
game.jump();
game.advance(20);
assert.equal(JSON.stringify(game.state), paused, 'pause freezes every part of simulation');
game.resume();
game.advance(1 / 60);
assert.ok(game.state.elapsed < 0.1, 'resume does not catch up paused time');

game.start();
assert.equal(game.state.distance, 0);
assert.equal(game.state.dinos[0]!.score, 0);
game.state.obstacles.push({ id: 99, kind: 'cactus_tall', z: 0.2, halfW: 0.4, halfD: 0.35, height: 1.45 });
game.advance(1 / 60);
assert.equal(game.phase, 'ended', 'collision ends solo run');
const ended = JSON.stringify(game.state);
game.advance(1);
assert.equal(JSON.stringify(game.state), ended, 'ended run stays frozen');
game.start();
assert.equal(game.state.obstacles.length, 0, 'retry clears old obstacles');
assert.equal(game.state.dinos[0]!.y, 0, 'retry clears pending jumps');
assert.equal(game.state.ended, false);
game.advance(1 / 60);
assert.ok(game.state.distance > 0 && game.state.dinos[0]!.score > 0);
game.leave();
assert.equal(game.phase, 'menu');

const a = new SoloGame(() => 0.2);
const b = new SoloGame(() => 0.2);
a.start(); b.start();
for (let i = 0; i < 120; i++) a.advance(1 / 120);
for (let i = 0; i < 30; i++) b.advance(1 / 30);
assert.deepEqual(a.state, b.state, 'physics is independent of render frame rate');

// A human-timed jump must clear every obstacle, even at maximum speed.
for (const kind of ['cactus_small', 'cactus_tall', 'cactus_double', 'rock'] as const) {
  game.start();
  game.state.elapsed = 100;
  game.state.speed = MAX_SPEED;
  game.state.nextSpawnIn = 1000;
  game.state.obstacles.push({ id: 1, kind, z: MAX_SPEED * 0.3, halfW: 0.45, halfD: 0.65, height: 1.45 });
  game.jump();
  for (let i = 0; i < 60; i++) game.advance(1 / 60);
  assert.equal(game.state.dinos[0]!.alive, true, `${kind} can be jumped at maximum speed`);
}
// Continuous play with the shortest randomized gaps must remain survivable.
const runner = new SoloGame(() => 0);
runner.start();
for (let i = 0; i < 60 * 90; i++) {
  const approaching = runner.state.obstacles.find((obstacle) => obstacle.z > 0);
  if (approaching && approaching.z / runner.state.speed <= 0.3) runner.jump();
  runner.advance(1 / 60);
  assert.equal(runner.phase, 'playing', `minimum-gap run remains playable at step ${i}`);
}
assert.ok(runner.state.dinos[0]!.score > 10000);
console.log('All solo gameplay tests passed!');
