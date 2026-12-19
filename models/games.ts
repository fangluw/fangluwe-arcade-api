import type { Filter, ObjectId } from 'mongodb';
import { db } from '../db.ts';
import type { BattleGame, GameFields, GameSummaryFields } from '../lib/rules.ts';

const games = db.collection<GameFields>('games');

await games.createIndex({ status: 1, createdAt: -1 });
await games.createIndex({ 'players.userId': 1, updatedAt: -1 });

const SUMMARY = {
	projection: {
		status: 1,
		vsAi: 1,
		players: 1,
		turn: 1,
		winner: 1,
		createdAt: 1,
		updatedAt: 1
	}
};

export async function insertGame(doc: GameFields): Promise<BattleGame> {
	const result = await games.insertOne(doc);
	return { ...doc, _id: result.insertedId };
}

export async function findGame(id: ObjectId): Promise<BattleGame | null> {
	return await games.findOne({ _id: id });
}

export async function listWaitingGames(excludeUserId: ObjectId | null): Promise<GameSummaryFields[]> {
	const filter: Filter<GameFields> = { status: 'waiting', vsAi: false };
	if (excludeUserId) filter['players.userId'] = { $ne: excludeUserId };
	return await games.find(filter, SUMMARY).sort({ createdAt: -1 }).limit(25).toArray();
}

export async function listGamesForUser(userId: ObjectId): Promise<GameSummaryFields[]> {
	return await games
		.find({ 'players.userId': userId }, SUMMARY)
		.sort({ updatedAt: -1 })
		.limit(30)
		.toArray();
}

export async function listFinishedGames(): Promise<GameSummaryFields[]> {
	return await games.find({ status: 'finished' }, SUMMARY).sort({ updatedAt: -1 }).limit(10).toArray();
}

export async function saveGame(game: BattleGame, next: BattleGame): Promise<BattleGame | null> {
	const { _id, version: _oldVersion, ...fields } = next;
	const version = game.version + 1;
	const result = await games.updateOne(
		{ _id: game._id, version: game.version },
		{ $set: { ...fields, version } }
	);
	return result.matchedCount === 1 ? { ...next, version } : null;
}
