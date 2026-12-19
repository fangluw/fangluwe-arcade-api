import { sign, verify } from 'hono/jwt';
import type { Player } from '@fangluw/arcade-core/liars-dice';

const SECRET = process.env.TICKET_SECRET ?? '';
if (SECRET === '') {
	throw new Error(
		'TICKET_SECRET is not set. Add a long random string to .env locally, or under Environment on Render.'
	);
}

export const TICKET_SECONDS = 30;

export async function signTicket(player: Player): Promise<string> {
	const exp = Math.floor(Date.now() / 1000) + TICKET_SECONDS;
	return await sign({ sub: player.id, name: player.name, exp }, SECRET, 'HS256');
}

export async function readTicket(ticket: string): Promise<Player | null> {
	try {
		const payload = await verify(ticket, SECRET, 'HS256');
		if (typeof payload.sub === 'string' && typeof payload.name === 'string') {
			return { id: payload.sub, name: payload.name };
		}
	} catch {
	}
	return null;
}
