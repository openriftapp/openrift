import { storeClaimConfirmationContract } from "@openrift/shared/contracts/store-management";
import type { StoreClaimConfirmation } from "@openrift/shared/types/api/store-management";
import { implement } from "@orpc/server";

import { requireUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";

const os = implement(storeClaimConfirmationContract).$context<ApiContext>().use(requireUser);

export const storeClaimConfirmationRouter = {
  show: os.show.handler(async ({ input, context, errors }): Promise<StoreClaimConfirmation> => {
    const claim = await context.repos.storeClaims.confirmationByToken(input.token);
    if (claim === undefined) {
      throw errors.NOT_FOUND();
    }
    return {
      storeName: claim.storeName,
      claimantName: claim.claimantName,
      message: claim.message,
      answer: claim.storeAnswer,
    };
  }),

  answer: os.answer.handler(async ({ input, context, errors }): Promise<void> => {
    if (!(await context.repos.storeClaims.recordAnswer(input.token, input.answer))) {
      throw errors.NOT_FOUND();
    }
  }),
};
