import { lookup } from "node:dns/promises";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  stat,
  statfs,
  unlink,
  writeFile,
} from "node:fs/promises";

import sharp from "sharp";

interface Fs {
  mkdir: typeof mkdir;
  readFile: typeof readFile;
  readdir: typeof readdir;
  rename: typeof rename;
  stat: typeof stat;
  statfs: typeof statfs;
  unlink: typeof unlink;
  writeFile: typeof writeFile;
}

/**
 * Not `typeof globalThis.fetch`: under Bun's types that carries a `preconnect`
 * static that would force every fake to implement it too.
 */
export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

type Sharp = typeof sharp;

/** Resolve a hostname to every address it maps to (for SSRF checks). */
type DnsLookupAll = (hostname: string) => Promise<{ address: string }[]>;

export interface Io {
  fs: Fs;
  fetch: Fetch;
  sharp: Sharp;
  dnsLookupAll: DnsLookupAll;
}

export const defaultIo: Io = {
  fs: { mkdir, readFile, readdir, rename, stat, statfs, unlink, writeFile },
  fetch: globalThis.fetch,
  sharp,
  dnsLookupAll: (hostname) => lookup(hostname, { all: true }),
};
