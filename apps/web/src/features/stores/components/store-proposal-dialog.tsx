import {
  STORE_CLAIM_MESSAGE_MAX,
  storeProfileInputSchema,
} from "@openrift/shared/contracts/store-management";
import { useState } from "react";

import { ComboboxPicker } from "@/components/combobox-picker";
import { SaveError } from "@/components/save-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useProposeStore } from "@/features/stores/hooks/use-store-management";
import { compareCountryCodes, countryLabel, normalizeCountryCode } from "@/lib/country";
import { FLAG_CODES } from "@/lib/flag-codes";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

function countryOptions() {
  return [...FLAG_CODES]
    .filter((code) => normalizeCountryCode(code) !== null)
    .toSorted(compareCountryCodes)
    .map((code) => ({ value: code.toUpperCase(), label: countryLabel(code) ?? code }));
}

export function StoreProposalDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {m.stores_propose_button()}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <ProposalForm onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ProposalForm({ onDone }: { onDone: () => void }) {
  const propose = useProposeStore();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [country, setCountry] = useState<string | null>(null);
  const [website, setWebsite] = useState("");
  const [message, setMessage] = useState("");

  const site = website.trim() || null;
  const isWebsiteInvalid =
    site !== null && !storeProfileInputSchema.shape.website.safeParse(site).success;
  const isReady =
    name.trim() !== "" &&
    address.trim() !== "" &&
    country !== null &&
    message.trim() !== "" &&
    !isWebsiteInvalid;

  async function submit() {
    if (!isReady || country === null) {
      return;
    }
    const isSent = await runReportedMutation(() =>
      propose.mutateAsync({
        name: name.trim(),
        address: address.trim(),
        country,
        website: site,
        message: message.trim(),
      }),
    );
    if (isSent) {
      onDone();
    }
  }

  return (
    <DialogForm onSubmit={() => void submit()}>
      <DialogHeader>
        <DialogTitle>{m.stores_propose_button()}</DialogTitle>
        <DialogDescription>{m.stores_claim_dialog_description()}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor="propose-name">{m.stores_propose_name()}</FieldLabel>
          <Input
            id="propose-name"
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="propose-address">{m.stores_propose_address()}</FieldLabel>
          <Input
            id="propose-address"
            value={address}
            maxLength={500}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel>{m.stores_propose_country()}</FieldLabel>
          <ComboboxPicker
            aria-label={m.stores_propose_country()}
            options={countryOptions()}
            value={country}
            onChange={setCountry}
            placeholder={m.stores_propose_country_placeholder()}
            emptyText={m.stores_propose_country_empty()}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="propose-website">{m.stores_website_label()}</FieldLabel>
          <Input
            id="propose-website"
            type="url"
            value={website}
            placeholder="https://"
            aria-invalid={isWebsiteInvalid}
            onChange={(event) => setWebsite(event.target.value)}
          />
          {isWebsiteInvalid && <FieldError>{m.stores_edit_url_invalid()}</FieldError>}
        </Field>
        <Field>
          <FieldLabel htmlFor="propose-message">{m.stores_claim_message_label()}</FieldLabel>
          <Textarea
            id="propose-message"
            value={message}
            maxLength={STORE_CLAIM_MESSAGE_MAX}
            onChange={(event) => setMessage(event.target.value)}
          />
        </Field>
      </div>
      <SaveError error={propose.error} />
      <DialogFooter>
        <DialogCancel />
        <Button type="submit" disabled={!isReady} pending={propose.isPending}>
          {m.stores_claim_submit()}
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}
