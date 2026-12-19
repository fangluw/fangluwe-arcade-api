import { ObjectId } from 'mongodb';
import type { Game } from '@fangluw/arcade-core/liars-dice';
import { db } from '../db.ts';

export type Room = {
	_id: ObjectId;
	game: Game;
	createdAt: Date;
	updatedAt: Date;
};

const rooms = db.collection<Room>('liarsDiceGames');

await rooms.createIndex({ 'game.status': 1, createdAt: -1 });
await rooms.createIndex({ 'game.seats.id': 1, updatedAt: -1 });

const GAME_ID = /^[a-f\d]{24}$/i;

export async function insertRoom(build: (id: string) => Game): Promise<Room> {
	const _id = new ObjectId();
	const now = new Date();
	const room: Room = { _id, game: build(_id.toHexString()), createdAt: now, updatedAt: now };
	await rooms.insertOne(room);
	return room;
}

export async function findRoom(id: ObjectId): Promise<Room | null> {
	return await rooms.findOne({ _id: id });
}

export async function findGame(id: string): Promise<Game | null> {
	if (!GAME_ID.test(id)) return null;
	const room = await rooms.findOne({ _id: new ObjectId(id) });
	return room ? room.game : null;
}

export async function listOpenRooms(): Promise<Room[]> {
	return await rooms.find({ 'game.status': 'waiting' }).sort({ createdAt: -1 }).limit(25).toArray();
}

export async function listRoomsFor(userId: string): Promise<Room[]> {
	return await rooms.find({ 'game.seats.id': userId }).sort({ updatedAt: -1 }).limit(20).toArray();
}

export async function saveGame(game: Game): Promise<void> {
	await rooms.updateOne({ _id: new ObjectId(game.id) }, { $set: { game, updatedAt: new Date() } });
}
