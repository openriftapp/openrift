import type { EmailMessages } from "./shared.js";
import { num } from "./shared.js";

export const ko: EmailMessages = {
  htmlLang: "ko",
  greeting: (nameHtml) => (nameHtml ? `${nameHtml}님, 안녕하세요.` : "안녕하세요."),
  footerTrading: "OpenRift에서의 교환 활동으로 인해 이 메일을 받으셨습니다.",
  footerGroupOwner: "OpenRift에서 그룹을 운영하고 계셔서 이 메일을 받으셨습니다.",
  footerGroupJoin: "OpenRift에서 그룹 가입을 신청하셔서 이 메일을 받으셨습니다.",
  unsubscribeWord: "수신 거부",
  unsubscribeLabel: (channel) =>
    ({
      groupJoinRequests: "그룹 가입 신청",
      groupApprovals: "그룹 환영 메일",
      submissionAccepted: "제출 관련 메일",
      storeRequests: "매장 요청 관련 메일",
      storeStock: "내 그룹 매장의 새 카드 알림 메일",
      tradeRequests: "교환 요청 메일",
      tradeStatus: "교환 상태 메일",
      tradeMatches: "일일 매칭 요약",
    })[channel],

  joinRequestSubject: (groupName) => `${groupName} 가입 신청`,
  joinRequestHeading: "새 가입 신청",
  someone: "어떤 사용자",
  joinRequestLead: (requesterHtml, groupHtml) =>
    `${requesterHtml}님이 ${groupHtml}에 가입을 신청했습니다. 관리자가 승인할 때까지는 그룹에 참여하지 않습니다.`,
  reviewRequestButton: "신청 검토하기",

  approvedSubject: (groupName) => `가입 완료: ${groupName}`,
  approvedHeading: "가입이 완료되었습니다",
  approvedLead: (groupHtml) => `관리자가 신청을 승인하여 이제 ${groupHtml}의 멤버입니다.`,
  approvedBenefitsIntro: "이제 이런 것을 할 수 있습니다:",
  approvedBenefits: [
    "다른 멤버들이 공유한 모든 컬렉션, 위시리스트, 교환 목록을 둘러볼 수 있습니다.",
    "교환 매칭: 위시리스트에 있는 카드를 그룹의 누군가가 여분으로 가지고 있습니다.",
    "그룹의 교환과 활동을 실시간으로 확인할 수 있습니다.",
  ],
  managePageLinkLabel: "관리 페이지",
  approvedVisibilityNote: (linkHtml) =>
    `아직 회원님의 목록은 공개되지 않았습니다. ${linkHtml}에서 그룹에 보여 줄 목록과 컬렉션을 선택하세요.`,
  openGroupButton: (groupName) => `${groupName} 열기`,

  aGroupMember: "그룹 멤버",
  aMember: "멤버",
  aCard: "카드",
  quantityLabel: (quantity, cardName) =>
    quantity > 1 ? `${cardName} ${num("ko", quantity)}장` : cardName,
  tradeRequestHeading: "새 교환 요청",
  tradeRequestsHeading: "새 교환 요청",
  requestLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml}님이 회원님의 ${cardHtml} 카드와 교환하고 싶어 합니다.`
      : `${senderHtml}님이 ${cardHtml} 카드를 제안했습니다.`,
  requestSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `${sender}님이 ${cardName} 카드와 교환을 원합니다`
      : `${sender}님이 ${cardName} 카드를 제안합니다`,
  requestExpiryNote:
    "교환을 열어 수락하거나 거절하세요. 참고로 교환 요청은 보낸 지 7일이 지나면 만료됩니다.",
  tradeAgreedHeading: "교환 합의됨",
  agreedLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml}님이 회원님의 ${cardHtml} 카드를 받습니다. 이 그룹에서 요청을 자동으로 수락하도록 설정되어 있어 요청이 수락되었습니다.`
      : `${senderHtml}님이 ${cardHtml} 카드를 드립니다. 이 그룹에서 제안을 자동으로 수락하도록 설정되어 있어 제안이 수락되었습니다.`,
  agreedSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `합의됨: ${sender}님이 회원님의 ${cardName} 카드를 받습니다`
      : `합의됨: ${sender}님이 ${cardName} 카드를 드립니다`,
  agreedNote: "원하지 않으면 교환을 열어 취소하세요. 자동 수락은 그룹 설정에서 끌 수 있습니다.",
  agreedWantsHeading: "합의됨: 받아 가는 카드",
  agreedOffersHeading: "합의됨: 드리는 카드",
  coalescedAgreedNote: (count) =>
    `이미 합의됨: ${num("ko", count)}건. 자동으로 수락하도록 설정되어 있으며, 원하지 않는 교환은 취소할 수 있습니다.`,
  tradesStartedHeading: "새 교환",
  coalescedStartedSubject: (sender, total) =>
    `${sender}님이 교환 ${num("ko", total)}건을 시작했습니다`,
  coalescedStartedLead: (senderHtml, total) =>
    `${senderHtml}님이 교환 ${num("ko", total)}건을 시작했습니다.`,
  coalescedOpenNote: (count) =>
    `답변 대기 중: ${num("ko", count)}건. 열려 있는 요청은 보낸 지 7일이 지나면 만료됩니다.`,
  reachContact: (name, contact) => `${name}님 연락처: ${contact}`,
  viewTradeButton: "교환 보기",
  viewTradesButton: "교환 목록 보기",
  viewTradesInButton: (groupName) => `${groupName}의 교환 보기`,
  inGroupLine: (groupName) => `${groupName}에서`,
  wantsFromYouHeading: "원하는 카드",
  offersYouHeading: "제안하는 카드",
  coalescedRequestSubject: (sender, wantsCount, offersCount) => {
    if (wantsCount > 0 && offersCount > 0) {
      return `${sender}님이 회원님의 카드 ${num("ko", wantsCount)}장을 원하고 카드 ${num("ko", offersCount)}장을 제안합니다`;
    }
    if (wantsCount > 0) {
      return `${sender}님이 회원님의 카드 ${num("ko", wantsCount)}장을 원합니다`;
    }
    return `${sender}님이 카드 ${num("ko", offersCount)}장을 제안합니다`;
  },
  coalescedRequestLead: (senderHtml, total) =>
    `${senderHtml}님이 교환 요청 ${num("ko", total)}건을 보냈습니다. 참고로 교환 요청은 보낸 지 7일이 지나면 만료됩니다.`,

  statusHeading: "교환 진행 상황",
  statusOutcomeHeading: (event) =>
    ({ reserved: "수락됨", declined: "거절됨", cancelled: "취소됨" })[event],
  statusPhrase: (actorHtml, cardHtml, event) => {
    switch (event) {
      case "reserved": {
        return `${actorHtml}님이 ${cardHtml} 카드 요청을 수락했습니다`;
      }
      case "declined": {
        return `${actorHtml}님이 ${cardHtml} 카드 요청을 거절했습니다`;
      }
      case "cancelled": {
        return `${actorHtml}님이 ${cardHtml} 카드 교환을 취소했습니다`;
      }
    }
  },
  singleStatusSubject: (actor, event) => {
    switch (event) {
      case "reserved": {
        return `${actor}님이 교환 요청을 수락했습니다`;
      }
      case "declined": {
        return `${actor}님이 교환 요청을 거절했습니다`;
      }
      case "cancelled": {
        return `${actor}님이 교환을 취소했습니다`;
      }
    }
  },
  statusCountSubject: (actor, counts) => {
    const parts = [
      { verb: "수락", count: counts.reserved },
      { verb: "거절", count: counts.declined },
      { verb: "취소", count: counts.cancelled },
    ]
      .filter(({ count }) => count > 0)
      .map(({ verb, count }) => `${num("ko", count)}건 ${verb}`);
    return `${actor}님이 회원님의 교환을 ${parts.join(", ")}했습니다`;
  },
  statusLead: (actorHtml) => `${actorHtml}님이 회원님의 교환 일부를 업데이트했습니다:`,

  digestHeading: "새로운 교환 매칭",
  digestSubject: (total) =>
    total === 1 ? "교환 그룹에 새로운 매칭 1건" : `교환 그룹에 새로운 매칭 ${num("ko", total)}건`,
  digestSingleLead: (counterpartyHtml, cardHtml) =>
    `${counterpartyHtml}님이 회원님의 위시리스트에 있는 ${cardHtml} 카드를 보유하게 되었습니다.`,
  digestLead: "그룹 멤버들이 회원님의 위시리스트에 있는 카드를 보유하고 있습니다:",
  counterpartyHasHeading: (labelHtml) => `${labelHtml}님의 보유 카드`,

  otpSubject: (type) =>
    ({
      "sign-in": "로그인 코드",
      "email-verification": "이메일 주소를 인증하세요",
      "forget-password": "비밀번호를 재설정하세요",
      "change-email": "이메일 변경을 확인하세요",
    })[type] ?? "인증 코드",
  otpHeading: "인증 코드",
  otpExpiryNote: "이 코드는 5분 후에 만료됩니다. 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.",

  footerContribution: "OpenRift에 제출하신 내용이 있어 이 메일을 받으셨습니다.",
  acceptedHeading: "도와주셔서 감사합니다",
  acceptedCardSubject: (cardName) => `${cardName}에 대한 제출이 채택되었습니다`,
  acceptedCardLead: (cardHtml) =>
    `${cardHtml}에 대한 제출이 검토를 거쳐 채택되었습니다. 이제 OpenRift 카드 데이터에 반영되어 있습니다.`,
  acceptedDecklistSubject: (eventName) => `${eventName} 덱 목록이 채택되었습니다`,
  acceptedDecklistLead: (playerHtml, eventHtml) =>
    `${eventHtml}의 ${playerHtml} 덱 목록이 검토를 거쳐 채택되었습니다. 이제 메타 아카이브에 수록되어 있습니다.`,
  acceptedEventSubject: (eventName) => `${eventName} 수정 사항이 반영되었습니다`,
  acceptedEventLead: (eventHtml) =>
    `${eventHtml}에 대한 수정 사항이 검토를 거쳐 반영되었습니다. 이제 이벤트 페이지에 표시됩니다.`,
  acceptedThanks:
    "OpenRift의 데이터는 한 사람이 관리하기 때문에, 이런 제출이 빈 곳을 채워 줍니다. 감사합니다!",
  viewCardButton: (cardName) => `${cardName} 보기`,
  viewDecklistButton: "덱 목록 보기",
  viewEventButton: "이벤트 보기",
  viewSubmissionsButton: "내 제출 보기",
  submissionsLinkLabel: "제출 페이지",
  submissionsNote: (linkHtml) => `제출하신 모든 내용과 처리 상태는 ${linkHtml}에서 볼 수 있습니다.`,
  rejectedHeading: "제출하신 내용에 대해",
  rejectedCardSubject: (cardName) => `${cardName}에 대한 제출을 반영하지 못했습니다`,
  rejectedCardLead: (cardHtml) =>
    `${cardHtml}에 대한 제출을 검토했지만 이번에는 반영하지 못했습니다.`,
  rejectedReasons: {
    duplicate: "이미 다른 분이 보내 주신 내용입니다.",
    already_correct: "카탈로그에 이미 이 정보가 있었습니다.",
    unverified: "출처로 확인할 수 없어 카드를 그대로 두었습니다.",
    not_a_card: "공식 Riftbound 카드가 아닌 것으로 보입니다.",
    bad_image: "이미지를 사용할 수 없었습니다. 보통 크기, 각도, 화질 때문입니다.",
    other: "이 내용은 반영하지 못했습니다. 아래 메모에 이유를 적었습니다.",
  },
  rejectedNoteIntro: "검토 메모:",
  rejectedResubmit: "위에 적힌 문제를 고칠 수 있다면 다시 보내 주세요.",
  resubmitButton: "다시 보내기",

  storeConfirmSubject: (storeName) => `OpenRift에서 ${storeName}을(를) 누가 관리하나요?`,
  storeConfirmHeading: "확인 부탁드립니다",
  storeConfirmLead: (claimantHtml, storeHtml) =>
    `${claimantHtml} 님이 트레이딩 카드 게임 Riftbound 웹사이트 OpenRift에서 ${storeHtml} 페이지를 관리하고 싶다고 요청했습니다. 메시지:`,
  storeConfirmAsk:
    "이 사람이 매장 관계자인가요? 버튼을 눌러 열리는 페이지에서 답해 주세요. 답하지 않으면 아무것도 바뀌지 않습니다.",
  storeConfirmButton: "답하기",
  storeConfirmFooter:
    "누군가 OpenRift에서 매장 페이지를 관리하고 싶다고 요청하여 보내드리는 메일입니다.",
  storeApprovedSubject: (storeName) => `이제 ${storeName} 페이지를 관리할 수 있습니다`,
  storeApprovedHeading: "매장이 확인되었습니다",
  storeApprovedLead: (storeHtml) =>
    `이제 ${storeHtml} 페이지의 로고, 소개, 영업시간, 링크, 플레이어 그룹을 편집할 수 있습니다.`,
  storeApprovedButton: "페이지 편집",
  storeRejectedSubject: (storeName) => `${storeName} 관리 요청`,
  storeRejectedHeading: "요청을 확인하지 못했습니다",
  storeRejectedLead: (storeHtml) => `${storeHtml} 관리 요청을 확인하지 못했습니다.`,
  storeRejectedButton: "내 요청 보기",
  storeClaimFooter: "OpenRift에서 매장 관리를 요청하셨기 때문에 보내드리는 메일입니다.",
  groupOfferSubject: (groupName) => `매장에 제안된 그룹: ${groupName}`,
  groupOfferHeading: "매장에 그룹이 제안되었습니다",
  groupOfferLead: (offeredBy, groupHtml, storeHtml) =>
    `${offeredBy ?? "한 플레이어"} 님이 ${groupHtml} 그룹을 ${storeHtml}에 넘기려고 합니다. 수락하면 매장이 그룹을 운영합니다.`,
  groupOfferButton: "제안 보기",
  groupOfferFooter: "OpenRift에서 매장을 소유하고 계시기 때문에 보내드리는 메일입니다.",
  storeRequestSubject: (storeName) => `${storeName} 요청`,
  storeRequestCancelled: (playerHtml, cardHtml) =>
    `${playerHtml} 님이 합의된 ${cardHtml} 요청을 취소했습니다. 카드는 다시 판매할 수 있습니다.`,
  storeRequestHeading: "매장에 온 요청",
  storeRequestLead: (playerHtml, cardHtml, storeHtml, list) =>
    list === "selling"
      ? `${playerHtml} 님이 ${storeHtml}에서 ${cardHtml} 구매를 원합니다.`
      : `${playerHtml} 님이 ${storeHtml}에 ${cardHtml} 판매를 제안합니다.`,
  storeRequestNote:
    "매장에서 수락하기 전에는 아무것도 예약되지 않습니다. 요청은 7일 후 만료됩니다.",
  storeRequestButton: "요청에 답하기",
  storeRequestFooter: "OpenRift에서 매장을 관리하고 계시기 때문에 보내드리는 메일입니다.",
  storeStockSubject: (storeName, moreStores) =>
    moreStores === 0
      ? `${storeName} 신규 입고: 위시리스트 카드`
      : `${storeName} 외 ${moreStores}곳 신규 입고: 위시리스트 카드`,
  storeStockHeading: "위시리스트 카드 신규 입고",
  storeStockLead: (storeHtml) => `${storeHtml}에서 다음 카드를 새로 판매합니다.`,
  storeStockNote: "매장이 요청을 수락하면 카드가 예약됩니다.",
  storeStockButton: (storeName) => `${storeName} 카드 보기`,
  storeStockFooter: "이 매장들의 새 카드 알림 메일을 신청하셨기 때문에 보내드리는 메일입니다.",
};
