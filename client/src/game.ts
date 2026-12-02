import { AVATAR_COLORS, BASE_SPEED, EMOTES } from '../../shared/constants.js';
import type { PlayerInfo, RankEntry, RoomState, ServerMsg } from '../../shared/protocol.js';
import { setupInput } from './input.js';
import { NetClient } from './net.js';
import { DinoScene } from './render/scene.js';

export class DinoGameApp {
  private net = new NetClient();
  private scene: DinoScene;
  private youId = 0;
  private hostId = 0;
  private roomCode = '';
  private roomState: RoomState = 'lobby';
  private players: PlayerInfo[] = [];
  private isReady = false;
  private isPublic = true;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  private screenLoading = document.getElementById('screen-loading')!;
  private screenMenu = document.getElementById('screen-menu')!;
  private screenLobby = document.getElementById('screen-lobby')!;
  private screenHud = document.getElementById('screen-hud')!;
  private screenResult = document.getElementById('screen-result')!;

  private inputName = document.getElementById('input-name') as HTMLInputElement;
  private inputCode = document.getElementById('input-code') as HTMLInputElement;
  private menuError = document.getElementById('menu-error')!;
  private lobbyCodeEl = document.getElementById('lobby-code')!;
  private lobbyCountdown = document.getElementById('lobby-countdown')!;
  private lobbySeats = document.getElementById('lobby-seats')!;
  private lobbyError = document.getElementById('lobby-error')!;
  private btnReady = document.getElementById('btn-ready')!;
  private btnStart = document.getElementById('btn-start')!;
  private hostControls = document.getElementById('host-controls')!;
  private btnTogglePublic = document.getElementById('btn-toggle-public')!;
  private hudScore = document.getElementById('hud-score')!;
  private hudSpeed = document.getElementById('hud-speed')!;
  private hudPing = document.getElementById('hud-ping')!;
  private hudPlayers = document.getElementById('hud-players')!;
  private hudToast = document.getElementById('hud-toast')!;
  private resultList = document.getElementById('result-list')!;
  private btnRematch = document.getElementById('btn-rematch')!;

