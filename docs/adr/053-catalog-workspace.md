---
status: proposed
date: 2026-11-23
---

# ADR-053: Catalog Workspace for Cards, Printings and Faces

## Context and Problem Statement

Since ADR-020 a printing is one or two faces, and a face can sit on several printings. The catalog admin still follows the older shape: Review is a queue of sources and submissions, Cards is a list plus a card page that edits card, face, printing, image and listing data, and Printing Desk is a separate area for promo contributors. Face data is edited in three places, image work is split between the card page and the printing page, and one source row can be settled from several screens.

How do we organize the catalog admin around cards, faces and printings so the daily review is one pass per card, every field has one editor, and the desk grant keeps working?

## Decision Drivers

- The daily review is the main job and must stay fast: keyboard, no back-and-forth navigation.
- A source row is settled once, in one place.
- Every field has one editor. Images belong to faces.
- Few controls per item. A reviewer reads the screen without learning a vocabulary.
- The old pages keep working until the new surface has been tried (ADR-050 built a replacement that turned out worse).

## Considered Options

1. **One queue per entity**: Cards, Printings and Faces each have Open and New queues beside their table, and every open item belongs to one of the three.
2. **Faces inside printings**: two areas, Cards and Printings, with faces as panels of a printing.
3. **One review queue of cards, three record areas**: Review lists cards with pending work, a card pass settles everything on the card, and Cards, Printings and Faces are plain tables with record pages.

## Decision Outcome

We implement review per record level, with each card reviewed as a series of stops. Cards, Printings and Faces each list the pending work that belongs to that level, so a count in the sidebar opens a list where every row can be settled on its own page. A card opened from the Cards list still walks through its printings and faces, so one source upload can be settled in one pass.

The surface lives under `/admin/workspace/` behind the `catalog-workspace` feature flag. With the flag off nothing changes. With it on, the old catalog pages stay in the sidebar as a fallback, and only the old Review count is hidden.

### Review

- Each record level lists its own pending work. Cards has the segments All, Needs review and Ready to create. Needs review lists new cards, cards with source differences or contributions on card fields, and cards with new printings from sources. Contributions come first, then the longest wait.
- Printings has a Needs review filter for printings with source differences or contributions on printing fields, and a Listings to map segment for cards with unmapped marketplace listings. Listings are mapped on the card and on the printing record.
- Faces has a Needs review filter for faces with source differences, contributions, new images or failed rehosts, and a New images filter for the image work alone.
- The sidebar shows a count on Cards, Printings and Faces, each linking to its filtered list. Printings shows a second count for listings to map.
- Sources switched off under "Show in review" never put work in review. Grant holders see the sources marked "Helpers can review".

### Card pass

- A card is reviewed as stops: the card itself, then each printing with pending work on the printing or on one of its faces. The card stop shows card field suggestions, contributions on card fields, one Printings list and the card's listings. The Printings list shows new printings from sources, then printings with pending work, above a matrix of every printing by set and language. Each new printing has a placeholder in the matrix where adding it would put it; when an existing printing already holds that slot apart from the partner face, that printing is outlined as the one to assign the entry to. The stops are not named in the UI: a printing opened from a card under review shows a link back to the card and a Next button, and Next on the last printing moves to the next card. Top bars title the page by its record type (Cards, Printings).
- Each listed printing is one review stop. The printing page shows every face it carries as a block named by its card ("Buff's face"), with the face's images and fields, above the printing fields, so face and printing suggestions are settled in one place. A face on several printings shows on each of them.
- A source suggestion is one button that applies the value. "Hide value" hides one value until the source reports another. "Dismiss all N" checks every remaining source row on the card, or on the printing or face page where it is pressed. "Checked" is stored per source row (`checked_at`), so a dismissal covers all fields of that row.
- A contribution shows on the field it concerns with the contributor's name and note. It is settled by Use, by Reject with a reply, by Mark as applied, or by moving it to another card. Dismissing never settles it, and the card stays in Review while one is open.
- A new printing is created from its row with the source's values. Linking it to an existing printing and ignoring it sit in the row's menu.
- An uploaded image waiting on a face is made the main image, kept as an extra, or deleted. Keeping sets `face_images.reviewed_at`, which takes it out of Review.
- A two-faced printing whose faces belong to two cards shows in the pass of each card. Each pass edits its own card's face.
- Keys work on every stop while a card is open from a segment: Enter and J go to the next stop, then to the next card in that segment. K goes back. D dismisses every source suggestion on the card, printing or face page that is open. A creates the first new printing that is ready, X ignores, Z undoes.

### Record areas

- Cards, Printings and Faces are tables with one record page each. A record page edits its own fields and shows the source suggestions for them. A printing record links to its card.
- Card fields are edited on the card. Face fields and images are edited on the face and on every printing page that carries the face. Size, channel, release dates and the pair of faces are edited on the printing.

### Grants

- `printing-desk`: the Printings table narrowed to promo printings and printings the holder created, with the faces on those printings. Uploads are stored inactive and wait in Review for an admin.
- `card-review`: Review and all three areas, Use on suggestions, creating cards and printings as the API allows. "Dismiss all N" is admin-only.
- `products`: the Products page, unchanged.

### API

- `GET /admin/v1/catalog/workspace/review` returns one row per card with its pending counts, sources, contribution flag and waiting time.
- "Dismiss all N" is one transactional write that checks the card's source rows and the listed printing source rows. Check, uncheck, hide and restore writes record admin events, so they show in the record history.
- `POST /admin/v1/cards/printing-images/{imageId}/keep` marks an inactive image as reviewed, and `POST /admin/v1/cards/printing-images/{imageId}/unkeep` clears that mark on an inactive image.
- Everything scoped to one card comes from the existing card detail, printing and image endpoints.

### Consequences

- Good, because a card is reviewed in one pass of stops from one list, and a source row is settled once.
- Good, because each field has one editor and each suggestion has one control.
- Good, because the sidebar carries one review count.
- Bad, because a dismissal works per source row, so it also marks that row's other fields as seen.
- Bad, because a card with many printings makes a long pass. Only faces and printings with pending work become stops.
- Bad, because two admin surfaces exist until the old pages are removed.

### Confirmation

The review presenter has unit tests for grouping by card, counting a printing reported by several sources once, leaving listings out and ordering. Integration tests cover the review endpoint per grant and the kept image leaving the queue. The set of rows a dismissal checks has a unit test covering a row that differs on face and printing fields, contributor rows and sources outside the holder's scope.
