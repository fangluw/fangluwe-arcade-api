import type { WSContext } from 'hono/ws';
import {
	CLOSE_CODES,
	GRACE_SECONDS,
	callLiar,
	forfeit,
	joinGame,
	parseClientMessage,
	placeBid,
	startGame,
	viewFor,
	type ErrorCode,
	type Game,
	type Player,
	type Result,
	type ServerMessage
} from '@fangluw/arcade-core/liars-dice';
import { readTicket } from '../lib/ticket.ts';
import { findGame, saveGame } from '../models/liars-dice.ts';

export type Conn = { ws: WSContext | null; player: Player | null; gameId: string | null };

type Room = {
	game: Game;
	conns: Set<Conn>;
	waitingFor: string | null;
	timer: ReturnType<typeof setTimeout> | undefined;
	saving: Promise<void>;
};

const rooms = new Map<string, Room>();

function send(conn: Conn, msg: ServerMessage) {
	if (conn.ws && conn.ws.readyState === 1) conn.ws.send(JSON.stringify(msg));
}

function sendError(conn: Conn, code: ErrorCode, message: string) {
	send(conn, { type: 'error', payload: { code, message } });
}

function refuse(conn: Conn, code: ErrorCode, message: string, closeCode: number) {
	sendError(conn, code, message);
	conn.ws?.close(closeCode, message.slice(0, 120));
}

function onlineIds(room: Room): string[] {
	const ids = new Set<string>();
	for (const conn of room.conns) if (conn.player) ids.add(conn.player.id);
	return [...ids];
}

export function playersOnline(gameId: string): string[] {
	const room = rooms.get(gameId);
	return room ? onlineIds(room) : [];
}

function broadcast(room: Room) {
	const online = onlineIds(room);
	for (const conn of room.conns) {
		send(conn, { type: 'state', payload: viewFor(room.game, conn.player?.id ?? null, online) });
	}
}

function save(room: Room) {
	const game = room.game;
	room.saving = room.saving
		.then(() => saveGame(game))
		.catch((err: unknown) => console.error('Saving game', game.id, 'failed:', err));
}

function update(room: Room, game: Game) {
	room.game = game;
	save(room);
	broadcast(room);
	watchTurn(room);
}

function watchTurn(room: Room) {
	const game = room.game;
	const turnId = game.status === 'playing' ? game.seats[game.turn].id : null;
	const missing = turnId !== null && !onlineIds(room).includes(turnId) ? turnId : null;
	if (missing === room.waitingFor) return;

	clearTimeout(room.timer);
	room.waitingFor = missing;
	if (missing) room.timer = setTimeout(() => timeUp(room, missing), GRACE_SECONDS * 1000);
}

function timeUp(room: Room, playerId: string) {
	room.waitingFor = null;
	const result = forfeit(room.game, playerId);
	if (result.ok) update(room, result.game);
}

export function handleMessage(conn: Conn, raw: unknown) {
	const msg = parseClientMessage(typeof raw === 'string' ? raw : '');
	if (!msg) return sendError(conn, 'BAD_MESSAGE', "The server didn't understand that message.");
	if (msg.type === 'auth') return void authenticate(conn, msg.payload.ticket, msg.payload.gameId);

	const room = conn.gameId ? rooms.get(conn.gameId) : undefined;
	if (!conn.player || !room) {
		return refuse(conn, 'NOT_AUTHENTICATED', 'Send your ticket first.', CLOSE_CODES.badTicket);
	}
	const id = conn.player.id;
	switch (msg.type) {
		case 'start':
			return play(conn, room, startGame(room.game, id, onlineIds(room)));
		case 'bid':
			return play(conn, room, placeBid(room.game, id, msg.payload.quantity, msg.payload.face));
		case 'liar':
			return play(conn, room, callLiar(room.game, id));
	}
}

function play(conn: Conn, room: Room, result: Result) {
	if (!result.ok) return sendError(conn, result.reason === 'forbidden' ? 'FORBIDDEN' : 'CONFLICT', result.error);
	update(room, result.game);
}

async function authenticate(conn: Conn, ticket: string, gameId: string) {
	if (conn.player) return sendError(conn, 'BAD_MESSAGE', 'This socket has already sent its ticket.');
	const player = await readTicket(ticket);
	if (!player) {
		return refuse(conn, 'NOT_AUTHENTICATED', 'Your ticket is missing or expired.', CLOSE_CODES.badTicket);
	}
	conn.player = player;
	await join(conn, player, gameId);
}

async function join(conn: Conn, player: Player, gameId: string) {
	const room = await openRoom(gameId);
	if (!room) return refuse(conn, 'NOT_FOUND', 'There is no game with that code.', CLOSE_CODES.notFound);
	if (conn.ws?.readyState !== 1) return forgetIfEmpty(gameId, room);

	const seated = room.game.seats.some((s) => s.id === player.id);
	if (!seated && room.game.status === 'waiting') {
		const result = joinGame(room.game, player);
		if (!result.ok) {
			refuse(conn, 'CANNOT_JOIN', result.error, CLOSE_CODES.cannotJoin);
			return forgetIfEmpty(gameId, room);
		}
		room.game = result.game;
		save(room);
	} else if (!seated && room.game.status === 'playing') {
		refuse(conn, 'CANNOT_JOIN', 'This game has already started.', CLOSE_CODES.cannotJoin);
		return forgetIfEmpty(gameId, room);
	}

	conn.gameId = gameId;
	room.conns.add(conn);
	broadcast(room);
	watchTurn(room);
}

async function openRoom(gameId: string): Promise<Room | null> {
	const existing = rooms.get(gameId);
	if (existing) return existing;
	const game = await findGame(gameId);
	if (!game) return null;
	const room = rooms.get(gameId) ?? {
		game,
		conns: new Set<Conn>(),
		waitingFor: null,
		timer: undefined,
		saving: Promise.resolve()
	};
	rooms.set(gameId, room);
	return room;
}

function forgetIfEmpty(gameId: string, room: Room) {
	if (room.conns.size > 0) return;
	clearTimeout(room.timer);
	rooms.delete(gameId);
}

export function leave(conn: Conn) {
	const gameId = conn.gameId;
	const room = gameId ? rooms.get(gameId) : undefined;
	if (!gameId || !room || !room.conns.delete(conn)) return;
	if (room.conns.size === 0) return forgetIfEmpty(gameId, room);
	broadcast(room);
	watchTurn(room);
}
