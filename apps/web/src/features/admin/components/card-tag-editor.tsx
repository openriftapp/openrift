import type { CustomTagResponse } from "@openrift/shared/types/api/admin";
import { useState } from "react";

import { Eyebrow } from "@/components/heading";
import {
  SectionHeader,
  SectionHeaderDescription,
  SectionHeaderGroup,
  SectionHeaderTitle,
} from "@/components/section-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Toggle } from "@/components/ui/toggle";
import { useAllCards } from "@/features/admin/hooks/use-admin-card-queries";
import { CardSearchDropdown } from "@/features/cards/components/card-search-dropdown";
import { useAdminCardSearch } from "@/features/cards/hooks/use-card-search";
import {
  useCardCustomTags,
  useSetCardCustomTags,
} from "@/features/collections/hooks/use-custom-tags";
import { runReportedMutation } from "@/lib/run-reported-mutation";

export function CategorySelect({
  items,
  value,
  onChange,
}: {
  items: { value: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <SimpleSelect
      items={items}
      value={value}
      onChange={onChange}
      label="Category"
      className="w-40"
    />
  );
}

export function CardTagEditor({ tags }: { tags: CustomTagResponse[] }) {
  const { data: allCards } = useAllCards();
  const [search, setSearch] = useState("");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const searchResults = useAdminCardSearch(allCards, search);

  const selectedCard = selectedCardId ? allCards.find((c) => c.id === selectedCardId) : undefined;

  return (
    <section className="space-y-4 rounded-md border p-4">
      <SectionHeader>
        <SectionHeaderGroup>
          <SectionHeaderTitle as="h3">Assign tags to a card</SectionHeaderTitle>
          <SectionHeaderDescription>
            Search for a card, then toggle which custom tags it carries.
          </SectionHeaderDescription>
        </SectionHeaderGroup>
      </SectionHeader>

      <Field className="w-80">
        <FieldLabel htmlFor="card-tag-editor-card">Card</FieldLabel>
        <CardSearchDropdown
          id="card-tag-editor-card"
          results={searchResults}
          onSearch={setSearch}
          // Raw keystrokes, not the debounced query: a pick also fills the input
          // and fires this, so only drop the selection once the text diverges.
          onRawInputChange={(value) => {
            setSelectedCardId((prev) =>
              prev !== null && allCards.find((c) => c.id === prev)?.name === value ? prev : null,
            );
          }}
          onSelect={(id) => setSelectedCardId(id)}
          placeholder="Search by name…"
        />
      </Field>

      {selectedCard ? (
        <CardTagToggleList
          key={selectedCard.id}
          cardId={selectedCard.id}
          cardName={selectedCard.name}
          tags={tags}
        />
      ) : (
        <Empty>
          <EmptyDescription>No card selected.</EmptyDescription>
        </Empty>
      )}
    </section>
  );
}

function CardTagToggleList({
  cardId,
  cardName,
  tags,
}: {
  cardId: string;
  cardName: string;
  tags: CustomTagResponse[];
}) {
  const { data } = useCardCustomTags(cardId);
  const mutation = useSetCardCustomTags(cardId);
  const [pending, setPending] = useState<Set<string>>(new Set(data.customTagIds));

  function toggle(tagId: string) {
    setPending((prev) => {
      const next = new Set(prev);
      if (next.has(tagId)) {
        next.delete(tagId);
      } else {
        next.add(tagId);
      }
      return next;
    });
  }

  async function save() {
    await runReportedMutation(() => mutation.mutateAsync([...pending]));
  }

  const dirty =
    pending.size !== data.customTagIds.length ||
    [...pending].some((id) => !data.customTagIds.includes(id));

  const tagsByCategory = Map.groupBy(tags, (t) => t.categoryLabel);

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{cardName}</p>
      {[...tagsByCategory.entries()].map(([categoryLabel, group]) => (
        <div key={categoryLabel} className="space-y-1">
          <Eyebrow as="p" className="font-mono text-xs">
            {categoryLabel}
          </Eyebrow>
          <div className="flex flex-wrap gap-2">
            {group.map((tag) => {
              const active = pending.has(tag.id);
              return (
                <Toggle
                  key={tag.id}
                  variant="outline"
                  pressed={active}
                  onPressedChange={() => toggle(tag.id)}
                  className="rounded-full px-3"
                >
                  {tag.label}
                </Toggle>
              );
            })}
          </div>
        </div>
      ))}
      {tags.length === 0 && (
        <Empty>
          <EmptyDescription>No tags exist yet — create one above.</EmptyDescription>
        </Empty>
      )}
      <Button disabled={!dirty} pending={mutation.isPending} onClick={() => void save()}>
        Save
      </Button>
    </div>
  );
}
