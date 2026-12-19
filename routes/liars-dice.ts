import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { MAX_PLAYERS, newGame, viewFor, type Player } from '@fangluw/arcade-core/liars-dice';
import { getUserId, requireUser } from '../lib/auth.ts';
import { gameIdParam } from '../lib/http.ts';
import { findRoom, insertRoom, listOpenRooms, listRoomsFor, type Room } from '../models/liars-dice.ts';
import { playersOnline } from '../socket/rooms.ts';

export const liarsDice = new Hono();

liarsDice.get('/', async (c) => {
	const userId = await currentUserId(c);
	const [open, mine] = await Promise.all([listOpenRooms(), userId ? listRoomsFor(userId) : []]);
	return c.json(
		{ open: open.map((r) => summarize(r, userId)), mine: mine.map((r) => summarize(r, userId)) },
		200
	);
});

liarsDice.post('/', async (c) => {
	const player = await requirePlayer(c);
	const room = await insertRoom((id) => newGame(id, player));
	c.header('Location', `/api/liars-dice/games/${room.game.id}`);
	return c.json(viewFor(room.game, player.id), 201);
});

liarsDice.get('/:id', async (c) => {
	const { game } = await requireRoom(c);
	const userId = await currentUserId(c);

	if (game.status !== 'finished') {
		if (!userId) {
			throw new HTTPException(401, { message: 'Log in to see this game. Visitors can watch it once it is over.' });
		}
		const seated = game.seats.some((seat) => seat.id === userId);
		if (!seated && game.status === 'playing') {
			throw new HTTPException(409, {
				message: "This game has already started, so it can't be joined. You can watch it once it is over."
			});
		}
		if (!seated && game.seats.length >= MAX_PLAYERS) {
			throw new HTTPException(409, { message: `This room is full (${MAX_PLAYERS} players).` });
		}
	}
	return c.json(viewFor(game, userId, playersOnline(game.id)), 200);
});

async function currentUserId(c: Context): Promise<string | null> {
	const userId = await getUserId(c);
	return userId ? String(userId) : null;
}

async function requirePlayer(c: Context): Promise<Player> {
	const user = await requireUser(c);
	return { id: String(user._id), name: user.username };
}

async function requireRoom(c: Context): Promise<Room> {
	const room = await findRoom(gameIdParam(c));
	if (!room) throw new HTTPException(404, { message: 'Game not found' });
	return room;
}

function summarize(room: Room, userId: string | null) {
	const game = room.game;
	return {
		id: game.id,
		status: game.status,
		host: game.seats[0].name,
		players: game.seats.map((seat) => seat.name),
		joined: userId !== null && game.seats.some((seat) => seat.id === userId),
		updatedAt: room.updatedAt
	};
}
