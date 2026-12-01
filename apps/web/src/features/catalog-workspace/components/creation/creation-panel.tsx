import { enumLabel } from "@openrift/shared/enum-label";
import { formatReleasePeriod } from "@openrift/shared/set-release";
import { Link } from "@tanstack/react-router";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Suspense, useState } from "react";

import { ComboboxPicker } from "@/components/combobox-picker";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { DatePrecisionControl } from "@/features/admin/components/date-precision-control";
import { LanguageSelect } from "@/features/admin/components/language-select";
import { PrintingDeskChannelPicker } from "@/features/admin/components/printing-desk-channel-picker";
import { PrintingDeskMarkerPicker } from "@/features/admin/components/printing-desk-marker-picker";
import { DeskSegmented } from "@/features/admin/components/printing-desk-shared";
import { SetPicker } from "@/features/admin/components/set-picker";
import { useAdminAccess } from "@/features/admin/hooks/use-admin";
import { normalizedRelease } from "@/features/admin/lib/desk-printing-fields";
import { CatalogCardSearch } from "@/features/cards/components/catalog-card-slug-search";
import { useDistinctArtists } from "@/features/cards/hooks/use-distinct-artists";
import { useSets } from "@/features/cards/hooks/use-sets";
import { CreationImages } from "@/features/catalog-workspace/components/creation/creation-images";
import { FaceOption } from "@/features/catalog-workspace/components/creation/face-option";
import { FacePicker } from "@/features/catalog-workspace/components/creation/face-picker";
import { RecordFieldRow } from "@/features/catalog-workspace/components/record/field-row";
import { RecordSection } from "@/features/catalog-workspace/components/record/record-pane";
import { useCardFaces } from "@/features/catalog-workspace/hooks/use-card-faces";
import { useValueLabels } from "@/features/catalog-workspace/hooks/use-value-labels";
import type {
  CreationDraft,
  DraftFace,
  DraftFaceFields,
  DraftPrintingFields,
  DuplicateCandidate,
  ExistingDraftFace,
} from "@/features/catalog-workspace/lib/creation-draft";
import {
  emptyFaceFields,
  matchingExistingFace,
  newFaceFrom,
  picksFaceRarity,
  setBackFace,
  updateFace,
} from "@/features/catalog-workspace/lib/creation-draft";
import { useEnumOrders } from "@/hooks/use-enums";

type NewDraftFace = Extract<DraftFace, { mode: "new" }>;
type EditingRow = "front" | "back" | "printing";

const NO_FACE = "none";
const NEW_FACE = "new";

