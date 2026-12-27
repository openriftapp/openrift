---
status: proposed
date: 2026-12-27
---

# ADR-059: Demand View for Store Groups

## Context and Problem Statement

Players share wishlists and tradelists with their groups (ADR-013), and some groups are the regulars of a local store. A store that sells singles could use those lists to decide what to stock and to find cards to buy. Today its staff would have to open every member's lists one by one.

A demand view adds the lists of a store's group up into two: "Wanted", the cards its players look for, and "Offered", the cards they would give up.

A list shared with a group is visible by name to every member. A group admin can link any shop to the group, and no store owns a group. Which player data goes into the view, who may see it, and how does a store act on it?

## Decision Drivers

- Members must know what a store sees of their lists.
- Store groups are small, and most wished cards are wanted by a single player.
- Riot's developer policy bans publishing or retaining aggregate play statistics. Counts of the lists in one store's group are local demand data.
- A store acting on many cards at once must not reserve members' copies without their agreement.

## Considered Options

1. **Counts from lists shared with the store's group.**
2. **Counts from lists that members release to the store through a separate switch.**
3. **Counts across all OpenRift users.**

## Decision Outcome

We implement option 1.

**Player data.** Every wishlist and tradelist shared with a verified store group counts. The share dialog in such a group carries a notice that the store sees the counts, can open the list of members who offer a card, and can send them a request. Members who share lists with a group before it is verified are told before the view opens there. Unsharing a list or leaving the group removes it from the counts.

**Minimum size.** There is none. The view works from the first shared list. A threshold of two players per card would hide most of the wanted cards in a group of this size.

**Wanted.** Only wishlists count. Decks are not shared with groups, and a gap in a deck is a weak sign that the player wants to buy. The missing cards dialog of a deck can already create a wishlist. After that step it offers to share the new list with the store's group.

**Rows.** Each card has one row with the number of players and copies. Opening it shows each specific printing, and for "Wanted" also an "any version" line. Wishes made by card stay under "any version" and are never assigned to a printing. Tradelists hold copies, so "Offered" always knows the printing.

**Time.** Counts are live and nothing is stored. Cards added in the last 7 days are marked and can be sorted first, based on `list_entries.created_at`. Cards that a list rule adds have no such date and carry no mark.

**Calculation.** The view uses the same rule expansion as the group matches, because lists filled by rules (ADR-034) store no entries.

**Verification.** Linking a shop grants nothing by itself. The group owner claims a linked store, and an OpenRift admin approves the claim by hand after confirming it with the store. Verification ties one group to one store. It pauses when the group changes owner, until the new owner is confirmed. This matters because deleting the owner's account passes the group to the longest-standing admin, or to the longest-standing member if there is no admin.

**Staff.** Staff is a marker on the group membership, independent of the owner, admin and member roles. In a verified group the owner is always staff and can mark other members. Only staff see the demand view, the export and the buylist actions. Members see a "Store staff" label next to the name. The admin role stays limited to running the group. A player who helps as admin gets no store data, and an employee needs no power over members.

**Acting on an offered card.** The view itself shows no player names. Each offered card has two actions:

- "We buy this" puts the card on the store's wishlist, which is shared with the group. Members who offer the card see the match and can make an offer.
- "See who offers it" lists the members who offer the card and links to their shared tradelists, where staff can send a trade request (ADR-019).

**Requests from staff.** They always wait for the member's confirmation, whatever the member's automatic acceptance setting. That setting is on by default, and an accepted request reserves the copy. The exception also covers staff who trade privately in the group.

**Staff lists.** They are left out of both counts. Otherwise the store's buylist would appear as player demand and its own cards as player supply.

**Export.** Each of the two lists can be downloaded as a general CSV without names: card name, set code, number, finish, language, players, copies. Each printing has its own row, and "any version" wishes have a row marked as such.

**Online shops.** They can open a store group like any other store.

Option 2 gives clearer consent, but it adds a second sharing setting and leaves fewer lists to count in groups that are already small. Option 3 would count lists of users who never shared them with a store, and a site-wide "most wanted" ranking comes close to the banned statistics.

### Consequences

- Good, because the view has data as soon as members share lists.
- Good, because sharing, rule expansion, matching and trade requests are reused.
- Good, because no demand history is retained.
- Bad, because the view is not anonymous. With one sharer the counts are that person's list, and names are one click away. No text about the view may promise anonymity.
- Bad, because a member cannot share a list with the group and keep it out of the store's counts.
- Bad, because there is no trend, and a later one can only start when saving begins.
- Bad, because every new store and every change of owner needs manual approval.
- Neutral, because an online shop gets little from the view until its customers join a group.

## More Information

Two points are open:

- **Buylist owner.** `lists` has one owning user, and a trade request needs a matching wish of the person who sends it. The design has to settle whether each staff member keeps their own buylist or the store gets a shared one, and what happens to it when the employee leaves.
- **Notice to existing sharers.** The channel (email, in-app message or both) and the wording are not settled.
