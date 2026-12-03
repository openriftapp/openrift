import type { ReactNode } from "react";
import { useState } from "react";

import { Heading } from "@/components/heading";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { RadioGroup } from "@/components/ui/radio-group";
import { RadioOptionRow } from "@/components/ui/radio-option-row";
import { m } from "@/paraglide/messages.js";

type GroupVisibilityMode = "all" | "selected" | "none";

function visibilityOptions(): { value: GroupVisibilityMode; label: string }[] {
  return [
    { value: "all", label: m.share_visibility_all() },
    { value: "selected", label: m.share_visibility_selected() },
    { value: "none", label: m.share_visibility_none() },
  ];
}

export interface VisibilityGroup {
  id: string;
  slug: string;
  name: string;
}

interface GroupVisibilitySectionProps {
  groups: readonly VisibilityGroup[];
  sharedGroupIds: ReadonlySet<string>;
  onShare: (group: VisibilityGroup) => void;
  onUnshare: (group: VisibilityGroup) => void;
  pending: boolean;
  description: ReactNode;
  emptyNote: ReactNode;
  /** Prefixes the radio and checkbox ids, so two sections can coexist on a page. */
  idPrefix: string;
}

/** Which friend groups can see a shared surface; used by both lists and collections. */
export function GroupVisibilitySection({
  groups,
  sharedGroupIds,
  onShare,
  onUnshare,
  pending,
  description,
  emptyNote,
  idPrefix,
}: GroupVisibilitySectionProps) {
  // Sticky while interacting: picking "Some groups" must not bounce back to a
  // derived "all"/"none" when the checkboxes momentarily match those states.
  const [modeOverride, setModeOverride] = useState<GroupVisibilityMode | null>(null);

  const derivedMode: GroupVisibilityMode =
    sharedGroupIds.size === 0 ? "none" : sharedGroupIds.size >= groups.length ? "all" : "selected";
  const mode = modeOverride ?? derivedMode;

  const applyMode = (next: GroupVisibilityMode) => {
    setModeOverride(next);
    if (next === "all") {
      for (const group of groups) {
        if (!sharedGroupIds.has(group.id)) {
          onShare(group);
        }
      }
    } else if (next === "none") {
      for (const group of groups) {
        if (sharedGroupIds.has(group.id)) {
          onUnshare(group);
        }
      }
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Heading level={3}>{m.share_visibility_heading()}</Heading>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      {groups.length === 0 ? (
        <Empty>
          <EmptyDescription>{emptyNote}</EmptyDescription>
        </Empty>
      ) : (
        <>
          <RadioGroup
            value={mode}
            onValueChange={(next) => applyMode(next as GroupVisibilityMode)}
            className="flex flex-col gap-1"
          >
            {visibilityOptions().map((option) => (
              <RadioOptionRow
                key={option.value}
                id={`${idPrefix}-visibility-${option.value}`}
                value={option.value}
                title={option.label}
                disabled={pending}
              />
            ))}
          </RadioGroup>
          {mode === "selected" ? (
            <ul className="flex flex-col gap-2 ps-9">
              {groups.map((group) => {
                const checkboxId = `${idPrefix}-group-${group.id}`;
                return (
                  <li key={group.id}>
                    <Field orientation="horizontal">
                      <Checkbox
                        id={checkboxId}
                        checked={sharedGroupIds.has(group.id)}
                        disabled={pending}
                        onCheckedChange={(checked) => {
                          if (checked === true) {
                            onShare(group);
                          } else if (checked === false) {
                            onUnshare(group);
                          }
                        }}
                      />
                      <FieldLabel htmlFor={checkboxId}>{group.name}</FieldLabel>
                    </Field>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}
