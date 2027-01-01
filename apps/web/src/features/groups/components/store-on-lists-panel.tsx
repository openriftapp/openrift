import type { FriendGroupDetailResponse } from "@openrift/shared/types/api/friend-group";

import { SettingsSection } from "@/components/layout/settings-section";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  useUpdateGroupStoreOnLists,
  useUpdateGroupStoreStockEmails,
} from "@/features/groups/hooks/use-friend-group-mutations";
import { useRequiredUserId } from "@/hooks/use-session";
import { m } from "@/paraglide/messages.js";

export function StoreOnListsPanel({
  data,
  slug,
}: {
  data: FriendGroupDetailResponse;
  slug: string;
}) {
  const viewerId = useRequiredUserId();
  const update = useUpdateGroupStoreOnLists();
  const emails = useUpdateGroupStoreStockEmails();
  if (data.viewerShowsStoreOnLists === null || data.store === null) {
    return null;
  }
  const store = data.store.name;
  return (
    <SettingsSection
      id="store-on-lists"
      className="scroll-mt-28"
      title={m.groups_store_on_lists_title()}
    >
      <Field orientation="horizontal">
        <Checkbox
          id="store-on-lists-show"
          checked={data.viewerShowsStoreOnLists}
          onCheckedChange={(checked) =>
            update.mutate({ slug, userId: viewerId, show: checked === true })
          }
          disabled={update.isPending}
        />
        <FieldContent>
          <FieldLabel htmlFor="store-on-lists-show">
            {m.groups_store_on_lists_label({ store })}
          </FieldLabel>
          <FieldDescription>{m.groups_store_on_lists_hint({ store })}</FieldDescription>
        </FieldContent>
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id="store-stock-emails"
          checked={data.viewerShowsStoreOnLists && data.viewerGetsStoreStockEmails}
          onCheckedChange={(checked) =>
            emails.mutate({ slug, userId: viewerId, enabled: checked === true })
          }
          disabled={emails.isPending || !data.viewerShowsStoreOnLists}
        />
        <FieldContent>
          <FieldLabel htmlFor="store-stock-emails">
            {m.groups_store_stock_emails_label({ store })}
          </FieldLabel>
          <FieldDescription>{m.groups_store_stock_emails_hint({ store })}</FieldDescription>
        </FieldContent>
      </Field>
    </SettingsSection>
  );
}
