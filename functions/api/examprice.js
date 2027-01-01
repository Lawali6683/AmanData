import { publicPrices, planList, preflight } from './publicapi.js';

export const onRequestGet = (context) => publicPrices(context, 'exam', (env) => planList(env, 'exam'));
export const onRequestOptions = preflight;
