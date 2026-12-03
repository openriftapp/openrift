import { ParaglideMessage } from "@inlang/paraglide-js-react";
import type { RefObject } from "react";

import {
  PageDescription,
  PageTopBar,
  PageTopBarSticky,
  PageTopBarTitle,
} from "@/components/layout/page-top-bar";
import { PROSE_MARKUP } from "@/components/message-markup";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { Field, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { TextLink } from "@/components/ui/text-link";
import { ImportTextInput } from "@/features/collections/components/import-preview-chrome";
import { DeckCodeSiteLink } from "@/features/decks/components/deck-code-site-link";
import type { DeckImportMode } from "@/features/decks/lib/deck-import-modes";
import {
  importModeLabels,
  IMPORT_MODE_ORDER,
  importPlaceholders,
} from "@/features/decks/lib/deck-import-modes";
import { cn, PAGE_PADDING_NO_TOP, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

function importDescriptions(): Record<DeckImportMode, React.ReactNode> {
  return {
    auto: <>{m.collections_import_deck_desc_auto()}</>,
    piltover: (
      <ParaglideMessage
        message={m.collections_import_deck_desc_piltover}
        markup={{
          link: ({ children }) => <DeckCodeSiteLink>{children}</DeckCodeSiteLink>,
        }}
      />
    ),
    text: <>{m.collections_import_deck_desc_text()}</>,
    tts: (
      <ParaglideMessage
        message={m.collections_import_deck_desc_tts}
        markup={{
          link: ({ children }) => (
            <TextLink
              variant="underlined"
              render={
                <ExternalAnchor href="https://steamcommunity.com/sharedfiles/filedetails/?id=3606647746" />
              }
            >
              {children}
            </TextLink>
          ),
        }}
      />
    ),
  };
}

export function DeckImportInputStep({
  rawText,
  onTextChange,
  importMode,
  onImportModeChange,
  onParse,
  onFileUpload,
  fileRef,
  isParsing,
  parseWarnings,
  replaceDeckName,
}: {
  rawText: string;
  onTextChange: (text: string) => void;
  importMode: DeckImportMode;
  onImportModeChange: (mode: DeckImportMode) => void;
  onParse: (text: string) => void;
  onFileUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  fileRef: RefObject<HTMLInputElement | null>;
  isParsing: boolean;
  parseWarnings: string[];
  replaceDeckName?: string;
}) {
  const isReplaceMode = replaceDeckName !== undefined;
  return (
    <>
      <PageTopBarSticky width="capped">
        <PageTopBar>
          <PageTopBarTitle>
            {isReplaceMode
              ? m.collections_import_deck_replace_title()
              : m.collections_import_deck_title()}
          </PageTopBarTitle>
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "space-y-6 pt-3", PAGE_PADDING_NO_TOP)}>
        <PageDescription>
          {isReplaceMode ? (
            <>
              {m.collections_import_deck_paste_hint()}{" "}
              <ParaglideMessage
                message={m.collections_import_deck_replace_hint}
                inputs={{
                  deck: replaceDeckName
                    ? `“${replaceDeckName}”`
                    : m.collections_import_deck_replace_this_deck(),
                }}
                markup={{
                  strong: replaceDeckName ? PROSE_MARKUP.strong : ({ children }) => children,
                }}
              />
            </>
          ) : (
            <>{m.collections_import_deck_paste_hint()}</>
          )}
        </PageDescription>

        <div className="space-y-3">
          <Field orientation="horizontal" className="sm:w-fit">
            <FieldLabel htmlFor="import-mode">
              {m.collections_import_deck_format_label()}
            </FieldLabel>
            <SimpleSelect
              id="import-mode"
              items={IMPORT_MODE_ORDER.map((mode) => ({
                value: mode,
                label: importModeLabels()[mode],
              }))}
              value={importMode}
              onChange={onImportModeChange}
              className="w-full sm:w-[200px]"
            />
          </Field>

          <p className="text-muted-foreground">{importDescriptions()[importMode]}</p>
          <ImportTextInput
            value={rawText}
            onValueChange={onTextChange}
            placeholder={importPlaceholders()[importMode]}
            textareaClassName={
              importMode === "piltover" ? "min-h-[120px]" : "min-h-[240px] sm:min-h-[320px]"
            }
            fileRef={fileRef}
            onFileUpload={onFileUpload}
            uploadLabel={m.collections_import_upload_file()}
            actionLabel={m.collections_import_parse()}
            onAction={() => onParse(rawText)}
            actionPending={isParsing}
            errors={parseWarnings}
          />
        </div>
      </div>
    </>
  );
}
