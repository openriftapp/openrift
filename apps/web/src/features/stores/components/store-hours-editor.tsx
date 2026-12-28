import type { StoreHoursSlot, StoreOpeningHours } from "@openrift/shared/contracts/stores";
import { PlusIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { storeDayName } from "@/features/stores/lib/store-hours";
import { isValidTimeInput } from "@/lib/date-time-input";
import { m } from "@/paraglide/messages.js";

const FIRST_SLOT: StoreHoursSlot = { from: "10:00", to: "18:00" };
const SECOND_SLOT: StoreHoursSlot = { from: "19:00", to: "22:00" };

export function StoreHoursEditor({
  week,
  onChange,
}: {
  week: StoreOpeningHours;
  onChange: (week: StoreOpeningHours) => void;
}) {
  const setDay = (day: number, slots: StoreHoursSlot[]) => onChange(week.with(day, slots));

  return (
    <ul className="flex flex-col gap-4">
      {week.map((slots, day) => {
        const name = storeDayName(day);
        const previous = week[day - 1];
        const switchId = `store-hours-${day}`;
        return (
          <li key={day} className="flex flex-col gap-2">
            <div className="flex min-h-8 items-center gap-3">
              <Switch
                id={switchId}
                checked={slots.length > 0}
                onCheckedChange={(open: boolean) => setDay(day, open ? [FIRST_SLOT] : [])}
              />
              <Label htmlFor={switchId}>{name}</Label>
              {slots.length === 0 && (
                <span className="text-muted-foreground text-sm">{m.stores_hours_closed()}</span>
              )}
              {previous !== undefined && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  onClick={() => setDay(day, previous)}
                >
                  {m.stores_hours_same_as({ day: storeDayName(day - 1) })}
                </Button>
              )}
            </div>
            {slots.map((slot, index) => (
              <div key={index} className="flex items-center gap-2">
                <Input
                  placeholder="HH:mm"
                  className="w-24 tabular-nums"
                  aria-label={m.stores_hours_from({ day: name })}
                  value={slot.from}
                  aria-invalid={!isValidTimeInput(slot.from) || undefined}
                  onChange={(event) =>
                    setDay(day, slots.with(index, { ...slot, from: event.target.value }))
                  }
                />
                <span aria-hidden="true">–</span>
                <Input
                  placeholder="HH:mm"
                  className="w-24 tabular-nums"
                  aria-label={m.stores_hours_to({ day: name })}
                  value={slot.to}
                  aria-invalid={!isValidTimeInput(slot.to) || undefined}
                  onChange={(event) =>
                    setDay(day, slots.with(index, { ...slot, to: event.target.value }))
                  }
                />
                {index === 1 ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={m.stores_hours_remove_slot({ day: name })}
                    onClick={() => setDay(day, slots.slice(0, 1))}
                  >
                    <XIcon />
                  </Button>
                ) : (
                  slots.length === 1 && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={m.stores_hours_add_slot({ day: name })}
                      onClick={() => setDay(day, [slot, SECOND_SLOT])}
                    >
                      <PlusIcon />
                    </Button>
                  )
                )}
              </div>
            ))}
            {slots.some((slot) => !isValidTimeInput(slot.from) || !isValidTimeInput(slot.to)) && (
              <FieldError>{m.stores_hours_invalid()}</FieldError>
            )}
          </li>
        );
      })}
    </ul>
  );
}
