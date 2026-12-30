const PLAIN_NEGATIVE_NUMBER = /^-(?:\d+(?:\.\d*)?|\.\d+)$/u;

function startsLikeFormula(value: string): boolean {
  const rest = value.replace(/^'*[ \t\u00A0]*/u, "");
  const first = rest.charAt(0);
  if (first === "=" || first === "+" || first === "@") {
    return true;
  }
  return first === "-" && !PLAIN_NEGATIVE_NUMBER.test(rest);
}

export function quoteCsvField(value: string, separator = ","): string {
  return value.includes(separator) || /["\n\r]/u.test(value)
    ? `"${value.replaceAll('"', '""')}"`
    : value;
}

/** Also keeps a spreadsheet from running the field as a formula. */
export function escapeCsvField(value: string, separator = ","): string {
  return quoteCsvField(startsLikeFormula(value) ? `'${value}` : value, separator);
}

export function unescapeCsvField(value: string): string {
  return value.startsWith("'") && startsLikeFormula(value.slice(1)) ? value.slice(1) : value;
}
