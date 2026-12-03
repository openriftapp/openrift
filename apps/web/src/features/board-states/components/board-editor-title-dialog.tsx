import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { m } from "@/paraglide/messages.js";

interface BoardEditorTitleDialogProps {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTitle: (title: string) => void;
}

export function BoardEditorTitleDialog({
  title,
  open,
  onOpenChange,
  onTitle,
}: BoardEditorTitleDialogProps) {
  // The form remounts on each open, so it starts from the current title.
  const [session, setSession] = useState({ open, id: 0 });
  if (session.open !== open) {
    setSession({ open, id: open ? session.id + 1 : session.id });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <BoardEditorTitleForm
          key={session.id}
          title={title}
          onOpenChange={onOpenChange}
          onTitle={onTitle}
        />
      </DialogContent>
    </Dialog>
  );
}

function BoardEditorTitleForm({
  title,
  onOpenChange,
  onTitle,
}: Omit<BoardEditorTitleDialogProps, "open">) {
  const [draft, setDraft] = useState(title);
  const trimmed = draft.trim();
  const apply = () => {
    onTitle(trimmed);
    onOpenChange(false);
  };
  return (
    <DialogForm
      onSubmit={() => {
        if (trimmed !== "") {
          apply();
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{m.board_states_editor_rename()}</DialogTitle>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="board-title">{m.board_states_editor_question()}</FieldLabel>
        <Input
          id="board-title"
          value={draft}
          maxLength={200}
          onChange={(event) => setDraft(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <DialogCancel />
        <Button type="submit" disabled={trimmed === ""}>
          {m.board_states_editor_rename()}
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}
