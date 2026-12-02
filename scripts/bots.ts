import WebSocket from 'ws';
import type { ClientMsg, ServerMsg } from '../shared/protocol.js';

const code = process.argv[2]?.toUpperCase();
const count = Math.max(1, Number(process.argv[3] ?? 1));
const url = process.env.WS_URL ?? 'ws://localhost:2567/ws';

if (!code) {
  console.error('Usage: npm run bots -- <ROOM_CODE> [count]');
  process.exit(1);
}

for (let i = 0; i < count; i++) {
  const ws = new WebSocket(url);
  let myId = 0;

  ws.on('open', () => {
    const join: ClientMsg = { t: 'join', mode: 'code', name: `Bot${i + 1}`, avatar: (i + 1) % 6, code };
    ws.send(JSON.stringify(join));
  });

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString()) as ServerMsg;
    if (msg.t === 'welcome') {
      myId = msg.you;
      ws.send(JSON.stringify({ t: 'ready', v: true } satisfies ClientMsg));
    } else if (msg.t === 'snap') {
      const me = msg.s.dinos.find((d) => d.id === myId);
      if (!me?.alive) return;
      const near = msg.s.obstacles.find((o) => o.z > 0 && o.z < Math.max(2.6, msg.s.speed * 0.24));
      if (near && me.y <= 0.001) {
        ws.send(JSON.stringify({ t: 'jump' } satisfies ClientMsg));
      }
    }
  });
}
