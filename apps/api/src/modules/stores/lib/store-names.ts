/** Legal forms and articles, which one platform's name often has and the other's lacks. */
const NAME_NOISE: ReadonlySet<string> = new Set(
  `ab ag and aps as bv co de der di die e eg gbr gmbh inc kg la las le les llc los ltd mbh of ohg
   oy pte pty s sa sas sarl sdn bhd sl spa srl srls the und y`.split(/\s+/u),
);

/** Words most stores share, so having one in common says nothing. */
const GENERIC_WORDS: ReadonlySet<string> = new Set(
  `card cards club collectables collectibles comic comics games game gaming hobbies hobby shop store
   tcg toys trading`.split(/\s+/u),
);

const LIGATURES: Record<string, string> = { ß: "ss", ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d" };

export function foldText(value: string): string {
  return value
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[ßøæœłđ]/gu, (letter) => LIGATURES[letter] ?? letter);
}

export function wordsOf(value: string): string[] {
  return foldText(value).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** The name's words run together without legal forms: "Kartenchaos OG" and "KARTEN-CHAOS" agree. */
export function nameKey(name: string): string {
  const words = wordsOf(name);
  return words.filter((word) => !NAME_NOISE.has(word)).join("") || words.join("");
}

export function distinctiveWords(name: string): Set<string> {
  return new Set(wordsOf(name).filter((word) => word.length >= 4 && !GENERIC_WORDS.has(word)));
}

export function trigrams(key: string): Set<string> {
  const padded = `  ${key} `;
  const grams = new Set<string>();
  for (let index = 0; index + 3 <= padded.length; index++) {
    grams.add(padded.slice(index, index + 3));
  }
  return grams;
}

export function overlap<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const value of small) {
    if (large.has(value)) {
      shared++;
    }
  }
  return shared;
}

/** Shared trigrams over all trigrams, 0 to 1. */
export function similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const shared = overlap(a, b);
  return shared === 0 ? 0 : shared / (a.size + b.size - shared);
}
