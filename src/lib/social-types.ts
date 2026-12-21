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

export type Message = {
  id: string;
  conversationId: string;
  authorUid: string;
  authorHandle: string;
  text: string;
  createdAt: number;
};
