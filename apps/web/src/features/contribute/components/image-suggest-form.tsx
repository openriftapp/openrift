import type { ImageQuad, ImageRotation } from "@openrift/shared/contracts/admin/card-images";
import type { CardSubmissionImageUploadResponse } from "@openrift/shared/contracts/card-submissions";
import { imageUrl as cardImageUrl } from "@openrift/shared/image-url";
import type { Card, Printing } from "@openrift/shared/types/catalog";
import {
  CameraIcon,
  CheckCircle2Icon,
  ImageUpIcon,
  RotateCcwIcon,
  RotateCwIcon,
  SendIcon,
  UndoIcon,
} from "lucide-react";
import { useState } from "react";

import { Heading } from "@/components/heading";
import { StraightenEditor } from "@/components/straighten-editor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dropzone } from "@/components/ui/dropzone";
import { FieldError } from "@/components/ui/field";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PhotoLimitNotice } from "@/features/contribute/components/contribute-limit-notice";
import { MissingImagesList } from "@/features/contribute/components/missing-images-list";
import { useSubmitCard } from "@/features/contribute/hooks/use-card-submission";
import { useCardSubmissionSummary } from "@/features/contribute/hooks/use-card-submission-summary";
import { useMyMissingImages } from "@/features/contribute/hooks/use-missing-images";
import { useUploadSubmissionImage } from "@/features/contribute/hooks/use-upload-submission-image";
import type { ValidationError } from "@/features/contribute/lib/contribute-json";
import {
  buildImagePatchState,
  buildSubmissionPayload,
  validateContribution,
} from "@/features/contribute/lib/contribute-json";
import { otherMissingImages } from "@/features/contribute/lib/missing-images";
import {
  photoFitsBudget,
  photosUsedUp,
  submissionsUsedUp,
} from "@/features/contribute/lib/submission-allowance";
import {
  submissionImageEdit,
  turnImage,
  withImageEdit,
} from "@/features/contribute/lib/submission-image-edit";
import { errorText } from "@/lib/error-text";
import { fullImageQuad, isFullImageQuad } from "@/lib/straighten-quad";
import { m } from "@/paraglide/messages.js";

interface ImageSuggestFormProps {
  card: Card;
  printing: Printing;
  setSlug: string;
  setName: string;
}

