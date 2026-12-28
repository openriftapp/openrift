import { adminStoreFactsSchema } from "@openrift/shared/contracts/admin/stores";
import type { AdminStoreFacts } from "@openrift/shared/types/api/admin-store";
import { useState } from "react";

import { SaveError } from "@/components/save-error";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const EMPTY: AdminStoreFacts = {
  name: "",
  address: null,
  city: null,
  country: null,
  website: null,
  position: null,
};

/** `52.37, 9.73`, the form in which map sites copy a place. */
export function parsePosition(text: string): AdminStoreFacts["position"] | undefined {
  if (text.trim() === "") {
    return null;
  }
  const match = /^\s*(?<latitude>-?\d+(?:\.\d+)?)\s*,\s*(?<longitude>-?\d+(?:\.\d+)?)\s*$/u.exec(
    text,
  );
  const position = {
    latitude: Number(match?.groups?.latitude),
    longitude: Number(match?.groups?.longitude),
  };
  return adminStoreFactsSchema.shape.position.safeParse(position).success ? position : undefined;
}

export function AdminStoreFactsForm({
  facts = EMPTY,
  submitLabel,
  isPending,
  error,
  onSubmit,
}: {
  facts?: AdminStoreFacts;
  submitLabel: string;
  isPending: boolean;
  error: unknown;
  onSubmit: (facts: AdminStoreFacts) => void;
}) {
  const [name, setName] = useState(facts.name);
  const [address, setAddress] = useState(facts.address ?? "");
  const [city, setCity] = useState(facts.city ?? "");
  const [country, setCountry] = useState(facts.country ?? "");
  const [website, setWebsite] = useState(facts.website ?? "");
  const [place, setPlace] = useState(
    facts.position === null ? "" : `${facts.position.latitude}, ${facts.position.longitude}`,
  );

  const position = parsePosition(place);
  const checked = adminStoreFactsSchema.safeParse({
    name,
    address: address.trim() || null,
    city: city.trim() || null,
    country: country.trim().toUpperCase() || null,
    website: website.trim() || null,
    position: position ?? null,
  });
  const invalid = new Set(checked.error?.issues.map((issue) => String(issue.path[0])));
  const canSubmit = checked.success && position !== undefined;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (checked.success && position !== undefined) {
          onSubmit(checked.data);
        }
      }}
    >
      <Field>
        <FieldLabel htmlFor="store-name">Name</FieldLabel>
        <Input id="store-name" value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="store-address">Address</FieldLabel>
        <Input
          id="store-address"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="store-city">Town</FieldLabel>
          <Input id="store-city" value={city} onChange={(event) => setCity(event.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="store-country">Country code</FieldLabel>
          <Input
            id="store-country"
            value={country}
            placeholder="DE"
            maxLength={2}
            aria-invalid={invalid.has("country")}
            onChange={(event) => setCountry(event.target.value)}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="store-website-admin">Website</FieldLabel>
        <Input
          id="store-website-admin"
          type="url"
          value={website}
          placeholder="https://"
          aria-invalid={invalid.has("website")}
          onChange={(event) => setWebsite(event.target.value)}
        />
        {invalid.has("website") && <FieldError>Enter a full address with https://.</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor="store-position">Coordinates</FieldLabel>
        <Input
          id="store-position"
          value={place}
          placeholder="52.37589, 9.73201"
          aria-invalid={position === undefined}
          onChange={(event) => setPlace(event.target.value)}
        />
        {position === undefined ? (
          <FieldError>Enter latitude and longitude, separated by a comma.</FieldError>
        ) : (
          <FieldDescription>
            Without them the store is missing from &quot;Stores near me&quot; and the map.
          </FieldDescription>
        )}
      </Field>
      <SaveError error={error} />
      <Button type="submit" className="w-fit" disabled={!canSubmit} pending={isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}
