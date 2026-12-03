import { useState } from "react";

import { TextFieldDialog } from "@/components/text-field-dialog";
import { m } from "@/paraglide/messages.js";

export const MAX_PRESET_NAME_LENGTH = 60;

interface StagePresetNameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  initialName?: string;
  pending: boolean;
  onConfirm: (name: string) => void;
}

export function StagePresetNameDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  initialName = "",
  pending,
  onConfirm,
}: StagePresetNameDialogProps) {
  const [name, setName] = useState(initialName);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setName(initialName);
    }
  }
  const trimmed = name.trim();

  return (
    <TextFieldDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      label={m.common_name()}
      value={name}
      onValueChange={setName}
      inputProps={{
        maxLength: MAX_PRESET_NAME_LENGTH,
        placeholder: m.stage_preset_name_placeholder(),
      }}
      submitLabel={confirmLabel}
      pending={pending}
      onSubmit={() => {
        if (trimmed !== "") {
          onConfirm(trimmed);
        }
      }}
    />
  );
}
