import type { ObjectId } from 'mongodb';
import {
	coordinateLabel,
	createRandomBoard,
	hideAfloatShips,
	isGameComplete,
	isSunk,
	isValidShot,
	shipAt,
	updateBoard,
	type BattleshipBoard,
	type Rng,
	type Shot
} from '@fangluw/arcade-core';
import type { PublicUserDoc } from '../models/users.ts';
import { chooseAiShot } from './ai.ts';
import type { Problem } from './http.ts';

export const AI_USERNAME = 'AI Bot';

export type BattleStatus = 'waiting' | 'active' | 'finished';
export type BattlePlayer = { userId: ObjectId | null; username: string; ai?: boolean };
export type ShotRecord = { seat: number; x: number; y: number; result: Shot; sunk: string | null; at: Date };

export type GameFields = {
	status: BattleStatus;
	vsAi: boolean;
	players: BattlePlayer[];
	boards: BattleshipBoard[];
	turn: number | null;
	winner: number | null;
	shots: ShotRecord[];
	version: number;
	createdAt: Date;
	updatedAt: Date;
};
export type BattleGame = GameFields & { _id: ObjectId };
export type GameSummaryFields = Pick<
	BattleGame,
	'_id' | 'status' | 'vsAi' | 'players' | 'turn' | 'winner' | 'createdAt' | 'updatedAt'
>;

type UserId = ObjectId | string | null | undefined;
type NewPlayer = Pick<PublicUserDoc, '_id' | 'username'>;

export function createGameDocument(
	creator: NewPlayer,
	{ vsAi = false } = {},
	random: Rng = Math.random,
	now = new Date()
): GameFields {
	const players: BattlePlayer[] = [{ userId: creator._id, username: creator.username }];
	if (vsAi) players.push({ userId: null, username: AI_USERNAME, ai: true });

	return {
		status: vsAi ? 'active' : 'waiting',
		vsAi,
		players,
		boards: [createRandomBoard(random), createRandomBoard(random)],
		turn: vsAi ? 0 : null,
		winner: null,
		shots: [],
		version: 0,
		createdAt: now,
		updatedAt: now
	};
}

export function seatOf(game: { players: BattlePlayer[] }, userId: UserId): number | null {
	if (userId === null || userId === undefined) return null;
	const id = String(userId);
	const seat = game.players.findIndex((player) => player.userId != null && String(player.userId) === id);
	return seat === -1 ? null : seat;
}

export function checkViewAccess(game: BattleGame, userId: UserId): Problem {
	if (game.status === 'finished') return null;
	if (userId === null || userId === undefined) {
		return { status: 401, message: 'Log in to see this game. Visitors can watch a game once it is over.' };
	}
	if (game.status === 'waiting') return null;
	if (seatOf(game, userId) === null) {
		return {
			status: 403,
			message: 'Only the two players can see a game in progress. You can watch it once it is over.'
		};
	}
	return null;
}

export function checkJoin(game: BattleGame, userId: UserId): Problem {
	if (game.vsAi) {
		return { status: 403, message: 'This is a game against the computer, so nobody else can join it' };
	}
	if (seatOf(game, userId) !== null) return { status: 409, message: "You're already in this game" };
	if (game.status !== 'waiting') return { status: 409, message: 'This game already has two players' };
	return null;
}

export function checkShot(game: BattleGame, userId: UserId, x: number, y: number): Problem {
	const seat = seatOf(game, userId);
	if (seat === null) return { status: 403, message: "You're not a player in this game" };
	if (game.status === 'waiting') return { status: 409, message: 'Wait for an opponent to join before firing' };
	if (game.status === 'finished') return { status: 409, message: 'This game is over' };
	if (game.turn !== seat) return { status: 409, message: "It's not your turn" };
	if (!isValidShot(game.boards[1 - seat], x, y)) {
		return { status: 409, message: `You already fired at ${coordinateLabel(x, y)}` };
	}
	return null;
}

export function joinGame(game: BattleGame, user: NewPlayer, random: Rng = Math.random, now = new Date()): BattleGame {
	return {
		...game,
		status: 'active',
		players: [...game.players, { userId: user._id, username: user.username }],
		turn: random() < 0.5 ? 0 : 1,
		updatedAt: now
	};
}

export function fireShot(
	game: BattleGame,
	seat: number,
	x: number,
	y: number,
	now = new Date()
): { game: BattleGame; shot: ShotRecord } {
	const target = 1 - seat;
	const board = updateBoard(game.boards[target], x, y);
	const ship = shipAt(board, x, y);
	const shot: ShotRecord = {
		seat,
		x,
		y,
		result: board.shots[y][x],
		sunk: ship && isSunk(board, ship) ? ship.name : null,
		at: now
	};
	const over = isGameComplete(board);

	const boards = [...game.boards];
	boards[target] = board;

	return {
		game: {
			...game,
			boards,
			shots: [...game.shots, shot],
			status: over ? 'finished' : 'active',
			turn: over ? null : target,
			winner: over ? seat : null,
			updatedAt: now
		},
		shot
	};
}

export function takeTurn(
	game: BattleGame,
	seat: number,
	x: number,
	y: number,
	random: Rng = Math.random,
	now = new Date()
): { game: BattleGame; shot: ShotRecord; reply: ShotRecord | null } {
	const first = fireShot(game, seat, x, y, now);
	if (!first.game.vsAi || first.game.status !== 'active') {
		return { game: first.game, shot: first.shot, reply: null };
	}

	const aiSeat = 1 - seat;
	const target = chooseAiShot(first.game.boards[seat], random);
	const second = fireShot(first.game, aiSeat, target.x, target.y, now);
	return { game: second.game, shot: first.shot, reply: second.shot };
}

export function summarizeGame(game: GameSummaryFields, viewerId: UserId) {
	const you = seatOf(game, viewerId);
	return {
		id: String(game._id),
		status: game.status,
		vsAi: Boolean(game.vsAi),
		players: game.players.map((player) => ({ username: player.username, ai: Boolean(player.ai) })),
		you,
		turn: game.turn ?? null,
		winner: game.winner ?? null,
		yourTurn: you !== null && game.status === 'active' && game.turn === you,
		canJoin: viewerId != null && you === null && game.status === 'waiting' && !game.vsAi,
		createdAt: game.createdAt,
		updatedAt: game.updatedAt
	};
}

export function viewGame(game: BattleGame, viewerId: UserId) {
	const summary = summarizeGame(game, viewerId);
	const { you } = summary;
	const finished = game.status === 'finished';

	const boards = game.boards.map((board, seat): BattleshipBoard | null => {
		if (finished) return { ships: board.ships, shots: board.shots };
		if (you === null || !game.players[seat]) return null;
		return seat === you ? { ships: board.ships, shots: board.shots } : hideAfloatShips(board);
	});

	return {
		...summary,
		boards,
		shots: game.shots.map(({ seat, x, y, result, sunk }) => ({ seat, x, y, result, sunk })),
		version: game.version
	};
}
