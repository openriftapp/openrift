import type { TournamentParticipantResponse } from "@openrift/shared/types/api/tournament";
import { TriangleAlertIcon, UsersIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CardRow } from "@/components/ui/card-list";
import { ChipRemoveButton } from "@/components/ui/chip-remove-button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { SectionHeading } from "@/components/ui/section-heading";
import { SimpleSelect } from "@/components/ui/simple-select";
import { PlayerChip } from "@/features/tournaments/components/player-chip";
import {
  useCreateTeam,
  useDissolveTeam,
} from "@/features/tournaments/hooks/use-tournament-mutations";
import { participantName } from "@/features/tournaments/lib/participant-name";
import {
  participantsByTeam,
  teamDisplayName,
  unteamedActivePlayers,
} from "@/features/tournaments/lib/team-display";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

/**
 * The 2v2 team roster. Dissolving is only possible until the team has played
 * a round; the server enforces it and its errors surface as toasts here.
 */
export function TeamsSection({
  id,
  participants,
  manage,
}: {
  id: string;
  participants: TournamentParticipantResponse[];
  manage: boolean;
}) {
  const createTeam = useCreateTeam();
  const dissolveTeam = useDissolveTeam();
  const [firstId, setFirstId] = useState<string>("");
  const [secondId, setSecondId] = useState<string>("");

  const roster = participants.filter(
    (participant) => participant.status === "active" || participant.status === "dropped",
  );
  const teams = [...participantsByTeam(roster)].map(([teamId, members]) => ({
    teamId,
    members,
    dropped: members.every((member) => member.status === "dropped"),
  }));
  const unteamed = unteamedActivePlayers(participants);
  const [soleUnteamed] = unteamed;
  const pickable = (excludeId: string) => unteamed.filter((player) => player.id !== excludeId);

  async function handleCreate() {
    if (!firstId || !secondId || firstId === secondId) {
      return;
    }
    if (
      await runReportedMutation(() =>
        createTeam.mutateAsync({ id, participantIds: [firstId, secondId] }),
      )
    ) {
      setFirstId("");
      setSecondId("");
    }
  }

  async function handleDissolve(teamId: string, name: string) {
    if (await runReportedMutation(() => dissolveTeam.mutateAsync({ id, teamId }))) {
      toast.success(m.tournaments_teams_dissolved_toast({ name }));
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading icon={UsersIcon} count={teams.length}>
        {m.tournaments_teams_heading()}
      </SectionHeading>
      {teams.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>{m.tournaments_teams_empty()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {teams.map((team) => {
            const name = teamDisplayName(
              team.members.map((member) => participantName(member.displayName)),
            );
            return (
              <CardRow key={team.teamId} className={team.dropped ? "opacity-50" : undefined}>
                <PlayerChip name={name} dropped={team.dropped} />
                {manage ? (
                  <ChipRemoveButton
                    aria-label={m.tournaments_teams_dissolve_aria({ name })}
                    onClick={() => void handleDissolve(team.teamId, name)}
                  />
                ) : null}
              </CardRow>
            );
          })}
        </ul>
      )}
      {unteamed.length > 0 ? (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>
            {m.tournaments_teams_unteamed({
              count: unteamed.length,
              name: soleUnteamed ? participantName(soleUnteamed.displayName) : "",
              names: unteamed.map((player) => participantName(player.displayName)).join(", "),
            })}{" "}
            {m.tournaments_teams_unteamed_hint()}
          </AlertTitle>
        </Alert>
      ) : null}
      {manage && unteamed.length >= 2 ? (
        <div className="flex flex-wrap items-end gap-2">
          <TeamMemberPicker
            label={m.tournaments_teams_first_player()}
            value={firstId}
            players={pickable(secondId)}
            onChange={setFirstId}
          />
          <TeamMemberPicker
            label={m.tournaments_teams_second_player()}
            value={secondId}
            players={pickable(firstId)}
            onChange={setSecondId}
          />
          <Button
            size="sm"
            disabled={!firstId || !secondId || firstId === secondId}
            pending={createTeam.isPending}
            onClick={() => void handleCreate()}
          >
            {m.tournaments_teams_pair()}
          </Button>
        </div>
      ) : null}
      {manage && unteamed.length === 1 ? (
        <p className="text-muted-foreground text-sm">{m.tournaments_teams_waiting()}</p>
      ) : null}
    </section>
  );
}

function TeamMemberPicker({
  label,
  value,
  players,
  onChange,
}: {
  label: string;
  value: string;
  players: TournamentParticipantResponse[];
  onChange: (value: string) => void;
}) {
  const items = players.map((player) => ({
    value: player.id,
    label: participantName(player.displayName),
  }));
  const id = useId();
  return (
    <Field className="w-auto">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <SimpleSelect
        id={id}
        items={items}
        value={value}
        onChange={onChange}
        label={label}
        placeholder={m.tournaments_teams_pick_player()}
        className="w-48"
      />
    </Field>
  );
}
