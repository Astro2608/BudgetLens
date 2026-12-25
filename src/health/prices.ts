// Requests are constant. No categories, dates, amounts or identifiers go into the URL.
export const SG_URL = 'https://data.gov.sg/api/action/datastore_search?resource_id=d_bdaff844e3ef89d39fceb962ff8f0791&limit=500';
export const WORLD_URL = 'https://api.worldbank.org/v2/country/all/indicator/FP.CPI.TOTL.ZG?format=json&mrnev=2&per_page=1000';
export const sources = {
  sg: { name: 'Singapore Department of Statistics', link: 'https://data.gov.sg/datasets?resultId=d_bdaff844e3ef89d39fceb962ff8f0791' },
  world: { name: 'World Bank', link: 'https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG' }
};

export const topics = {
  Groceries: 'Food Excl Food & Beverage Serving Services', Dining: 'Food & Beverage Serving Services',
  Rent: 'Actual Rentals For Housing', Electricity: 'Electricity', Water: 'Water Supply',
  Transit: 'Bus & Train Fares', Petrol: 'Petrol', Taxi: 'Point-To-Point Transport Services',
  Flights: 'Airfares', Health: 'Health', Education: 'Education', Clothing: 'Clothing & Footwear',
  Internet: 'Internet, Bundled & Other Telecommunication Services', Mobile: 'Mobile Communication Services',
  Transport: 'Transport', Utilities: 'Utilities & Other Fuels'
};
export type Topic = keyof typeof topics;
const patterns: [Topic, RegExp][] = [
  ['Rent', /\b(rent|rental|landlord)\b/i], ['Groceries', /\b(grocer(y|ies)|fairprice|ntuc|supermarket|sheng siong)\b/i],
  ['Dining', /\b(restaurant|dining|cafe|hawker|lunch|dinner|starbucks|food court)\b/i],
  ['Petrol', /\b(petrol|gasoline|fuel|shell)\b/i], ['Transit', /\b(mrt|bus|train|transit|simplygo|ezlink)\b/i],
  ['Taxi', /\b(taxi|gojek|grabcar|grab car)\b/i], ['Flights', /\b(airfare|flights?|airline)\b/i],
  ['Electricity', /\b(electricity|electric bill)\b/i], ['Water', /\bwater bill\b/i],
  ['Health', /\b(health|healthcare|medical|dentist|pharmacy|clinic)\b/i],
  ['Education', /\b(tuition|education|school fees)\b/i], ['Clothing', /\b(clothing|clothes|footwear)\b/i],
  ['Internet', /\b(wifi|broadband|internet)\b/i], ['Mobile', /\bmobile plan\b/i],
  ['Transport', /^transport$/i], ['Utilities', /^utilities$/i]
];
export function matchTopic(text: string) {
  const matches = patterns.filter(([, re]) => re.test(text.trim()));
  return matches.length === 1 ? matches[0][0] : undefined;
}

export interface Prices {
  source: keyof typeof sources;
  period: string;
  change: number | null;
  monthly: Record<string, Record<string, number>>;
}
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const change = (a: number, b: number) => a > 0 && Number.isFinite(b) ? (b / a - 1) * 100 : null;

export function singaporePrices(json: unknown): Prices {
  const rows = (json as {result?: {records?: Record<string, unknown>[]}})?.result?.records;
  if (!Array.isArray(rows)) throw Error('Missing price table');
  const monthly: Prices['monthly'] = {};
  for (const row of rows) {
    const title = String(row.DataSeries).trim();
    const topic = title === 'All Items' ? 'All' : Object.entries(topics).find(([, label]) => title === label)?.[0];
    if (!topic) continue;
    const values: Record<string, number> = {};
    for (const [key, value] of Object.entries(row)) {
      const month = months.indexOf(key.slice(4)) + 1;
      if (/^\d{4}[a-zA-Z]{3}$/.test(key) && month && Number(value) > 0 && Number.isFinite(Number(value))) {
        values[key.slice(0, 4) + '-' + String(month).padStart(2, '0')] = Number(value);
      }
    }
    monthly[topic] = values;
  }
  const period = Object.keys(monthly.All ?? {}).sort().pop();
  if (!period) throw Error('Missing index');
  const previous = String(Number(period.slice(0, 4)) - 1) + period.slice(4);
  const rate = change(monthly.All[previous], monthly.All[period]);
  if (rate == null) throw Error('Missing annual comparison');
  // Keep a small public window in memory. Saved reports keep only the selected comparisons.
  for (const series of Object.values(monthly)) {
    for (const key of Object.keys(series)) if (key < String(Number(period.slice(0,4)) - 3)) delete series[key];
  }
  return {source:'sg', period, change:rate, monthly};
}

export function worldPrices(json: unknown, country: string): Prices {
  if (!Array.isArray(json) || !Array.isArray(json[1])) throw Error('Missing price table');
  const latest = json[1].filter(row => row?.country?.id === country && row.indicator?.id === 'FP.CPI.TOTL.ZG'
    && /^\d{4}$/.test(row.date) && Number.isFinite(row.value)).sort((a,b) => Number(b.date) - Number(a.date))[0];
  return {source:'world', period:latest?.date ?? '', change:latest?.value ?? null, monthly:{}};
}

export async function downloadPrices(country: string, signal: AbortSignal): Promise<Prices> {
  const request = async (url: string) => {
    const response = await fetch(url, {credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store',
      redirect:'error', signal});
    if (!response.ok) throw Error('Price data unavailable');
    return response.json();
  };
  if (country === 'SG') {
    try { return singaporePrices(await request(SG_URL)); }
    catch (error) { if (signal.aborted) throw error; }
  }
  return worldPrices(await request(WORLD_URL), country);
}
