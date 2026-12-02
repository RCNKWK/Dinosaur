import assert from 'node:assert/strict';
import { TICK_RATE } from './constants.js';
import { computeRanking, createInitialGameState, stepGame } from './rules.js';
import type { PlayerInfo } from './protocol.js';

const DT = 1 / TICK_RATE;
const fixedRng = () => 0.2;

function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

test('initial state creates dinos on ground and alive', () => {
  const state = createInitialGameState([1, 2]);
  assert.equal(state.dinos.length, 2);
  assert.equal(state.ended, false);
  for (const d of state.dinos) {
    assert.equal(d.y, 0);
    assert.equal(d.vy, 0);
    assert.equal(d.alive, true);
    assert.equal(d.score, 0);
  }
});

test('dino jumps on input and returns to ground under gravity', () => {
  let state = createInitialGameState([1]);
  const res1 = stepGame(state, new Set([1]), DT, fixedRng);
  state = res1.state;
  assert.equal(res1.events.some((e) => e.type === 'jump' && e.playerId === 1), true);
  assert.ok(state.dinos[0]!.y > 0);
  assert.ok(state.dinos[0]!.vy > 0);

  // Double jump mid-air is ignored
  const res2 = stepGame(state, new Set([1]), DT, fixedRng);
  assert.equal(res2.events.some((e) => e.type === 'jump'), false);
  state = res2.state;

  // Step until landed
  let maxY = state.dinos[0]!.y;
  for (let i = 0; i < 60; i++) {
    state = stepGame(state, new Set(), DT, fixedRng).state;
    if (state.dinos[0]!.y > maxY) maxY = state.dinos[0]!.y;
  }
  assert.ok(maxY > 2.0, `Expected jump height > 2.0m, got ${maxY}`);
  assert.equal(state.dinos[0]!.y, 0);
  assert.equal(state.dinos[0]!.vy, 0);
});

test('dino crashes when hitting obstacle on ground and match ends when all crash', () => {
  let state = createInitialGameState([1, 2]);
  // Place an obstacle 2.5m ahead
  state = {
    ...state,
    obstacles: [
      {
        id: 99,
        z: 2.5,
        kind: 'cactus_small',
        halfW: 0.35,
        halfD: 0.35,
        height: 0.95,
      },
    ],
  };

  // Player 1 jumps right away, Player 2 stays on ground; step 10 ticks so obstacle passes z = 0
  let crashSeen = false;
  for (let i = 0; i < 10; i++) {
    const res = stepGame(state, i === 0 ? new Set([1]) : new Set(), DT, fixedRng);
    state = res.state;
    if (res.events.some((e) => e.type === 'crash' && e.playerId === 2)) {
      crashSeen = true;
    }
  }
  assert.equal(state.dinos[0]!.alive, true);
  assert.equal(state.dinos[1]!.alive, false);
  assert.equal(state.ended, false);
  assert.equal(crashSeen, true);

  // Now put another obstacle right at z = 0 after player 1 lands
  for (let i = 0; i < 40; i++) {
    state = stepGame(state, new Set(), DT, fixedRng).state;
  }
  state = {
    ...state,
    obstacles: [
      {
        id: 100,
        z: 0.2,
        kind: 'cactus_tall',
        halfW: 0.4,
        halfD: 0.35,
        height: 1.45,
      },
    ],
  };
  const finalRes = stepGame(state, new Set(), DT, fixedRng);
  assert.equal(finalRes.state.dinos[0]!.alive, false);
  assert.equal(finalRes.state.ended, true);
  assert.equal(finalRes.events.some((e) => e.type === 'ended'), true);
});

test('computeRanking orders highest score as rank 1', () => {
  const state = createInitialGameState([1, 2]);
  state.dinos[0]!.alive = false;
  state.dinos[0]!.score = 120;
  state.dinos[1]!.alive = false;
  state.dinos[1]!.score = 350;

  const players: PlayerInfo[] = [
    { id: 1, name: 'Alice', avatar: 0, ready: true, isBot: false, connected: true },
    { id: 2, name: 'Bob', avatar: 1, ready: true, isBot: false, connected: true },
  ];

  const ranking = computeRanking(state, players);
  assert.equal(ranking[0]!.name, 'Bob');
  assert.equal(ranking[0]!.rank, 1);
  assert.equal(ranking[1]!.name, 'Alice');
  assert.equal(ranking[1]!.rank, 2);
});


test('fastest obstacle spacing leaves time to land and jump again', () => {
  const state = createInitialGameState([1]);
  state.elapsed = 100;
  state.nextSpawnIn = 0;
  const next = stepGame(state, new Set(), DT, () => 0).state;
  assert.ok(next.nextSpawnIn / next.speed >= 0.95, 'minimum gap must allow a full jump and reaction time');
});

console.log('All shared rules tests passed!');
