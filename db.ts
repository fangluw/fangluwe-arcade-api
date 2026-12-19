import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
if (!uri) {
	throw new Error(
		'MONGODB_URI is not set. Locally, copy .env.example to .env and add your Atlas connection string. ' +
			'On Render, add it under Environment.'
	);
}

const client = new MongoClient(uri);
await client.connect();

export const db = client.db(process.env.MONGODB_DB || 'arcade');
