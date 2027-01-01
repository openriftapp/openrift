import type { EmailMessages } from "./shared.js";
import { joinParts, num } from "./shared.js";

export const de: EmailMessages = {
  htmlLang: "de",
  greeting: (nameHtml) => (nameHtml ? `Hallo ${nameHtml},` : "Hallo,"),
  footerTrading: "Du erhältst diese E-Mail wegen deiner Tauschaktivität auf OpenRift.",
  footerGroupOwner: "Du erhältst diese E-Mail, weil du eine Gruppe auf OpenRift leitest.",
  footerGroupJoin:
    "Du erhältst diese E-Mail, weil du einer Gruppe auf OpenRift beitreten wolltest.",
  unsubscribeWord: "abmelden",
  unsubscribeLabel: (channel) =>
    ({
      groupJoinRequests: "Gruppen-Beitrittsanfragen",
      groupApprovals: "Willkommens-E-Mails für Gruppen",
      submissionAccepted: "E-Mails zu deinen Beiträgen",
      storeRequests: "E-Mails zu Anfragen an deinen Laden",
      storeStock: "E-Mails zu neuen Karten in den Läden deiner Gruppen",
      tradeRequests: "E-Mails zu Tauschanfragen",
      tradeStatus: "E-Mails zum Tauschstatus",
      tradeMatches: "Tägliche Treffer-Übersicht",
    })[channel],

  joinRequestSubject: (groupName) => `Beitrittsanfrage für ${groupName}`,
  joinRequestHeading: "Neue Beitrittsanfrage",
  someone: "Jemand",
  joinRequestLead: (requesterHtml, groupHtml) =>
    `${requesterHtml} hat angefragt, ${groupHtml} beizutreten. Bis ein Admin zustimmt, bleibt die Person außerhalb der Gruppe.`,
  reviewRequestButton: "Anfrage ansehen",

  approvedSubject: (groupName) => `Du bist dabei: ${groupName}`,
  approvedHeading: "Du bist dabei",
  approvedLead: (groupHtml) =>
    `Ein Admin hat deine Anfrage bestätigt, du bist jetzt Mitglied von ${groupHtml}.`,
  approvedBenefitsIntro: "Das bekommst du damit:",
  approvedBenefits: [
    "Sieh dir alle Sammlungen, Wunschlisten und Tauschlisten an, die die anderen Mitglieder teilen.",
    "Tausch-Treffer: Karten von deiner Wunschliste, die jemand in der Gruppe übrig hat.",
    "Verfolge die Tausche und Aktivitäten der Gruppe, während sie passieren.",
  ],
  managePageLinkLabel: "Verwaltungsseite",
  approvedVisibilityNote: (linkHtml) =>
    `Von dir ist noch nichts sichtbar. Wähle auf der ${linkHtml}, welche Listen und Sammlungen die Gruppe sehen darf.`,
  openGroupButton: (groupName) => `${groupName} öffnen`,

  aGroupMember: "Ein Gruppenmitglied",
  aMember: "Ein Mitglied",
  aCard: "eine Karte",
  quantityLabel: (quantity, cardName) =>
    quantity > 1 ? `${num("de", quantity)}× ${cardName}` : cardName,
  tradeRequestHeading: "Neue Tauschanfrage",
  tradeRequestsHeading: "Neue Tauschanfragen",
  requestLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} möchte ${cardHtml} von dir tauschen.`
      : `${senderHtml} bietet dir ${cardHtml} an.`,
  requestSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `${sender} möchte ${cardName} tauschen`
      : `${sender} bietet dir ${cardName} an`,
  requestExpiryNote:
    "Öffne den Tausch, um ihn anzunehmen oder abzulehnen. Hinweis: Tauschanfragen laufen 7 Tage nach dem Versand ab.",
  tradeAgreedHeading: "Tausch vereinbart",
  agreedLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} bekommt ${cardHtml} von dir. Die Anfrage wurde für dich angenommen, weil du Anfragen in dieser Gruppe automatisch annimmst.`
      : `${senderHtml} gibt dir ${cardHtml}. Das Angebot wurde für dich angenommen, weil du Angebote in dieser Gruppe automatisch annimmst.`,
  agreedSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `Vereinbart: ${sender} bekommt ${cardName} von dir`
      : `Vereinbart: ${sender} gibt dir ${cardName}`,
  agreedNote:
    "Öffne den Tausch, um ihn abzubrechen, falls das für dich nicht passt. Das automatische Annehmen kannst du in den Einstellungen der Gruppe ausschalten.",
  agreedWantsHeading: "Vereinbart: bekommt von dir",
  agreedOffersHeading: "Vereinbart: gibt dir",
  coalescedAgreedNote: (count) =>
    `Bereits vereinbart: ${num("de", count)}, weil du automatisch annimmst. Du kannst jeden Tausch abbrechen, der für dich nicht passt.`,
  tradesStartedHeading: "Neue Tausche",
  coalescedStartedSubject: (sender, total) =>
    `${sender} hat ${num("de", total)} Tausche mit dir gestartet`,
  coalescedStartedLead: (senderHtml, total) =>
    `${senderHtml} hat ${num("de", total)} Tausche mit dir gestartet.`,
  coalescedOpenNote: (count) =>
    `Warten noch auf deine Antwort: ${num("de", count)}. Offene Anfragen laufen 7 Tage nach dem Versand ab.`,
  reachContact: (name, contact) => `${name} erreichen: ${contact}`,
  viewTradeButton: "Tausch ansehen",
  viewTradesButton: "Tausche ansehen",
  viewTradesInButton: (groupName) => `Tausche in ${groupName} ansehen`,
  inGroupLine: (groupName) => `In ${groupName}`,
  wantsFromYouHeading: "Möchte von dir",
  offersYouHeading: "Bietet dir an",
  coalescedRequestSubject: (sender, wantsCount, offersCount) => {
    const parts: string[] = [];
    if (wantsCount > 0) {
      parts.push(`möchte ${num("de", wantsCount)} deiner Karten`);
    }
    if (offersCount > 0) {
      parts.push(
        wantsCount > 0
          ? `bietet dir ${num("de", offersCount)} an`
          : `bietet dir ${num("de", offersCount)} Karten an`,
      );
    }
    return `${sender} ${joinParts(parts, "und", false)}`;
  },
  coalescedRequestLead: (senderHtml, total) =>
    `${senderHtml} hat dir ${num("de", total)} Tauschanfragen geschickt. Hinweis: Tauschanfragen laufen 7 Tage nach dem Versand ab.`,

  statusHeading: "Tausch-Updates",
  statusOutcomeHeading: (event) =>
    ({ reserved: "Angenommen", declined: "Abgelehnt", cancelled: "Abgebrochen" })[event],
  statusPhrase: (actorHtml, cardHtml, event) => {
    switch (event) {
      case "reserved": {
        return `${actorHtml} hat deine Anfrage für ${cardHtml} angenommen`;
      }
      case "declined": {
        return `${actorHtml} hat deine Anfrage für ${cardHtml} abgelehnt`;
      }
      case "cancelled": {
        return `${actorHtml} hat den Tausch für ${cardHtml} abgebrochen`;
      }
    }
  },
  singleStatusSubject: (actor, event) => {
    switch (event) {
      case "reserved": {
        return `${actor} hat deine Tauschanfrage angenommen`;
      }
      case "declined": {
        return `${actor} hat deine Tauschanfrage abgelehnt`;
      }
      case "cancelled": {
        return `${actor} hat einen Tausch abgebrochen`;
      }
    }
  },
  statusCountSubject: (actor, counts) => {
    const parts = [
      { verb: "angenommen", count: counts.reserved },
      { verb: "abgelehnt", count: counts.declined },
      { verb: "abgebrochen", count: counts.cancelled },
    ]
      .filter(({ count }) => count > 0)
      .map(({ verb, count }) => `${num("de", count)} ${verb}`);
    return `${actor} hat von deinen Tauschen ${joinParts(parts, "und", false)}`;
  },
  statusLead: (actorHtml) => `${actorHtml} hat einige deiner Tausche aktualisiert:`,

  digestHeading: "Neue Tausch-Treffer",
  digestSubject: (total) =>
    total === 1
      ? "1 neuer Treffer in deinen Tauschgruppen"
      : `${num("de", total)} neue Treffer in deinen Tauschgruppen`,
  digestSingleLead: (counterpartyHtml, cardHtml) =>
    `${counterpartyHtml} hat jetzt ${cardHtml} von deiner Wunschliste.`,
  digestLead: "Mitglieder deiner Gruppen haben jetzt Karten von deiner Wunschliste:",
  counterpartyHasHeading: (labelHtml) => `${labelHtml} hat`,

  otpSubject: (type) =>
    ({
      "sign-in": "Dein Anmeldecode",
      "email-verification": "Bestätige deine E-Mail-Adresse",
      "forget-password": "Setze dein Passwort zurück",
      "change-email": "Bestätige die Änderung deiner E-Mail-Adresse",
    })[type] ?? "Dein Bestätigungscode",
  otpHeading: "Dein Bestätigungscode",
  otpExpiryNote:
    "Dieser Code läuft in 5 Minuten ab. Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren.",

  footerContribution: "Du erhältst diese E-Mail, weil du bei OpenRift etwas eingereicht hast.",
  acceptedHeading: "Danke für deine Hilfe",
  acceptedCardSubject: (cardName) => `Dein Beitrag zu ${cardName} wurde angenommen`,
  acceptedCardLead: (cardHtml) =>
    `Dein Beitrag zu ${cardHtml} wurde geprüft und angenommen. Er ist jetzt Teil der Kartendaten auf OpenRift.`,
  acceptedDecklistSubject: (eventName) => `Deine Deckliste für ${eventName} wurde angenommen`,
  acceptedDecklistLead: (playerHtml, eventHtml) =>
    `Die Deckliste, die du für ${playerHtml} bei ${eventHtml} geschickt hast, wurde geprüft und angenommen. Sie ist jetzt im Meta-Archiv.`,
  acceptedEventSubject: (eventName) => `Deine Korrektur zu ${eventName} wurde übernommen`,
  acceptedEventLead: (eventHtml) =>
    `Deine Korrektur zu ${eventHtml} wurde geprüft und übernommen. Die Event-Seite zeigt sie jetzt an.`,
  acceptedThanks:
    "Die Daten von OpenRift pflegt eine einzelne Person, darum schließen Beiträge wie deine die Lücken. Danke!",
  viewCardButton: (cardName) => `${cardName} ansehen`,
  viewDecklistButton: "Deckliste ansehen",
  viewEventButton: "Event ansehen",
  viewSubmissionsButton: "Deine Beiträge ansehen",
  submissionsLinkLabel: "Seite mit deinen Beiträgen",
  submissionsNote: (linkHtml) =>
    `Alles, was du eingereicht hast, und den jeweiligen Stand findest du auf der ${linkHtml}.`,
  rejectedHeading: "Zu deinem Beitrag",
  rejectedCardSubject: (cardName) => `Dein Beitrag zu ${cardName} konnte nicht übernommen werden`,
  rejectedCardLead: (cardHtml) =>
    `Dein Beitrag zu ${cardHtml} wurde geprüft, konnte diesmal aber nicht übernommen werden.`,
  rejectedReasons: {
    duplicate: "Jemand hatte das schon eingeschickt.",
    already_correct: "Der Katalog hatte diese Angaben bereits.",
    unverified:
      "Wir konnten das nicht gegen eine Quelle prüfen, deshalb bleibt die Karte, wie sie war.",
    not_a_card: "Das scheint keine offizielle Riftbound-Karte zu sein.",
    bad_image: "Das Bild war nicht brauchbar, meist wegen Größe, Winkel oder Qualität.",
    other: "Wir konnten das nicht übernehmen. Die Notiz unten sagt, warum.",
  },
  rejectedNoteIntro: "Notiz aus der Prüfung:",
  rejectedResubmit: "Wenn du das oben Beschriebene beheben kannst, schick es gern noch einmal.",
  resubmitButton: "Erneut einreichen",

  storeConfirmSubject: (storeName) => `Wer verwaltet ${storeName} auf OpenRift?`,
  storeConfirmHeading: "Bitte bestätigen",
  storeConfirmLead: (claimantHtml, storeHtml) =>
    `${claimantHtml} möchte die Seite von ${storeHtml} auf OpenRift verwalten, einer Website zum Sammelkartenspiel Riftbound. Die Nachricht dazu:`,
  storeConfirmAsk:
    "Gehört diese Person zu eurem Laden? Bitte antwortet auf der Seite hinter dem Button. Ohne Antwort ändert sich nichts.",
  storeConfirmButton: "Antworten",
  storeConfirmFooter:
    "Ihr erhaltet diese E-Mail, weil jemand die Seite eures Ladens auf OpenRift verwalten möchte.",
  storeApprovedSubject: (storeName) => `Du verwaltest jetzt ${storeName}`,
  storeApprovedHeading: "Dein Laden ist bestätigt",
  storeApprovedLead: (storeHtml) =>
    `Du kannst jetzt die Seite von ${storeHtml} bearbeiten: Logo, Beschreibung, Öffnungszeiten, Links und Spielergruppen.`,
  storeApprovedButton: "Seite bearbeiten",
  storeRejectedSubject: (storeName) => `Deine Anfrage zu ${storeName}`,
  storeRejectedHeading: "Anfrage nicht bestätigt",
  storeRejectedLead: (storeHtml) => `Wir konnten deine Anfrage zu ${storeHtml} nicht bestätigen.`,
  storeRejectedButton: "Deine Anfragen ansehen",
  storeClaimFooter: "Du erhältst diese E-Mail, weil du auf OpenRift einen Laden beansprucht hast.",
  groupOfferSubject: (groupName) => `Eine Gruppe für deinen Laden: ${groupName}`,
  groupOfferHeading: "Deinem Laden wird eine Gruppe angeboten",
  groupOfferLead: (offeredBy, groupHtml, storeHtml) =>
    `${offeredBy ?? "Jemand"} möchte die Gruppe ${groupHtml} an ${storeHtml} übergeben. Wenn du annimmst, führt dein Laden die Gruppe.`,
  groupOfferButton: "Angebot ansehen",
  groupOfferFooter: "Du erhältst diese E-Mail, weil dir auf OpenRift ein Laden gehört.",
  storeRequestSubject: (storeName) => `Anfragen an ${storeName}`,
  storeRequestCancelled: (playerHtml, cardHtml) =>
    `${playerHtml} hat die vereinbarte Anfrage für ${cardHtml} storniert. Die Karte ist wieder frei.`,
  storeRequestHeading: "Anfragen an deinen Laden",
  storeRequestLead: (playerHtml, cardHtml, storeHtml, list) =>
    list === "selling"
      ? `${playerHtml} möchte ${cardHtml} bei ${storeHtml} kaufen.`
      : `${playerHtml} bietet ${storeHtml} ${cardHtml} an.`,
  storeRequestNote:
    "Reserviert wird erst, wenn jemand aus dem Laden annimmt. Die Anfrage läuft nach 7 Tagen ab.",
  storeRequestButton: "Anfrage beantworten",
  storeRequestFooter: "Du erhältst diese E-Mail, weil du auf OpenRift einen Laden verwaltest.",
  storeStockSubject: (storeName, moreStores) =>
    moreStores === 0
      ? `Neu bei ${storeName}: Karten von deinen Wunschlisten`
      : `Neu bei ${storeName} und ${moreStores} weiteren: Karten von deinen Wunschlisten`,
  storeStockHeading: "Neue Karten von deinen Wunschlisten",
  storeStockLead: (storeHtml) => `${storeHtml} bietet diese Karten neu zum Verkauf an:`,
  storeStockNote: "Eine Karte ist für dich reserviert, sobald der Laden deine Anfrage annimmt.",
  storeStockButton: (storeName) => `Karten bei ${storeName} ansehen`,
  storeStockFooter:
    "Du erhältst diese E-Mail, weil du E-Mails zu neuen Karten in diesen Läden aktiviert hast.",
};
