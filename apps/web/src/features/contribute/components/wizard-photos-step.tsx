import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import { useState } from "react";

import { Card, CardTitle } from "@/components/ui/card";
import { CardArtThumb } from "@/features/cards/components/card-art-thumb";
import type { EnrichedCardDetail } from "@/features/cards/lib/card-detail-queries";
import { PhotoField } from "@/features/contribute/components/photo-field";
import { WizardNav, WizardQuestion } from "@/features/contribute/components/wizard-parts";
import type { ContributeWizardApi } from "@/features/contribute/hooks/use-contribute-wizard";
import type { PhotoDraft } from "@/features/contribute/lib/submission-image-edit";
import { photoLinkUsable } from "@/features/contribute/lib/submission-image-edit";
import { m } from "@/paraglide/messages.js";

export function WizardPhotosStep({
  wizard,
  detail,
}: {
  wizard: ContributeWizardApi;
  detail?: EnrichedCardDetail;
}) {
  const { own, paired, pairedSide, photos } = wizard;
  const [tried, setTried] = useState(false);
  const matched = detail?.printings.find((printing) => printing.faceId === wizard.matchedFaceId);
  const ourImage = matched?.images[0];
  const pairedName =
    pairedSide?.kind === "existing"
      ? pairedSide.cardName
      : pairedSide?.kind === "new"
        ? legendDisplayName(paired.form.card)
        : null;
  const linkError = (draft: PhotoDraft) =>
    tried && !photoLinkUsable(draft) ? m.contribute_wizard_photo_link_https() : undefined;

  return (
    <div className="flex flex-col gap-6">
      <WizardQuestion
        title={m.contribute_wizard_photos_title()}
        lead={m.contribute_wizard_photos_lead()}
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SidePhoto
          name={legendDisplayName(own.form.card)}
          ourImageId={ourImage?.imageId}
          landscape={matched !== undefined && getOrientation(matched.card.types) === "landscape"}
          hasPicture={ourImage !== undefined}
          draft={photos.own}
          linkError={linkError(photos.own)}
          onChange={(draft) => wizard.setPhotos((current) => ({ ...current, own: draft }))}
        />
        {pairedName !== null && (
          <SidePhoto
            name={pairedName}
            hasPicture={pairedSide?.kind === "existing" && pairedSide.hasImage}
            draft={photos.paired}
            linkError={linkError(photos.paired)}
            onChange={(draft) => wizard.setPhotos((current) => ({ ...current, paired: draft }))}
          />
        )}
      </div>
      <WizardNav
        onBack={() => wizard.goBack()}
        onNext={() => {
          setTried(true);
          const usable =
            photoLinkUsable(photos.own) && (pairedName === null || photoLinkUsable(photos.paired));
          if (usable) {
            wizard.goNext();
          }
        }}
      />
    </div>
  );
}

function SidePhoto({
  name,
  ourImageId,
  landscape,
  hasPicture,
  draft,
  linkError,
  onChange,
}: {
  name: string;
  ourImageId?: string;
  landscape?: boolean;
  hasPicture: boolean;
  draft: PhotoDraft;
  linkError?: string;
  onChange: (draft: PhotoDraft) => void;
}) {
  return (
    <Card className="gap-4 px-4">
      <CardTitle>{m.contribute_wizard_side_title({ name })}</CardTitle>
      {hasPicture && (
        <div className="flex items-center gap-3">
          {ourImageId !== undefined && (
            <CardArtThumb
              imageId={ourImageId}
              variant="240w"
              alt={name}
              landscape={landscape}
              className="w-16"
            />
          )}
          <p className="text-muted-foreground text-sm">{m.contribute_wizard_photos_have_one()}</p>
        </div>
      )}
      <PhotoField draft={draft} onChange={onChange} linkError={linkError} />
    </Card>
  );
}
