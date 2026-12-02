import { createInitialGameState, stepGame } from './rules.js';

export type SoloPhase = 'menu' | 'playing' | 'paused' | 'ended';
const STEP = 1 / 60;

/** Local runner using the same pure physics as the server, independent of FPS. */
export class SoloGame {
  phase: SoloPhase = 'menu';
  state = createInitialGameState([1]);
  private accumulator = 0;
  private jumpPending = false;

  constructor(private random: () => number = Math.random) {}

  start(): void {
    this.state = createInitialGameState([1]);
    this.accumulator = 0;
    this.jumpPending = false;
    this.phase = 'playing';
  }

  jump(): void {
    if (this.phase === 'playing' && this.state.dinos[0]!.y <= 0.001) {
      this.jumpPending = true;
    }
  }

  pause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.jumpPending = false;
      this.accumulator = 0;
    }
  }

  resume(): void {
    if (this.phase === 'paused') this.phase = 'playing';
  }

  leave(): void {
    this.phase = 'menu';
    this.jumpPending = false;
    this.accumulator = 0;
  }

  advance(dt: number): void {
    if (this.phase !== 'playing' || !Number.isFinite(dt) || dt <= 0) return;
    // Limit a stalled frame; never fast-forward a run after a browser freeze.
    this.accumulator += Math.min(dt, 0.1);
    while (this.accumulator + 1e-10 >= STEP && this.phase === 'playing') {
      this.state = stepGame(this.state, this.jumpPending ? new Set([1]) : new Set(), STEP, this.random).state;
      this.jumpPending = false;
      this.accumulator = Math.max(0, this.accumulator - STEP);
      if (this.state.ended) this.phase = 'ended';
    }
  }
}
