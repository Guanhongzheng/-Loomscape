export type Contact = {
  uid: string;
  handle: string;
  addedAt: number;
};

export type Announcement = {
  text: string;
  updatedAt: number;
  by: string;
};

export type Conversation = {
  id: string;
  kind: 'direct' | 'group';
  name: string;
  members: string[];
  code?: string;
  /** Groups only: one pinned notice, versioned by `updatedAt`. */
  announcement?: Announcement;
  createdAt: number;
  updatedAt: number;
};

export type MessageAttachment = {
  kind: 'project' | 'chat';
  title: string;
  summary: string;
  data: Record<string, unknown>;
};

export type Message = {
  id: string;
  conversationId: string;
  authorUid: string;
  authorHandle: string;
  text: string;
  createdAt: number;
  /** Recalled messages stay in the timeline but their content is gone. */
  recalledAt?: number;
  /** A private snapshot shared inside the conversation. */
  attachment?: MessageAttachment;
};

export type FriendRequest = {
  id: string;
  /** The other participant's public identity. */
  uid: string;
  handle: string;
  direction: 'incoming' | 'outgoing';
  createdAt: number;
};
