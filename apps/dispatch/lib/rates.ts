// Kestrel's rate table. Prices are computed here, never by the model.

export const CITIES: Record<string, [number, number]> = {
  "Atlanta, GA": [33.749, -84.388], "Boise, ID": [43.615, -116.202], "Charlotte, NC": [35.227, -80.843], "Chicago, IL": [41.878, -87.63],
  "Cincinnati, OH": [39.103, -84.512], "Columbus, OH": [39.961, -82.999], "Dallas, TX": [32.777, -96.797], "Denver, CO": [39.739, -104.99],
  "Fresno, CA": [36.738, -119.787], "Grand Rapids, MI": [42.963, -85.668], "Houston, TX": [29.76, -95.37], "Indianapolis, IN": [39.768, -86.158],
  "Kansas City, MO": [39.1, -94.579], "Las Vegas, NV": [36.17, -115.14], "Los Angeles, CA": [34.052, -118.244], "Louisville, KY": [38.253, -85.759],
  "Memphis, TN": [35.149, -90.049], "Nashville, TN": [36.163, -86.781], "Phoenix, AZ": [33.448, -112.074], "Pittsburgh, PA": [40.441, -79.996],
  "Raleigh, NC": [35.78, -78.639], "Reno, NV": [39.53, -119.814], "Salt Lake City, UT": [40.761, -111.891], "St. Louis, MO": [38.627, -90.199],
};
export const ACCESSORIALS = { liftgate: 75, inside_delivery: 125, appointment: 35 } as const;
export type Accessorial = keyof typeof ACCESSORIALS;

const RATE_PER_MILE = { FTL: 2.45, Reefer: 2.95 };
const LTL_PER_PALLET_PER_MILE = 0.105;
const LTL_MINIMUM = 285;
const FUEL = 0.18;
const ROAD_FACTOR = 1.18; // straight-line distance to typical road miles

export function findCity(q: string) {
  const s = q.toLowerCase().replace(/[^a-z ,]/g, "").replace(/\s+/g, " ").trim();
  return (
    Object.keys(CITIES).find((c) => {
      const name = c.split(",")[0].toLowerCase();
      return s === c.toLowerCase() || s === name || s.startsWith(`${name},`) || s.startsWith(`${name} `);
    }) ?? null
  );
}

export function miles(a: string, b: string) {
  const [la1, lo1] = CITIES[a], [la2, lo2] = CITIES[b];
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(la2 - la1) / 2) ** 2 + Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(lo2 - lo1) / 2) ** 2;
  return Math.round(3958.8 * 2 * Math.asin(Math.sqrt(h)) * ROAD_FACTOR);
}

const cents = (n: number) => Math.round(n * 100) / 100;

export type Quote = { origin: string; destination: string; mode: "FTL" | "LTL" | "Reefer"; pallets: number; weight_lb: number; accessorials: Accessorial[]; miles: number; linehaul: number; fuel: number; extras: number; total: number };

/** Prices a lane. Throws with a plain message when the request can't be priced. */
export function price(origin: string, destination: string, mode: "FTL" | "LTL" | "Reefer", pallets: number, weight_lb: number, accessorials: Accessorial[] = []): Quote {
  const o = findCity(origin), d = findCity(destination);
  if (!o || !d) throw new Error(`We don't have a rate for ${!o ? origin : destination} yet. Sales prices it by hand.`);
  if (o === d) throw new Error("Origin and destination are the same city.");
  if (pallets < 1 || pallets > 26) throw new Error("A truckload fits 1 to 26 pallets.");
  if (weight_lb < 100 || weight_lb > 44000) throw new Error("Weight must be between 100 and 44,000 lb.");
  const m = miles(o, d);
  // LTL only up to 10 pallets; larger LTL requests are priced as a full truck.
  const effMode = mode === "LTL" && pallets > 10 ? "FTL" : mode;
  const linehaul = cents(effMode === "LTL" ? Math.max(LTL_MINIMUM, pallets * m * LTL_PER_PALLET_PER_MILE) : m * RATE_PER_MILE[effMode]);
  const fuel = cents(linehaul * FUEL);
  const extras = [...new Set(accessorials)].reduce((s, a) => s + ACCESSORIALS[a], 0);
  return { origin: o, destination: d, mode: effMode, pallets, weight_lb, accessorials: [...new Set(accessorials)], miles: m, linehaul, fuel, extras, total: cents(linehaul + fuel + extras) };
}
