import { CONTACT_METHOD_LABELS } from "@openrift/shared/contact-methods";
import { CONTACT_METHOD_TYPES } from "@openrift/shared/types/api/contact-method";
import type { ContactMethod, ContactMethodType } from "@openrift/shared/types/api/contact-method";
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  LinkIcon,
  MailIcon,
  PhoneIcon,
  UserIcon,
} from "lucide-react";
import { siDiscord, siSignal, siTelegram, siWhatsapp } from "simple-icons";

import { CopyTextButton } from "@/components/copy-text-button";
import { Eyebrow } from "@/components/heading";
import { Badge } from "@/components/ui/badge";
import { BrandGlyph } from "@/components/ui/brand-glyph";
import type { BrandIconData } from "@/components/ui/brand-glyph";
import { buttonVariants } from "@/components/ui/button";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Pressable } from "@/components/ui/pressable";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const BRAND_ICONS: Partial<Record<ContactMethodType, BrandIconData>> = {
  discord: siDiscord,
  signal: siSignal,
  telegram: siTelegram,
  whatsapp: siWhatsapp,
};

const LUCIDE_ICONS: Partial<Record<ContactMethodType, typeof MailIcon>> = {
  phone: PhoneIcon,
  email: MailIcon,
  in_person: UserIcon,
  other: LinkIcon,
};

function contactHref(method: ContactMethod): string | null {
  const trimmed = method.value.trim();
  switch (method.type) {
    case "email": {
      return `mailto:${trimmed}`;
    }
    case "phone": {
      return `tel:${trimmed.replaceAll(/[^+\d]/gu, "")}`;
    }
    case "whatsapp": {
      return `https://wa.me/${trimmed.replaceAll(/\D/gu, "")}`;
    }
    default: {
      return null;
    }
  }
}

function ContactGlyph({
  type,
  className = "size-3.5",
}: {
  type: ContactMethodType;
  className?: string;
}) {
  return (
    <BrandGlyph
      icon={BRAND_ICONS[type]}
      fallback={LUCIDE_ICONS[type] ?? LinkIcon}
      className={className}
    />
  );
}

function ContactChip({ method }: { method: ContactMethod }) {
  const { copied, copy } = useCopyToClipboard();
  const label = CONTACT_METHOD_LABELS[method.type];
  const href = contactHref(method);
  const chipClass = "hover:text-foreground max-w-full gap-1.5 transition-colors";

  if (href) {
    return (
      <Badge
        variant="neutral"
        className={chipClass}
        render={<ExternalAnchor href={href} title={`${label}: ${method.value}`} />}
      >
        <ContactGlyph type={method.type} className="size-3" />
        <span className="truncate">{method.value}</span>
      </Badge>
    );
  }

  return (
    <Badge
      variant="neutral"
      className={chipClass}
      render={
        <Pressable
          title={m.groups_contact_copy_title({ label, value: method.value })}
          onClick={() => void copy(method.value)}
        />
      }
    >
      <ContactGlyph type={method.type} className="size-3" />
      <span className="truncate">{method.value}</span>
      {copied ? (
        <CheckIcon className="size-3 shrink-0" aria-hidden="true" />
      ) : (
        <CopyIcon className="size-3 shrink-0 opacity-60" aria-hidden="true" />
      )}
    </Badge>
  );
}

const COMPACT_CHIP_CLASS =
  "bg-muted text-muted-foreground hover:text-foreground inline-flex size-7 shrink-0 items-center justify-center rounded-full transition-colors";

function ContactChipCompact({ method }: { method: ContactMethod }) {
  const label = CONTACT_METHOD_LABELS[method.type];
  const href = contactHref(method);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Pressable className={COMPACT_CHIP_CLASS} aria-label={`${label}: ${method.value}`} />
        }
      >
        <ContactGlyph type={method.type} />
      </PopoverTrigger>
      <PopoverContent className="w-60">
        <div className="flex flex-col gap-0.5">
          <Eyebrow as="span" className="text-xs">
            {label}
          </Eyebrow>
          <span className="break-all select-all">{method.value}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {href === null ? null : (
            <ExternalAnchor
              href={href}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <ExternalLinkIcon />
              {m.groups_contact_open()}
            </ExternalAnchor>
          )}
          <CopyTextButton
            size="sm"
            value={method.value}
            label={m.common_copy()}
            normalizeLineBreaks={false}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ContactMethodChips({
  methods,
  className,
  compact = false,
}: {
  methods: ContactMethod[];
  className?: string;
  compact?: boolean;
}) {
  if (methods.length === 0) {
    return null;
  }
  // toSorted is stable, so several values of one type keep the member's own order.
  const ordered = methods.toSorted(
    (a, b) => CONTACT_METHOD_TYPES.indexOf(a.type) - CONTACT_METHOD_TYPES.indexOf(b.type),
  );
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {ordered.map((method) =>
        compact ? (
          <ContactChipCompact key={method.id} method={method} />
        ) : (
          <ContactChip key={method.id} method={method} />
        ),
      )}
    </div>
  );
}
