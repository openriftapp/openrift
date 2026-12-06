import type {
  DeskPrintingRow,
  DeskReleasePrecision,
} from "@openrift/shared/contracts/admin/printing-desk";
import { enumLabel } from "@openrift/shared/enum-label";
import { formatPrintingCode, isTbaCode } from "@openrift/shared/printing-code";
import { formatReleasePeriod } from "@openrift/shared/set-release";
import type { Printing } from "@openrift/shared/types/catalog";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { PageTopBarBack } from "@/components/layout/page-top-bar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { DefinitionDetail, DefinitionList, DefinitionTerm } from "@/components/ui/definition-list";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Textarea } from "@/components/ui/textarea";
import { AdminCardThumb } from "@/features/admin/components/admin-card-thumb";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { DatePrecisionControl } from "@/features/admin/components/date-precision-control";
import { LanguageSelect } from "@/features/admin/components/language-select";
import { PrintingDeskChannelPicker } from "@/features/admin/components/printing-desk-channel-picker";
import { PrintingDeskMarkerPicker } from "@/features/admin/components/printing-desk-marker-picker";
import { PrintingDeskPackOdds } from "@/features/admin/components/printing-desk-pack-odds";
import { DeskSegmented } from "@/features/admin/components/printing-desk-shared";
import { SetPicker } from "@/features/admin/components/set-picker";
import { SideSearch } from "@/features/admin/components/side-search";
import {
  useCreateDeskPrinting,
  useDeskCardPrintings,
  useDeskPrinting,
  useUpdateDeskPrinting,
} from "@/features/admin/hooks/use-printing-desk";
import type { DeskFieldScope } from "@/features/admin/lib/desk-field-scope";
import { fieldsInScope } from "@/features/admin/lib/desk-field-scope";
import { deskCreateFields, normalizedRelease } from "@/features/admin/lib/desk-printing-fields";
import {
  basePrintingForLanguage,
  reseedFromBase,
  defaultCardLanguage,
} from "@/features/admin/lib/printing-desk-base";
import type { RunWrite } from "@/features/admin/lib/run-write";
import { runWriteDirectly } from "@/features/admin/lib/run-write";
import { useDistinctArtists } from "@/features/cards/hooks/use-distinct-artists";
import { useEffectiveLanguageOrder } from "@/hooks/use-effective-language-order";
import { useEnumOrders, useLanguageLabels } from "@/hooks/use-enums";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";

export function PrintingDeskCreatePage({ cardSlug }: { cardSlug: string }) {
  const { data } = useDeskCardPrintings(cardSlug);
  const navigate = useNavigate();
  const { labels } = useEnumOrders();
  const languageLabels = useLanguageLabels();
  const preferred = useEffectiveLanguageOrder();
  const seedLanguage = defaultCardLanguage(
    data.printings.map((printing) => printing.language),
    preferred,
  );

  const form = usePrintingDeskFormState({
    cardId: data.card.id,
    cardPrintings: data.printings,
    seedLanguage,
    existing: null,
    onSaved: (printingId) =>
      void navigate({ to: "/admin/printings/$printingId", params: { printingId } }),
  });

  const base = form.base;

  return (
    <div className="space-y-4">
      <AdminPageTopBar
        title={`New printing · ${data.card.name}`}
        back={<PageTopBarBack to="/admin/printing-desk/cards/$cardSlug" params={{ cardSlug }} />}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>{data.card.name}</CardTitle>
            <CardDescription>
              Only what differs from the base printing. Everything else is copied.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PrintingDeskFields
              form={form}
              submitLabel="Create printing"
              onCancel={() =>
                void navigate({
                  to: "/admin/printing-desk/cards/$cardSlug",
                  params: { cardSlug },
                })
              }
            />
          </CardContent>
        </Card>

        <BaseAside
          base={base}
          rarityLabel={base ? enumLabel(labels.rarities, base.rarity) : ""}
          typeLabel={base ? enumLabel(labels.cardTypes, base.cardType) : ""}
          languageLabel={enumLabel(languageLabels, form.language)}
        />
      </div>
    </div>
  );
}

