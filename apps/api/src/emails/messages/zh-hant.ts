import type { EmailMessages } from "./shared.js";
import { num } from "./shared.js";

export const zhHant: EmailMessages = {
  htmlLang: "zh-Hant",
  greeting: (nameHtml) => (nameHtml ? `${nameHtml} 您好：` : "您好："),
  footerTrading: "您會收到這封郵件，是因為您在 OpenRift 上的交換活動。",
  footerGroupOwner: "您會收到這封郵件，是因為您在 OpenRift 上管理著一個社團。",
  footerGroupJoin: "您會收到這封郵件，是因為您申請加入 OpenRift 上的某個社團。",
  unsubscribeWord: "取消訂閱",
  unsubscribeLabel: (channel) =>
    ({
      groupJoinRequests: "社團加入申請",
      groupApprovals: "社團歡迎郵件",
      submissionAccepted: "關於您的提交的郵件",
      storeRequests: "關於店家請求的郵件",
      storeStock: "關於您所在群組的店家新上架卡牌的郵件",
      tradeRequests: "交換請求郵件",
      tradeStatus: "交換狀態郵件",
      tradeMatches: "每日配對摘要",
    })[channel],

  joinRequestSubject: (groupName) => `${groupName} 的加入申請`,
  joinRequestHeading: "新的加入申請",
  someone: "有人",
  joinRequestLead: (requesterHtml, groupHtml) =>
    `${requesterHtml} 申請加入 ${groupHtml}。在管理員核准之前，該使用者不會進入社團。`,
  reviewRequestButton: "查看申請",

  approvedSubject: (groupName) => `歡迎加入：${groupName}`,
  approvedHeading: "歡迎加入",
  approvedLead: (groupHtml) => `管理員已核准您的申請，您現在是 ${groupHtml} 的成員了。`,
  approvedBenefitsIntro: "您現在可以：",
  approvedBenefits: [
    "瀏覽其他成員分享的所有收藏、願望清單與交換清單。",
    "交換配對：您願望清單上的卡牌，社團裡正好有人多出來。",
    "即時關注社團的交換與動態。",
  ],
  managePageLinkLabel: "管理頁面",
  approvedVisibilityNote: (linkHtml) =>
    `您的內容目前還不會顯示。請在${linkHtml}上選擇社團可以看到哪些清單與收藏。`,
  openGroupButton: (groupName) => `開啟 ${groupName}`,

  aGroupMember: "某位社團成員",
  aMember: "某位成員",
  aCard: "一張卡牌",
  quantityLabel: (quantity, cardName) =>
    quantity > 1 ? `${num("zh-Hant", quantity)}× ${cardName}` : cardName,
  tradeRequestHeading: "新的交換請求",
  tradeRequestsHeading: "新的交換請求",
  requestLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} 想交換您的 ${cardHtml}。`
      : `${senderHtml} 想把 ${cardHtml} 讓給您。`,
  requestSubject: (sender, cardName, kind) =>
    kind === "wants" ? `${sender} 想交換 ${cardName}` : `${sender} 向您提供 ${cardName}`,
  requestExpiryNote: "開啟這次交換即可接受或拒絕。請注意：交換請求在送出 7 天後過期。",
  tradeAgreedHeading: "交換已達成",
  agreedLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} 將得到您的 ${cardHtml}。您在此社團中自動接受請求，因此該請求已替您接受。`
      : `${senderHtml} 將把 ${cardHtml} 給您。您在此社團中自動接受提供，因此該提供已替您接受。`,
  agreedSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `已達成：${sender} 將得到您的 ${cardName}`
      : `已達成：${sender} 將把 ${cardName} 給您`,
  agreedNote: "如果不合適，請開啟這次交換並取消。您可以在社團設定中關閉自動接受。",
  agreedWantsHeading: "已達成：從您這裡得到",
  agreedOffersHeading: "已達成：給您",
  coalescedAgreedNote: (count) =>
    `已達成：${num("zh-Hant", count)} 項，因為您設定了自動接受。不合適的交換可以取消。`,
  tradesStartedHeading: "新的交換",
  coalescedStartedSubject: (sender, total) =>
    `${sender} 向您發起了 ${num("zh-Hant", total)} 項交換`,
  coalescedStartedLead: (senderHtml, total) =>
    `${senderHtml} 向您發起了 ${num("zh-Hant", total)} 項交換。`,
  coalescedOpenNote: (count) =>
    `等待您答覆：${num("zh-Hant", count)} 項。未答覆的請求在送出 7 天後過期。`,
  reachContact: (name, contact) => `聯絡 ${name}：${contact}`,
  viewTradeButton: "查看交換",
  viewTradesButton: "查看交換",
  viewTradesInButton: (groupName) => `查看 ${groupName} 中的交換`,
  inGroupLine: (groupName) => `在 ${groupName}`,
  wantsFromYouHeading: "想要您的",
  offersYouHeading: "向您提供",
  coalescedRequestSubject: (sender, wantsCount, offersCount) => {
    const parts: string[] = [];
    if (wantsCount > 0) {
      parts.push(`想要您的 ${num("zh-Hant", wantsCount)} 張卡牌`);
    }
    if (offersCount > 0) {
      parts.push(
        wantsCount > 0
          ? `向您提供 ${num("zh-Hant", offersCount)} 張`
          : `向您提供 ${num("zh-Hant", offersCount)} 張卡牌`,
      );
    }
    return `${sender} ${parts.join("，")}`;
  },
  coalescedRequestLead: (senderHtml, total) =>
    `${senderHtml} 向您送出了 ${num("zh-Hant", total)} 則交換請求。請注意：交換請求在送出 7 天後過期。`,

  statusHeading: "交換動態",
  statusOutcomeHeading: (event) =>
    ({ reserved: "已接受", declined: "已拒絕", cancelled: "已取消" })[event],
  statusPhrase: (actorHtml, cardHtml, event) => {
    switch (event) {
      case "reserved": {
        return `${actorHtml} 接受了您對 ${cardHtml} 的請求`;
      }
      case "declined": {
        return `${actorHtml} 拒絕了您對 ${cardHtml} 的請求`;
      }
      case "cancelled": {
        return `${actorHtml} 取消了 ${cardHtml} 的交換`;
      }
    }
  },
  singleStatusSubject: (actor, event) => {
    switch (event) {
      case "reserved": {
        return `${actor} 接受了您的交換請求`;
      }
      case "declined": {
        return `${actor} 拒絕了您的交換請求`;
      }
      case "cancelled": {
        return `${actor} 取消了一次交換`;
      }
    }
  },
  statusCountSubject: (actor, counts) => {
    const parts = [
      { verb: "接受", count: counts.reserved },
      { verb: "拒絕", count: counts.declined },
      { verb: "取消", count: counts.cancelled },
    ]
      .filter(({ count }) => count > 0)
      .map(({ verb, count }) => `${verb}了 ${num("zh-Hant", count)} 次`);
    return `${actor} 在您的交換中${parts.join("、")}`;
  },
  statusLead: (actorHtml) => `${actorHtml} 更新了您的部分交換：`,

  digestHeading: "新的交換配對",
  digestSubject: (total) =>
    total === 1
      ? "您的交換社團裡有 1 個新配對"
      : `您的交換社團裡有 ${num("zh-Hant", total)} 個新配對`,
  digestSingleLead: (counterpartyHtml, cardHtml) =>
    `${counterpartyHtml} 現在有您願望清單上的 ${cardHtml}。`,
  digestLead: "您所在社團的成員現在有您願望清單上的卡牌：",
  counterpartyHasHeading: (labelHtml) => `${labelHtml} 擁有`,

  otpSubject: (type) =>
    ({
      "sign-in": "您的登入驗證碼",
      "email-verification": "驗證您的電子郵件地址",
      "forget-password": "重設您的密碼",
      "change-email": "確認變更電子郵件地址",
    })[type] ?? "您的驗證碼",
  otpHeading: "您的驗證碼",
  otpExpiryNote: "此驗證碼將在 5 分鐘後過期。如果這不是您本人的操作，可以忽略這封郵件。",

  footerContribution: "您會收到這封郵件，是因為您向 OpenRift 提交了內容。",
  acceptedHeading: "感謝您的幫忙",
  acceptedCardSubject: (cardName) => `您對 ${cardName} 的提交已被採用`,
  acceptedCardLead: (cardHtml) =>
    `您對 ${cardHtml} 的提交已經審核並採用，現在已成為 OpenRift 卡牌資料的一部分。`,
  acceptedDecklistSubject: (eventName) => `您為 ${eventName} 提交的牌組清單已被採用`,
  acceptedDecklistLead: (playerHtml, eventHtml) =>
    `您為 ${eventHtml} 中 ${playerHtml} 提交的牌組清單已經審核並採用，現已收錄進 Meta 檔案。`,
  acceptedEventSubject: (eventName) => `您對 ${eventName} 的更正已套用`,
  acceptedEventLead: (eventHtml) =>
    `您對 ${eventHtml} 的更正已經審核並套用，賽事頁面現在已顯示更新。`,
  acceptedThanks: "OpenRift 的資料由一個人維護，像您這樣的提交幫忙補上了缺漏。謝謝！",
  viewCardButton: (cardName) => `查看 ${cardName}`,
  viewDecklistButton: "查看牌組清單",
  viewEventButton: "查看賽事",
  viewSubmissionsButton: "查看您的投稿",
  submissionsLinkLabel: "投稿頁面",
  submissionsNote: (linkHtml) => `您送出的所有內容及其狀態都在您的${linkHtml}上。`,
  rejectedHeading: "關於您的提交",
  rejectedCardSubject: (cardName) => `您對 ${cardName} 的提交未能採用`,
  rejectedCardLead: (cardHtml) => `您對 ${cardHtml} 的提交已經審核，但這次未能採用。`,
  rejectedReasons: {
    duplicate: "已經有人送出過這一筆了。",
    already_correct: "目錄中已經有這些資料。",
    unverified: "我們無法對照來源確認這一筆，因此卡牌維持原樣。",
    not_a_card: "這似乎不是官方的 Riftbound 卡牌。",
    bad_image: "這張圖片無法使用，通常是尺寸、角度或畫質的問題。",
    other: "我們無法套用這一筆，原因請見下方備註。",
  },
  rejectedNoteIntro: "審核備註：",
  rejectedResubmit: "如果您能解決上面說明的問題，歡迎再次送出。",
  resubmitButton: "再次送出",

  storeConfirmSubject: (storeName) => `誰在 OpenRift 上管理 ${storeName}？`,
  storeConfirmHeading: "請確認",
  storeConfirmLead: (claimantHtml, storeHtml) =>
    `${claimantHtml} 申請在 OpenRift（集換式卡牌遊戲 Riftbound 的網站）上管理 ${storeHtml} 的頁面。留言如下：`,
  storeConfirmAsk:
    "此人是否為貴店工作？請點選按鈕，在開啟的頁面上回答。如不回答，則不會有任何變更。",
  storeConfirmButton: "回答",
  storeConfirmFooter: "您收到這封信是因為有人申請在 OpenRift 上管理貴店的頁面。",
  storeApprovedSubject: (storeName) => `您現在可以管理 ${storeName}`,
  storeApprovedHeading: "您的店家已確認",
  storeApprovedLead: (storeHtml) =>
    `您現在可以編輯 ${storeHtml} 的頁面：標誌、簡介、營業時間、連結和玩家社團。`,
  storeApprovedButton: "編輯頁面",
  storeRejectedSubject: (storeName) => `您對 ${storeName} 的申請`,
  storeRejectedHeading: "申請未獲確認",
  storeRejectedLead: (storeHtml) => `我們無法確認您對 ${storeHtml} 的申請。`,
  storeRejectedButton: "查看您的申請",
  storeClaimFooter: "您收到這封信是因為您在 OpenRift 上認領了店家。",
  groupOfferSubject: (groupName) => `有社團想交給您的店家：${groupName}`,
  groupOfferHeading: "有人想把社團交給您的店家",
  groupOfferLead: (offeredBy, groupHtml, storeHtml) =>
    `${offeredBy ?? "一位玩家"} 想把社團 ${groupHtml} 交給 ${storeHtml}。接受後，由您的店家管理該社團。`,
  groupOfferButton: "查看提議",
  groupOfferFooter: "您收到這封信是因為您在 OpenRift 上擁有店家。",
  storeRequestSubject: (storeName) => `${storeName} 收到的請求`,
  storeRequestCancelled: (playerHtml, cardHtml) =>
    `${playerHtml} 取消了已約定的 ${cardHtml} 請求。卡牌已恢復可用。`,
  storeRequestHeading: "發給您店家的請求",
  storeRequestLead: (playerHtml, cardHtml, storeHtml, list) =>
    list === "selling"
      ? `${playerHtml} 想在 ${storeHtml} 購買 ${cardHtml}。`
      : `${playerHtml} 想把 ${cardHtml} 賣給 ${storeHtml}。`,
  storeRequestNote: "店家接受之前不會預留任何卡牌。請求將在 7 天後過期。",
  storeRequestButton: "回覆請求",
  storeRequestFooter: "您收到這封信是因為您在 OpenRift 上管理店家。",
  storeStockSubject: (storeName, moreStores) =>
    moreStores === 0
      ? `${storeName} 新上架：您願望清單中的卡牌`
      : `${storeName} 等 ${moreStores + 1} 間店家新上架：您願望清單中的卡牌`,
  storeStockHeading: "願望清單中的卡牌新上架",
  storeStockLead: (storeHtml) => `${storeHtml} 新上架了這些卡牌：`,
  storeStockNote: "店家接受您的請求後，卡牌會為您保留。",
  storeStockButton: (storeName) => `查看 ${storeName} 的卡牌`,
  storeStockFooter: "您收到這封信是因為您開啟了這些店家的新卡牌郵件。",
};
