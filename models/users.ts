import type { ObjectId } from 'mongodb';
import { db } from '../db.ts';

type UserFields = { email: string; username: string; passwordHash: string; createdAt: Date };
export type User = UserFields & { _id: ObjectId };
export type PublicUserDoc = Omit<User, 'passwordHash'>;

const users = db.collection<UserFields>('users');

await users.createIndex({ email: 1 }, { unique: true });
await users.createIndex(
	{ username: 1 },
	{ unique: true, collation: { locale: 'en', strength: 2 } }
);

const WITHOUT_PASSWORD = { projection: { passwordHash: 0 } };

export async function createUser(fields: Omit<UserFields, 'createdAt'>): Promise<PublicUserDoc> {
	const doc: UserFields = { ...fields, createdAt: new Date() };
	const result = await users.insertOne(doc);
	return { _id: result.insertedId, email: doc.email, username: doc.username, createdAt: doc.createdAt };
}

export async function findUserForLogin(email: string): Promise<User | null> {
	return await users.findOne({ email });
}

export async function findUserById(id: ObjectId): Promise<PublicUserDoc | null> {
	return await users.findOne({ _id: id }, WITHOUT_PASSWORD);
}

export function isDuplicateKeyError(err: unknown): err is { code: 11000; keyPattern?: unknown } {
	return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}