/** Loads the form's own data, so the printing page pays for it only once the viewer edits. */
export function PrintingDeskEditFields({
  printingId,
  side = 1,
  scope = "all",
  runWrite,
  onSaved,
  onCancel,
}: {
  printingId: string;
  side?: 1 | 2;
  scope?: DeskFieldScope;
  runWrite?: RunWrite;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { data } = useDeskPrinting(printingId, side);
  const card = useDeskCardPrintings(data.printing.cardSlug);

  const form = usePrintingDeskFormState({
    cardId: data.printing.cardId,
    cardPrintings: card.data.printings.filter((printing) => printing.printingId !== printingId),
    seedLanguage: data.printing.language,
    existing: data.printing,
    scope,
    runWrite,
    onSaved,
  });

  return <PrintingDeskFields form={form} submitLabel="Save changes" onCancel={onCancel} />;
}

function usePrintingDeskFormState({
  cardId,
  cardPrintings,
  seedLanguage,
  existing,
  scope = "all",
  runWrite = runWriteDirectly,
  onSaved,
}: {
  cardId: string;
  cardPrintings: readonly DeskPrintingRow[];
  seedLanguage: string;
  existing: DeskPrintingRow | null;
  scope?: DeskFieldScope;
  runWrite?: RunWrite;
  onSaved: (printingId: string) => void;
}) {
  const createPrinting = useCreateDeskPrinting({ inlineError: true });
  const updatePrinting = useUpdateDeskPrinting({ inlineError: true });

  const [language, setLanguage] = useState(existing?.language ?? seedLanguage);
  const base = basePrintingForLanguage(cardPrintings, language);

  const { orders } = useEnumOrders();
  const [channelSlugs, setChannelSlugs] = useState<string[]>(
    existing ? [...existing.distributionChannelSlugs] : [],
  );
  const [markerSlugs, setMarkerSlugs] = useState<string[]>(
    existing ? [...existing.markerSlugs] : [],
  );
  const [codeTba, setCodeTba] = useState(existing ? isTbaCode(existing.publicCode) : false);
  const [shortCode, setShortCode] = useState(
    existing && !isTbaCode(existing.publicCode) ? existing.shortCode : "",
  );
  const [setId, setSetId] = useState(existing?.setId ?? base?.setId ?? "");
  const [finish, setFinish] = useState(
    existing?.finish ?? base?.finish ?? orders.finishes[0] ?? "",
  );
  const [size, setSize] = useState(existing?.size ?? base?.size ?? orders.cardSizes[0] ?? "");
  const [artistOverride, setArtistOverride] = useState<string | null>(existing?.artist ?? null);
  const [showArtist, setShowArtist] = useState(existing !== null);
  const [announcedAt, setAnnouncedAt] = useState<string | null>(existing?.announcedAt ?? null);
  const [releasedAt, setReleasedAt] = useState<string | null>(existing?.releasedAt ?? null);
  const [precision, setPrecision] = useState<DeskReleasePrecision>(
    existing?.releasePrecision ?? "day",
  );
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [flavorText, setFlavorText] = useState(existing?.flavorText ?? "");
  const [pairedSide, setPairedSide] = useState<Printing | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const changeLanguage = (next: string) => {
    if (existing === null) {
      const seed = reseedFromBase(
        { setId, finish, size },
        base,
        basePrintingForLanguage(cardPrintings, next),
      );
      setSetId(seed.setId);
      setFinish(seed.finish);
      setSize(seed.size);
    }
    setLanguage(next);
  };

  const artist = artistOverride ?? base?.artist ?? "";
  const isPending = createPrinting.isPending || updatePrinting.isPending;
  const canSubmit =
    setId.length > 0 &&
    finish.length > 0 &&
    language.length > 0 &&
    size.length > 0 &&
    (codeTba || shortCode.trim().length > 0) &&
    !isPending;

  const release = normalizedRelease(releasedAt, precision);

  async function submit() {
    if (!canSubmit) {
      return;
    }
    setFormError(null);
    const fields = {
      ...deskCreateFields({
        setId,
        distributionChannelSlugs: channelSlugs,
        markerSlugs,
        codeTba,
        shortCode,
        finish,
        language,
        size,
        artist,
        announcedAt,
        releasedAt,
        precision,
        comment,
      }),
      flavorText: existing ? (flavorText.trim().length > 0 ? flavorText.trim() : null) : undefined,
    };

    const basePrintingId = base?.printingId;
    const pairedSideInput = pairedSide ? { faceId: pairedSide.faceId } : undefined;
    const save = async (signal?: AbortSignal): Promise<string> => {
      if (existing) {
        await updatePrinting.mutateAsync(
          { printingId: existing.printingId, side: existing.side, ...fieldsInScope(fields, scope) },
          { signal },
        );
        return existing.printingId;
      }
      const created = await createPrinting.mutateAsync(
        { ...fields, cardId, basePrintingId, pairedSide: pairedSideInput },
        { signal },
      );
      return created.printingId;
    };
    let savedId: string | undefined;
    await runWrite((signal) =>
      runReportedMutation(
        async () => {
          savedId = await save(signal);
        },
        (error) => setFormError(errorText(error, "Could not save the printing.")),
      ),
    );
    if (savedId !== undefined) {
      onSaved(savedId);
    }
  }

  return {
    base,
    artist,
    setArtistOverride,
    showArtist,
    setShowArtist,
    channelSlugs,
    setChannelSlugs,
    markerSlugs,
    setMarkerSlugs,
    codeTba,
    setCodeTba,
    shortCode,
    setShortCode,
    setId,
    setSetId,
    finish,
    setFinish,
    language,
    setLanguage: changeLanguage,
    size,
    setSize,
    announcedAt,
    setAnnouncedAt,
    releasedAt,
    setReleasedAt,
    precision,
    storedQuarter: existing?.releasePrecision === "quarter",
    setPrecision,
    comment,
    setComment,
    flavorText,
    setFlavorText,
    isCreate: existing === null,
    existing,
    scope,
    pairedSide,
    setPairedSide,
    release,
    error: formError,
    canSubmit,
    submit,
  };
}

type PrintingDeskFormState = ReturnType<typeof usePrintingDeskFormState>;

function PrintingDeskFields({
  form,
  submitLabel,
  onCancel,
}: {
  form: PrintingDeskFormState;
  submitLabel: string;
  onCancel: () => void;
}) {
  const { orders, labels } = useEnumOrders();
  const { data: artistData } = useDistinctArtists();
  const showPrinting = form.scope !== "face";
  const showFace = form.scope !== "printing";

  return (
    <>
      <div className="@container/desk-form">
        <FieldGroup className="@3xl/desk-form:grid @3xl/desk-form:grid-cols-2 @3xl/desk-form:gap-x-6">
          {showPrinting && (
            <div className="@3xl/desk-form:col-span-2">
              <PrintingDeskChannelPicker
                value={form.channelSlugs}
                onChange={(next) => form.setChannelSlugs(next)}
              />
            </div>
          )}
          {showFace && (
            <div className="@3xl/desk-form:col-span-2">
              <PrintingDeskMarkerPicker
                value={form.markerSlugs}
                onChange={(next) => form.setMarkerSlugs(next)}
              />
            </div>
          )}
          {form.existing && (
            <div className="@3xl/desk-form:col-span-2">
              <PrintingDeskPackOdds
                existing={form.existing}
                draft={{
                  setId: form.setId,
                  language: form.language,
                  size: form.size,
                  finish: form.finish,
                  markerSlugs: form.markerSlugs,
                  channelSlugs: form.channelSlugs,
                }}
              />
            </div>
          )}

          {showFace && (
            <Field>
              <FieldLabel htmlFor="desk-code">Card code</FieldLabel>
              <Input
                id="desk-code"
                value={form.shortCode}
                disabled={form.codeTba}
                onChange={(event) => form.setShortCode(event.target.value)}
                placeholder="OGN-101p"
              />
              <div className="flex items-center gap-2">
                <Checkbox
                  id="desk-code-tba"
                  checked={form.codeTba}
                  onCheckedChange={(checked) => form.setCodeTba(checked === true)}
                />
                <FieldLabel htmlFor="desk-code-tba">Code not announced yet</FieldLabel>
              </div>
            </Field>
          )}

          {showFace && (
            <Field>
              <FieldLabel htmlFor="desk-set">Set</FieldLabel>
              <SetPicker
                id="desk-set"
                value={form.setId}
                onChange={(next) => form.setSetId(next)}
              />
            </Field>
          )}

          <div className="grid gap-4 sm:grid-cols-2 @3xl/desk-form:col-span-2">
            {showFace && (
              <Field>
                <FieldLabel htmlFor="desk-language">Language</FieldLabel>
                <LanguageSelect
                  id="desk-language"
                  className="w-full"
                  value={form.language}
                  onChange={(next) => form.setLanguage(next)}
                />
              </Field>
            )}

            {showPrinting && (
              <Field>
                <FieldLabel htmlFor="desk-size">Size</FieldLabel>
                <SimpleSelect
                  id="desk-size"
                  items={orders.cardSizes.map((slug) => ({
                    value: slug,
                    label: enumLabel(labels.cardSizes, slug),
                  }))}
                  value={form.size}
                  onChange={(next) => form.setSize(next)}
                  className="w-full"
                />
              </Field>
            )}
          </div>

          {showFace && (
            <Field>
              <FieldLabel>Finish</FieldLabel>
              <DeskSegmented
                ariaLabel="Finish"
                value={form.finish}
                onChange={(next) => form.setFinish(next)}
                options={orders.finishes.map((slug) => ({
                  value: slug,
                  label: enumLabel(labels.finishes, slug),
                }))}
              />
              <FieldDescription>
                Metal is the Prize Wall finish, Metal (Deluxe) the Best-Of finish.
              </FieldDescription>
            </Field>
          )}

          {showFace && (
            <Field>
              <FieldLabel htmlFor="desk-artist">Artist</FieldLabel>
              {form.showArtist ? (
                <>
                  <Input
                    id="desk-artist"
                    list="desk-artist-options"
                    value={form.artist}
                    onChange={(event) => form.setArtistOverride(event.target.value)}
                  />
                  <datalist id="desk-artist-options">
                    {artistData.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </datalist>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-sm">
                    {form.artist}
                    <Button variant="ghost" size="xs" onClick={() => form.setShowArtist(true)}>
                      Change
                    </Button>
                  </div>
                  <FieldDescription>
                    Copied from the base printing. Change it if the promo has different art.
                  </FieldDescription>
                </>
              )}
            </Field>
          )}

          {showFace && !form.isCreate && (
            <Field className="@3xl/desk-form:col-span-2">
              <FieldLabel htmlFor="desk-flavor-text">Flavor text</FieldLabel>
              <Textarea
                id="desk-flavor-text"
                value={form.flavorText}
                onChange={(event) => form.setFlavorText(event.target.value)}
              />
            </Field>
          )}

          {showPrinting && (
            <Field>
              <FieldLabel htmlFor="desk-announced-at">Announced on</FieldLabel>
              <DatePicker
                id="desk-announced-at"
                className="w-44"
                value={form.announcedAt}
                onValueChange={(next) => form.setAnnouncedAt(next)}
                onClear={() => form.setAnnouncedAt(null)}
              />
            </Field>
          )}

          {showPrinting && (
            <Field>
              <FieldLabel htmlFor="desk-released-at">Available from</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <DatePicker
                  id="desk-released-at"
                  className="w-44"
                  value={form.releasedAt}
                  onValueChange={(next) => form.setReleasedAt(next)}
                  onClear={() => form.setReleasedAt(null)}
                />
                <DatePrecisionControl
                  includeQuarter={form.storedQuarter}
                  value={form.precision}
                  onChange={(next) => form.setPrecision(next)}
                />
              </div>
              {form.release.releasedAt !== null && form.release.precision !== "day" && (
                <FieldDescription>{formatReleasePeriod(form.release)}</FieldDescription>
              )}
            </Field>
          )}

          {form.isCreate && (
            <Field className="@3xl/desk-form:col-span-2">
              <FieldLabel htmlFor="desk-paired-side">Face 2</FieldLabel>
              {form.pairedSide ? (
                <div className="flex items-center gap-2">
                  {form.pairedSide.card.name} · {formatPrintingCode(form.pairedSide.publicCode)}
                  <Button variant="ghost" size="xs" onClick={() => form.setPairedSide(null)}>
                    Remove
                  </Button>
                </div>
              ) : (
                <>
                  <SideSearch id="desk-paired-side" onPick={(side) => form.setPairedSide(side)} />
                  <FieldDescription>
                    For a double-faced token, the other face of this printing.
                  </FieldDescription>
                </>
              )}
            </Field>
          )}

          {showPrinting && (
            <Field className="@3xl/desk-form:col-span-2">
              <FieldLabel htmlFor="desk-note">Note</FieldLabel>
              <Textarea
                id="desk-note"
                value={form.comment}
                onChange={(event) => form.setComment(event.target.value)}
                placeholder="Handed out at the door, one per player."
              />
            </Field>
          )}
        </FieldGroup>
      </div>

      {form.error && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{form.error}</AlertDescription>
        </Alert>
      )}

      <div className="mt-4 flex items-center gap-2">
        <Button disabled={!form.canSubmit} onClick={() => void form.submit()}>
          {submitLabel}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <span className="text-muted-foreground text-sm">Goes live as soon as you save.</span>
      </div>
    </>
  );
}

function BaseAside({
  base,
  rarityLabel,
  typeLabel,
  languageLabel,
}: {
  base: DeskPrintingRow | undefined;
  rarityLabel: string;
  typeLabel: string;
  languageLabel: string;
}) {
  if (!base) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Nothing to copy from</CardTitle>
          <CardDescription>
            This card has no printing in {languageLabel} yet, so fill in every field yourself.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Prefilled from {formatPrintingCode(base.publicCode)}</CardTitle>
        <CardDescription>
          Copied from the base printing. Rarity, type and text stay with the admin.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <AdminCardThumb
          url={base.activeImageUrl}
          cardType={base.cardType}
          rarity={base.rarity}
          alt={base.cardName}
          className="w-24"
        />

        <DefinitionList>
          <DefinitionTerm>Rarity</DefinitionTerm>
          <DefinitionDetail>{rarityLabel}</DefinitionDetail>
          <DefinitionTerm>Type</DefinitionTerm>
          <DefinitionDetail>{typeLabel}</DefinitionDetail>
        </DefinitionList>
      </CardContent>
    </Card>
  );
}
