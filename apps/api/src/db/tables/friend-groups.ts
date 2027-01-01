import type { ContactMethodType } from "@openrift/shared/types/api/contact-method";
import type {
  FriendGroupCalendarFeedKind,
  FriendGroupInviteDirection,
  FriendGroupRole,
} from "@openrift/shared/types/api/friend-group";
import type { ColumnType, Generated } from "kysely";

import type { CreatedAt, UpdatedAt } from "./columns.js";

export interface FriendGroupsTable {
  id: Generated<string>;
  slug: string;
  previousSlug: string | null;
  name: string;
  description: string | null;
  code: string | null;
  codeRotatedAt: ColumnType<Date, Date | undefined, Date>;
  /** The store that runs the group; null for a group run by a player. */
  storeId: string | null;
  /** Anyone may join without a request. Only read while a store runs the group. */
  isOpen: Generated<boolean>;
  /** First day the store that runs the group sees the demand in its lists, `YYYY-MM-DD`. */
  demandFrom: string | null;
  bannerUrl: string | null;
  /** Vertical crop focus, percent from the top. */
  bannerPosition: Generated<number>;
  bannerUploadedByUserId: string | null;
  bannerUploadedAt: Date | null;
  createdAt: CreatedAt;
  updatedAt: UpdatedAt;
}

export interface FriendGroupMembersTable {
  groupId: string;
  userId: string;
  role: FriendGroupRole;
  joinedAt: ColumnType<Date, Date | undefined, Date>;
  isAutoAcceptingOffers: Generated<boolean>;
  isAutoAcceptingRequests: Generated<boolean>;
  isShowingStoreOnLists: Generated<boolean>;
  /** The role comes from the store's organization; database triggers keep it in step. */
  isStoreStaff: Generated<boolean>;
  /** The role a store's person falls back to when they leave the store; null for everyone else. */
  roleWithoutStore: Generated<Exclude<FriendGroupRole, "owner"> | null>;
}

/** A group its owner wants to hand over to a store. */
export interface FriendGroupStoreOffersTable {
  groupId: string;
  storeId: string;
  offeredByUserId: string;
  createdAt: CreatedAt;
}

export interface UserContactMethodsTable {
  id: Generated<string>;
  userId: string;
  type: ContactMethodType;
  value: string;
  sortOrder: Generated<number>;
  createdAt: CreatedAt;
  updatedAt: UpdatedAt;
}

export interface FriendGroupMemberContactsTable {
  groupId: string;
  userId: string;
  contactMethodId: string;
}

export interface FriendGroupInvitesTable {
  id: Generated<string>;
  groupId: string;
  userId: string;
  direction: FriendGroupInviteDirection;
  createdAt: CreatedAt;
}

export interface FriendGroupShopsTable {
  groupId: string;
  storeId: string;
  createdAt: CreatedAt;
}

export interface FriendGroupCalendarFeedsTable {
  token: string;
  groupId: string;
  userId: string;
  kind: FriendGroupCalendarFeedKind;
  createdAt: CreatedAt;
}

export interface FriendGroupListSharesTable {
  groupId: string;
  listId: string;
  userId: string;
  sharedAt: ColumnType<Date, Date | undefined, Date>;
}

export interface FriendGroupCollectionSharesTable {
  groupId: string;
  collectionId: string;
  userId: string;
  sharedAt: ColumnType<Date, Date | undefined, Date>;
}

export interface FriendGroupDiscordLinksTable {
  id: Generated<string>;
  groupId: string;
  guildId: string | null;
  guildName: string | null;
  code: string | null;
  codeExpiresAt: Date | null;
  createdByUserId: string | null;
  createdAt: CreatedAt;
  linkedAt: Date | null;
  tradeChannelIds: Generated<string[]>;
}
