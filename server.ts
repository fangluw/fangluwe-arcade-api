import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { serve, upgradeWebSocket } from '@hono/node-server';
import { WebSocketServer } from 'ws';
import { auth } from './routes/auth.ts';
import { games } from './routes/games.ts';
import { liarsDice } from './routes/liars-dice.ts';
import { ticket } from './routes/ticket.ts';
import { dropDeadSockets, socketEvents } from './socket/events.ts';

export const app = new Hono();

app.use(async function logRequests(c, next) {
	const start = Date.now();
	await next();
	console.log(c.req.method, c.req.path, c.res.status, `${Date.now() - start}ms`);
});

app.get('/', function (c) {
	return c.json({ name: "Carmen's Arcade API", docs: 'See README.md for every endpoint' }, 200);
});

app.get('/api/health', function (c) {
	return c.json({ ok: true }, 200);
});

app.route('/api/auth', auth);
app.route('/api/games', games);
app.route('/api/liars-dice/games', liarsDice);
app.route('/api/ticket', ticket);
app.get('/ws', upgradeWebSocket(socketEvents));

app.notFound(function (c) {
	return c.json({ error: `There is no ${c.req.method} ${c.req.path}` }, 404);
});

app.onError(function handleError(err: Error, c: Context) {
	if (err instanceof HTTPException) {
		const body: { error: string; fields?: unknown } = { error: err.message || defaultMessage(err.status) };
		if (typeof err.cause === 'object' && err.cause !== null && 'fields' in err.cause) {
			body.fields = err.cause.fields;
		}
		return c.json(body, err.status);
	}
	console.error(err);
	return c.json({ error: 'Something went wrong on the server' }, 500);
});

function defaultMessage(status: number): string {
	const messages: Record<number, string> = {
		400: 'Bad request',
		401: 'Log in first',
		403: "You don't have permission to do that",
		404: 'Not found',
		409: 'That clashes with the current state'
	};
	return messages[status] ?? 'Request failed';
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
dropDeadSockets(wss);

const port = Number(process.env.PORT) || 3000;
serve({ fetch: app.fetch, port, websocket: { server: wss } }, function (info) {
	console.log(`Arcade API listening on http://localhost:${info.port} (sockets on ws://localhost:${info.port}/ws)`);
});
