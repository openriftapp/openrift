---
status: accepted
date: 2026-12-27
---

# ADR-060: Stores with Their Own Identity

## Context and Problem Statement

Stores move from one official event platform to another, and both are mirrored (ADR-014). Each mirror has its own store table (`uvsgames_stores`, `playriftbound_organizers`, and `playloltcg_shops` for China), and nothing links a store's rows. A group that follows a store has to follow it once per platform, and the archive holds an organizer only as text.

Stores should be able to present themselves on OpenRift on one page, whatever platforms they use. What identifies a store, how do its platform records attach to it, and who may edit it?

## Decision Drivers

- A rename or an address change on a platform must not break a link.
- About 8,350 and 8,800 store records exist on the two platforms. Nobody can match or review them by hand.
- A wrong link is worse than a missing one: it shows one store's events and results on another store's page.
- A single shop must get through sign-up without learning how OpenRift models chains.
- Shops that run no official events, such as online shops, need a page too.

## Considered Options

1. **A `stores` table that every platform record points to.**
2. **A mapping table between pairs of platform records.** No identity of its own, so each new platform adds pairs with all others, and a store on no platform cannot exist.
3. **Organizations (ADR-033) as the store.** One row for account and location, so a chain needs an account per branch, and thousands of unclaimed stores become organizations without an owner.

## Decision Outcome

We implement option 1.

**Identity.** `stores` has one row per physical shop, or per online shop: a uuid, a slug, name, address, city, country, coordinates and website. Branches of a chain are separate stores.

**Platform records.** Each platform table gets a `store_id` that references `stores`. A record belongs to exactly one store, and a store can have several records, also from one platform, because some shops are registered twice. The link rests on the platform's own id. Every record without a match gets a store of its own, so matching means merging two stores. The slug of a merged store redirects, and a merge can be undone by moving the record to a new store.

**Matching.** Name and place are compared together: name similarity, distance between coordinates, and the postal code, house number and street in the address. A link is made automatically only when there is a single clear candidate on both sides. Names alone are not enough, because unrelated shops share names. In a trial on production data the rule linked 87% of the older platform's stores. The rest keep separate stores and need no review. New platform records run through the same rule every day. Two stores that both have an owner are never merged, and an unclaimed one is merged into the claimed one. A match never puts two records of one platform into one store unless they are a double registration, so a record that arrives later cannot pull two shops together.

**Manual decisions.** An admin can link, split, or mark two stores as different. The admin page suggests pairs with a similar name within 150 metres. The link records who made it, and the matcher never changes an admin's decision.

**Stores on no platform.** A store can be created without any platform record, by an admin or by approving a claim for a shop that is not listed. When a platform record later matches such a store, it is suggested to an admin and never linked automatically if the store is claimed.

**Imported and own data.** The sync refreshes the imported name and address on `stores`. What the store enters itself (description, logo, website, opening hours, links) is kept in `store_profiles`, and its website replaces the imported one. The name and address of a store on a platform change only there. The profile shows only while the store has an owner. Addresses are stored as published. Contact emails and phone numbers stay in the platform tables and are visible to admins only.

**Accounts.** An organization owns one or more stores. The organization holds the members, their roles and the hosted tournaments, the store holds the location and the page. Two shops with the same brand name are never grouped into one organization automatically, because branches of a brand can have different owners.

**Claiming.** A signed-in user claims a store from its page, and an admin approves the claim by hand after confirming it with the store. The admin page can email a confirmation link to the address the store published on a platform. The store answers yes or no on the page behind it, and the answer decides nothing by itself. For a shop that is not listed, the user enters its name, address and website, and the admin picks an email address from the site's imprint. Approval creates the organization in the background when the user has none, with the user as its owner. The word "organization" does not appear in this flow.

**Public page.** Every store has a page with its name, address and events, claimed or not. An admin can hide a page or its address, because some organizers are private individuals. The street address then disappears everywhere, also from the store's archived events and from groups that follow it, and stays hidden when stores are merged. The store's name stays on archived events. A claimed store adds its profile and its groups. The groups it runs appear on it (ADR-059). Past events come from the archive and link to their results. Anyone can subscribe to a store's events as a calendar without an account. The page `/stores` finds the closest stores with their next event, or searches by name and town. The browser sends its position rounded to about a kilometre in a request body, and the API stores nothing of it. The map comes from OpenFreeMap and loads only with results. A page without any event is not offered to search engines.

**Existing features.** One `friend_group_shops` table with a `store_id` replaces the table per platform. The view `meta_event_stores` links an archive event to its store through the platform listing it cites, so matching and merging stores never leaves a stale link. The organizer text stays for events without a store. Two events on different platforms count as one tournament's when they share a store, or when the store names are similar, because the match leaves some stores with one record per platform. `tournaments` gets a nullable `store_id`, because an organization can have several branches.

### Consequences

- Good, because a group follows a store once and sees its events from every platform.
- Good, because a further platform adds one table with a `store_id`.
- Good, because a claim is made once and covers the page, the tournaments and the store group (ADR-059).
- Good, because stores without official events are supported from the start.
- Bad, because some shops keep two stores until they claim one, with their past events split between them.
- Bad, because a chain needs one claim per branch.
- Bad, because every claim needs manual approval.

## More Information

A store can show its cards for sale and the cards it buys on its page (ADR-059). ADR-059 covers the demand view for a store's group and builds on the claim described here.