function FaceEditor({
  idPrefix,
  fields,
  target,
  back,
  pickRarity,
  disabled,
  onChange,
}: {
  idPrefix: string;
  fields: DraftFaceFields;
  target: CreationDraft["target"];
  back: boolean;
  pickRarity: boolean;
  disabled: boolean;
  onChange: (fields: DraftFaceFields) => void;
}) {
  const { orders, labels } = useEnumOrders();
  const { data: setData } = useSets();
  const { data: artistData } = useDistinctArtists();
  const setValue =
    fields.setId.length > 0
      ? fields.setId
      : (setData.sets.find((set) => set.slug === fields.setSlug)?.id ?? "");

  return (
    <fieldset disabled={disabled} className="@container/face-form min-w-0">
      <FieldGroup className="@2xl/face-form:grid @2xl/face-form:grid-cols-2 @2xl/face-form:gap-x-6">
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-code`}>Card code</FieldLabel>
          <Input
            id={`${idPrefix}-code`}
            value={fields.shortCode}
            disabled={disabled || fields.codeTba}
            placeholder="OGN-101p"
            onChange={(event) => onChange({ ...fields, shortCode: event.target.value })}
          />
          {!back && (
            <div className="flex items-center gap-2">
              <Checkbox
                id={`${idPrefix}-code-tba`}
                checked={fields.codeTba}
                disabled={disabled}
                onCheckedChange={(checked) => onChange({ ...fields, codeTba: checked === true })}
              />
              <FieldLabel htmlFor={`${idPrefix}-code-tba`}>Code not announced yet</FieldLabel>
            </div>
          )}
        </Field>

        {target === "accept" && !back && (
          <Field>
            <FieldLabel htmlFor={`${idPrefix}-public-code`}>Public code</FieldLabel>
            <Input
              id={`${idPrefix}-public-code`}
              value={fields.publicCode}
              placeholder="OGN-101p/298"
              onChange={(event) => onChange({ ...fields, publicCode: event.target.value })}
            />
          </Field>
        )}

        <Field>
          <FieldLabel htmlFor={`${idPrefix}-set`}>Set</FieldLabel>
          <SetPicker
            id={`${idPrefix}-set`}
            value={setValue}
            onChange={(id) => {
              const set = setData.sets.find((entry) => entry.id === id);
              onChange({
                ...fields,
                setId: id,
                setSlug: set?.slug ?? "",
                setName: set?.name ?? null,
              });
            }}
          />
        </Field>

        {!back && (
          <Field>
            <FieldLabel htmlFor={`${idPrefix}-language`}>Language</FieldLabel>
            <LanguageSelect
              id={`${idPrefix}-language`}
              className="w-full"
              value={fields.language}
              disabled={disabled}
              onChange={(language) => onChange({ ...fields, language })}
            />
          </Field>
        )}

        <Field>
          <FieldLabel>Finish</FieldLabel>
          <DeskSegmented
            ariaLabel="Finish"
            value={fields.finish}
            disabled={disabled}
            onChange={(finish) => onChange({ ...fields, finish })}
            options={orders.finishes.map((slug) => ({
              value: slug,
              label: enumLabel(labels.finishes, slug),
            }))}
          />
        </Field>

        {pickRarity ? (
          <Field>
            <FieldLabel htmlFor={`${idPrefix}-rarity`}>Rarity</FieldLabel>
            <SimpleSelect
              id={`${idPrefix}-rarity`}
              className="w-full"
              value={fields.rarity === "" ? null : fields.rarity}
              disabled={disabled}
              items={orders.rarities.map((slug) => ({
                value: slug,
                label: enumLabel(labels.rarities, slug),
              }))}
              onChange={(rarity) => onChange({ ...fields, rarity })}
            />
          </Field>
        ) : (
          fields.rarity.length > 0 && (
            <Field>
              <FieldLabel>Rarity</FieldLabel>
              <p>{enumLabel(labels.rarities, fields.rarity)}</p>
              <FieldDescription>Copied from the base printing.</FieldDescription>
            </Field>
          )
        )}

        <Field>
          <FieldLabel htmlFor={`${idPrefix}-artist`}>Artist</FieldLabel>
          <Input
            id={`${idPrefix}-artist`}
            list={`${idPrefix}-artist-options`}
            value={fields.artist}
            onChange={(event) => onChange({ ...fields, artist: event.target.value })}
          />
          <datalist id={`${idPrefix}-artist-options`}>
            {artistData.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </datalist>
        </Field>

        <div className="@2xl/face-form:col-span-2">
          <PrintingDeskMarkerPicker
            value={fields.markerSlugs}
            onChange={(markerSlugs) => onChange({ ...fields, markerSlugs })}
          />
        </div>
      </FieldGroup>
    </fieldset>
  );
}

function PrintingEditor({
  printing,
  disabled,
  followUps,
  onChange,
}: {
  printing: DraftPrintingFields;
  disabled: boolean;
  followUps: boolean;
  onChange: (printing: DraftPrintingFields) => void;
}) {
  const { orders, labels } = useEnumOrders();
  const release = normalizedRelease(printing.releasedAt, printing.releasePrecision);

  return (
    <fieldset disabled={disabled} className="@container/printing-form min-w-0">
      <FieldGroup className="@2xl/printing-form:grid @2xl/printing-form:grid-cols-2 @2xl/printing-form:gap-x-6">
        <div className="@2xl/printing-form:col-span-2">
          <PrintingDeskChannelPicker
            value={printing.distributionChannelSlugs}
            onChange={(distributionChannelSlugs) =>
              onChange({ ...printing, distributionChannelSlugs })
            }
          />
        </div>

        <Field>
          <FieldLabel htmlFor="creation-size">Size</FieldLabel>
          <SimpleSelect
            id="creation-size"
            className="w-full"
            value={printing.size === "" ? null : printing.size}
            disabled={disabled}
            items={orders.cardSizes.map((slug) => ({
              value: slug,
              label: enumLabel(labels.cardSizes, slug),
            }))}
            onChange={(size) => onChange({ ...printing, size })}
          />
        </Field>

        {followUps && (
          <>
            <Field>
              <FieldLabel htmlFor="creation-announced-at">Announced on</FieldLabel>
              <DatePicker
                id="creation-announced-at"
                className="w-44"
                value={printing.announcedAt}
                disabled={disabled}
                onValueChange={(announcedAt) => onChange({ ...printing, announcedAt })}
                onClear={() => onChange({ ...printing, announcedAt: null })}
              />
            </Field>

            <Field className="@2xl/printing-form:col-span-2">
              <FieldLabel htmlFor="creation-released-at">Available from</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <DatePicker
                  id="creation-released-at"
                  className="w-44"
                  value={printing.releasedAt}
                  disabled={disabled}
                  onValueChange={(releasedAt) => onChange({ ...printing, releasedAt })}
                  onClear={() => onChange({ ...printing, releasedAt: null })}
                />
                <DatePrecisionControl
                  value={printing.releasePrecision}
                  disabled={disabled}
                  onChange={(releasePrecision) => onChange({ ...printing, releasePrecision })}
                />
              </div>
              {release.releasedAt !== null && release.precision !== "day" && (
                <FieldDescription>{formatReleasePeriod(release)}</FieldDescription>
              )}
            </Field>

            <Field className="@2xl/printing-form:col-span-2">
              <FieldLabel htmlFor="creation-note">Note</FieldLabel>
              <Textarea
                id="creation-note"
                value={printing.comment}
                placeholder="Handed out at the door, one per player."
                onChange={(event) => onChange({ ...printing, comment: event.target.value })}
              />
            </Field>
          </>
        )}
      </FieldGroup>
    </fieldset>
  );
}

function usePrintingSummary() {
  const { labels } = useEnumOrders();
  const { channels } = useValueLabels();
  return (printing: DraftPrintingFields) => {
    const parts = [
      printing.size.length > 0 ? enumLabel(labels.cardSizes, printing.size) : "",
      printing.distributionChannelSlugs.map((slug) => enumLabel(channels, slug)).join(", "),
      printing.announcedAt === null ? "" : `announced ${printing.announcedAt}`,
      printing.releasedAt === null
        ? ""
        : `available ${formatReleasePeriod(
            normalizedRelease(printing.releasedAt, printing.releasePrecision),
          )}`,
    ].filter((part) => part.length > 0);
    return parts.length > 0 ? parts.join(" · ") : "No details yet";
  };
}

function DuplicateWarnings({
  candidates,
  onMerge,
}: {
  candidates: readonly DuplicateCandidate[];
  onMerge?: (candidate: DuplicateCandidate) => void;
}) {
  return (
    <>
      {candidates.map((candidate) => (
        <Alert key={candidate.printingId} variant="warning">
          <TriangleAlertIcon />
          <AlertDescription>
            <strong>Possible duplicate:</strong> {candidate.publicCode} · {candidate.language}{" "}
            {candidate.identical
              ? "has the same code, finish, size and markers. Creating this one would fail."
              : candidate.kind === "same-language"
                ? "has the same code stem and channels."
                : "has the same code stem and channels. A different language is a separate printing."}
          </AlertDescription>
          <AlertAction>
            {onMerge ? (
              <Button variant="outline" size="sm" onClick={() => onMerge(candidate)}>
                Merge into it
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                render={
                  <Link
                    to="/admin/workspace/printings/$printingId"
                    params={{ printingId: candidate.printingId }}
                  />
                }
              >
                Open it
              </Button>
            )}
          </AlertAction>
        </Alert>
      ))}
    </>
  );
}

function BackFaceCard({
  face,
  printingCardName,
  disabled,
  onChange,
}: {
  face: NewDraftFace;
  printingCardName: string;
  disabled: boolean;
  onChange: (face: NewDraftFace) => void;
}) {
  const [searching, setSearching] = useState(false);
  return (
    <Field>
      <FieldLabel>Card</FieldLabel>
      {searching ? (
        <CatalogCardSearch
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- shown only after the admin asks to change the card
          autoFocus
          onPick={(card) => {
            onChange({ ...face, card });
            setSearching(false);
          }}
        />
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          <span>{face.card?.name ?? printingCardName}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => setSearching(true)}
          >
            Another card…
          </Button>
          {face.card !== undefined && (
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onChange({ ...face, card: undefined })}
            >
              Back to {printingCardName}
            </Button>
          )}
        </span>
      )}
      <FieldDescription>The back face takes the front face&apos;s language.</FieldDescription>
    </Field>
  );
}

function newFaceFor(draft: CreationDraft, index: number): DraftFace {
  const current = draft.faces.at(index);
  if (index === 0 && current) {
    return newFaceFrom(current.fields);
  }
  const front = draft.faces.at(0)?.fields;
  return newFaceFrom(
    emptyFaceFields({
      setId: front?.setId ?? "",
      setSlug: front?.setSlug ?? "",
      setName: front?.setName ?? null,
      finish: front?.finish ?? "",
    }),
  );
}

function FaceSelect({
  label,
  index,
  draft,
  faces,
  printingCardSlug,
  allowNew,
  disabled,
  onPick,
  onPickOtherCard,
}: {
  label: string;
  index: number;
  draft: CreationDraft;
  faces: readonly ExistingDraftFace[];
  printingCardSlug?: string;
  allowNew: boolean;
  disabled: boolean;
  onPick: (face: DraftFace | null) => void;
  onPickOtherCard?: () => void;
}) {
  const face = draft.faces.at(index);
  const takenIds = new Set(
    draft.faces.flatMap((other, i) =>
      i !== index && other.mode === "existing" ? [other.faceId] : [],
    ),
  );
  const frontLanguage = draft.faces.at(0)?.fields.language ?? "";
  const choices = faces.filter(
    (option) =>
      !takenIds.has(option.faceId) &&
      (index === 0 || frontLanguage === "" || option.fields.language === frontLanguage),
  );
  const value = face === undefined ? NO_FACE : face.mode === "new" ? NEW_FACE : face.faceId;

  function pick(next: string | null) {
    if (next === null || next === value) {
      return;
    }
    if (next === NO_FACE) {
      onPick(null);
    } else if (next === NEW_FACE) {
      onPick(newFaceFor(draft, index));
    } else {
      const picked = choices.find((option) => option.faceId === next);
      if (picked) {
        onPick(picked);
      }
    }
  }

  return (
    <ComboboxPicker
      aria-label={label}
      disabled={disabled}
      searchable={choices.length > 8}
      searchPlaceholder="Code, language or finish…"
      emptyText="No face matches."
      value={value}
      onChange={pick}
      options={[
        ...(index > 0 ? [{ value: NO_FACE, label: "None" }] : []),
        ...(allowNew ? [{ value: NEW_FACE, label: "New face" }] : []),
        ...choices.map((option) => ({
          value: option.faceId,
          label: [option.fields.shortCode, option.fields.language, option.fields.finish].join(" "),
          group: option.cardName,
        })),
      ]}
      renderOption={(option) => {
        const existing = choices.find((choice) => choice.faceId === option.value);
        return existing ? <FaceOption face={existing} showCard={false} /> : option.label;
      }}
      actions={
        onPickOtherCard
          ? [
              {
                key: "other-card",
                label: () => "Face of another card…",
                onSelect: onPickOtherCard,
                visible: () => true,
              },
            ]
          : undefined
      }
      triggerLabel={
        face === undefined ? (
          <span className="text-muted-foreground">None</span>
        ) : face.mode === "new" ? (
          "New face"
        ) : (
          <FaceOption face={face} showCard={face.cardSlug !== printingCardSlug} />
        )
      }
    />
  );
}

function CardFaces({
  cardSlug,
  children,
}: {
  cardSlug: string;
  children: (faces: ExistingDraftFace[]) => ReactNode;
}) {
  return children(useCardFaces(cardSlug));
}

function WithCardFaces({
  cardSlug,
  children,
}: {
  cardSlug: string | undefined;
  children: (faces: ExistingDraftFace[]) => ReactNode;
}) {
  if (cardSlug === undefined) {
    return children([]);
  }
  return (
    <Suspense fallback={<Skeleton className="h-9 w-full" />}>
      <CardFaces cardSlug={cardSlug}>{children}</CardFaces>
    </Suspense>
  );
}

function MatchNotice({
  fields,
  faces,
  disabled,
  onUse,
}: {
  fields: DraftFaceFields;
  faces: readonly ExistingDraftFace[];
  disabled: boolean;
  onUse: (face: ExistingDraftFace) => void;
}) {
  const match = matchingExistingFace(fields, faces);
  if (!match) {
    return null;
  }
  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertDescription>
        An existing face has this code, language, finish and markers. Creating reuses it and fails
        if its set, rarity, artist or printed text differ. An image added here replaces its current
        image.
      </AlertDescription>
      <AlertAction>
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => onUse(match)}>
          Use it
        </Button>
      </AlertAction>
    </Alert>
  );
}

export function CreationPanel({
  draft,
  onChange,
  duplicateCandidates = [],
  layout = "summary",
  onChangeCard,
  onMergeDuplicate,
  disabled = false,
  followUps = true,
}: {
  draft: CreationDraft;
  onChange: (draft: CreationDraft) => void;
  duplicateCandidates?: DuplicateCandidate[];
  layout?: "summary" | "steps";
  onChangeCard?: () => void;
  onMergeDuplicate?: (candidate: DuplicateCandidate) => void;
  disabled?: boolean;
  followUps?: boolean;
}) {
  const [editing, setEditing] = useState<EditingRow | null>(null);
  const [otherCardPicker, setOtherCardPicker] = useState(false);
  const printingSummary = usePrintingSummary();
  const steps = layout === "steps";
  const { card } = draft;
  const cardSlug = card?.mode === "existing" ? card.slug : undefined;
  const cardName = card === null || card.name.trim() === "" ? "this card" : card.name;
  const { data: access } = useAdminAccess();
  const isAdmin = access?.isAdmin === true;
  const frontLanguage = draft.faces.at(0)?.fields.language ?? "";

  function setFace(index: number, face: DraftFace | null) {
    if (index > 0) {
      onChange(setBackFace(draft, face));
    } else if (face) {
      onChange(updateFace(draft, 0, face));
    }
  }

  const done = (
    <div>
      <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
        Done
      </Button>
    </div>
  );

  function newFaceForm(index: number, face: NewDraftFace) {
    const back = index > 0;
    return (
      <div className="flex flex-col gap-3">
        {back && (
          <BackFaceCard
            face={face}
            printingCardName={cardName}
            disabled={disabled}
            onChange={(next) => setFace(index, next)}
          />
        )}
        <FaceEditor
          idPrefix={`creation-face-${index}`}
          fields={face.fields}
          target={draft.target}
          back={back}
          pickRarity={picksFaceRarity(draft, index)}
          disabled={disabled}
          onChange={(fields) => setFace(index, { ...face, fields })}
        />
        <Field>
          <FieldLabel>Images</FieldLabel>
          <CreationImages
            images={face.images}
            disabled={disabled}
            allowFiles={followUps}
            onChange={(images) => setFace(index, { ...face, images })}
          />
        </Field>
      </div>
    );
  }

  function faceSlot(index: number) {
    const back = index > 0;
    const row: EditingRow = back ? "back" : "front";
    const face = draft.faces.at(index);
    const open = steps || editing === row;
    const slotCardSlug = face?.mode === "new" && face.card ? face.card.slug : cardSlug;
    return (
      <WithCardFaces cardSlug={slotCardSlug}>
        {(faces) => (
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                {!back && card?.mode === "new" ? (
                  <>
                    New face{" "}
                    <span className="text-muted-foreground">· the card has no faces yet</span>
                  </>
                ) : (
                  <FaceSelect
                    label={back ? "Back face" : "Front face"}
                    index={index}
                    draft={draft}
                    faces={faces}
                    printingCardSlug={cardSlug}
                    allowNew={!back || isAdmin}
                    disabled={disabled}
                    onPick={(next) => {
                      setFace(index, next);
                      if (next?.mode === "new") {
                        setEditing(row);
                      }
                    }}
                    onPickOtherCard={back ? () => setOtherCardPicker(true) : undefined}
                  />
                )}
              </span>
              {face?.mode === "new" && !open && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={() => setEditing(row)}
                >
                  Edit
                </Button>
              )}
            </span>
            {face?.mode === "new" && (
              <MatchNotice
                fields={back ? { ...face.fields, language: frontLanguage } : face.fields}
                faces={faces}
                disabled={disabled}
                onUse={(match) => setFace(index, match)}
              />
            )}
            {face?.mode === "new" && open && newFaceForm(index, face)}
            {face?.mode === "new" && open && !steps && done}
          </div>
        )}
      </WithCardFaces>
    );
  }

  const printingEditor = (
    <PrintingEditor
      printing={draft.printing}
      disabled={disabled}
      followUps={followUps}
      onChange={(printing) => onChange({ ...draft, printing })}
    />
  );

  const picker = (
    <FacePicker
      open={otherCardPicker}
      onOpenChange={setOtherCardPicker}
      excludeFaceIds={draft.faces.flatMap((face) =>
        face.mode === "existing" ? [face.faceId] : [],
      )}
      language={frontLanguage === "" ? undefined : frontLanguage}
      title="Pick the back face"
      onPick={(face) => setFace(1, face)}
    />
  );

  if (steps) {
    return (
      <div className="flex flex-col gap-3.5">
        <DuplicateWarnings candidates={duplicateCandidates} onMerge={onMergeDuplicate} />
        <RecordSection title="Printing">{printingEditor}</RecordSection>
        <RecordSection title="Front">{faceSlot(0)}</RecordSection>
        <RecordSection title="Back">{faceSlot(1)}</RecordSection>
        {picker}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <DuplicateWarnings candidates={duplicateCandidates} onMerge={onMergeDuplicate} />
      <RecordSection title="What gets created">
        <RecordFieldRow
          label="Card"
          value={
            card === null ? (
              <span className="text-muted-foreground">No card picked</span>
            ) : (
              <span className="flex flex-wrap items-center gap-2">
                {card.mode === "new" ? `New card ${card.name}` : card.name}
                {card.mode === "existing" && card.note !== undefined && (
                  <Badge variant="secondary">{card.note}</Badge>
                )}
                {card.mode === "new" && card.summary.length > 0 && (
                  <span className="text-muted-foreground">{card.summary}</span>
                )}
              </span>
            )
          }
          onEdit={onChangeCard}
        />
        <RecordFieldRow
          label="Printing"
          value={printingSummary(draft.printing)}
          onEdit={disabled ? undefined : () => setEditing("printing")}
          editing={
            editing === "printing" ? (
              <div className="flex flex-col gap-2">
                {printingEditor}
                {done}
              </div>
            ) : undefined
          }
        />
        <RecordFieldRow label="Front" value={faceSlot(0)} />
        <RecordFieldRow label="Back" value={faceSlot(1)} />
      </RecordSection>
      {picker}
    </div>
  );
}
