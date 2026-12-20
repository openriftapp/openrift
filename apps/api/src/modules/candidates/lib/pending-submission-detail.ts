import type {
  PendingCardSubmissionResponse,
  PendingSubmissionCardField,
  PendingSubmissionPrintingField,
} from "@openrift/shared/contracts/card-submissions";
import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";

import { proposedPrintingKey } from "./card-submission-diff.js";

const CARD_FIELDS: Record<string, PendingSubmissionCardField> = {
  name: "name",
  type: "types",
  superTypes: "superTypes",
  domains: "domains",
  energy: "energy",
  power: "power",
  might: "might",
  mightBonus: "mightBonus",
  tags: "tags",
};

const PRINTING_FIELDS: Record<string, PendingSubmissionPrintingField> = {
  shortCode: "shortCode",
  finish: "finish",
  language: "language",
  markerSlugs: "markerSlugs",
  rarity: "rarity",
  artist: "artist",
  artVariant: "artVariant",
  size: "size",
  flavorText: "flavorText",
  printedRulesText: "printedRulesText",
  printedEffectText: "printedEffectText",
  printedName: "printedName",
  isSigned: "isSigned",
  isOvernumbered: "isOvernumbered",
  image: "photo",
};

interface PendingChanges {
  card: PendingSubmissionCardField[] | null;
  printings: (PendingSubmissionPrintingField[] | null)[];
}

export function externalPhotoUrl(imageUrl: string): URL | null {
  const url = URL.parse(imageUrl);
  return url?.protocol === "https:" && !url.username && !url.password ? url : null;
}

function photoKind(imageUrl: string | null): "upload" | "link" | null {
  if (imageUrl === null) {
    return null;
  }
  if (isSubmissionUploadUrl(imageUrl)) {
    return "upload";
  }
  return externalPhotoUrl(imageUrl) ? "link" : null;
}

/**
 * Which submitted fields differed from the catalog at submit time, per the
 * stored `proposed_diff`. `null` marks something new, shown in full.
 */
function pendingChanges(diff: string[], printingKeys: (string | null)[]): PendingChanges {
  const card = diff.includes("card.new")
    ? null
    : diff.flatMap((path) => {
        const field = path.startsWith("card.")
          ? CARD_FIELDS[path.slice("card.".length)]
          : undefined;
        return field ? [field] : [];
      });
  const printings = printingKeys.map((key) => {
    if (key === null) {
      return null;
    }
    const prefix = `printing.${key}.`;
    const paths = diff.filter((path) => path.startsWith(prefix));
    if (paths.includes(`${prefix}new`)) {
      return null;
    }
    return paths.flatMap((path) => {
      const field = PRINTING_FIELDS[path.slice(prefix.length)];
      return field ? [field] : [];
    });
  });
  const matchedNothing =
    card !== null &&
    card.length === 0 &&
    printings.every((fields) => fields !== null && fields.length === 0);
  // The catalog side of a linked printing can change after submit, moving its key off the stored paths.
  if (matchedNothing) {
    return { card: null, printings: printings.map(() => null) };
  }
  return { card, printings };
}

type Card = Omit<PendingCardSubmissionResponse["card"], "changed">;
type Side = Omit<
  PendingCardSubmissionResponse["printings"][number],
  "changed" | "otherSide" | "photo"
> & {
  imageUrl: string | null;
};

interface PendingDetailRow extends Card {
  proposedDiff: string[];
  printings: (Side & {
    linkedSides: {
      shortCode: string;
      finish: string;
      markerSlugs: string[];
      language: string | null;
    }[];
    otherSide: (Side & { card: Card }) | null;
  })[];
}

export function presentPendingDetail({
  proposedDiff,
  printings,
  ...card
}: PendingDetailRow): PendingCardSubmissionResponse {
  const keyed = printings.map(({ linkedSides, ...printing }) => ({
    printing,
    key: proposedPrintingKey(printing, linkedSides),
  }));
  const changes = pendingChanges(
    proposedDiff,
    keyed.map(({ key }) => key),
  );
  return {
    card: { ...card, changed: changes.card },
    printings: keyed.map(({ printing: { otherSide, ...printing } }, index) => ({
      ...withPhotoKind(printing),
      changed: changes.printings[index] ?? null,
      otherSide: otherSide && withPhotoKind(otherSide),
    })),
  };
}

function withPhotoKind<T extends { imageUrl: string | null }>({ imageUrl, ...side }: T) {
  return { ...side, photo: photoKind(imageUrl) };
}
