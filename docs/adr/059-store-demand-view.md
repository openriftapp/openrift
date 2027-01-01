---
status: proposed
date: 2026-12-30
---

# ADR-059: Demand View for Store Groups

## Context and Problem Statement

Players share wishlists and tradelists with their groups (ADR-013), and some groups are the regulars of a local store. A store that sells singles could use those lists to decide what to stock and to find cards to buy. Today its staff would have to open every member's lists one by one.

A demand view adds the lists of a store's group up into two: "Wanted", the cards its players look for, and "Offered", the cards they would give up.

A list shared with a group is visible by name to every member. A group admin can link any store to the group, and that link says nothing about who runs the group. Which player data goes into the view, who may see it, and how does a store act on it?

## Decision Drivers

- Members must know what a store sees of their lists.
- Store groups are small, and most wished cards are wanted by a single player.
- Online stores should be able to use a group too. Their customers do not know each other and may not want to be visible to each other.
- Riot's developer policy bans publishing or retaining aggregate play statistics. Counts of the lists in one store's group are local demand data.
- A member must not hear from a store unless they asked to.

## Considered Options

1. **Counts from lists shared with the store's group.**
2. **Counts from lists that members release to the store through a separate switch.**
3. **Counts across all OpenRift users.**

## Decision Outcome

We implement option 1.

**Player data.** Every wishlist and tradelist shared with a verified store group counts. The share dialog in such a group carries a notice that the store sees the counts and can open the list of members who offer a card. It also says who can open the shared list: all members, or store staff only. The same notice stands on the group's page, without an email. When a store takes over a group whose members share lists already, those lists count from seven days later, and the notice names that day. Unsharing a list or leaving the group removes it from the counts.

**Member visibility.** A verified group has one setting for whether members see each other.

- On, for a local store: the group works like any other group.
- Off, for an online store: members see the store and its staff, and nothing of other members. That covers the member list, shared lists and collections, the activity feed, matches, trades and loans. A list shared with the group is visible to staff only, and matches and trades exist only between a member and the store. Admins of such a group must be staff.

The setting is chosen at verification, before the store invites customers. It cannot change from off to on once a customer has shared a list, because that list was shared for the store alone.

**Minimum size.** There is none. The view works from the first shared list. A threshold of two players per card would hide most of the wanted cards in a group of this size.

**Wanted.** Only wishlists count. Decks are not shared with groups, and a gap in a deck is a weak sign that the player wants to buy. The missing cards dialog of a deck can already create a wishlist. After that step it offers to share the new list with the store's group.

**Rows.** Each card has one row with the number of players and copies. Opening it shows each specific printing, and for "Wanted" also an "any version" line. Wishes made by card stay under "any version" and are never assigned to a printing. Tradelists hold copies, so "Offered" always knows the printing.

**Time.** Counts are live and nothing is stored. Cards added in the last 7 days are marked and can be sorted first, based on `list_entries.created_at`. Cards that a list rule adds have no such date and carry no mark.

**Calculation.** The view uses the same rule expansion as the group matches, because lists filled by rules (ADR-034) store no entries.

**Verification.** A group is run either by a player or by a store. A store is claimed once, through its organization, and an OpenRift admin approves that claim (ADR-060). A store creates its own groups, or takes over an existing one: the group's owner offers it and an owner of the store accepts. A group that a player runs can follow any store to see its events, but it gets no store view and does not appear on the store's page. The store's owners hold the owner role in every group the store runs, and its managers are admins. Database triggers keep these roles in step with the organization, so nobody edits them in the group. Someone who leaves the store falls back to the role they had without it, so a former owner of the group stays an admin. The store's owners decide whether players join a group at once or after approval. If the store loses its owner, or hands the group back, the group belongs to a player again: the chosen member, or else the longest-standing admin. The demand view needs a group that is run by the store.

**Staff.** The owners and managers of the store's organization are its staff. Only they see the demand view and the export, and only they act for the store. The organization's judges are not staff, because they often help at tournaments without working for the store. The store's owners can make players admins of the group. Such an admin runs the group and gets no store data.

**Store account.** Each store has an account of its own, a row in `users` that no one can sign in to. It owns the store's wishlist, tradelist, collections and trades. It is no member of the store's groups: it appears in no member list or count, and the group's match views leave it out. A trade between a member and the account belongs to the group through which the member sent the request, and the supply check of that trade reads the store's lists next to the lists shared in the group. A request for a card the store sells is tied to the condition and price of its line on the list. The store accepts it with copies from that line only, and it cannot remove or reprice those copies while the request is open. Members see and trade with the store under its name. Each branch has its own account, because each has its own stock. Staff see two lists, the cards the store sells and the cards it buys. Behind them are a collection with a tradelist, and two wishlists, one for wishes that accept any printing and one for exact printings. The store decides for each list who sees it: only its staff, the members of its groups, or everyone. A viewer sees which of the store's cards are on their own wishlists and tradelists, whether those are shared or not. That match is worked out for the viewer alone, and the store does not learn of it. The account is created when staff first open the lists, and it is deleted with everything in it when the store loses or changes its owner.

Staff act for the account in a buying and selling area of the store's page. The server checks on every request that the person is an owner or manager of the store's organization, and it accepts the store account only for lists, collections, copies and trades. A trade records which person acted, visible to staff only. Emails about the store's trades go to its staff.

