import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { ObjectId } from 'mongodb';
import { findActiveSession } from '../models/sessions.ts';
import { findUserById, type PublicUserDoc } from '../models/users.ts';

export const SESSION_COOKIE = 'sid';

export type PublicUser = { id: string; email: string; username: string };

export function getSessionId(c: Context): string | null {
	const sid = getCookie(c, SESSION_COOKIE);
	return typeof sid === 'string' && sid.length > 0 && sid.length <= 100 ? sid : null;
}

export async function getUserId(c: Context): Promise<ObjectId | null> {
	const sid = getSessionId(c);
	if (!sid) return null;
	const session = await findActiveSession(sid);
	return session ? session.userId : null;
}

export async function requireUserId(c: Context): Promise<ObjectId> {
	const userId = await getUserId(c);
	if (!userId) throw new HTTPException(401, { message: 'Log in first' });
	return userId;
}

export async function requireUser(c: Context): Promise<PublicUserDoc> {
	const userId = await requireUserId(c);
	const user = await findUserById(userId);
	if (!user) throw new HTTPException(401, { message: 'That account no longer exists. Log in again.' });
	return user;
}

export function toPublicUser(user: PublicUserDoc): PublicUser {
	return { id: String(user._id), email: user.email, username: user.username };
}