  private selectedAvatar = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new DinoScene(canvas);
    this.initMenu();
    this.initLobby();
    this.initHud(canvas);
    this.initNet();
    this.startRenderLoop();
  }

  private initMenu(): void {
    const savedName = localStorage.getItem('dino_name') ?? '';
    this.inputName.value = savedName;

    const picker = document.getElementById('avatar-picker')!;
    AVATAR_COLORS.forEach((hex, idx) => {
      const dot = document.createElement('button');
      dot.className = `avatar-dot${idx === 0 ? ' selected' : ''}`;
      dot.style.background = hex;
      dot.type = 'button';
      dot.onclick = () => {
        this.selectedAvatar = idx;
        picker.querySelectorAll('.avatar-dot').forEach((el, i) => {
          el.classList.toggle('selected', i === idx);
        });
      };
      picker.appendChild(dot);
    });

    const getName = () => {
      const v = this.inputName.value.replace(/[<>]/g, '').trim().slice(0, 14);
      localStorage.setItem('dino_name', v);
      return v;
    };

    document.getElementById('btn-quick')!.onclick = () => {
      this.menuError.classList.add('hidden');
      this.net.send({ t: 'join', mode: 'quick', name: getName(), avatar: this.selectedAvatar });
    };

    document.getElementById('btn-create')!.onclick = () => {
      this.menuError.classList.add('hidden');
      this.net.send({ t: 'join', mode: 'create', name: getName(), avatar: this.selectedAvatar });
    };

    document.getElementById('btn-join-code')!.onclick = () => {
      this.menuError.classList.add('hidden');
      const code = this.inputCode.value.trim().toUpperCase();
      if (code.length !== 4) {
        this.showMenuError('กรุณาใส่โค้ดห้อง 4 ตัวอักษร');
        return;
      }
      this.net.send({ t: 'join', mode: 'code', name: getName(), avatar: this.selectedAvatar, code });
    };

    // Invite link support: ?room=ABCD
    const roomParam = new URLSearchParams(location.search).get('room');
    if (roomParam) {
      this.inputCode.value = roomParam.toUpperCase().slice(0, 4);
    }
  }

  private initLobby(): void {
    this.btnReady.onclick = () => {
      this.isReady = !this.isReady;
      this.net.send({ t: 'ready', v: this.isReady });
      this.btnReady.textContent = this.isReady ? '⏳ ยกเลิกพร้อม' : '✅ พร้อม';
    };

    this.btnStart.onclick = () => {
      this.lobbyError.classList.add('hidden');
      this.net.send({ t: 'host', a: 'start' });
    };

    document.getElementById('btn-add-bot')!.onclick = () => {
      this.net.send({ t: 'host', a: 'addBot' });
    };

    document.getElementById('btn-rem-bot')!.onclick = () => {
      this.net.send({ t: 'host', a: 'removeBot' });
    };

    this.btnTogglePublic.onclick = () => {
      this.net.send({ t: 'host', a: 'opts', opts: { isPublic: !this.isPublic } });
    };

    document.getElementById('btn-copy-link')!.onclick = async () => {
      const url = `${location.origin}${location.pathname}?room=${this.roomCode}`;
      try {
        await navigator.clipboard.writeText(url);
        this.showToast('คัดลอกลิงก์ห้องแล้ว!');
      } catch {
        this.showToast(`โค้ดห้อง: ${this.roomCode}`);
      }
    };

    const leave = () => {
      this.net.send({ t: 'leave' });
      this.net.clearResume();
      this.scene.resetMatch();
      this.showScreen('menu');
    };

    document.getElementById('btn-leave-lobby')!.onclick = leave;
    document.getElementById('btn-leave-game')!.onclick = leave;
    document.getElementById('btn-leave-result')!.onclick = leave;

    this.btnRematch.onclick = () => {
      this.net.send({ t: 'rematch' });
    };
  }

  private initHud(canvas: HTMLCanvasElement): void {
    setupInput(canvas, () => {
      if (this.roomState === 'playing') {
        this.net.send({ t: 'jump' });
      }
    });

    const emoteBar = document.getElementById('emote-bar')!;
    EMOTES.forEach((emoji, idx) => {
      const btn = document.createElement('button');
      btn.className = 'emote-btn';
      btn.textContent = emoji;
      btn.onclick = () => this.net.send({ t: 'chat', e: idx });
      emoteBar.appendChild(btn);
    });
  }

  private initNet(): void {
    this.net.onPing = (ms) => {
      this.hudPing.textContent = `${ms} ms`;
    };

    this.net.onStatus = (connected) => {
      if (connected) {
        if (!this.screenLoading.classList.contains('hidden') && !this.net.loadResume()) {
          this.showScreen('menu');
        }
      } else if (!this.net.loadResume()) {
        this.showScreen('loading');
      }
    };

    this.net.onMessage = (msg: ServerMsg) => {
      switch (msg.t) {
        case 'welcome': {
          this.youId = msg.you;
          this.roomCode = msg.code;
          this.isReady = false;
          this.btnReady.textContent = '✅ พร้อม';
          break;
        }
        case 'room': {
          this.roomCode = msg.code;
          this.roomState = msg.state;
          this.hostId = msg.host;
          this.players = msg.players;
          this.isPublic = msg.opts.isPublic;
          this.scene.syncPlayers(msg.players, this.youId);

          if (msg.state === 'lobby') {
            this.scene.resetMatch();
            this.renderLobby(msg.seats, msg.startsIn);
            this.showScreen('lobby');
          }
          break;
        }
        case 'started': {
          this.roomState = 'playing';
          this.scene.applySnapshot(msg.snapshot, this.players.length);
          this.updateHud(msg.snapshot);
          this.showScreen('hud');
          break;
        }
        case 'snap': {
          if (this.roomState === 'playing') {
            this.scene.applySnapshot(msg.s, this.players.length);
            this.updateHud(msg.s);
          }
          break;
        }
        case 'ended': {
          this.roomState = 'ended';
          this.renderResult(msg.ranking);
          this.showScreen('result');
          break;
        }
        case 'emote': {
          const sender = this.players.find((p) => p.id === msg.id);
          const emoji = EMOTES[msg.e] ?? '🦖';
          this.showToast(`${sender?.name ?? 'Dino'}: ${emoji}`);
          break;
        }
        case 'kicked': {
          this.showScreen('menu');
          this.showMenuError('คุณถูกเตะออกจากห้อง');
          break;
        }
        case 'error': {
          if (!this.screenLobby.classList.contains('hidden')) {
            this.lobbyError.textContent = msg.msg;
            this.lobbyError.classList.remove('hidden');
          } else {
            this.showScreen('menu');
            this.showMenuError(msg.msg);
          }
          break;
        }
      }
    };

    this.net.connect();
  }

  private renderLobby(seatsCount: number, startsIn: number): void {
    this.lobbyCodeEl.textContent = this.roomCode;
    const isHost = this.youId === this.hostId;

    this.btnStart.classList.toggle('hidden', !isHost);
    this.hostControls.classList.toggle('hidden', !isHost);
    this.btnTogglePublic.textContent = this.isPublic ? '🌐 สาธารณะ' : '🔒 ส่วนตัว';

    if (startsIn > 0) {
      this.lobbyCountdown.textContent = `เริ่มเกมอัตโนมัติใน ${startsIn} วิ...`;
      this.lobbyCountdown.classList.remove('hidden');
    } else {
      this.lobbyCountdown.classList.add('hidden');
    }

    this.lobbySeats.innerHTML = '';
    for (let i = 0; i < seatsCount; i++) {
      const p = this.players[i];
      const row = document.createElement('div');
      row.className = 'seat-row';
      if (p) {
        const color = AVATAR_COLORS[p.avatar % AVATAR_COLORS.length] ?? '#22c55e';
        const crown = p.id === this.hostId ? '👑 ' : '';
        const botTag = p.isBot ? ' 🤖' : '';
        const youTag = p.id === this.youId ? ' (คุณ)' : '';
        const status = p.ready || p.id === this.hostId ? '✅' : '⏳';
        row.innerHTML = `
          <div class="seat-left">
            <span class="seat-color" style="background:${color}"></span>
            <span>${crown}${p.name}${botTag}${youTag}</span>
          </div>
          <span>${status}</span>
        `;
      } else {
        row.innerHTML = `<span style="color:#94a3b8">ที่นั่งว่าง</span><span>—</span>`;
      }
      this.lobbySeats.appendChild(row);
    }
  }

  private updateHud(snap: { speed: number; dinos: Array<{ id: number; alive: boolean; score: number }> }): void {
    const me = snap.dinos.find((d) => d.id === this.youId);
    this.hudScore.textContent = String(me?.score ?? 0);
    this.hudSpeed.textContent = `${(snap.speed / BASE_SPEED).toFixed(1)}x`;

    this.hudPlayers.innerHTML = '';
    for (const p of this.players) {
      const d = snap.dinos.find((x) => x.id === p.id);
      const pill = document.createElement('div');
      pill.className = `hud-player-pill${d && !d.alive ? ' dead' : ''}`;
      const color = AVATAR_COLORS[p.avatar % AVATAR_COLORS.length] ?? '#22c55e';
      pill.innerHTML = `<span class="seat-color" style="background:${color}"></span><span>${p.name}</span><span>${d?.score ?? 0}</span>`;
      this.hudPlayers.appendChild(pill);
    }
  }

  private renderResult(ranking: RankEntry[]): void {
    this.btnRematch.classList.toggle('hidden', this.youId !== this.hostId);
    this.resultList.innerHTML = '';
    for (const r of ranking) {
      const row = document.createElement('div');
      row.className = `result-row${r.rank === 1 ? ' first' : ''}`;
      const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`;
      row.innerHTML = `<span>${medal} ${r.name}</span><span>${r.score} pts</span>`;
      this.resultList.appendChild(row);
    }
  }

  private showScreen(name: 'loading' | 'menu' | 'lobby' | 'hud' | 'result'): void {
    this.screenLoading.classList.toggle('hidden', name !== 'loading');
    this.screenMenu.classList.toggle('hidden', name !== 'menu');
    this.screenLobby.classList.toggle('hidden', name !== 'lobby');
    this.screenHud.classList.toggle('hidden', name !== 'hud');
    this.screenResult.classList.toggle('hidden', name !== 'result');
  }

  private showMenuError(msg: string): void {
    this.menuError.textContent = msg;
    this.menuError.classList.remove('hidden');
  }

  private showToast(msg: string): void {
    this.hudToast.textContent = msg;
    this.hudToast.classList.remove('hidden');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.hudToast.classList.add('hidden');
    }, 2200);
  }

  private startRenderLoop(): void {
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.scene.render(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
