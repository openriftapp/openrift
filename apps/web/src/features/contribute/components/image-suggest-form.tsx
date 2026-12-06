import type { Card, Printing } from "@openrift/shared/types/catalog";
import { CheckCircle2Icon, SendIcon } from "lucide-react";
import { useState } from "react";

import { Heading } from "@/components/heading";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CardDetailArt } from "@/features/cards/components/card-detail/card-detail-art";
import { MissingImagesList } from "@/features/contribute/components/missing-images-list";
import { PhotoField } from "@/features/contribute/components/photo-field";
import { useSubmitCard } from "@/features/contribute/hooks/use-card-submission";
import { useCardSubmissionSummary } from "@/features/contribute/hooks/use-card-submission-summary";
import { useMyMissingImages } from "@/features/contribute/hooks/use-missing-images";
import type { ValidationError } from "@/features/contribute/lib/contribute-json";
import {
  buildImagePatchState,
  buildSubmissionPayload,
  validateContribution,
} from "@/features/contribute/lib/contribute-json";
import { otherMissingImages } from "@/features/contribute/lib/missing-images";
import { submissionsUsedUp } from "@/features/contribute/lib/submission-allowance";
import type { PhotoDraft } from "@/features/contribute/lib/submission-image-edit";
import {
  EMPTY_PHOTO_DRAFT,
  photoFromDraft,
  withImageEdit,
} from "@/features/contribute/lib/submission-image-edit";
import { errorText } from "@/lib/error-text";
import { m } from "@/paraglide/messages.js";

interface ImageSuggestFormProps {
  card: Card;
  printing: Printing;
  setSlug: string;
  setName: string;
}

export function ImageSuggestForm({ card, printing, setSlug, setName }: ImageSuggestFormProps) {
  const [draft, setDraft] = useState<PhotoDraft>(EMPTY_PHOTO_DRAFT);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [submitted, setSubmitted] = useState(false);

  const submit = useSubmitCard();
  const { data: summary } = useCardSubmissionSummary();
  const submissionsCapped = summary !== undefined && submissionsUsedUp(summary);

  const currentImage = printing.images[0];
  const photo = photoFromDraft(draft);
  const linkError = submitted
    ? photo === null
      ? m.contribute_image_required()
      : errors.find((e) => e.path === "printings[0].imageUrl")?.message
    : undefined;

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (photo === null) {
      return;
    }
    const state = buildImagePatchState({
      cardName: card.name,
      cardSlug: card.slug,
      printing,
      setSlug,
      setName,
      imageUrl: photo.url,
    });
    const result = validateContribution(state);
    setErrors(result.errors);
    if (!result.ok) {
      return;
    }
    submit.mutate(
      withImageEdit(buildSubmissionPayload(state, currentImage ? note : null), photo.edit),
    );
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

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {currentImage && draft.upload === null && (
        <figure className="flex flex-col gap-1.5">
          <figcaption className="text-sm font-medium">
            {m.contribute_image_current_label()}
          </figcaption>
          <div className="w-full max-w-sm">
            <CardDetailArt
              printing={printing}
              showImages
              sizes="(min-width: 640px) 24rem, 100vw"
              frame="native"
            />
          </div>
        </figure>
      )}

      <PhotoField
        draft={draft}
        onChange={setDraft}
        linkError={linkError}
        current={
          currentImage && (
            <figure className="w-40 shrink-0 space-y-1 sm:w-48">
              <figcaption className="text-muted-foreground text-sm">
                {m.contribute_image_current_label()}
              </figcaption>
              <CardDetailArt printing={printing} showImages sizes="12rem" frame="native" />
            </figure>
          )
        }
      />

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

      <Button
        type="submit"
        className="self-start"
        pending={submit.isPending}
        disabled={submissionsCapped}
      >
        <SendIcon className="size-4" />
        {m.contribute_image_submit()}
      </Button>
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
