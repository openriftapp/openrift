import type { EmailMessages } from "./shared.js";
import { num } from "./shared.js";

export const zhHans: EmailMessages = {
  htmlLang: "zh-Hans",
  greeting: (nameHtml) => (nameHtml ? `你好，${nameHtml}：` : "你好："),
  footerTrading: "你收到这封邮件，是因为你在 OpenRift 上的交换活动。",
  footerGroupOwner: "你收到这封邮件，是因为你在 OpenRift 上管理着一个小组。",
  footerGroupJoin: "你收到这封邮件，是因为你申请加入 OpenRift 上的一个小组。",
  unsubscribeWord: "退订",
  unsubscribeLabel: (channel) =>
    ({
      groupJoinRequests: "小组加入申请",
      groupApprovals: "小组欢迎邮件",
      submissionAccepted: "关于你的提交的邮件",
      storeRequests: "关于店铺请求的邮件",
      storeStock: "关于你所在群组的店铺新上架卡牌的邮件",
      tradeRequests: "交换请求邮件",
      tradeStatus: "交换状态邮件",
      tradeMatches: "每日匹配摘要",
    })[channel],

  joinRequestSubject: (groupName) => `${groupName} 的加入申请`,
  joinRequestHeading: "新的加入申请",
  someone: "有人",
  joinRequestLead: (requesterHtml, groupHtml) =>
    `${requesterHtml} 申请加入 ${groupHtml}。在管理员批准之前，该用户不会进入小组。`,
  reviewRequestButton: "查看申请",

  approvedSubject: (groupName) => `欢迎加入：${groupName}`,
  approvedHeading: "欢迎加入",
  approvedLead: (groupHtml) => `管理员已批准你的申请，你现在是 ${groupHtml} 的成员了。`,
  approvedBenefitsIntro: "你现在可以：",
  approvedBenefits: [
    "浏览其他成员分享的所有收藏、心愿单和交换清单。",
    "交换匹配：你心愿单上的卡牌，小组里正好有人多出来。",
    "实时关注小组的交换和动态。",
  ],
  managePageLinkLabel: "管理页面",
  approvedVisibilityNote: (linkHtml) =>
    `你的内容目前还不可见。请在${linkHtml}上选择小组可以看到哪些清单和收藏。`,
  openGroupButton: (groupName) => `打开 ${groupName}`,

  aGroupMember: "某位小组成员",
  aMember: "某位成员",
  aCard: "一张卡牌",
  quantityLabel: (quantity, cardName) =>
    quantity > 1 ? `${num("zh-Hans", quantity)}× ${cardName}` : cardName,
  tradeRequestHeading: "新的交换请求",
  tradeRequestsHeading: "新的交换请求",
  requestLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} 想交换你的 ${cardHtml}。`
      : `${senderHtml} 想把 ${cardHtml} 让给你。`,
  requestSubject: (sender, cardName, kind) =>
    kind === "wants" ? `${sender} 想交换 ${cardName}` : `${sender} 向你提供 ${cardName}`,
  requestExpiryNote: "打开这次交换即可接受或拒绝。请注意：交换请求在发出 7 天后过期。",
  tradeAgreedHeading: "交换已达成",
  agreedLead: (senderHtml, cardHtml, kind) =>
    kind === "wants"
      ? `${senderHtml} 将得到你的 ${cardHtml}。你在此小组中自动接受请求，因此该请求已替你接受。`
      : `${senderHtml} 将把 ${cardHtml} 给你。你在此小组中自动接受提供，因此该提供已替你接受。`,
  agreedSubject: (sender, cardName, kind) =>
    kind === "wants"
      ? `已达成：${sender} 将得到你的 ${cardName}`
      : `已达成：${sender} 将把 ${cardName} 给你`,
  agreedNote: "如果不合适，请打开这次交换并取消。你可以在小组设置中关闭自动接受。",
  agreedWantsHeading: "已达成：从你这里得到",
  agreedOffersHeading: "已达成：给你",
  coalescedAgreedNote: (count) =>
    `已达成：${num("zh-Hans", count)} 项，因为你设置了自动接受。不合适的交换可以取消。`,
  tradesStartedHeading: "新的交换",
  coalescedStartedSubject: (sender, total) =>
    `${sender} 向你发起了 ${num("zh-Hans", total)} 项交换`,
  coalescedStartedLead: (senderHtml, total) =>
    `${senderHtml} 向你发起了 ${num("zh-Hans", total)} 项交换。`,
  coalescedOpenNote: (count) =>
    `等待你答复：${num("zh-Hans", count)} 项。未答复的请求在发出 7 天后过期。`,
  reachContact: (name, contact) => `联系 ${name}：${contact}`,
  viewTradeButton: "查看交换",
  viewTradesButton: "查看交换",
  viewTradesInButton: (groupName) => `查看 ${groupName} 中的交换`,
  inGroupLine: (groupName) => `在 ${groupName}`,
  wantsFromYouHeading: "想要你的",
  offersYouHeading: "向你提供",
  coalescedRequestSubject: (sender, wantsCount, offersCount) => {
    const parts: string[] = [];
    if (wantsCount > 0) {
      parts.push(`想要你的 ${num("zh-Hans", wantsCount)} 张卡牌`);
    }
    if (offersCount > 0) {
      parts.push(
        wantsCount > 0
          ? `向你提供 ${num("zh-Hans", offersCount)} 张`
          : `向你提供 ${num("zh-Hans", offersCount)} 张卡牌`,
      );
    }
    return `${sender} ${parts.join("，")}`;
  },
  coalescedRequestLead: (senderHtml, total) =>
    `${senderHtml} 给你发来了 ${num("zh-Hans", total)} 条交换请求。请注意：交换请求在发出 7 天后过期。`,

  statusHeading: "交换动态",
  statusOutcomeHeading: (event) =>
    ({ reserved: "已接受", declined: "已拒绝", cancelled: "已取消" })[event],
  statusPhrase: (actorHtml, cardHtml, event) => {
    switch (event) {
      case "reserved": {
        return `${actorHtml} 接受了你对 ${cardHtml} 的请求`;
      }
      case "declined": {
        return `${actorHtml} 拒绝了你对 ${cardHtml} 的请求`;
      }
      case "cancelled": {
        return `${actorHtml} 取消了 ${cardHtml} 的交换`;
      }
    }
  },
  singleStatusSubject: (actor, event) => {
    switch (event) {
      case "reserved": {
        return `${actor} 接受了你的交换请求`;
      }
      case "declined": {
        return `${actor} 拒绝了你的交换请求`;
      }
      case "cancelled": {
        return `${actor} 取消了一次交换`;
      }
    }
  },
  statusCountSubject: (actor, counts) => {
    const parts = [
      { verb: "接受", count: counts.reserved },
      { verb: "拒绝", count: counts.declined },
      { verb: "取消", count: counts.cancelled },
    ]
      .filter(({ count }) => count > 0)
      .map(({ verb, count }) => `${verb}了 ${num("zh-Hans", count)} 次`);
    return `${actor} 在你的交换中${parts.join("、")}`;
  },
  statusLead: (actorHtml) => `${actorHtml} 更新了你的部分交换：`,

  digestHeading: "新的交换匹配",
  digestSubject: (total) =>
    total === 1
      ? "你的交换小组里有 1 个新匹配"
      : `你的交换小组里有 ${num("zh-Hans", total)} 个新匹配`,
  digestSingleLead: (counterpartyHtml, cardHtml) =>
    `${counterpartyHtml} 现在有你心愿单上的 ${cardHtml}。`,
  digestLead: "你所在小组的成员现在有你心愿单上的卡牌：",
  counterpartyHasHeading: (labelHtml) => `${labelHtml} 拥有`,

  otpSubject: (type) =>
    ({
      "sign-in": "你的登录验证码",
      "email-verification": "验证你的邮箱",
      "forget-password": "重置你的密码",
      "change-email": "确认更改邮箱地址",
    })[type] ?? "你的验证码",
  otpHeading: "你的验证码",
  otpExpiryNote: "此验证码将在 5 分钟后过期。如果这不是你本人的操作，可以忽略这封邮件。",

  footerContribution: "你收到这封邮件，是因为你向 OpenRift 提交了内容。",
  acceptedHeading: "感谢你的帮助",
  acceptedCardSubject: (cardName) => `你对 ${cardName} 的提交已被采纳`,
  acceptedCardLead: (cardHtml) =>
    `你对 ${cardHtml} 的提交已经审核并采纳，现在已成为 OpenRift 卡牌数据的一部分。`,
  acceptedDecklistSubject: (eventName) => `你为 ${eventName} 提交的卡组表已被采纳`,
  acceptedDecklistLead: (playerHtml, eventHtml) =>
    `你为 ${eventHtml} 中 ${playerHtml} 提交的卡组表已经审核并采纳，现已收录进 Meta 档案。`,
  acceptedEventSubject: (eventName) => `你对 ${eventName} 的更正已应用`,
  acceptedEventLead: (eventHtml) =>
    `你对 ${eventHtml} 的更正已经审核并应用，赛事页面现在已显示更新。`,
  acceptedThanks: "OpenRift 的数据由一个人维护，像你这样的提交帮忙补上了空缺。谢谢！",
  viewCardButton: (cardName) => `查看 ${cardName}`,
  viewDecklistButton: "查看卡组表",
  viewEventButton: "查看赛事",
  viewSubmissionsButton: "查看你的提交",
  submissionsLinkLabel: "提交页面",
  submissionsNote: (linkHtml) => `你提交的所有内容及其状态都在你的${linkHtml}上。`,
  rejectedHeading: "关于你的提交",
  rejectedCardSubject: (cardName) => `你对 ${cardName} 的提交未能采纳`,
  rejectedCardLead: (cardHtml) => `你对 ${cardHtml} 的提交已经审核，但这次未能采纳。`,
  rejectedReasons: {
    duplicate: "已经有人提交过这一条了。",
    already_correct: "卡牌目录里已经有这些信息了。",
    unverified: "我们无法从来源核实这一条，因此卡牌保持原样。",
    not_a_card: "这似乎不是官方的 Riftbound 卡牌。",
    bad_image: "这张图片无法使用，通常是尺寸、角度或画质的问题。",
    other: "我们无法采用这一条，下方备注说明了原因。",
  },
  rejectedNoteIntro: "审核备注：",
  rejectedResubmit: "如果你能解决上面说明的问题，欢迎再次提交。",
  resubmitButton: "再次提交",

  storeConfirmSubject: (storeName) => `谁在 OpenRift 上管理 ${storeName}？`,
  storeConfirmHeading: "请确认",
  storeConfirmLead: (claimantHtml, storeHtml) =>
    `${claimantHtml} 申请在 OpenRift（集换式卡牌游戏 Riftbound 的网站）上管理 ${storeHtml} 的页面。留言如下：`,
  storeConfirmAsk:
    "此人是否为贵店工作？请点击按钮，在打开的页面上回答。如不回答，则不会有任何变化。",
  storeConfirmButton: "回答",
  storeConfirmFooter: "你收到此邮件是因为有人申请在 OpenRift 上管理贵店的页面。",
  storeApprovedSubject: (storeName) => `你现在可以管理 ${storeName}`,
  storeApprovedHeading: "你的店铺已确认",
  storeApprovedLead: (storeHtml) =>
    `你现在可以编辑 ${storeHtml} 的页面：标志、简介、营业时间、链接和玩家小组。`,
  storeApprovedButton: "编辑页面",
  storeRejectedSubject: (storeName) => `你对 ${storeName} 的申请`,
  storeRejectedHeading: "申请未获确认",
  storeRejectedLead: (storeHtml) => `我们无法确认你对 ${storeHtml} 的申请。`,
  storeRejectedButton: "查看你的申请",
  storeClaimFooter: "你收到此邮件是因为你在 OpenRift 上认领了店铺。",
  groupOfferSubject: (groupName) => `有小组想交给你的店铺：${groupName}`,
  groupOfferHeading: "有人想把小组交给你的店铺",
  groupOfferLead: (offeredBy, groupHtml, storeHtml) =>
    `${offeredBy ?? "一位玩家"} 想把小组 ${groupHtml} 交给 ${storeHtml}。接受后，由你的店铺管理该小组。`,
  groupOfferButton: "查看提议",
  groupOfferFooter: "你收到此邮件是因为你在 OpenRift 上拥有店铺。",
  storeRequestSubject: (storeName) => `${storeName} 收到的请求`,
  storeRequestCancelled: (playerHtml, cardHtml) =>
    `${playerHtml} 取消了已约定的 ${cardHtml} 请求。卡牌已恢复可用。`,
  storeRequestHeading: "发给你店铺的请求",
  storeRequestLead: (playerHtml, cardHtml, storeHtml, list) =>
    list === "selling"
      ? `${playerHtml} 想在 ${storeHtml} 购买 ${cardHtml}。`
      : `${playerHtml} 想把 ${cardHtml} 卖给 ${storeHtml}。`,
  storeRequestNote: "店铺接受之前不会预留任何卡牌。请求将在 7 天后过期。",
  storeRequestButton: "回复请求",
  storeRequestFooter: "你收到此邮件是因为你在 OpenRift 上管理店铺。",
  storeStockSubject: (storeName, moreStores) =>
    moreStores === 0
      ? `${storeName} 新上架：你心愿单中的卡牌`
      : `${storeName} 等 ${moreStores + 1} 家店铺新上架：你心愿单中的卡牌`,
  storeStockHeading: "心愿单中的卡牌新上架",
  storeStockLead: (storeHtml) => `${storeHtml} 新上架了这些卡牌：`,
  storeStockNote: "店铺接受你的请求后，卡牌会为你保留。",
  storeStockButton: (storeName) => `查看 ${storeName} 的卡牌`,
  storeStockFooter: "你收到此邮件是因为你开启了这些店铺的新卡牌邮件。",
};
