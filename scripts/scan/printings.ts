/** The catalogue's printed sides in the shape the web app's `resolveLock` reads, both sides of a double-sided printing included. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import type {
  Marker,
  Printing,
  PrintingImage,
  PrintingPairedSide,
} from "../../packages/shared/src/types/catalog.js";
import { CACHE_DIR } from "./lib";

const CACHE_FILE = path.join(CACHE_DIR, "printing-sides.json");

const QUERY = `
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select p.printing_id as id, p.position as side, p.face_id as "faceId",
           case p.position when 1 then pr.face2_id else pr.face1_id end as "otherFaceId",
           p.card_id as "cardId", p.short_code as "shortCode", s.slug as "setSlug",
           p.art_variant as "artVariant", p.is_signed as "isSigned",
           p.is_overnumbered as "isOvernumbered", p.marker_slugs as "markerSlugs",
           p.finish, p.size, p.language, p.public_code as "publicCode",
           p.canonical_rank as "canonicalRank",
           coalesce((select json_agg(pi.image_file_id) from face_images pi
                     where pi.face_id = p.face_id), '[]'::json) as "imageIds"
    from printing_sides_ordered p
    join sets s on s.id = p.set_id
    join printings pr on pr.id = p.printing_id
  ) t
`;

interface PrintingRow {
  id: string;
  side: 1 | 2;
  faceId: string;
  otherFaceId: string | null;
  cardId: string;
  shortCode: string;
  setSlug: string;
  artVariant: string;
  isSigned: boolean;
  isOvernumbered: boolean;
  markerSlugs: string[];
  finish: string;
  size: string;
  language: string;
  publicCode: string;
  canonicalRank: number;
  imageIds: string[];
}

type ScanFields = Pick<
  Printing,
  | "printingId"
  | "side"
  | "faceId"
  | "cardId"
  | "shortCode"
  | "setSlug"
  | "isSigned"
  | "isOvernumbered"
  | "language"
  | "publicCode"
  | "canonicalRank"
> & {
  artVariant: string;
  finish: string;
  size: string;
  markers: Pick<Marker, "slug">[];
  images: Pick<PrintingImage, "imageId">[];
  pairedSide?: Pick<PrintingPairedSide, "faceId">;
};

export function loadPrintings(refresh = false): Printing[] {
  let rows: PrintingRow[];
  if (!refresh && fs.existsSync(CACHE_FILE)) {
    rows = JSON.parse(fs.readFileSync(CACHE_FILE, "utf-8")) as PrintingRow[];
  } else {
    const raw = execFileSync(
      "docker",
      ["exec", "openrift-db-1", "psql", "-U", "openrift", "-t", "-A", "-c", QUERY],
      { encoding: "utf-8", maxBuffer: 256 * 1024 * 1024 },
    );
    rows = JSON.parse(raw) as PrintingRow[];
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(rows));
  }
  // Only the fields resolveLock and sortForPicker read are filled in.
  return rows.map((row) => {
    const printing = {
      printingId: row.id,
      side: row.side,
      faceId: row.faceId,
      ...(row.otherFaceId === null ? {} : { pairedSide: { faceId: row.otherFaceId } }),
      cardId: row.cardId,
      shortCode: row.shortCode,
      setSlug: row.setSlug,
      artVariant: row.artVariant,
      isSigned: row.isSigned,
      isOvernumbered: row.isOvernumbered,
      markers: row.markerSlugs.map((slug) => ({ slug })),
      finish: row.finish,
      size: row.size,
      language: row.language,
      publicCode: row.publicCode,
      canonicalRank: row.canonicalRank,
      images: row.imageIds.map((imageId) => ({ imageId })),
    } satisfies ScanFields;
    return printing as unknown as Printing;
  });
}
