import type { CardSubmissionImageUploadResponse } from "@openrift/shared/contracts/card-submissions";
import { CameraIcon, ImageUpIcon, RotateCcwIcon, RotateCwIcon, UndoIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useId, useState } from "react";

import { StraightenEditor } from "@/components/straighten-editor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dropzone } from "@/components/ui/dropzone";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhotoLimitNotice } from "@/features/contribute/components/contribute-limit-notice";
import { useCardSubmissionSummary } from "@/features/contribute/hooks/use-card-submission-summary";
import { useUploadSubmissionImage } from "@/features/contribute/hooks/use-upload-submission-image";
import {
  photoFitsBudget,
  photosUsedUp,
  submissionsUsedUp,
} from "@/features/contribute/lib/submission-allowance";
import type { PhotoDraft } from "@/features/contribute/lib/submission-image-edit";
import { turnImage } from "@/features/contribute/lib/submission-image-edit";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { fullImageQuad, isFullImageQuad } from "@/lib/straighten-quad";
import { m } from "@/paraglide/messages.js";

interface PhotoFieldProps {
  draft: PhotoDraft;
  onChange: (draft: PhotoDraft) => void;
  linkError?: string;
  current?: ReactNode;
  existingSubmission?: boolean;
}

export function PhotoField({
  draft,
  onChange,
  linkError,
  current,
  existingSubmission = false,
}: PhotoFieldProps) {
  const linkId = useId();
  const [overBudget, setOverBudget] = useState(false);
  const upload = useUploadSubmissionImage();
  const { data: summary } = useCardSubmissionSummary();
  const capped =
    summary !== undefined &&
    (photosUsedUp(summary) || (!existingSubmission && submissionsUsedUp(summary)));
  const { upload: uploaded, corners, rotation } = draft;

  async function handleFiles(files: File[]) {
    const file = files[0];
    if (file === undefined) {
      return;
    }
    const fits = summary === undefined || photoFitsBudget(summary, file.size);
    setOverBudget(!fits);
    if (!fits) {
      return;
    }
    let photo: CardSubmissionImageUploadResponse | undefined;
    const ok = await runReportedMutation(async () => {
      photo = await upload.mutateAsync(file);
    });
    if (ok && photo) {
      onChange({
        upload: photo,
        corners: fullImageQuad(photo.width, photo.height),
        rotation: 0,
        link: "",
      });
    }
  }

  function handleLinkChange(value: string) {
    onChange(
      value.trim() === ""
        ? { ...draft, link: value }
        : { upload: null, corners: null, rotation: 0, link: value },
    );
  }

  const dropzoneLabel = upload.isPending
    ? m.contribute_image_dropzone_uploading()
    : uploaded === null
      ? m.contribute_image_dropzone_take()
      : m.contribute_image_dropzone_change();

  return (
    <div className="flex flex-col gap-4">
      {uploaded !== null && corners !== null && (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm">{m.contribute_image_edit_hint()}</p>
          <StraightenEditor
            url={uploaded.url}
            width={uploaded.width}
            height={uploaded.height}
            corners={corners}
            onCornersChange={(next) => onChange({ ...draft, corners: next })}
            rotation={rotation}
            before={current}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange({ ...draft, rotation: turnImage(rotation, "left") })}
            >
              <RotateCcwIcon className="size-4" />
              {m.contribute_image_rotate_left()}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange({ ...draft, rotation: turnImage(rotation, "right") })}
            >
              <RotateCwIcon className="size-4" />
              {m.contribute_image_rotate_right()}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={rotation === 0 && isFullImageQuad(corners, uploaded.width, uploaded.height)}
              onClick={() =>
                onChange({
                  ...draft,
                  corners: fullImageQuad(uploaded.width, uploaded.height),
                  rotation: 0,
                })
              }
            >
              <UndoIcon className="size-4" />
              {m.contribute_image_edit_reset()}
            </Button>
          </div>
        </div>
      )}
      {summary !== undefined && (
        <PhotoLimitNotice summary={summary} includeSubmissionLimit={!existingSubmission} />
      )}
      <Dropzone
        accept="image/*"
        disabled={upload.isPending || capped}
        icon={<ImageUpIcon className="text-muted-foreground size-5" />}
        label={dropzoneLabel}
        hint={m.contribute_image_dropzone_hint()}
        cameraLabel={m.contribute_image_dropzone_camera()}
        cameraIcon={<CameraIcon className="size-4" />}
        onFiles={(files) => void handleFiles(files)}
      />
      {overBudget && (
        <Alert variant="destructive">
          <AlertDescription>{m.contribute_upload_error_rate_limited()}</AlertDescription>
        </Alert>
      )}
      {upload.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {errorText(upload.error, m.contribute_error_generic())}
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={linkId}>{m.contribute_image_url_label()}</Label>
        <Input
          id={linkId}
          type="url"
          value={draft.link}
          onChange={(e) => handleLinkChange(e.target.value)}
          placeholder="https://..."
        />
        {linkError ? (
          <FieldError>{linkError}</FieldError>
        ) : (
          <p className="text-muted-foreground text-sm">{m.contribute_image_url_hint()}</p>
        )}
      </div>
    </div>
  );
}