export function ImageSuggestForm({ card, printing, setSlug, setName }: ImageSuggestFormProps) {
  const [imageUrl, setImageUrl] = useState("");
  const [note, setNote] = useState("");
  const [uploaded, setUploaded] = useState<CardSubmissionImageUploadResponse | null>(null);
  const [corners, setCorners] = useState<ImageQuad | null>(null);
  const [rotation, setRotation] = useState<ImageRotation>(0);
  const [overBudget, setOverBudget] = useState(false);
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [submitted, setSubmitted] = useState(false);

  const upload = useUploadSubmissionImage();
  const submit = useSubmitCard();
  const { data: summary } = useCardSubmissionSummary();
  const submissionsCapped = summary !== undefined && submissionsUsedUp(summary);
  const photosCapped = summary !== undefined && photosUsedUp(summary);

  const currentImage = printing.images[0];
  const uploadedUrl = uploaded?.url ?? null;
  const chosenUrl = uploadedUrl ?? imageUrl.trim();
  const urlError = submitted
    ? chosenUrl === ""
      ? m.contribute_image_required()
      : errors.find((e) => e.path === "printings[0].imageUrl")?.message
    : undefined;

  function handleFiles(files: File[]) {
    const file = files[0];
    if (file === undefined) {
      return;
    }
    const fits = summary === undefined || photoFitsBudget(summary, file.size);
    setOverBudget(!fits);
    if (!fits) {
      return;
    }
    upload.mutate(file, {
      onSuccess: (photo) => {
        setUploaded(photo);
        setCorners(fullImageQuad(photo.width, photo.height));
        setRotation(0);
        setImageUrl("");
      },
    });
  }

  function handleUrlChange(value: string) {
    setImageUrl(value);
    if (value.trim() !== "") {
      setUploaded(null);
      setCorners(null);
    }
  }

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (chosenUrl === "") {
      return;
    }
    const state = buildImagePatchState({
      cardName: card.name,
      cardSlug: card.slug,
      printing,
      setSlug,
      setName,
      imageUrl: chosenUrl,
    });
    const result = validateContribution(state);
    setErrors(result.errors);
    if (!result.ok) {
      return;
    }
    const edit =
      uploaded !== null && corners !== null
        ? submissionImageEdit(uploaded, corners, rotation)
        : null;
    submit.mutate(withImageEdit(buildSubmissionPayload(state, currentImage ? note : null), edit));
  }

  if (submit.isSuccess) {
    return (
      <div className="flex flex-col gap-6">
        <Alert>
          <CheckCircle2Icon className="size-4" />
          <AlertTitle>{m.contribute_image_success_title()}</AlertTitle>
          <AlertDescription>{m.contribute_submit_success_body()}</AlertDescription>
        </Alert>
        {!currentImage && (
          <MoreMissingImages current={{ printingId: printing.printingId, cardSlug: card.slug }} />
        )}
      </div>
    );
  }

  const dropzoneLabel = upload.isPending
    ? m.contribute_image_dropzone_uploading()
    : uploadedUrl === null
      ? m.contribute_image_dropzone_take()
      : m.contribute_image_dropzone_change();

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {currentImage && (
        <figure className="flex flex-col gap-1.5">
          <figcaption className="text-sm font-medium">
            {m.contribute_image_current_label()}
          </figcaption>
          <ImgWithFallback
            fallback={null}
            src={cardImageUrl(currentImage.imageId, "400w")}
            alt={card.name}
            className="ring-border max-h-80 w-fit rounded-lg object-contain ring-1"
          />
        </figure>
      )}

      <div className="flex flex-col gap-3">
        {uploaded !== null && corners !== null && (
          <div className="flex flex-col gap-3">
            <p className="text-muted-foreground text-sm">{m.contribute_image_edit_hint()}</p>
            <StraightenEditor
              url={uploaded.url}
              width={uploaded.width}
              height={uploaded.height}
              corners={corners}
              onCornersChange={setCorners}
              previewQuad={
                isFullImageQuad(corners, uploaded.width, uploaded.height) ? null : corners
              }
              rotation={rotation}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRotation(turnImage(rotation, "left"))}
              >
                <RotateCcwIcon className="size-4" />
                {m.contribute_image_rotate_left()}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRotation(turnImage(rotation, "right"))}
              >
                <RotateCwIcon className="size-4" />
                {m.contribute_image_rotate_right()}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={
                  rotation === 0 && isFullImageQuad(corners, uploaded.width, uploaded.height)
                }
                onClick={() => {
                  setCorners(fullImageQuad(uploaded.width, uploaded.height));
                  setRotation(0);
                }}
              >
                <UndoIcon className="size-4" />
                {m.contribute_image_edit_reset()}
              </Button>
            </div>
          </div>
        )}
        {summary !== undefined && <PhotoLimitNotice summary={summary} />}
        <Dropzone
          accept="image/*"
          disabled={upload.isPending || photosCapped || submissionsCapped}
          icon={<ImageUpIcon className="text-muted-foreground size-5" />}
          label={dropzoneLabel}
          hint={m.contribute_image_dropzone_hint()}
          cameraLabel={m.contribute_image_dropzone_camera()}
          cameraIcon={<CameraIcon className="size-4" />}
          onFiles={handleFiles}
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
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="image-url">{m.contribute_image_url_label()}</Label>
        <Input
          id="image-url"
          type="url"
          value={imageUrl}
          onChange={(e) => handleUrlChange(e.target.value)}
          placeholder="https://..."
        />
        {urlError ? (
          <FieldError>{urlError}</FieldError>
        ) : (
          <p className="text-muted-foreground text-sm">{m.contribute_image_url_hint()}</p>
        )}
      </div>

      {currentImage && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="image-note">{m.contribute_image_note_label()}</Label>
          <Textarea
            id="image-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={m.contribute_image_note_placeholder()}
          />
        </div>
      )}

      {submit.isError && (
        <Alert variant="destructive">
          <AlertTitle>{m.contribute_submit_error_title()}</AlertTitle>
          <AlertDescription>
            {errorText(submit.error, m.contribute_error_generic())}
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          className="self-start"
          pending={submit.isPending}
          disabled={upload.isPending || submissionsCapped}
        >
          <SendIcon className="size-4" />
          {m.contribute_image_submit()}
        </Button>
      </div>
    </form>
  );
}

function MoreMissingImages({ current }: { current: { printingId: string; cardSlug: string } }) {
  const { data } = useMyMissingImages();
  if (data === undefined) {
    return null;
  }
  const remaining = otherMissingImages(data.items, current);
  if (remaining.length === 0) {
    return <p className="text-muted-foreground">{m.contribute_image_all_done()}</p>;
  }
  return (
    <section className="flex flex-col gap-3">
      <Heading level={2}>{m.contribute_image_next_title()}</Heading>
      <MissingImagesList items={remaining} />
    </section>
  );
}
