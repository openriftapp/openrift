import type { EmailMessages } from "./shared.js";
import { joinParts, num } from "./shared.js";

export const en: EmailMessages = {
  htmlLang: "en",
  greeting: (nameHtml) => (nameHtml ? `Hi ${nameHtml},` : "Hi,"),
  footerTrading: "You're receiving this because of your trading activity on OpenRift.",
  footerGroupOwner: "You're receiving this because you run a group on OpenRift.",
  footerGroupJoin: "You're receiving this because you asked to join a group on OpenRift.",
  unsubscribeWord: "unsubscribe",
  unsubscribeLabel: (channel) =>
    ({
      groupJoinRequests: "Group join requests",
      groupApprovals: "Group welcome emails",
      submissionAccepted: "Emails about your submissions",
      storeRequests: "Emails about requests to your store",
      storeStock: "Emails about new cards at the stores of your groups",
      tradeRequests: "Trade-request emails",
      tradeStatus: "Trade-status emails",
      tradeMatches: "Daily match digest",
    })[channel],

  joinRequestSubject: (groupName) => `Join request for ${groupName}`,
  joinRequestHeading: "New join request",
  someone: "Someone",
  joinRequestLead: (requesterHtml, groupHtml) =>
    `${requesterHtml} asked to join ${groupHtml}. They stay outside the group until an admin approves them.`,
  reviewRequestButton: "Review the request",

  approvedSubject: (groupName) => `You're in: ${groupName}`,
  approvedHeading: "You're in",
  approvedLead: (groupHtml) =>
    `An admin approved your request, so you're now a member of ${groupHtml}.`,
  approvedBenefitsIntro: "What that gets you:",
  approvedBenefits: [
    "Browse every collection, wishlist and tradelist the other members share.",
    "Trade matches: cards on your wishlist that someone in the group has spare.",
    "Follow the group's trades and activity as they happen.",
  ],
  managePageLinkLabel: "manage page",
  approvedVisibilityNote: (linkHtml) =>
    `Nothing of yours is visible yet. Pick which lists and collections the group can see on the ${linkHtml}.`,
  openGroupButton: (groupName) => `Open ${groupName}`,

  aGroupMember: "A group member",
  aMember: "A member",
  aCard: "a card",
  quantityLabel: (quantity, cardName) =>
    quantity > 1 ? `${num("en", quantity)}× ${cardName}` : cardName,
  tradeRequestHeading: "New trade request",
  tradeRequestsHeading: "New trade requests",
  requestLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} wants to trade for your ${cardHtml}.`
      : `${senderHtml} is offering you ${cardHtml}.`,
  requestSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `${sender} wants to trade for ${cardName}`
      : `${sender} offers you ${cardName}`,
  requestExpiryNote:
    "Open the trade to accept or decline it. Heads up: trade requests expire 7 days after they're sent.",
  tradeAgreedHeading: "Trade agreed",
  agreedLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} gets your ${cardHtml}. The request was accepted for you, because you accept requests automatically in this group.`
      : `${senderHtml} will give you ${cardHtml}. The offer was accepted for you, because you accept offers automatically in this group.`,
  agreedSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `Agreed: ${sender} gets your ${cardName}`
      : `Agreed: ${sender} gives you ${cardName}`,
  agreedNote:
    "Open the trade to cancel it if that doesn't work for you. You can turn automatic accepting off in the group's settings.",
  agreedWantsHeading: "Agreed: gets from you",
  agreedOffersHeading: "Agreed: gives you",
  coalescedAgreedNote: (count) =>
    `Already agreed: ${num("en", count)}, because you accept automatically. You can cancel any trade that doesn't work for you.`,
  tradesStartedHeading: "New trades",
  coalescedStartedSubject: (sender, total) =>
    `${sender} started ${num("en", total)} trades with you`,
  coalescedStartedLead: (senderHtml, total) =>
    `${senderHtml} started ${num("en", total)} trades with you.`,
  coalescedOpenNote: (count) =>
    `Still waiting for your answer: ${num("en", count)}. Open requests expire 7 days after they're sent.`,
  reachContact: (name, contact) => `Reach ${name}: ${contact}`,
  viewTradeButton: "View the trade",
  viewTradesButton: "View the trades",
  viewTradesInButton: (groupName) => `View the trades in ${groupName}`,
  inGroupLine: (groupName) => `In ${groupName}`,
  wantsFromYouHeading: "Wants from you",
  offersYouHeading: "Offers you",
  coalescedRequestSubject: (sender, wantsCount, offersCount) => {
    const parts: string[] = [];
    if (wantsCount > 0) {
      parts.push(`wants ${num("en", wantsCount)} of your cards`);
    }
    if (offersCount > 0) {
      parts.push(
        wantsCount > 0
          ? `offers you ${num("en", offersCount)}`
          : `offers you ${num("en", offersCount)} cards`,
      );
    }
    return `${sender} ${joinParts(parts, "and", true)}`;
  },
  coalescedRequestLead: (senderHtml, total) =>
    `${senderHtml} sent you ${num("en", total)} trade requests. Heads up: trade requests expire 7 days after they're sent.`,

  statusHeading: "Trade updates",
  statusOutcomeHeading: (event) =>
    ({ reserved: "Accepted", declined: "Declined", cancelled: "Cancelled" })[event],
  statusPhrase: (actorHtml, cardHtml, event) => {
    switch (event) {
      case "reserved": {
        return `${actorHtml} accepted your request for ${cardHtml}`;
      }
      case "declined": {
        return `${actorHtml} declined your request for ${cardHtml}`;
      }
      case "cancelled": {
        return `${actorHtml} cancelled the trade for ${cardHtml}`;
      }
    }
  },
  singleStatusSubject: (actor, event) => {
    switch (event) {
      case "reserved": {
        return `${actor} accepted your trade request`;
      }
      case "declined": {
        return `${actor} declined your trade request`;
      }
      case "cancelled": {
        return `${actor} cancelled a trade`;
      }
    }
  },
  statusCountSubject: (actor, counts) => {
    const parts = [
      { verb: "accepted", count: counts.reserved },
      { verb: "declined", count: counts.declined },
      { verb: "cancelled", count: counts.cancelled },
    ]
      .filter(({ count }) => count > 0)
      .map(({ verb, count }) => `${verb} ${num("en", count)}`);
    return `${actor} ${joinParts(parts, "and", true)} of your trades`;
  },
  statusLead: (actorHtml) => `${actorHtml} updated some of your trades:`,

  digestHeading: "New trade matches",
  digestSubject: (total) =>
    total === 1
      ? "1 new match in your trading groups"
      : `${num("en", total)} new matches in your trading groups`,
  digestSingleLead: (counterpartyHtml, cardHtml) =>
    `${counterpartyHtml} now has ${cardHtml} from your wishlist.`,
  digestLead: "Members of your groups now have cards on your wishlist:",
  counterpartyHasHeading: (labelHtml) => `${labelHtml} has`,

  otpSubject: (type) =>
    ({
      "sign-in": "Your sign-in code",
      "email-verification": "Verify your email",
      "forget-password": "Reset your password",
      "change-email": "Confirm your email change",
    })[type] ?? "Your verification code",
  otpHeading: "Your verification code",
  otpExpiryNote:
    "This code expires in 5 minutes. If you didn't request this, you can safely ignore this email.",

  footerContribution: "You're receiving this because you sent a submission to OpenRift.",
  acceptedHeading: "Thanks for your help",
  acceptedCardSubject: (cardName) => `Your submission for ${cardName} was accepted`,
  acceptedCardLead: (cardHtml) =>
    `Your submission for ${cardHtml} has been reviewed and accepted. It's now part of the card data on OpenRift.`,
  acceptedDecklistSubject: (eventName) => `Your decklist for ${eventName} was accepted`,
  acceptedDecklistLead: (playerHtml, eventHtml) =>
    `The decklist you sent for ${playerHtml} at ${eventHtml} has been reviewed and accepted. It's now in the meta archive.`,
  acceptedEventSubject: (eventName) => `Your correction to ${eventName} was applied`,
  acceptedEventLead: (eventHtml) =>
    `Your correction to ${eventHtml} has been reviewed and applied. The event page shows it now.`,
  acceptedThanks:
    "OpenRift's data is maintained by one person, so submissions like yours fill in the gaps. Thank you!",
  viewCardButton: (cardName) => `View ${cardName}`,
  viewDecklistButton: "View the decklist",
  viewEventButton: "View the event",
  viewSubmissionsButton: "View your submissions",
  submissionsLinkLabel: "submissions page",
  submissionsNote: (linkHtml) => `Everything you've sent and its status is on your ${linkHtml}.`,
  rejectedHeading: "About your submission",
  rejectedCardSubject: (cardName) => `Your submission for ${cardName} couldn't be used`,
  rejectedCardLead: (cardHtml) =>
    `Your submission for ${cardHtml} has been reviewed, but we couldn't use it this time.`,
  rejectedReasons: {
    duplicate: "Someone had already sent this one in.",
    already_correct: "The catalogue already had these details.",
    unverified: "We could not confirm this against a source, so we left the card as it was.",
    not_a_card: "This does not appear to be an official Riftbound card.",
    bad_image: "The image was not usable, usually because of its size, angle, or quality.",
    other: "We could not apply this one. The note below says why.",
  },
  rejectedNoteIntro: "Note from the review:",
  rejectedResubmit: "If you can fix what's described above, you're welcome to send it again.",
  resubmitButton: "Send it again",

  storeConfirmSubject: (storeName) => `Who manages ${storeName} on OpenRift?`,
  storeConfirmHeading: "Please confirm",
  storeConfirmLead: (claimantHtml, storeHtml) =>
    `${claimantHtml} asked to manage the page of ${storeHtml} on OpenRift, a website for the trading card game Riftbound. They wrote:`,
  storeConfirmAsk:
    "Does this person work for your store? Please answer on the page behind the button. If you don't answer, nothing changes.",
  storeConfirmButton: "Answer",
  storeConfirmFooter:
    "You're receiving this because someone asked to manage your store's page on OpenRift.",
  storeApprovedSubject: (storeName) => `You now manage ${storeName}`,
  storeApprovedHeading: "Your store is confirmed",
  storeApprovedLead: (storeHtml) =>
    `You can now edit the page of ${storeHtml}: logo, description, opening hours, links and player groups.`,
  storeApprovedButton: "Edit the page",
  storeRejectedSubject: (storeName) => `Your claim for ${storeName}`,
  storeRejectedHeading: "Claim not confirmed",
  storeRejectedLead: (storeHtml) => `We could not confirm your claim for ${storeHtml}.`,
  storeRejectedButton: "View your claims",
  storeClaimFooter: "You're receiving this because you claimed a store on OpenRift.",
  groupOfferSubject: (groupName) => `A group for your store: ${groupName}`,
  groupOfferHeading: "A group is offered to your store",
  groupOfferLead: (offeredBy, groupHtml, storeHtml) =>
    `${offeredBy ?? "A player"} would like to hand the group ${groupHtml} over to ${storeHtml}. If you accept, your store runs it.`,
  groupOfferButton: "View the offer",
  groupOfferFooter: "You're receiving this because you own a store on OpenRift.",
  storeRequestSubject: (storeName) => `Requests for ${storeName}`,
  storeRequestCancelled: (playerHtml, cardHtml) =>
    `${playerHtml} cancelled the agreed request for ${cardHtml}. The card is free again.`,
  storeRequestHeading: "Requests to your store",
  storeRequestLead: (playerHtml, cardHtml, storeHtml, list) =>
    list === "selling"
      ? `${playerHtml} would like to buy ${cardHtml} from ${storeHtml}.`
      : `${playerHtml} offers ${cardHtml} to ${storeHtml}.`,
  storeRequestNote:
    "Nothing is reserved until someone at the store accepts. The request expires after 7 days.",
  storeRequestButton: "Answer the request",
  storeRequestFooter: "You're receiving this because you manage a store on OpenRift.",
  storeStockSubject: (storeName, moreStores) =>
    moreStores === 0
      ? `New at ${storeName}: cards from your wishlists`
      : `New at ${storeName} and ${moreStores} more: cards from your wishlists`,
  storeStockHeading: "New cards from your wishlists",
  storeStockLead: (storeHtml) => `${storeHtml} has put these cards up for sale:`,
  storeStockNote: "A card is held for you once the store accepts your request.",
  storeStockButton: (storeName) => `See the cards at ${storeName}`,
  storeStockFooter:
    "You're receiving this because you asked for emails about new cards at these stores.",
};
