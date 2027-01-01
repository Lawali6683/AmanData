import { publicPrices, planList, preflight } from './publicapi.js';

export const onRequestGet = (context) => publicPrices(context, 'data', (env) => planList(env, 'data'));
export const onRequestOptions = preflight;
