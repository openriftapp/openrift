import { adminPrintingDeskContract } from "@openrift/shared/contracts/admin/printing-desk";
import { implement } from "@orpc/server";

import { forbidden } from "../../../errors.js";
import { assertFound } from "../../../lib/assertions.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { finishPrintingAccepts } from "../../candidates/services/accept-candidate-printings.js";
import { recordAdminEvent } from "../../system/services/record-admin-event.js";
import { toDeskImages, toDeskPrintingRow } from "../lib/printing-desk-presenters.js";
import {
  assertDeskImageFileScope,
  assertDeskPrintingScope,
  assertImageScope,
  assertPrintingSideScope,
  canUseDesk,
  createDeskPrinting,
  imagesDeletableBy,
  removeDeskSide,
  setDeskPairedSide,
  updateDeskPrinting,
} from "../services/printing-desk.js";

const os = implement(adminPrintingDeskContract).$context<ApiContext>().use(requireAuthedUser);

export const adminPrintingDeskRouter = {
  list: os.list.handler(async ({ input, context }) => {
    const { adminEvents, printingDesk } = context.repos;
    const mine = new Set(await adminEvents.printingIdsCreatedBy(context.userId));

    const rows =
      input.mode === "mine"
        ? await printingDesk.listDeskPrintings({ printingIds: [...mine] })
        : await printingDesk.listDeskPrintings({ promosOnly: true });

    const isAdmin = context.adminAccess?.isAdmin ?? false;
    return {
      printings: rows.map((row) =>
        toDeskPrintingRow(row, { createdByMe: mine.has(row.printingId), isAdmin }),
      ),
    };
  }),

  cardPrintings: os.cardPrintings.handler(async ({ input, context }) => {
    const { adminEvents, printingDesk } = context.repos;
    const card = await printingDesk.getDeskCardBySlug(input.cardSlug);
    assertFound(card, "Card not found");

    const mine = new Set(await adminEvents.printingIdsCreatedBy(context.userId));
    const rows = await printingDesk.listDeskPrintingsForCard(card.id);

    const isAdmin = context.adminAccess?.isAdmin ?? false;
    const readOnly = !canUseDesk(context.adminAccess);
    return {
      card,
      printings: rows.map((row) =>
        toDeskPrintingRow(row, { createdByMe: mine.has(row.printingId), isAdmin, readOnly }),
      ),
    };
  }),

  get: os.get.handler(async ({ input, context }) => {
    const { adminEvents, printingDesk } = context.repos;
    const row = await printingDesk.getDeskPrinting(input.printingId, input.side === 2 ? 2 : 1);
    assertFound(row, "Printing not found");

    const createdByMe = await adminEvents.wasPrintingCreatedBy(input.printingId, context.userId);
    const images = await printingDesk.listDeskImages(input.printingId);
    const readOnly = !canUseDesk(context.adminAccess);
    const deletable = readOnly
      ? new Set<string>()
      : await imagesDeletableBy(
          context.repos,
          context.adminAccess,
          context.userId,
          images.map((image) => image.printingImageId),
        );

    return {
      printing: toDeskPrintingRow(row, {
        createdByMe,
        isAdmin: context.adminAccess?.isAdmin ?? false,
        readOnly,
      }),
      images: toDeskImages(images, deletable),
    };
  }),

  create: os.create.handler(async ({ input, context }) => {
    if (input.rarity !== undefined && context.adminAccess?.isAdmin !== true) {
      throw forbidden("Only an admin sets the rarity.");
    }
    if (
      input.pairedSide !== undefined &&
      "cardId" in input.pairedSide &&
      context.adminAccess?.isAdmin !== true
    ) {
      throw forbidden("Only an admin adds a new paired face.");
    }
    const created = await createDeskPrinting(
      context.transact,
      context.repos,
      context.userId,
      input,
    );
    await finishPrintingAccepts(context.repos, context.io, [created]);
    return { printingId: created.printingId };
  }),

  update: os.update.handler(async ({ input, context }): Promise<void> => {
    await updateDeskPrinting(
      context.transact,
      context.repos,
      context.adminAccess,
      context.userId,
      input,
    );
  }),

  setPairedSide: os.setPairedSide.handler(async ({ input, context }): Promise<void> => {
    await setDeskPairedSide(
      context.transact,
      context.repos,
      context.adminAccess,
      context.userId,
      input,
    );
  }),

  removePairedSide: os.removePairedSide.handler(async ({ input, context }): Promise<void> => {
    await removeDeskSide(
      context.transact,
      context.io,
      context.repos,
      context.adminAccess,
      context.userId,
      input,
    );
  }),

  updateImage: os.updateImage.handler(async ({ input, context }): Promise<void> => {
    const { printingDesk } = context.repos;
    const { imageFileId, ...patch } = input;

    const current = await printingDesk.getImageCredit(imageFileId);
    assertFound(current, "Image file not found");
    await assertDeskImageFileScope(context.repos, context.adminAccess, context.userId, imageFileId);

    await printingDesk.updateImageCredit(imageFileId, patch);

    await recordAdminEvent(context.repos, context.userId, {
      action: "image.credit",
      entityType: "image",
      entityId: imageFileId,
      oldValues: { ...current },
      newValues: { ...current, ...patch },
    });
  }),

  setImageFace: os.setImageFace.handler(async ({ input, context }): Promise<void> => {
    const { printingImages } = context.repos;
    const { printingImageId, printingId, face } = input;

    // The side is relative to the printing on screen: a shared side is front on one, back on another.
    const current = await printingImages.sideOnPrinting(printingImageId, printingId);
    assertFound(current, "Printing image not found");
    await assertDeskPrintingScope(context.repos, context.adminAccess, context.userId, printingId);
    await assertImageScope(context.repos, context.adminAccess, context.userId, printingImageId);

    if (current === face) {
      return;
    }
    await assertPrintingSideScope(
      context.repos,
      context.adminAccess,
      context.userId,
      printingId,
      face,
    );

    await printingImages.setFace(printingImageId, face, printingId);

    await recordAdminEvent(context.repos, context.userId, {
      action: "image.face",
      entityType: "image",
      entityId: printingImageId,
      oldValues: { face: current },
      newValues: { face },
    });

    await context.repos.catalog.refreshCatalogViews();
  }),
};
