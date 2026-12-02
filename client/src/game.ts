import { AVATAR_COLORS, BASE_SPEED } from '../../shared/constants.js';
import { SoloGame } from '../../shared/solo.js';
import { toSnapshot } from '../../shared/rules.js';
import { setupInput } from './input.js';
import { DinoScene } from './render/scene.js';

function readBest(): number {
  try {
    const value = Number(localStorage.getItem('dino_solo_best'));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch { return 0; }
}

export class DinoGameApp {
  private game = new SoloGame();
  private scene: DinoScene;
  private avatar = 0;
  private best = readBest();
  private lastFrame = performance.now();
  private hud = document.getElementById('screen-hud')!;
  private menu = document.getElementById('screen-menu')!;
  private result = document.getElementById('screen-result')!;
  private pauseScreen = document.getElementById('screen-pause')!;
  private scoreEl = document.getElementById('hud-score')!;
  private bestEl = document.getElementById('hud-best')!;
  private speedEl = document.getElementById('hud-speed')!;

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new DinoScene(canvas);
    const picker = document.getElementById('avatar-picker')!;
    AVATAR_COLORS.forEach((color, i) => {
      const button = document.createElement('button');
      button.className = `avatar-dot${i === 0 ? ' selected' : ''}`;
      button.style.background = color;
      button.type = 'button';
      button.setAttribute('aria-label', `สีไดโนเสาร์ ${i + 1}`);
      button.setAttribute('aria-pressed', String(i === 0));
      button.onclick = () => {
        this.avatar = i;
        picker.querySelectorAll('button').forEach((el, index) => {
          el.classList.toggle('selected', index === i);
          el.setAttribute('aria-pressed', String(index === i));
        });
        this.previewDino();
      };
      picker.appendChild(button);
    });
    document.getElementById('btn-solo')!.onclick = () => this.start();
    document.getElementById('btn-rematch')!.onclick = () => this.start();
    document.getElementById('btn-pause')!.onclick = () => this.pause();
    document.getElementById('btn-resume')!.onclick = () => this.resume();
    for (const id of ['btn-leave-game', 'btn-leave-result', 'btn-leave-pause']) {
      document.getElementById(id)!.onclick = () => this.leave();
    }
    setupInput(canvas, () => this.game.jump());
    const jumpButton = document.getElementById('btn-jump')!;
    jumpButton.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.game.jump();
    });
    // Keyboard / assistive activation of the touch button.
    jumpButton.addEventListener('click', (event) => {
      if (event.detail === 0) this.game.jump();
    });
    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      if (event.code === 'Escape' || event.code === 'KeyP') {
        event.preventDefault();
        if (this.game.phase === 'paused') this.resume();
        else this.pause();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    window.addEventListener('blur', () => this.pause());
    this.previewDino();
    this.updateBestLabels();
    this.showScreen('menu');
    requestAnimationFrame(this.frame);
  }

  private previewDino(): void {
    this.scene.syncPlayers([], 1);
    this.scene.syncPlayers([{ id: 1, name: 'คุณ', avatar: this.avatar, ready: true, isBot: false, connected: true }], 1);
    this.scene.resetMatch();
  }

  private start(): void {
    this.game.start();
    this.lastFrame = performance.now();
    this.scene.resetMatch();
    this.updateScene();
    this.showScreen('playing');
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private pause(): void {
    if (this.game.phase !== 'playing') return;
    this.game.pause();
    this.scene.setPlaying(false);
    this.showScreen('paused');
  }

  private resume(): void {
    if (this.game.phase !== 'paused') return;
    this.game.resume();
    this.lastFrame = performance.now();
    this.scene.setPlaying(true);
    this.showScreen('playing');
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private leave(): void {
    this.saveBest();
    this.game.leave();
    this.scene.resetMatch();
    this.showScreen('menu');
  }

  private updateScene(): void {
    this.scene.applySnapshot(toSnapshot(this.game.state), 1, true);
    this.scoreEl.textContent = String(this.game.state.dinos[0]!.score);
    this.bestEl.textContent = String(Math.max(this.best, this.game.state.dinos[0]!.score));
    this.speedEl.textContent = `${(this.game.state.speed / BASE_SPEED).toFixed(1)}×`;
  }

  private saveBest(): void {
    this.best = Math.max(this.best, this.game.state.dinos[0]!.score);
    try { localStorage.setItem('dino_solo_best', String(this.best)); } catch { /* Storage is optional. */ }
    this.updateBestLabels();
  }

  private updateBestLabels(): void {
    document.querySelectorAll('[data-best]').forEach((el) => { el.textContent = String(this.best); });
  }

  private showScreen(phase: 'menu' | 'playing' | 'paused' | 'ended'): void {
    this.menu.classList.toggle('hidden', phase !== 'menu');
    this.hud.classList.toggle('hidden', phase !== 'playing');
    this.pauseScreen.classList.toggle('hidden', phase !== 'paused');
    this.result.classList.toggle('hidden', phase !== 'ended');
  }

  private frame = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (this.game.phase === 'playing') {
      this.game.advance(dt);
      this.updateScene();
      if (this.game.state.ended) {
        const score = this.game.state.dinos[0]!.score;
        document.getElementById('result-score')!.textContent = String(score);
        document.getElementById('result-message')!.textContent = score > this.best ? 'สถิติใหม่! ลองไปให้ไกลกว่านี้อีก' : 'อีกนิดเดียว! ลองกระโดดก่อนถึงสิ่งกีดขวาง';
        this.saveBest();
        this.scene.setPlaying(false);
        this.showScreen('ended');
      }
    }
    this.scene.render(this.game.phase === 'paused' ? 0 : dt);
    requestAnimationFrame(this.frame);
  };
}
