import { describe, expect, it } from 'vitest';
import {
  cloudDisplayName,
  mapCloudContact,
  mapCloudConversation,
  mapCloudFriendRequest,
  mapCloudMessage,
  mapCloudSocialError,
  type CloudProfileRow,
} from './cloud-social';

const viewerId = '11111111-1111-1111-1111-111111111111';
const otherId = '22222222-2222-2222-2222-222222222222';

const alice: CloudProfileRow = {
  id: viewerId,
  uid: 'ALICE123',
  handle: 'alice',
  display_name: null,
  bio: null,
  avatar_url: null,
};
const bob: CloudProfileRow = {
  id: otherId,
  uid: 'BOB12345',
  handle: 'bob',
  display_name: 'Bob 展示名',
  bio: null,
  avatar_url: null,
};

describe('cloud social mappers', () => {
  it('maps contact aliases, falling back to the profile display name', () => {
    const row: Parameters<typeof mapCloudContact>[0] = {
      contact_id: otherId,
      alias: null,
      created_at: '2026-12-16T05:00:00.000Z',
    };
    expect(mapCloudContact(row, bob)).toEqual({
      uid: 'BOB12345',
      handle: 'Bob 展示名',
      addedAt: Date.parse('2026-12-16T05:00:00.000Z'),
    });
    expect(mapCloudContact({ ...row, alias: '  老周  ' }, bob).handle).toBe('老周');
    expect(cloudDisplayName(alice)).toBe('alice');
  });

  it('maps messages from snake_case and an ISO timestamp', () => {
    const row: Parameters<typeof mapCloudMessage>[0] = {
      id: 'msg-1',
      conversation_id: 'conv-1',
      author_id: otherId,
      author_uid: 'BOB12345',
      author_handle: 'Bob 展示名',
      text: '你好',
      created_at: '2026-12-16T05:01:02.003Z',
    };
    expect(mapCloudMessage(row)).toEqual({
      id: 'msg-1',
      conversationId: 'conv-1',
      authorUid: 'BOB12345',
      authorHandle: 'Bob 展示名',
      text: '你好',
      createdAt: Date.parse('2026-12-16T05:01:02.003Z'),
    });
    expect(
      mapCloudMessage({
        ...row,
        text: '',
        recalled_at: '2026-12-16T05:02:00.000Z',
      }),
    ).toMatchObject({ recalledAt: Date.parse('2026-12-16T05:02:00.000Z') });
    expect(
      mapCloudMessage({
        ...row,
        attachment_kind: 'project',
        attachment: {
          kind: 'project',
          title: '夜里的光',
          summary: '一份文本分享',
          data: { projectKind: 'text', payload: { text: '正文' } },
        },
      }).attachment,
    ).toMatchObject({ kind: 'project', title: '夜里的光' });
  });

  it('maps incoming and outgoing friend requests', () => {
    const row: Parameters<typeof mapCloudFriendRequest>[0] = {
      id: 'req-1',
      requester_id: otherId,
      recipient_id: viewerId,
      requester_alias: null,
      status: 'pending',
      created_at: '2026-12-16T05:00:00.000Z',
      updated_at: '2026-12-16T05:00:00.000Z',
      responded_at: null,
    };
    expect(mapCloudFriendRequest(row, bob, viewerId)).toEqual({
      id: 'req-1',
      uid: 'BOB12345',
      handle: 'Bob 展示名',
      direction: 'incoming',
      createdAt: Date.parse('2026-12-16T05:00:00.000Z'),
    });
    expect(
      mapCloudFriendRequest({ ...row, requester_id: viewerId, recipient_id: otherId }, bob, viewerId)
        .direction,
    ).toBe('outgoing');
  });

  it('derives the direct conversation name from the other member and keeps the read watermark', () => {
    const row: Parameters<typeof mapCloudConversation>[0] = {
      id: 'conv-1',
      kind: 'direct',
      name: '',
      code: null,
      announcement: null,
      announcement_by: null,
      announcement_at: null,
      created_at: '2026-12-16T05:00:00.000Z',
      updated_at: '2026-12-16T05:02:00.000Z',
    };
    const members: Parameters<typeof mapCloudConversation>[1] = [
      {
        conversation_id: 'conv-1',
        user_id: viewerId,
        role: 'member',
        last_read_at: '2026-12-16T05:03:00.000Z',
        joined_at: '2026-12-16T05:00:00.000Z',
      },
      {
        conversation_id: 'conv-1',
        user_id: otherId,
        role: 'member',
        last_read_at: '2026-12-16T05:00:00.000Z',
        joined_at: '2026-12-16T05:00:00.000Z',
      },
    ];
    const profiles = new Map<string, CloudProfileRow>([
      [alice.id, alice],
      [bob.id, bob],
    ]);
    const conversation = mapCloudConversation(row, members, profiles, viewerId);
    expect(conversation.name).toBe('Bob 展示名');
    expect(conversation.members).toEqual(['ALICE123', 'BOB12345']);
    expect(conversation.lastReadAt).toBe(Date.parse('2026-12-16T05:03:00.000Z'));
    expect(conversation.selfRole).toBe('member');
    expect(conversation.code).toBeUndefined();
  });

  it('maps a group announcement and its author, and falls back for an unnamed group', () => {
    const row: Parameters<typeof mapCloudConversation>[0] = {
      id: 'grp-1',
      kind: 'group',
      name: '  ',
      code: 'ABCD2345',
      announcement: '周五见',
      announcement_by: otherId,
      announcement_at: '2026-12-16T05:04:00.000Z',
      created_at: '2026-12-16T05:00:00.000Z',
      updated_at: '2026-12-16T05:04:00.000Z',
    };
    const members: Parameters<typeof mapCloudConversation>[1] = [
      {
        conversation_id: 'grp-1',
        user_id: viewerId,
        role: 'owner',
        last_read_at: '2026-12-16T05:00:00.000Z',
        joined_at: '2026-12-16T05:00:00.000Z',
      },
      {
        conversation_id: 'grp-1',
        user_id: otherId,
        role: 'member',
        last_read_at: '2026-12-16T05:00:00.000Z',
        joined_at: '2026-12-16T05:00:00.000Z',
      },
    ];
    const profiles = new Map<string, CloudProfileRow>([
      [alice.id, alice],
      [bob.id, bob],
    ]);
    const conversation = mapCloudConversation(row, members, profiles, viewerId);
    expect(conversation.name).toBe('未命名群组');
    expect(conversation.code).toBe('ABCD2345');
    expect(conversation.announcement).toEqual({
      text: '周五见',
      updatedAt: Date.parse('2026-12-16T05:04:00.000Z'),
      by: 'Bob 展示名',
    });
  });

  it('turns RPC and schema errors into actionable Chinese messages', () => {
    expect(mapCloudSocialError({ message: 'uid_not_found' }).message).toBe('找不到这个 UID');
    expect(mapCloudSocialError({ message: 'cannot_message_self' }).message).toBe(
      '不能和自己建立会话',
    );
    expect(mapCloudSocialError({ code: 'PGRST205', message: 'anything' }).message).toContain(
      '尚未初始化',
    );
    expect(mapCloudSocialError({ message: 'invalid_message' }).message).toContain('2000');
    expect(mapCloudSocialError({ code: 'PGRST202', message: 'missing' }).message).toContain(
      '最新的 Supabase 迁移',
    );
    expect(mapCloudSocialError({ message: 'not_message_author' }).message).toBe(
      '只能撤回自己发送的消息',
    );
    expect(mapCloudSocialError({ message: 'already_friends' }).message).toBe(
      '你们已经是好友了',
    );
    expect(mapCloudSocialError({ message: 'attachment_too_large' }).message).toContain('1.5 MB');
  });
});
