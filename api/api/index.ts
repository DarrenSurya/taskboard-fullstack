// Vercel serverless entry point: the same Express app, exported as a request handler.
// Local development and tests keep using src/server.ts and src/app.ts unchanged.
import { createApp } from '../src/app';

export default createApp();
