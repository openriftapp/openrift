import { COUNTRY_ADDRESS_NAMES } from "./country-address-names.js";

/** Drops case and combining marks, so "Türkiye", "TÜRKIYE" and "Turkiye" compare equal. */
function fold(value: string): string {
  return value
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[‘’`]/gu, "'")
    .replaceAll(/\s+/gu, " ")
    .replace(/\.+$/u, "")
    .trim();
}

const ISO_BY_NAME: ReadonlyMap<string, string> = new Map(
  COUNTRY_ADDRESS_NAMES.trim()
    .split("\n")
    .flatMap((line) => {
      const [iso = "", ...names] = line.split("|");
      return names.map((name) => [fold(name), iso] as const);
    }),
);

const ISO_CODES: ReadonlySet<string> = new Set(ISO_BY_NAME.values());

/** Scripts that run words together, so a country name there has no separator around it. */
const UNSPACED = /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Thai}\p{Script=Katakana}]/u;

const UNSPACED_NAMES = [...ISO_BY_NAME].filter(([name]) => UNSPACED.test(name));

const US_STATE_ZIP =
  /(?:^|[\s,])(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]) \d{5}(?:-\d{4})?$/u;

/** Codes no source uses for a state or province; any other needs a postal code before it. */
const UNAMBIGUOUS_CODES: ReadonlySet<string> = new Set(["AE", "GB", "US"]);

/** Also the names of a US state, which an address ends in without naming the country. */
const STATE_NAMES: ReadonlySet<string> = new Set(["georgia"]);

function isoTail(parts: readonly string[]): string | null {
  const code = parts.at(-1);
  if (code === undefined || !ISO_CODES.has(code)) {
    return null;
  }
  return UNAMBIGUOUS_CODES.has(code) || /\d/u.test(parts.at(-2) ?? "") ? code : null;
}

/** "HUNGARY (REP.)" and "Republic of Serbia" name the same country as their short forms. */
function shortName(name: string): string {
  return name
    .replace(/\s*\([^)]*\)$/u, "")
    .replace(/^republic of (?=\S)/u, "")
    .trim();
}

/** Postal codes stand on either side of the name: "4400 Hungary", "Singapore 437844". */
function withoutDigits(part: string): string {
  return part.replaceAll(/^[\d\s.-]+|[\d\s.-]+$/gu, "");
}

function namedCountry(part: string): string | null {
  const name = fold(part);
  if (STATE_NAMES.has(name)) {
    return null;
  }
  const exact = ISO_BY_NAME.get(name) ?? ISO_BY_NAME.get(shortName(name));
  if (exact !== undefined) {
    return exact;
  }
  const words = shortName(name).split(" ");
  for (let from = 1; from < words.length; from++) {
    const tail = words.slice(from).join(" ");
    const iso = ISO_BY_NAME.get(tail);
    // "New Mexico" and "New Jersey" end in another country's name.
    if (iso !== undefined && words[from - 1] !== "new" && !STATE_NAMES.has(tail)) {
      return iso;
    }
  }
  return null;
}

function unspacedCountry(address: string): string | null {
  const text = fold(withoutDigits(address));
  for (const [name, iso] of UNSPACED_NAMES) {
    if (text.startsWith(name) || text.endsWith(name)) {
      return iso;
    }
  }
  return null;
}

/**
 * The ISO 3166-1 alpha-2 code of the country an address names, in any layout or
 * listed language. Null when it names none, or only a state or province.
 */
export function countryFromAddress(address: string | null): string | null {
  if (address === null) {
    return null;
  }
  const parts = address
    .split(/[\n,،;]|\s-\s/u)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const code = isoTail(parts);
  if (code !== null) {
    return code;
  }
  const named = parts.map((part) => withoutDigits(part)).filter((part) => part !== "");
  const last = named.at(-1);
  if (last === undefined) {
    return null;
  }
  const first = ISO_BY_NAME.get(fold(named[0] ?? ""));
  return (
    namedCountry(last) ??
    unspacedCountry(address) ??
    (US_STATE_ZIP.test(address.trim()) || /\bUSA\b/u.test(address) ? "US" : null) ??
    (named.length > 1 ? first : undefined) ??
    null
  );
}
