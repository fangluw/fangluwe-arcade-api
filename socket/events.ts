import type { WSEvents } from 'hono/ws';
import type { WebSocket, WebSocketServer } from 'ws';
import { handleMessage, leave, type Conn } from './rooms.ts';

export function socketEvents(): WSEvents {
	const conn: Conn = { ws: null, player: null, gameId: null };
	return {
		onOpen(_event, ws) {
			conn.ws = ws;
		},
		onMessage(event) {
			handleMessage(conn, event.data);
		},
		onClose() {
			leave(conn);
		},
		onError() {
			console.error('Socket error; onClose will follow');
		}
	};
}

const HEARTBEAT_MS = 15_000;

export function dropDeadSockets(wss: WebSocketServer) {
	const answered = new WeakSet<WebSocket>();
	wss.on('connection', (ws) => {
		answered.add(ws);
		ws.on('pong', () => answered.add(ws));
	});
	setInterval(() => {
		for (const ws of wss.clients) {
			if (!answered.has(ws)) {
				ws.terminate();
				continue;
			}
			answered.delete(ws);
			ws.ping();
		}
	}, HEARTBEAT_MS);
}
