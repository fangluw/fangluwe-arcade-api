import { Hono } from 'hono';
import { requireUser } from '../lib/auth.ts';
import { signTicket } from '../lib/ticket.ts';

export const ticket = new Hono();

ticket.get('/', async (c) => {
	const user = await requireUser(c);
	const value = await signTicket({ id: String(user._id), name: user.username });
	c.header('Cache-Control', 'no-store');
	return c.json({ ticket: value }, 200);
});