The store's own system acts for the account as well, with an API key that an owner of the store creates on the page where the lists are edited. The key belongs to the account, holds the permission `store: lists` and reaches five operations under `/api/v1/store-lists`: read both lists, replace one of them, or set single lines of one. No other route accepts such a key, and those operations refuse a session and a person's key. A store has at most two keys, each limited to 600 requests in a fixed hour, and the operations are part of Store Pro. A line names a version by its printed code, finish and language, and the answer holds counts and the store's own lines, so the API hands out no catalogue data. Where those fields fit several versions, the unsigned one with the regular art in standard size is meant. A change of single lines replaces every price of the sent version and condition, skips a line that names no known version or condition, and reports it by its position. A replace with such a line is refused whole, because the card of a line that was left out would leave the list, and a replace without lines needs an explicit flag. A sync keeps the copies that accepted requests hold and as many free copies as the largest open request needs, so answering a request stays with the staff. It adds no copy to do so.

The account is left out of user counts, player profiles, the admin user list, and every lookup by name or email. When the store loses its owner, its open trades are cancelled and it leaves the group.

A second owner column on lists, collections and trades would avoid the special account, but it changes every query that players use today. Lists owned by the group would not help, because a trade needs an account on each side.

**Acting on an offered card.** The view itself shows no player names. Each offered card has two actions:

- "We buy this" puts the card on the store's wishlist, which is shared with the group. Members who offer the card see the match on their tradelist and can send the store a request (ADR-019).
- "See who offers it" lists the members who offer the card, with the names of their tradelists and no links, because a group's list page offers to send a request.

**Acting on a wanted card.** "We have this" asks for the printing and the number of copies and puts them on the store's tradelist, which is shared with the group. Members who wish for the card see on their wishlist that the store has it, with a link to the store's product page where one exists. The link must point to the website confirmed with the store's claim. Tradelists hold only copies from a collection, so the action also adds the copies to one of the store account's collections.

There is no "See who wants it". "We have this" reaches every member who wishes for the card, and each of them can send the store a request. Staff can still open shared wishlists by name.

**Notifications.** The match on the member's own lists is passive. The store's lists are compared with every wishlist and tradelist of the member, shared with the group or not, and only the member sees the result. A wished card names the store that has it with its conditions and prices, a free copy on a tradelist names the store that buys it, and each line carries the button for a request or an offer. Staff of the store see no such marks. An email about wishlist cards is opt-in per store and off by default. It goes out with the run of the daily match digest as an email of its own, one per member for all stores the member asked about, and lists the wished cards for which a store put up a new line (version, condition and price) since the run before. More copies on a line that was already there send nothing, and a card already for sale when the member adds it to a wishlist shows on the list but is not mailed. A card the store already sold when the member wished it is left out as well. Changing a price keeps the line's day and sends nothing. Its unsubscribe link stops these emails for all stores, and asking again for one store starts that store only. Both choices about a store (showing it on the member's lists, and these emails) are kept per member and store in `store_member_choices`, so they hold across all groups of that store and end when another store takes a group over. The match digest itself holds no store matches.

**Contact.** The member always starts it. Staff cannot send a member a trade request, an offer or a message, also not from the member's shared lists. The store account can only answer a request that a member sent. A store that could write to every member behind a count would turn a shared list into a mailing list.

**Hiding the store.** A member of a store group has a switch that hides the store's matches on their wishlist and tradelist and stops the emails about new cards. The choice is one per member and store and holds in every group of that store. Other members and the store's staff cannot read it. The member stays in the group, and their lists stay shared and counted.

**Staff lists.** The store account's lists are left out of both counts. Otherwise the store's buylist would appear as player demand and its own cards as player supply. A staff member's private lists count like any player's.

**Usage.** For each store and day, OpenRift counts how often its staff open the view, download it, look up who offers a card, and put a card on one of the store's lists. Nobody's name is stored with it.

**Export.** Each of the two lists can be downloaded without names in the OpenRift format (docs/export.md), with the number of players as the last column. Each printing has its own row, and "any version" wishes have a row marked as such.

Option 2 gives clearer consent, but it adds a second sharing setting and leaves fewer lists to count in groups that are already small. Option 3 would count lists of users who never shared them with a store, and a site-wide "most wanted" ranking comes close to the banned statistics.

### Consequences

- Good, because the view has data as soon as members share lists.
- Good, because sharing, rule expansion, matching and trade requests are reused.
- Good, because no demand history is retained.
- Good, because an online store can use a group without showing its customers to each other.
- Bad, because the view is not anonymous. With one sharer the counts are that person's list, and names are one click away. No text about the view may promise anonymity.
- Bad, because a member cannot share a list with the group and keep it out of the store's counts. They can only hide the store on their own lists.
- Bad, because a store that sees who offers a card it needs has to wait for that member to send a request.
- Bad, because member visibility affects every group page, match and notification that shows another member.
- Bad, because "We have this" goes stale when the store sells the card elsewhere and does not take it off the tradelist.
- Bad, because there is no trend, and a later one can only start when saving begins.
- Bad, because every new store needs manual approval.
- Neutral, because an online store gets little from the view until its customers join a group.

## More Information

These points are open:

- **Role for employees.** The organization has no role that sees store data without managing the organization. Until there is one, an employee who works with the demand view has to be a manager.
- **Product page links.** No table holds a store's product URLs. The store could enter a link per card or supply a feed.
