import { BATTLESHIP_SIZE } from '@fangluw/arcade-core';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME = /^[A-Za-z0-9_-]+$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const OPPONENTS = Object.freeze(['human', 'ai'] as const);
export type Opponent = (typeof OPPONENTS)[number];

type Fields = Record<string, string>;
export type Validation<T> = { ok: true; value: T } | { ok: false; message: string; fields?: Fields };

export function validateSignup(body: unknown): Validation<{ email: string; username: string; password: string }> {
	const shape = checkShape(body, ['email', 'username', 'password']);
	if (!shape.ok) return shape;
	const input = shape.value;

	const fields: Fields = {};
	const email = normalizeEmail(input.email);
	if (typeof input.email !== 'string' || email === '') {
		fields.email = 'Enter your email address';
	} else if (email.length > 254 || !EMAIL.test(email)) {
		fields.email = 'Enter a valid email address, like name@example.com';
	}

	const username = typeof input.username === 'string' ? input.username.trim() : '';
	if (username === '') {
		fields.username = 'Choose a username';
	} else if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
		fields.username = `Usernames are ${USERNAME_MIN} to ${USERNAME_MAX} characters long`;
	} else if (!USERNAME.test(username)) {
		fields.username = 'Use only letters, numbers, hyphens and underscores';
	}

	const password = input.password;
	if (typeof password !== 'string' || password === '') {
		fields.password = 'Choose a password';
	} else if (password.length < PASSWORD_MIN) {
		fields.password = `Passwords need at least ${PASSWORD_MIN} characters`;
	} else if (byteLength(password) > PASSWORD_MAX_BYTES) {
		fields.password = `Passwords can be at most ${PASSWORD_MAX_BYTES} bytes long`;
	}

	if (Object.keys(fields).length > 0 || typeof password !== 'string') {
		return invalid('Check the highlighted fields', fields);
	}
	return { ok: true, value: { email, username, password } };
}

export function validateLogin(body: unknown): Validation<{ email: string; password: string }> {
	const shape = checkShape(body, ['email', 'password']);
	if (!shape.ok) return shape;
	const { email, password } = shape.value;

	const fields: Fields = {};
	if (typeof email !== 'string' || normalizeEmail(email) === '') {
		fields.email = 'Enter your email address';
	}
	if (typeof password !== 'string' || password === '') {
		fields.password = 'Enter your password';
	} else if (password.length > 1024) {
		fields.password = 'That password is too long';
	}

	if (Object.keys(fields).length > 0 || typeof password !== 'string') {
		return invalid('Enter your email and password', fields);
	}
	return { ok: true, value: { email: normalizeEmail(email), password } };
}

export function validateNewGame(body: unknown): Validation<{ opponent: Opponent }> {
	const shape = checkShape(body ?? {}, ['opponent']);
	if (!shape.ok) return shape;

	const opponent = shape.value.opponent ?? 'human';
	if (opponent !== 'human' && opponent !== 'ai') {
		return invalid('opponent must be "human" or "ai"', { opponent: 'Choose "human" or "ai"' });
	}
	return { ok: true, value: { opponent } };
}

export function validateJoin(body: unknown): Validation<Record<string, never>> {
	const shape = checkShape(body ?? {}, []);
	return shape.ok ? { ok: true, value: {} } : shape;
}

export function validateShot(body: unknown): Validation<{ x: number; y: number }> {
	const shape = checkShape(body, ['x', 'y']);
	if (!shape.ok) return shape;
	const { x, y } = shape.value;

	const fields: Fields = {};
	if (!isCoordinate(x)) fields.x = `x must be a whole number from 0 to ${BATTLESHIP_SIZE - 1}`;
	if (!isCoordinate(y)) fields.y = `y must be a whole number from 0 to ${BATTLESHIP_SIZE - 1}`;
	if (!isCoordinate(x) || !isCoordinate(y)) {
		return invalid(`x and y must be whole numbers from 0 to ${BATTLESHIP_SIZE - 1}`, fields);
	}
	return { ok: true, value: { x, y } };
}

export function validateGameId(id: unknown): Validation<string> {
	if (typeof id !== 'string' || !OBJECT_ID.test(id)) {
		return invalid('That is not a valid game id');
	}
	return { ok: true, value: id.toLowerCase() };
}

export function normalizeEmail(email: unknown): string {
	return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function isCoordinate(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < BATTLESHIP_SIZE;
}

function checkShape(body: unknown, allowed: string[]): Validation<Record<string, unknown>> {
	if (body === null || typeof body !== 'object' || Array.isArray(body)) {
		return invalid('The request body must be a JSON object');
	}
	const record: Record<string, unknown> = { ...body };
	const unexpected = Object.keys(record).filter((key) => !allowed.includes(key));
	if (unexpected.length > 0) {
		return invalid(
			`Unexpected field${unexpected.length > 1 ? 's' : ''}: ${unexpected.join(', ')}. ` +
				`Allowed: ${allowed.join(', ') || 'none'}`
		);
	}
	return { ok: true, value: record };
}

function invalid(message: string, fields?: Fields): { ok: false; message: string; fields?: Fields } {
	return fields ? { ok: false, message, fields } : { ok: false, message };
}

function byteLength(text: string): number {
	return new TextEncoder().encode(text).length;
}
