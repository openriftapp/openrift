import { countryFromAddress } from "../../../lib/address-country.js";
import { foldText, overlap, wordsOf } from "./store-names.js";

/** Street types and directions, which any two addresses may share. */
const ADDRESS_NOISE: ReadonlySet<string> = new Set(
  `street strasse road avenue avenida calle carrer drive boulevard highway unit suite shop floor
   north south east west`.split(/\s+/u),
);

/** A number after one of these is a unit, a floor or a road, never the house. */
const NOT_A_HOUSE_NUMBER =
  /\b(?:unit|suite|ste|level|floor|lot|shop|local|loja|highway|hwy|route|rte|us|sr|km|moo|soi|rt|rw)\b[ .#-]*\d+[a-z]?/gu;

/** Codes written in two parts: UK, Canada, then the digit pairs of several countries. */
const SPLIT_POSTAL_CODES = [
  /\b(?<head>[a-z]{1,2}\d[a-z\d]?) ?(?<tail>\d[a-z]{2})\b/gu,
  /\b(?<head>[a-z]\d[a-z]) ?(?<tail>\d[a-z]\d)\b/gu,
  /\b(?<head>\d{3}) (?<tail>\d{2})\b/gu,
  /\b(?<head>\d{2}|\d{4,5})-(?<tail>\d{3})\b/gu,
  /\b(?<head>\d{3})-(?<tail>\d{4})\b/gu,
];

/** From here on a number may be a postal code. */
const LONG_NUMBER_DIGITS = 4;

interface AddressParts {
  postal: ReadonlySet<string>;
  shortNumbers: ReadonlySet<string>;
  longNumbers: ReadonlySet<string>;
  words: ReadonlySet<string>;
  text: string;
}

export interface Place {
  address: AddressParts | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
}

function withoutCountry(address: string): string {
  const cut = Math.max(address.lastIndexOf(","), address.lastIndexOf("\n"));
  return cut > 0 && countryFromAddress(address.slice(cut + 1)) !== null
    ? address.slice(0, cut)
    : address;
}

export function parseAddress(address: string, city: string | null = null): AddressParts {
  const text = foldText(address).replaceAll(/\s+/gu, " ");
  const splitCodes: string[] = [];
  let rest = text;
  for (const pattern of SPLIT_POSTAL_CODES) {
    rest = rest.replaceAll(pattern, (match) => {
      splitCodes.push(match.replaceAll(/[ -]/gu, ""));
      return " ";
    });
  }
  const numbers = [...rest.replaceAll(NOT_A_HOUSE_NUMBER, " ").matchAll(/\d+[a-z]?/gu)].map(
    ([number]) => number.replace(/^0+/u, ""),
  );
  const isLong = (number: string) => number.replace(/\D/u, "").length >= LONG_NUMBER_DIGITS;
  const longNumbers = numbers.filter((number) => isLong(number));
  const cityWords = new Set(wordsOf(city ?? ""));
  return {
    text,
    postal: new Set([...splitCodes, ...longNumbers]),
    shortNumbers: new Set(numbers.filter((number) => number !== "" && !isLong(number))),
    longNumbers: new Set(longNumbers),
    words: new Set(
      wordsOf(withoutCountry(address)).filter(
        (word) =>
          word.length >= 4 && !/\d/u.test(word) && !ADDRESS_NOISE.has(word) && !cityWords.has(word),
      ),
    ),
  };
}

const EARTH_DIAMETER_KM = 12_742;

function distanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return EARTH_DIAMETER_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function kmBetween(a: Place, b: Place): number | null {
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) {
    return null;
  }
  return distanceKm(
    { latitude: a.latitude, longitude: a.longitude },
    { latitude: b.latitude, longitude: b.longitude },
  );
}

export type Closeness = "premises" | "block" | "town" | "area" | "unknown" | "apart";

/**
 * One shared long number may be the postal code alone, so without a shared
 * short number it takes two: the code and the house.
 */
function sharesPremises(a: AddressParts, b: AddressParts): boolean {
  const sharesHouse =
    overlap(a.shortNumbers, b.shortNumbers) > 0 || overlap(a.longNumbers, b.longNumbers) >= 2;
  const words = overlap(a.words, b.words);
  return sharesHouse && (words >= 2 || (words === 1 && overlap(a.postal, b.postal) > 0));
}

function sharesTown(a: AddressParts, b: AddressParts, city: string | null): boolean {
  return overlap(a.postal, b.postal) > 0 || (city !== null && a.text.includes(foldText(city)));
}

/**
 * The address decides over a contradicting distance: both platforms geocode, and
 * a few of their coordinates are on another continent.
 */
export function closeness(a: Place, b: Place): Closeness {
  const km = kmBetween(a, b);
  const from = a.address;
  const to = b.address;
  if ((from && to && sharesPremises(from, to)) || (km !== null && km <= 0.15)) {
    return "premises";
  }
  if (km !== null && km <= 0.5) {
    return "block";
  }
  if (km !== null && km > 100) {
    return "apart";
  }
  if ((km !== null && km <= 5) || (from && to && sharesTown(from, to, b.city))) {
    return "town";
  }
  return km !== null && km <= 25 ? "area" : "unknown";
}
