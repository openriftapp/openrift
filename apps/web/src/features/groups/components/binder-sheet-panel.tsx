import { PrinterIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import type {
  BinderSheetPaper,
  BinderSheetSize,
  BinderSheetStyle,
} from "@/features/collections/lib/binder-sheet-specs";
import {
  BINDER_SHEET_PAPERS,
  BINDER_SHEET_SPECS,
  binderSheetPaperLabel,
  binderSheetSizeHint,
  binderSheetSizeLabel,
} from "@/features/collections/lib/binder-sheet-specs";
import type { DownloadName } from "@/lib/download";
import { m } from "@/paraglide/messages.js";

export interface BinderSheetPanelProps {
  shareUrl: string;
  defaultTitle: string;
  defaultSubtitle: string;
  filename?: DownloadName;
}

function sizeItems(): { value: BinderSheetSize; label: string }[] {
  return (Object.keys(BINDER_SHEET_SPECS) as BinderSheetSize[]).map((value) => ({
    value,
    label: binderSheetSizeLabel(value),
  }));
}

function paperItems(): { value: BinderSheetPaper; label: string }[] {
  return (Object.keys(BINDER_SHEET_PAPERS) as BinderSheetPaper[]).map((value) => ({
    value,
    label: binderSheetPaperLabel(value),
  }));
}

function styleItems(): { value: BinderSheetStyle; label: string }[] {
  return [
    { value: "light", label: m.binder_style_light() },
    { value: "dark", label: m.binder_style_dark() },
  ];
}

/**
 * Module scope, not the handler: react-compiler cannot lower an `import()`
 * expression inside a component and bails on the whole file.
 */
async function loadBinderSheetGenerator() {
  const module = await import("@/features/collections/lib/binder-sheet-pdf");
  return module.generateBinderSheetPdf;
}

export function BinderSheetPanel({
  shareUrl,
  defaultTitle,
  defaultSubtitle,
  filename,
}: BinderSheetPanelProps) {
  const [title, setTitle] = useState(defaultTitle);
  const [subtitle, setSubtitle] = useState(defaultSubtitle);
  const [contact, setContact] = useState("");
  const [showLink, setShowLink] = useState(false);
  const [cutMarks, setCutMarks] = useState(false);
  const [ruler, setRuler] = useState(false);
  const [size, setSize] = useState<BinderSheetSize>("card");
  const [paper, setPaper] = useState<BinderSheetPaper>("a4");
  const [style, setStyle] = useState<BinderSheetStyle>("light");
  const [generating, setGenerating] = useState(false);

  const sizes = sizeItems();
  const papers = paperItems();
  const styles = styleItems();

  const handleCreate = async () => {
    setGenerating(true);
    const generateBinderSheetPdf = await loadBinderSheetGenerator();
    // React Compiler can't yet lower try/finally; reset in both paths instead.
    try {
      await generateBinderSheetPdf({
        shareUrl,
        title: title.trim(),
        subtitle: subtitle.trim(),
        contact: contact.trim(),
        showLink,
        cutMarks,
        ruler,
        size,
        paper,
        style,
        filename,
      });
      setGenerating(false);
    } catch {
      toast.error(m.binder_error());
      setGenerating(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="binder-sheet-title">{m.binder_title_label()}</FieldLabel>
          <Input
            id="binder-sheet-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="binder-sheet-subtitle">{m.binder_subtitle_label()}</FieldLabel>
          <Input
            id="binder-sheet-subtitle"
            value={subtitle}
            onChange={(event) => setSubtitle(event.target.value)}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="binder-sheet-contact">{m.binder_contact_label()}</FieldLabel>
          <Input
            id="binder-sheet-contact"
            value={contact}
            placeholder={m.binder_contact_placeholder()}
            onChange={(event) => setContact(event.target.value)}
          />
        </Field>

        <Field className="min-w-0">
          <FieldLabel htmlFor="binder-sheet-size">{m.binder_size_label()}</FieldLabel>
          <SimpleSelect
            id="binder-sheet-size"
            items={sizes}
            value={size}
            onChange={setSize}
            className="w-full"
          />
          <FieldDescription>{binderSheetSizeHint(size)}</FieldDescription>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field className="min-w-0">
            <FieldLabel htmlFor="binder-sheet-paper">{m.binder_paper_label()}</FieldLabel>
            <SimpleSelect
              id="binder-sheet-paper"
              items={papers}
              value={paper}
              onChange={setPaper}
              className="w-full"
            />
          </Field>

          <Field className="min-w-0">
            <FieldLabel htmlFor="binder-sheet-style">{m.binder_style_label()}</FieldLabel>
            <SimpleSelect
              id="binder-sheet-style"
              items={styles}
              value={style}
              onChange={setStyle}
              className="w-full"
            />
          </Field>
        </div>

        <FieldGroup data-slot="checkbox-group">
          <Field orientation="horizontal">
            <Checkbox
              id="binder-sheet-show-link"
              checked={showLink}
              onCheckedChange={(checked) => setShowLink(checked === true)}
            />
            <FieldLabel htmlFor="binder-sheet-show-link">{m.binder_show_link()}</FieldLabel>
          </Field>

          <Field orientation="horizontal">
            <Checkbox
              id="binder-sheet-cut-marks"
              checked={cutMarks}
              onCheckedChange={(checked) => setCutMarks(checked === true)}
            />
            <FieldLabel htmlFor="binder-sheet-cut-marks">
              {size === "card" ? m.binder_cut_marks_card() : m.binder_cut_marks_sheet()}
            </FieldLabel>
          </Field>

          <Field orientation="horizontal">
            <Checkbox
              id="binder-sheet-ruler"
              checked={ruler}
              onCheckedChange={(checked) => setRuler(checked === true)}
            />
            <FieldLabel htmlFor="binder-sheet-ruler">{m.binder_ruler()}</FieldLabel>
          </Field>
        </FieldGroup>
      </FieldGroup>

      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground text-sm">{m.binder_print_scale_note()}</p>
        <Button className="self-start" pending={generating} onClick={() => void handleCreate()}>
          <PrinterIcon />
          {m.binder_create_pdf()}
        </Button>
      </div>
    </div>
  );
}
