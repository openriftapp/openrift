/** Wire form of a store logo, mirrored by a CHECK on `store_profiles.logo_url`. */
const STORE_LOGO_URL_PATTERN =
  /^\/media\/store-logos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/u;

export function isStoreLogoUrl(url: string): boolean {
  return STORE_LOGO_URL_PATTERN.test(url);
}

/** Pixels, of the longer side. */
export const STORE_LOGO_SIZE = 1200;

export const STORE_LOGO_MAX_BYTES = 10 * 1024 * 1024;
