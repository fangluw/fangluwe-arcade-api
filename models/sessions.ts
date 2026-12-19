import { randomUUID } from 'node:crypto';
import type { ObjectId } from 'mongodb';
import { db } from '../db.ts';

export type Session = { _id: string; userId: ObjectId; createdAt: Date; expiresAt: Date };

const sessions = db.collection<Session>('sessions');

await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
await sessions.createIndex({ userId: 1 });

export const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export async function createSession(userId: ObjectId): Promise<Session> {
	const session: Session = {
		_id: randomUUID(),
		userId,
		createdAt: new Date(),
		expiresAt: new Date(Date.now() + SESSION_MS)
	};
	await sessions.insertOne(session);
	return session;
}

export async function findActiveSession(id: string): Promise<Session | null> {
	return await sessions.findOne({ _id: id, expiresAt: { $gt: new Date() } });
}

export async function deleteSession(id: string): Promise<boolean> {
	const result = await sessions.deleteOne({ _id: id });
	return result.deletedCount > 0;
}
