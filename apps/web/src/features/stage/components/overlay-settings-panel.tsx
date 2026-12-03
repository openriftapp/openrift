import type {
  OverlayChannelResponse,
  OverlayCorner,
  OverlayPlatePosition,
} from "@openrift/shared/contracts/overlay";
import { OVERLAY_SCALE } from "@openrift/shared/overlay-scale";
import { useState } from "react";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { SettingsRow } from "@/components/layout/settings-row";
import { SettingsSection } from "@/components/layout/settings-section";
import { ShareLinkRow } from "@/components/share/share-link-row";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { OverlayPresetsSection } from "@/features/stage/components/overlay-presets-section";
import {
  useDisableOverlayToken,
  useEnableOverlayToken,
  useUpdateOverlaySettings,
} from "@/features/stage/hooks/use-overlay";
import { plateFieldOptions } from "@/features/stage/lib/plate-fields";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { getSiteUrl } from "@/lib/site-config";
import { m } from "@/paraglide/messages.js";

function corners(): { value: OverlayCorner; label: string }[] {
  return [
    { value: "top-left", label: m.stage_corner_top_left() },
    { value: "top-right", label: m.stage_corner_top_right() },
    { value: "bottom-left", label: m.stage_corner_bottom_left() },
    { value: "bottom-right", label: m.stage_corner_bottom_right() },
  ];
}

function platePositions(): { value: OverlayPlatePosition; label: string }[] {
  return [
    { value: "auto", label: m.stage_plate_position_auto() },
    { value: "left", label: m.stage_plate_position_left() },
    { value: "right", label: m.stage_plate_position_right() },
    { value: "above", label: m.stage_plate_position_above() },
    { value: "below", label: m.stage_plate_position_below() },
  ];
}

export function OverlaySettingsPanel({
  channel,
  draftScale,
  onDraftScaleChange,
}: {
  channel: OverlayChannelResponse;
  draftScale: number | null;
  onDraftScaleChange: (scale: number | null) => void;
}) {
  const updateSettings = useUpdateOverlaySettings();
  const enableToken = useEnableOverlayToken();
  const disableToken = useDisableOverlayToken();
  const [confirmDisable, setConfirmDisable] = useState(false);
  // Null while the field is not being edited, so it follows the stored URL (a preset applied).
  const [qrDraft, setQrDraft] = useState<string | null>(null);
  const { payload } = channel;

  const commitQrUrl = async () => {
    if (qrDraft === null) {
      return;
    }
    const submitted = qrDraft;
    const next = submitted.trim();
    if (next !== (payload.qrUrl ?? "")) {
      await runReportedMutation(() =>
        updateSettings.mutateAsync({ qrUrl: next === "" ? null : next }),
      );
    }
    setQrDraft((draft) => (draft === submitted ? null : draft));
  };

  // Written only on release, not on drag: each write bumps the version the browser source polls for.
  const shownScale = draftScale ?? payload.scale;

  const sourceUrl = channel.token ? `${getSiteUrl()}/stage/source/${channel.token}` : null;

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection
        title={m.stage_browser_source_title()}
        description={m.stage_browser_source_description()}
      >
        {sourceUrl ? (
          <ShareLinkRow
            url={sourceUrl}
            label={m.stage_browser_source_url_label()}
            hideQr
            actions={
              <Button
                variant="ghost-destructive"
                onClick={() => setConfirmDisable(true)}
                disabled={disableToken.isPending}
              >
                {m.stage_browser_source_disable()}
              </Button>
            }
          />
        ) : (
          <Button
            className="w-fit"
            onClick={() => enableToken.mutate()}
            pending={enableToken.isPending}
          >
            {m.stage_browser_source_enable()}
          </Button>
        )}
      </SettingsSection>

      <ConfirmActionDialog
        open={confirmDisable}
        onOpenChange={setConfirmDisable}
        title={m.stage_browser_source_disable_title()}
        description={m.stage_browser_source_disable_description()}
        confirmLabel={m.stage_browser_source_disable_confirm()}
        isPending={disableToken.isPending}
        onConfirm={() => {
          disableToken.mutate(undefined, { onSuccess: () => setConfirmDisable(false) });
        }}
      />

      <SettingsSection title={m.stage_placement_title()}>
        <Field>
          <FieldTitle>{m.stage_corner_label()}</FieldTitle>
          <SegmentedControl
            aria-label={m.stage_corner_label()}
            options={corners()}
            value={payload.corner}
            onValueChange={(corner) => updateSettings.mutate({ corner })}
            className="grid w-full grid-cols-2"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="overlay-card-size">
            {m.stage_overlay_card_size_label({ scale: shownScale })}
          </FieldLabel>
          <Slider
            id="overlay-card-size"
            aria-label={m.stage_card_size()}
            min={OVERLAY_SCALE.min}
            max={OVERLAY_SCALE.max}
            step={OVERLAY_SCALE.step}
            value={[shownScale]}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value;
              if (typeof next === "number") {
                onDraftScaleChange(next);
              }
            }}
            onValueCommitted={(value) => {
              const next = Array.isArray(value) ? value[0] : value;
              onDraftScaleChange(null);
              if (typeof next === "number" && next !== payload.scale) {
                updateSettings.mutate({ scale: next });
              }
            }}
          />
        </Field>
      </SettingsSection>

      <SettingsSection
        title={m.stage_plate_title()}
        action={
          <Switch
            id="overlay-plate"
            aria-label={m.stage_plate_title()}
            checked={payload.showPlate}
            onCheckedChange={(checked) => updateSettings.mutate({ showPlate: checked })}
          />
        }
      >
        {payload.showPlate && (
          <>
            <Field>
              <FieldTitle>{m.stage_plate_position_label()}</FieldTitle>
              <SegmentedControl
                aria-label={m.stage_plate_position_aria()}
                options={platePositions()}
                value={payload.platePosition}
                onValueChange={(platePosition) => updateSettings.mutate({ platePosition })}
                className="grid w-full grid-cols-5"
              />
              <FieldDescription>{m.stage_plate_position_auto_hint()}</FieldDescription>
            </Field>

            <FieldSet>
              <FieldLegend variant="label">{m.stage_plate_fields_label()}</FieldLegend>
              {plateFieldOptions().map((field) => (
                <SettingsRow
                  key={field.key}
                  label={field.label}
                  htmlFor={`overlay-plate-${field.key}`}
                >
                  <Switch
                    id={`overlay-plate-${field.key}`}
                    checked={payload.plateFields[field.key]}
                    onCheckedChange={(checked) =>
                      updateSettings.mutate({ plateFields: { [field.key]: checked } })
                    }
                  />
                </SettingsRow>
              ))}
            </FieldSet>
          </>
        )}
      </SettingsSection>

      <SettingsSection title={m.stage_qr_title()}>
        <Field>
          <FieldLabel htmlFor="overlay-qr-url">{m.stage_qr_url_label()}</FieldLabel>
          <Input
            id="overlay-qr-url"
            type="url"
            value={qrDraft ?? payload.qrUrl ?? ""}
            placeholder={`${getSiteUrl()}/decks/share/…`}
            onChange={(event) => setQrDraft(event.target.value)}
            onBlur={() => void commitQrUrl()}
          />
          <FieldDescription>{m.stage_qr_url_hint()}</FieldDescription>
        </Field>
      </SettingsSection>

      <OverlayPresetsSection channel={channel} />
    </div>
  );
}
