import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getUserId, requireUser, requireUserId } from '../lib/auth.ts';
import { gameIdParam, notFound, readJson, refuse, valid } from '../lib/http.ts';
import {
	checkJoin,
	checkShot,
	checkViewAccess,
	createGameDocument,
	joinGame,
	seatOf,
	summarizeGame,
	takeTurn,
	viewGame,
	type GameSummaryFields,
	type ShotRecord
} from '../lib/rules.ts';
import { validateJoin, validateNewGame, validateShot } from '../lib/validate.ts';
import {
	findGame,
	insertGame,
	listFinishedGames,
	listGamesForUser,
	listWaitingGames,
	saveGame
} from '../models/games.ts';

export const games = new Hono();

const RACE_LOST = 'This game changed while your request was on its way. Reload it and try again.';

games.get('/', async function (c) {
	const userId = await getUserId(c);
	const [waiting, mine, finished] = await Promise.all([
		listWaitingGames(userId),
		userId ? listGamesForUser(userId) : [],
		listFinishedGames()
	]);
	const summarize = (game: GameSummaryFields) => summarizeGame(game, userId);
	return c.json(
		{ waiting: waiting.map(summarize), mine: mine.map(summarize), finished: finished.map(summarize) },
		200
	);
});

games.post('/', async function (c) {
	const user = await requireUser(c);
	const { opponent } = valid(validateNewGame(await readJson(c, { optional: true })));

	const game = await insertGame(createGameDocument(user, { vsAi: opponent === 'ai' }));

	c.header('Location', `/api/games/${game._id}`);
	return c.json(viewGame(game, user._id), 201);
});

games.get('/:id', async function (c) {
	const id = gameIdParam(c);
	const userId = await getUserId(c);

	const game = await findGame(id);
	if (!game) throw notFound('Game not found');
	refuse(checkViewAccess(game, userId));

	return c.json(viewGame(game, userId), 200);
});

games.post('/:id/players', async function (c) {
	const id = gameIdParam(c);
	const user = await requireUser(c);
	valid(validateJoin(await readJson(c, { optional: true })));

	const game = await findGame(id);
	if (!game) throw notFound('Game not found');
	refuse(checkJoin(game, user._id));

	const saved = await saveGame(game, joinGame(game, user));
	if (!saved) throw new HTTPException(409, { message: 'Someone else joined this game first' });

	c.header('Location', `/api/games/${id}`);
	return c.json(viewGame(saved, user._id), 201);
});

games.post('/:id/shots', async function (c) {
	const id = gameIdParam(c);
	const userId = await requireUserId(c);
	const { x, y } = valid(validateShot(await readJson(c)));

	const game = await findGame(id);
	if (!game) throw notFound('Game not found');
	refuse(checkShot(game, userId, x, y));

	const seat = seatOf(game, userId);
	if (seat === null) throw new HTTPException(403, { message: "You're not a player in this game" });
	const turn = takeTurn(game, seat, x, y);
	const saved = await saveGame(game, turn.game);
	if (!saved) throw new HTTPException(409, { message: RACE_LOST });

	return c.json({ shot: publicShot(turn.shot), reply: publicShot(turn.reply), game: viewGame(saved, userId) }, 201);
});

function publicShot(shot: ShotRecord | null) {
	if (!shot) return null;
	const { seat, x, y, result, sunk } = shot;
	return { seat, x, y, result, sunk };
}
