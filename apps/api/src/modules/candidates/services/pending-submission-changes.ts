import type {
  CardSubmissionInput,
  PendingSubmissionRevision,
  PendingSubmissionUpdate,
  SubmissionSide,
} from "@openrift/shared/contracts/card-submissions";
import { cardSubmissionSchema } from "@openrift/shared/contracts/card-submissions";
import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";
import { slugifyName } from "@openrift/shared/strings";

import type { Repos, Transact } from "../../../deps.js";
import {
  buildUserSubmissionCard,
  ingestUserSubmission,
  submissionStamp,
} from "./ingest-user-submission.js";

type StagedSubmission = NonNullable<
  Awaited<ReturnType<Repos["cardSubmissions"]["pendingDetailForUser"]>>
>;
type StagedSide = Omit<StagedSubmission["printings"][number], "otherSide">;
type SidePatch = PendingSubmissionUpdate["sides"][number];

const unavailable = { status: "unavailable" } as const;

async function lockEditableSubmission(
  repos: Repos,
  userId: string,
  input: PendingSubmissionRevision,
) {
  const row = await repos.cardSubmissions.lockForUser(userId, input.id);
  if (!row) {
    return { status: "missing" } as const;
  }
  if (
    row.status !== "pending" ||
    row.candidateCardId === null ||
    row.editRevision !== input.revision
  ) {
    return unavailable;
  }
  const stagingIds = await repos.cardSubmissions.lockSubmissionStaging(row.candidateCardId);
  const staged = await repos.cardSubmissions.pendingDetailForUser(userId, input.id);
  if (!staged?.editable) {
    return unavailable;
  }
  return { status: "editable", row, stagingIds, staged } as const;
}

function cardInput(card: StagedSubmission["card"]): CardSubmissionInput["card"] {
  return {
    name: card.name,
    ...(card.types.length > 0 ? { types: card.types } : {}),
    super_types: card.superTypes,
    domains: card.domains,
    energy: card.energy,
    power: card.power,
    might: card.might,
    might_bonus: card.mightBonus,
    tags: card.tags,
  };
}

function applyCardPatch(
  card: StagedSubmission["card"],
  patch?: Partial<CardSubmissionInput["card"]>,
) {
  const values = { ...cardInput(card), ...patch };
  if (values.types?.length === 0) {
    delete values.types;
  }
  return values;
}

function sideInput(side: StagedSide, patch?: SidePatch): SubmissionSide {
  const image =
    patch?.photo === undefined
      ? { image_url: side.imageUrl }
      : { image_url: patch.photo.url, image_edit: patch.photo.edit };
  if (side.faceId !== null) {
    return { face_id: side.faceId, ...image };
  }
  return {
    public_code: side.publicCode ?? side.shortCode,
    set_id: side.setId,
    set_name: side.setName,
    rarity: side.rarity,
    finish: side.finish,
    size: side.size,
    language: side.language,
    art_variant: side.artVariant,
    printed_name: side.printedName,
    printed_year: side.printedYear,
    artist: side.artist,
    is_signed: side.isSigned ?? false,
    is_overnumbered: side.isOvernumbered ?? false,
    printed_rules_text: side.printedRulesText,
    printed_effect_text: side.printedEffectText,
    flavor_text: side.flavorText,
    marker_slugs: side.markerSlugs,
    distribution_channel_slugs: side.distributionChannelSlugs,
    ...patch?.printing,
    ...image,
  };
}

function rebuildPayload(staged: StagedSubmission, slug: string, input: PendingSubmissionUpdate) {
  const patches = new Map(input.sides.map((patch) => [patch.id, patch]));
  const knownSides = new Map<string, { side: StagedSide; paired: boolean }>(
    staged.printings.flatMap(({ otherSide, ...side }) => [
      [side.id, { side, paired: false }] as const,
      ...(otherSide ? [[otherSide.id, { side: otherSide, paired: true }] as const] : []),
    ]),
  );
  if (
    patches.size !== input.sides.length ||
    input.sides.some((patch) => {
      const target = knownSides.get(patch.id);
      return (
        !target ||
        (target.side.faceId !== null && (patch.card || patch.printing)) ||
        (patch.card !== undefined && !target.paired)
      );
    })
  ) {
    return {
      status: "invalid",
      errors: ["A changed side is not editable in this submission."],
    } as const;
  }

  return cardSubmissionSchema.safeParse({
    slug,
    card: applyCardPatch(staged.card, input.card),
    printings: staged.printings.map(({ otherSide, ...side }) => {
      const own = sideInput(side, patches.get(side.id));
      if (!otherSide) {
        return { printing_id: side.printingId ?? undefined, sides: [own] };
      }
      const patch = patches.get(otherSide.id);
      const paired = sideInput(otherSide, patch);
      return {
        sides: [
          own,
          "face_id" in paired
            ? paired
            : {
                ...paired,
                card: applyCardPatch(otherSide.card, patch?.card),
              },
        ],
      };
    }),
    submissionNote: input.note,
  });
}

/** Revalidate the edited submission through the normal staging path without charging another daily slot. */
export function updatePendingSubmission(
  transact: Transact,
  userId: string,
  input: PendingSubmissionUpdate,
  now: Date,
) {
  return transact(async (repos) => {
    await repos.ingest.lockCardAndMetaSubmissions(userId);
    const current = await lockEditableSubmission(repos, userId, input);
    if (current.status !== "editable") {
      return current;
    }
    const payload = rebuildPayload(
      current.staged,
      current.row.externalId.split("--").slice(0, -2).join("--") ||
        slugifyName(current.row.cardName) ||
        "contribution",
      input,
    );
    if ("status" in payload) {
      return payload;
    }
    if (!payload.success) {
      return {
        status: "invalid",
        errors: payload.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
      } as const;
    }
    const uploads = [
      ...new Set(
        input.sides.flatMap(({ photo }) =>
          photo && isSubmissionUploadUrl(photo.url) ? [photo.url] : [],
        ),
      ),
    ];
    if (uploads.length > 0) {
      const ownedUploads = await repos.submissionUploads.ownedByUser(userId, uploads);
      if (ownedUploads.length !== uploads.length) {
        return { status: "invalid", errors: ["Only your own photo uploads can be used."] } as const;
      }
    }
    if (
      current.row.kind === "image" &&
      !payload.data.printings.some(({ sides }) => sides.some((side) => side.image_url))
    ) {
      return { status: "invalid", errors: ["An image contribution needs a photo."] } as const;
    }
    return ingestUserSubmission((run) => run(repos), {
      userId,
      now,
      submissionNote: input.note,
      card: buildUserSubmissionCard(payload.data, userId, submissionStamp(now)),
      replace: { id: current.row.id, stagingIds: current.stagingIds },
    });
  });
}

/** Keep an empty ledger entry so withdrawal does not reset the daily allowance. */
export function withdrawPendingSubmission(
  transact: Transact,
  userId: string,
  input: PendingSubmissionRevision,
  now: Date,
) {
  return transact(async (repos) => {
    const current = await lockEditableSubmission(repos, userId, input);
    if (current.status !== "editable") {
      return current;
    }
    await repos.cardSubmissions.withdraw(input.id, now);
    await repos.ingest.deleteCandidateCards(current.stagingIds);
    return { status: "ok" } as const;
  });
}
