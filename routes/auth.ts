import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getSessionId, getUserId, toPublicUser } from '../lib/auth.ts';
import { readJson, valid } from '../lib/http.ts';
import { validateLogin, validateSignup } from '../lib/validate.ts';
import { createSession, deleteSession } from '../models/sessions.ts';
import { createUser, findUserById, findUserForLogin, isDuplicateKeyError } from '../models/users.ts';

export const auth = new Hono();

const SALT_ROUNDS = 10;

const DUMMY_HASH = await bcrypt.hash(randomUUID(), SALT_ROUNDS);

auth.post('/signup', async function (c) {
	const { email, username, password } = valid(validateSignup(await readJson(c)));

	const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

	try {
		const user = await createUser({ email, username, passwordHash });
		return c.json(toPublicUser(user), 201);
	} catch (err) {
		if (!isDuplicateKeyError(err)) throw err;
		const pattern = err.keyPattern;
		const field = typeof pattern === 'object' && pattern !== null && 'username' in pattern ? 'username' : 'email';
		const message =
			field === 'email' ? 'An account with that email already exists' : 'That username is taken';
		throw new HTTPException(409, { message, cause: { fields: { [field]: message } } });
	}
});

auth.post('/login', async function (c) {
	const { email, password } = valid(validateLogin(await readJson(c)));

	const user = await findUserForLogin(email);
	const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
	if (!user || !matches) {
		throw new HTTPException(401, { message: 'Invalid email or password' });
	}

	const session = await createSession(user._id);
	return c.json(
		{ sessionId: session._id, expiresAt: session.expiresAt, user: toPublicUser(user) },
		200
	);
});

auth.post('/logout', async function (c) {
	const sid = getSessionId(c);
	if (!sid) throw new HTTPException(401, { message: "You're not logged in" });
	await deleteSession(sid);
	return c.json({ ok: true }, 200);
});

auth.get('/me', async function (c) {
	const userId = await getUserId(c);
	if (!userId) throw new HTTPException(401, { message: 'Not logged in' });

	const user = await findUserById(userId);
	if (!user) throw new HTTPException(401, { message: 'Not logged in' });

	return c.json(toPublicUser(user), 200);
});
