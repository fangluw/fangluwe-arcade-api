import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ObjectId } from 'mongodb';
import { validateGameId, type Validation } from './validate.ts';

export type Problem = { status: 401 | 403 | 409; message: string } | null;

export async function readJson(c: Context, { optional = false } = {}): Promise<unknown> {
	const raw = await c.req.text();
	if (raw.trim() === '') {
		if (optional) return {};
		throw new HTTPException(400, { message: 'This request needs a JSON body' });
	}
	const type = c.req.header('content-type') ?? '';
	if (!type.toLowerCase().includes('application/json')) {
		throw new HTTPException(400, { message: 'Send the body as JSON with Content-Type: application/json' });
	}
	try {
		return JSON.parse(raw);
	} catch {
		throw new HTTPException(400, { message: 'The request body is not valid JSON' });
	}
}

export function valid<T>(result: Validation<T>): T {
	if (result.ok) return result.value;
	throw new HTTPException(400, {
		message: result.message,
		cause: result.fields ? { fields: result.fields } : undefined
	});
}

export function refuse(problem: Problem): void {
	if (problem) throw new HTTPException(problem.status, { message: problem.message });
}

export function gameIdParam(c: Context): ObjectId {
	return new ObjectId(valid(validateGameId(c.req.param('id'))));
}

export function notFound(message: string): HTTPException {
	return new HTTPException(404, { message });
}
