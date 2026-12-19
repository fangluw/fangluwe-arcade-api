import {
	BATTLESHIP_SIZE,
	hideAfloatShips,
	isValidShot,
	shipCells,
	type BattleshipBoard,
	type Rng,
	type Square
} from '@fangluw/arcade-core';

const AXES: [number, number][] = [
	[1, 0],
	[0, 1]
];

export function chooseAiShot(board: BattleshipBoard, random: Rng = Math.random): Square {
	const view = hideAfloatShips(board);

	const open = squares().filter(({ x, y }) => isValidShot(view, x, y));
	if (open.length === 0) throw new Error('There are no squares left to fire at');

	const sunk = new Set(view.ships.flatMap(shipCells).map(key));
	const unfinished = squares().filter(
		(square) => view.shots[square.y][square.x] === 'hit' && !sunk.has(key(square))
	);

	if (unfinished.length > 0) {
		const along = lineEnds(view, unfinished);
		if (along.length > 0) return pick(along, random);
		const around = neighbours(view, unfinished);
		if (around.length > 0) return pick(around, random);
	}

	const checkerboard = open.filter(({ x, y }) => (x + y) % 2 === 0);
	return pick(checkerboard.length > 0 ? checkerboard : open, random);
}

function lineEnds(view: BattleshipBoard, hits: Square[]): Square[] {
	const isHit = new Set(hits.map(key));
	const found = new Map<string, Square>();

	for (const hit of hits) {
		for (const [dx, dy] of AXES) {
			if (!isHit.has(key({ x: hit.x + dx, y: hit.y + dy }))) continue;

			let start = hit;
			while (isHit.has(key({ x: start.x - dx, y: start.y - dy }))) {
				start = { x: start.x - dx, y: start.y - dy };
			}
			let end = hit;
			while (isHit.has(key({ x: end.x + dx, y: end.y + dy }))) {
				end = { x: end.x + dx, y: end.y + dy };
			}

			for (const square of [
				{ x: start.x - dx, y: start.y - dy },
				{ x: end.x + dx, y: end.y + dy }
			]) {
				if (isValidShot(view, square.x, square.y)) found.set(key(square), square);
			}
		}
	}
	return [...found.values()];
}

function neighbours(view: BattleshipBoard, hits: Square[]): Square[] {
	const found = new Map<string, Square>();
	const directions: [number, number][] = [...AXES, [-1, 0], [0, -1]];
	for (const hit of hits) {
		for (const [dx, dy] of directions) {
			const square = { x: hit.x + dx, y: hit.y + dy };
			if (isValidShot(view, square.x, square.y)) found.set(key(square), square);
		}
	}
	return [...found.values()];
}

function squares(): Square[] {
	return Array.from({ length: BATTLESHIP_SIZE * BATTLESHIP_SIZE }, (_, i) => ({
		x: i % BATTLESHIP_SIZE,
		y: Math.floor(i / BATTLESHIP_SIZE)
	}));
}

function pick(options: Square[], random: Rng): Square {
	const index = Math.floor(random() * options.length);
	return options[Math.min(Math.max(index, 0), options.length - 1)];
}

function key({ x, y }: Square): string {
	return `${x},${y}`;
}
