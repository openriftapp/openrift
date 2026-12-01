import { Suspense, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { CatalogCardSlugSearch } from "@/features/cards/components/catalog-card-slug-search";
import { FaceOption } from "@/features/catalog-workspace/components/creation/face-option";
import { useCardFaces } from "@/features/catalog-workspace/hooks/use-card-faces";
import type { ExistingDraftFace } from "@/features/catalog-workspace/lib/creation-draft";

function CardFaces({
  cardSlug,
  excludeFaceIds,
  language,
  onPick,
}: {
  cardSlug: string;
  excludeFaceIds: readonly string[];
  language?: string;
  onPick: (face: ExistingDraftFace) => void;
}) {
  const faces = useCardFaces(cardSlug).filter(
    (face) =>
      !excludeFaceIds.includes(face.faceId) &&
      (language === undefined || face.fields.language === language),
  );

  if (faces.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        This card has no other face to pick in this language.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {faces.map((face) => (
        <Button
          key={face.faceId}
          variant="outline"
          className="h-auto w-full justify-start py-1.5"
          onClick={() => onPick(face)}
        >
          <FaceOption face={face} showCard={false} />
        </Button>
      ))}
    </div>
  );
}

export function FacePicker({
  open,
  onOpenChange,
  onPick,
  excludeFaceIds = [],
  language,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (face: ExistingDraftFace) => void;
  excludeFaceIds?: readonly string[];
  language?: string;
  title: string;
}) {
  const [slug, setSlug] = useState<string | null>(null);

  function close(next: boolean) {
    if (!next) {
      setSlug(null);
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {slug === null
              ? "Pick the card the face belongs to."
              : "Its fields are read-only here. Edit them on the face."}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <Suspense fallback={<Skeleton className="h-8 w-full" />}>
            {slug === null ? (
              <CatalogCardSlugSearch
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- the dialog's first control
                autoFocus
                onPick={setSlug}
              />
            ) : (
              <div className="flex flex-col gap-3">
                <CardFaces
                  cardSlug={slug}
                  excludeFaceIds={excludeFaceIds}
                  language={language}
                  onPick={(face) => {
                    onPick(face);
                    close(false);
                  }}
                />
                <Button variant="ghost" size="sm" onClick={() => setSlug(null)}>
                  Another card
                </Button>
              </div>
            )}
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}
