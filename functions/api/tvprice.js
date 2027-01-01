import { publicPrices, planList, preflight } from './publicapi.js';

export const onRequestGet = (context) => publicPrices(context, 'tv', (env) => planList(env, 'tv'));
export const onRequestOptions = preflight;
