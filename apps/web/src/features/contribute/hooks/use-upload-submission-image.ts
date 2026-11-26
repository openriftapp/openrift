import type { CardSubmissionImageUploadResponse } from "@openrift/shared/contracts/card-submissions";

import { cardSubmissionsKeys } from "@/features/contribute/lib/contribute-query-keys";
import { uploadImageErrorMessage } from "@/features/contribute/lib/submission-upload-error";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useUserId } from "@/hooks/use-session";
import { postMultipart } from "@/lib/server-fns/upload";

function uploadSubmissionImage(file: File): Promise<CardSubmissionImageUploadResponse> {
  const body = new FormData();
  body.append("file", file);
  return postMultipart<CardSubmissionImageUploadResponse>("/api/v1/card-submissions/images", body, {
    messageForStatus: uploadImageErrorMessage,
  });
}

export function useUploadSubmissionImage() {
  const userId = useUserId();
  return useMutationWithInvalidation({
    mutationFn: uploadSubmissionImage,
    invalidates: [cardSubmissionsKeys.summary(userId ?? "")],
    meta: { inlineError: true },
  });
}
