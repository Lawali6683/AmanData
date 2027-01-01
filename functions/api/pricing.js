import { round2 } from './walletcore.js';

export const RESELLER_SHARE = 0.5;
export const API_SHARE = 0.25;

export function tierPrices(customerPrice, providerCost) {
    const customer = round2(Number(customerPrice));
    const cost = Number(providerCost);
    if (!(customer > 0)) return null;
    if (!(cost > 0)) return { customer: customer, reseller: null, api: null };
    if (customer < cost) return null;
    const margin = customer - cost;
    return {
        customer: customer,
        reseller: round2(cost + margin * RESELLER_SHARE),
        api: round2(cost + margin * API_SHARE)
    };
}
