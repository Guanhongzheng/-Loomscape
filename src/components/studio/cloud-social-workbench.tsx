'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Hash,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { InPlaceExpand } from '@/components/ui/in-place-expand';
import { Input, Textarea } from '@/components/ui/field';
import { Dialog } from '@/components/ui/dialog';
import { Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { AuthDialog } from '@/components/intro/auth-dialog';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import { profileDisplayName, useAuth } from '@/lib/auth';
import { authFetch } from '@/lib/auth-fetch';
import { channelReady, useEndpoints } from '@/lib/endpoint-store';
import { findModel, useEngines } from '@/lib/engines';
import { streamLocal } from '@/lib/local-runtime';
import { getSupabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';
import { describeError } from '@/lib/errors';
import {
  SOCIAL_AI_PREFIX,
  aiMessageText,
  buildAiPrompt,
  isAiMention,
  isAiMessage,
  socialAiSystem,
} from '@/lib/social-ai';
import {
  countCloudUnread,
  createCloudGroup,
  ensureCloudDirect,
  hideCloudMessage,
  joinCloudGroupByCode,
  listCloudContacts,
  listCloudConversations,
  listCloudFriendRequests,
  listCloudMessages,
  mapCloudMessage,
  markCloudConversationRead,
  recallCloudMessage,
  removeCloudFriend,
  respondCloudFriendRequest,
  sendCloudFriendRequest,
  sendCloudMessage,
  setCloudAnnouncement,
  type CloudConversation,
} from '@/lib/cloud-social';
import { MessageAttachmentCard } from '@/components/studio/message-attachment-card';
import { addSharedWorkToLibrary, type SharedWork } from '@/lib/shared-works';
import type { ProjectKind } from '@/lib/projects';
import type { Contact, FriendRequest, Message, MessageAttachment } from '@/lib/social-types';
import {
  enqueueSocialMessage,
  flushSocialOutbox,
  isOfflineError,
  listSocialOutbox,
} from '@/lib/social-outbox';

const SHARED_PROJECT_KINDS: ProjectKind[] = ['text', 'image', 'video', 'voice', 'story'];

function displayConversationName(
  conversation: CloudConversation,
  contacts: Contact[],
  selfUid: string,
): string {
  if (conversation.kind !== 'direct') return conversation.name;
  const otherUid = conversation.members.find((uid) => uid !== selfUid);
  return contacts.find((contact) => contact.uid === otherUid)?.handle ?? conversation.name;
}

export function CloudSocialWorkbench() {
  const { user, ready, cloudConfigured, hydrate } = useAuth();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [conversations, setConversations] = useState<CloudConversation[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messageTick, setMessageTick] = useState(0);
  const [draft, setDraft] = useState('');
  const [uidInput, setUidInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [friendPanel, setFriendPanel] = useState<'add' | 'requests' | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [requestBusy, setRequestBusy] = useState('');
  const [messageBusy, setMessageBusy] = useState('');
  const [attachmentBusy, setAttachmentBusy] = useState('');
  const [viewingChatAttachment, setViewingChatAttachment] = useState<MessageAttachment | null>(null);
  const [openingFriend, setOpeningFriend] = useState('');
  const [sending, setSending] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeDraft, setNoticeDraft] = useState('');

  const announcementSeen = useUnread((state) => state.announcementSeen);
  const unreadCounts = useUnread((state) => state.counts);
  const activeIdRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  const enginePrefs = useEngines((state) => state.prefs);
  const endpoints = useEndpoints((state) => state.endpoints);
  const endpointHealth = useEndpoints((state) => state.health);
  const textReady = channelReady({ endpoints, health: endpointHealth }, 'text');
  const localModel = findModel(enginePrefs.textModelId);

  const cloudUser = user && !user.guest ? user : null;
  const profileId = cloudUser?.id ?? null;
  const profileUid = cloudUser?.uid ?? '';
  const active = conversations.find((row) => row.id === activeId) ?? null;
  const activeName = active
    ? displayConversationName(active, contacts, profileUid)
    : '对话';
  const canAnnounce =
    active?.kind === 'group' && (active.selfRole === 'owner' || active.selfRole === 'admin');
  const groupConversations = useMemo(
    () => conversations.filter((conversation) => conversation.kind === 'group'),
    [conversations],
  );
  const activeOtherUid =
    active?.kind === 'direct'
      ? (active.members.find((uid) => uid !== profileUid) ?? '')
      : '';
  const sharedChatTurns = (() => {
    const raw = viewingChatAttachment?.data.turns;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((turn) => {
      if (!turn || typeof turn !== 'object') return [];
      const role = (turn as { role?: unknown }).role;
      const text = (turn as { text?: unknown }).text;
      if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || !text.trim()) {
        return [];
      }
      return [{ role, text }];
    });
  })();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const clearSocialState = useCallback(() => {
    setContacts([]);
    setConversations([]);
    setRequests([]);
    setActiveId(null);
    setMessages([]);
    setDraft('');
    setLoadError('');
    setLoading(false);
    setActionBusy(false);
    setRequestBusy('');
    setMessageBusy('');
    setAttachmentBusy('');
    setViewingChatAttachment(null);
    setOpeningFriend('');
    setFriendPanel(null);
    setSending(false);
    setAiBusy(false);
    setGroupOpen(false);
    setJoinOpen(false);
    setNoticeOpen(false);
  }, []);

  const refresh = useCallback(async () => {
    const client = getSupabase();
    if (!client || !profileId || !profileUid) return;

    setLoading(true);
    try {
      const [nextContacts, nextConversations] = await Promise.all([
        listCloudContacts(client, profileId),
        listCloudConversations(client, profileId),
      ]);
      setContacts(nextContacts);
      setConversations(nextConversations);
      try {
        setRequests(await listCloudFriendRequests(client, profileId));
      } catch {
        // Keep contacts and conversations usable until the friend-request
        // migration has been applied in this environment.
        setRequests([]);
      }
      setActiveId((current) =>
        current && nextConversations.some((conversation) => conversation.id === current)
          ? current
          : (nextConversations[0]?.id ?? null),
      );
      const nextUnread = await countCloudUnread(client, nextConversations, profileUid);
      const unread = useUnread.getState();
      for (const conversation of nextConversations) {
        unread.setCount(conversation.id, nextUnread[conversation.id] ?? 0);
      }
      setLoadError('');
    } catch (error) {
      setLoadError(describeError(error));
    } finally {
      setLoading(false);
    }
  }, [profileId, profileUid]);

  useEffect(() => {
    if (!profileId || !profileUid) {
      clearSocialState();
      return;
    }
    void refresh();
  }, [profileId, profileUid, refresh, clearSocialState]);

  useEffect(() => {
    const client = getSupabase();
    if (!client || !activeId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const rows = await listCloudMessages(client, activeId, profileId ?? undefined);
        if (!cancelled) {
          setMessages(rows);
          setLoadError('');
        }
      } catch (error) {
        if (!cancelled) setLoadError(describeError(error));
      }

      if (profileId && cloudUser) {
        const queued = await listSocialOutbox(profileId).catch(() => []);
        if (!cancelled) {
          const pending = queued
            .filter((item) => item.conversationId === activeId)
            .map<Message>((item) => ({
              id: `pending:${item.id}`,
              conversationId: item.conversationId,
              authorUid: profileUid,
              authorHandle: profileDisplayName(cloudUser),
              text: item.text,
              createdAt: item.createdAt,
            }));
          if (pending.length > 0) setMessages((rows) => [...rows, ...pending]);
        }
      }

      try {
        await markCloudConversationRead(client, activeId);
        if (!cancelled) useUnread.getState().setCount(activeId, 0);
      } catch {
        // A failed read receipt must not prevent the messages from showing.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeId, profileId, messageTick, profileUid, cloudUser]);

  useEffect(() => {
    if (!profileId) return;
    const client = getSupabase();
    if (!client) return;
    let cancelled = false;
    const flush = async () => {
      const result = await flushSocialOutbox(client, profileId).catch(() => null);
      if (cancelled || !result || result.sent === 0) return;
      toast('离线消息已发送', 'success');
      setMessageTick((value) => value + 1);
      await refresh();
    };
    void flush();
    window.addEventListener('online', flush);
    return () => {
      cancelled = true;
      window.removeEventListener('online', flush);
    };
  }, [profileId, refresh]);

  useEffect(() => {
    if (!profileId) return;
    const client = getSupabase();
    if (!client) return;

    const channel = client
      .channel(`cloud-social:${profileId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const incoming = mapCloudMessage(
            payload.new as Parameters<typeof mapCloudMessage>[0],
          );
          if (incoming.conversationId === activeIdRef.current) {
            setMessages((rows) =>
              rows.some((row) => row.id === incoming.id) ? rows : [...rows, incoming],
            );
            useUnread.getState().setCount(incoming.conversationId, 0);
            void (async () => {
              try {
                await markCloudConversationRead(client, incoming.conversationId);
              } catch {
                // The list refresh below still corrects the badge.
              }
              await refresh();
            })();
          } else {
            void refresh();
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          const incoming = mapCloudMessage(
            payload.new as Parameters<typeof mapCloudMessage>[0],
          );
          if (incoming.conversationId === activeIdRef.current) {
            setMessages((rows) =>
              rows.map((row) => (row.id === incoming.id ? incoming : row)),
            );
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friend_requests' },
        () => {
          void refresh();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'contacts' },
        () => {
          void refresh();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => {
          void refresh();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_members' },
        () => {
          void refresh();
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [profileId, refresh]);

  useEffect(() => {
    if (!active?.announcement) return;
    const at = active.announcement.updatedAt;
    if ((announcementSeen[active.id] ?? 0) >= at) return;
    useUnread.getState().markAnnouncementSeen(active.id, at);
  }, [active, announcementSeen]);

  const addFriend = async () => {
    if (!cloudUser || !profileId) return;
    const client = getSupabase();
    if (!client) return;
    const uid = uidInput.trim().toUpperCase();
    if (uid.length < 4) {
      toast('UID 至少 4 位', 'error');
      return;
    }
    if (uid === profileUid) {
      toast('这是你自己的 UID', 'error');
      return;
    }

    setActionBusy(true);
    try {
      await sendCloudFriendRequest(client, uid, nameInput);
      setUidInput('');
      setNameInput('');
      setFriendPanel(null);
      await refresh();
      toast('好友申请已发送，等待对方同意', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const openFriend = async (contact: Contact) => {
    if (!profileId) return;
    const client = getSupabase();
    if (!client) return;
    setOpeningFriend(contact.uid);
    try {
      const conversationId = await ensureCloudDirect(client, contact.uid);
      await refresh();
      setActiveId(conversationId);
      setFriendPanel(null);
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setOpeningFriend('');
    }
  };

  const removeFriend = async (uid: string) => {
    if (!profileId) return;
    const client = getSupabase();
    if (!client) return;
    const ok = await confirmDialog({
      title: '删除好友',
      description: '删除后对方也会失去这段好友关系；聊天记录会保留。',
      confirmLabel: '删除',
      danger: true,
    });
    if (!ok) return;
    setOpeningFriend(uid);
    try {
      await removeCloudFriend(client, uid);
      await refresh();
      if (activeOtherUid === uid) setActiveId(null);
      toast('已删除好友，对方也会同步', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setOpeningFriend('');
    }
  };

  const respondRequest = async (request: FriendRequest, accept: boolean) => {
    const client = getSupabase();
    if (!client) return;
    setRequestBusy(request.id);
    try {
      const conversationId = await respondCloudFriendRequest(client, request.id, accept);
      await refresh();
      if (accept) {
        if (conversationId) setActiveId(conversationId);
        setFriendPanel(null);
        toast('已同意好友申请', 'success');
      } else {
        toast('已拒绝好友申请', 'success');
      }
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setRequestBusy('');
    }
  };

  const makeGroup = async () => {
    if (!profileId) return;
    const client = getSupabase();
    if (!client) return;
    if (!groupName.trim()) {
      toast('给群组起个名字', 'error');
      return;
    }

    setActionBusy(true);
    try {
      const groupId = await createCloudGroup(client, groupName.trim(), groupMembers);
      setGroupOpen(false);
      setGroupName('');
      setGroupMembers([]);
      await refresh();
      setActiveId(groupId);
      toast('群组已建立', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const joinGroup = async () => {
    if (!profileId) return;
    const client = getSupabase();
    if (!client) return;
    if (!joinCode.trim()) {
      toast('请输入群号', 'error');
      return;
    }

    setActionBusy(true);
    try {
      const groupId = await joinCloudGroupByCode(client, joinCode);
      setJoinOpen(false);
      setJoinCode('');
      await refresh();
      setActiveId(groupId);
      toast('已加入群组', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const openNotice = () => {
    if (!active || !canAnnounce) return;
    setNoticeDraft(active.announcement?.text ?? '');
    setNoticeOpen(true);
  };

  const saveNotice = async () => {
    if (!active || !profileId) return;
    const client = getSupabase();
    if (!client) return;

    setActionBusy(true);
    try {
      await setCloudAnnouncement(client, active.id, noticeDraft);
      setNoticeOpen(false);
      await refresh();
      toast('公告已更新', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const queueMessage = async (text: string) => {
    if (!active || !profileId || !cloudUser) return;
    const item = await enqueueSocialMessage({
      owner: profileId,
      conversationId: active.id,
      text,
    });
    setMessages((rows) => [
      ...rows,
      {
        id: `pending:${item.id}`,
        conversationId: active.id,
        authorUid: profileUid,
        authorHandle: profileDisplayName(cloudUser),
        text,
        createdAt: item.createdAt,
      },
    ]);
    toast('网络不可用，消息已存入本机发件箱，联网后自动发送', 'info');
  };

  const generateAiReply = async (
    conversation: CloudConversation,
    trigger: string,
    history: Message[],
  ) => {
    if (!cloudUser) return;
    const client = getSupabase();
    if (!client) return;
    setAiBusy(true);
    try {
      const system = socialAiSystem(conversation.name);
      const prompt = buildAiPrompt(history, trigger);
      let reply = '';

      if (enginePrefs.textMode === 'local') {
        if (!localModel) throw new Error('请先在设置里选择本地文本模型');
        reply = await streamLocal({
          model: localModel,
          source: enginePrefs.source,
          backendPreference: enginePrefs.backend,
          precision: enginePrefs.gpuPrecision,
          system,
          turns: [{ role: 'user', content: prompt }],
          maxTokens: 600,
          temperature: 0.6,
          onToken: () => undefined,
        });
      } else {
        if (!textReady) throw new Error('请先在设置里配置文本模型');
        const response = await authFetch('/api/social/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [{ role: 'user', content: prompt }],
            system,
            baseUrl: endpoints.text.baseUrl,
            apiKey: endpoints.text.apiKey,
            model: endpoints.text.model,
            wire: endpoints.text.shape,
            maxTokens: 600,
          }),
        });
        const payload = (await response.json().catch(() => null)) as
          | { text?: string; error?: string }
          | null;
        if (!response.ok) throw new Error(payload?.error || '群聊 AI 生成失败');
        reply = payload?.text ?? '';
      }

      const answer = reply.trim();
      if (!answer) throw new Error('模型没有返回内容');
      const message = await sendCloudMessage(client, conversation.id, aiMessageText(answer));
      setMessages((rows) =>
        rows.some((row) => row.id === message.id) ? rows : [...rows, message],
      );
      useUnread.getState().setCount(conversation.id, 0);
      await refresh();
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const submitMessage = async () => {
    if (!active || !profileId || !profileUid || !cloudUser) return;
    const client = getSupabase();
    if (!client) return;
    const text = draft.trim();
    if (!text) return;

    setDraft('');
    setSending(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await queueMessage(text);
        return;
      }
      const message = await sendCloudMessage(client, active.id, text);
      setMessages((rows) =>
        rows.some((row) => row.id === message.id) ? rows : [...rows, message],
      );
      useUnread.getState().setCount(active.id, 0);
      await refresh();
      if (active.kind === 'group' && isAiMention(text)) {
        void generateAiReply(active, text, messages);
      }
    } catch (error) {
      if (isOfflineError(error)) {
        try {
          await queueMessage(text);
          return;
        } catch (queueError) {
          toast(describeError(queueError), 'error');
        }
      }
      setDraft((current) => current || text);
      toast(describeError(error), 'error');
    } finally {
      setSending(false);
    }
  };

  const importAttachment = async (message: Message) => {
    if (!cloudUser || !message.attachment || message.attachment.kind !== 'project') return;
    const data = message.attachment.data;
    if (
      typeof data.projectKind !== 'string' ||
      !SHARED_PROJECT_KINDS.includes(data.projectKind as ProjectKind) ||
      !data.payload ||
      typeof data.payload !== 'object' ||
      Array.isArray(data.payload)
    ) {
      toast('这条分享无法添加到作品库', 'error');
      return;
    }
    setAttachmentBusy(message.id);
    try {
      const work: SharedWork = {
        id: message.id,
        ownerId: '',
        ownerUid: message.authorUid,
        ownerHandle: message.authorHandle,
        sourceProjectId: message.id,
        kind: data.projectKind as ProjectKind,
        title: message.attachment.title || '分享的作品',
        summary: message.attachment.summary,
        payload: data.payload as Record<string, unknown>,
        createdAt: message.createdAt,
        updatedAt: message.createdAt,
      };
      await addSharedWorkToLibrary(cloudUser.id, work);
      toast('已添加到作品库', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setAttachmentBusy('');
    }
  };

  const recallMessage = async (message: Message) => {
    if (!profileId || message.id.startsWith('pending:') || message.recalledAt) return;
    const client = getSupabase();
    if (!client) return;
    const ok = await confirmDialog({
      title: '撤回消息',
      description: '所有成员会看到“已撤回”，这条消息的原文不会再显示。',
      confirmLabel: '撤回',
      danger: true,
    });
    if (!ok) return;
    setMessageBusy(message.id);
    try {
      await recallCloudMessage(client, message.id);
      setMessages((rows) =>
        rows.map((row) =>
          row.id === message.id
            ? { ...row, text: '', recalledAt: Date.now(), attachment: undefined }
            : row,
        ),
      );
      toast('消息已撤回', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setMessageBusy('');
    }
  };

  const deleteMessage = async (message: Message) => {
    if (!profileId || message.id.startsWith('pending:')) return;
    const client = getSupabase();
    if (!client) return;
    const ok = await confirmDialog({
      title: '删除消息',
      description: '这条消息只会从你的视图中删除，其他成员仍可看到。',
      confirmLabel: '删除',
      danger: true,
    });
    if (!ok) return;
    setMessageBusy(message.id);
    try {
      await hideCloudMessage(client, message.id);
      setMessages((rows) => rows.filter((row) => row.id !== message.id));
      toast('已从当前视图删除', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setMessageBusy('');
    }
  };

  const header = <WorkbenchHeader index="07" title="协作与社交" />;

  const authDialog = (
    <AuthDialog
      open={authOpen}
      onClose={() => setAuthOpen(false)}
      allowGuest={false}
    />
  );

  if (!ready) {
    return (
      <div data-cloud-social className="flex h-full min-h-0 flex-col">
        {header}
        <Panel title="正在确认账号" hint="Supabase Auth">
          <p className="flex items-center gap-2 text-small text-muted">
            <Loader2 size={14} className="animate-spin" />
            正在读取登录状态…
          </p>
        </Panel>
      </div>
    );
  }

  if (!cloudUser) {
    return (
      <div data-cloud-social className="flex h-full min-h-0 flex-col">
        {header}
        <Panel title="云端社交需要登录" hint="织境云端账号">
          {cloudConfigured ? (
            <>
              <p className="text-small leading-relaxed text-muted">
                {user?.guest
                  ? '当前是访客身份。登录云端账号后，联系人、私聊、群聊和公告会跨设备同步。'
                  : '请使用云端账号登录后访问社交。'}
              </p>
              <div className="mt-4">
                <Button variant="primary" size="sm" onClick={() => setAuthOpen(true)}>
                  登录 / 注册云端账号
                </Button>
              </div>
            </>
          ) : (
            <p className="text-small leading-relaxed text-muted">
              云端账号尚未配置，无法使用社交。设置{' '}
              <code className="font-mono text-meta">NEXT_PUBLIC_SUPABASE_URL</code> 与{' '}
              <code className="font-mono text-meta">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>{' '}
              后重启即可连接。
            </p>
          )}
        </Panel>
        {authDialog}
      </div>
    );
  }

  return (
    <div data-cloud-social className="flex h-full min-h-0 flex-col">
      {header}

      {loadError ? (
        <div className="mb-4 flex shrink-0 flex-wrap items-center gap-2 rounded-card border border-[#e9c9c2] bg-[#f7eae6]/80 px-4 py-3 text-small text-[#8c3b32]">
          <span className="min-w-0 flex-1">{loadError}</span>
          <Button variant="ghost" size="sm" onClick={() => void refresh()}>
            <RefreshCw size={13} />
            重试
          </Button>
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto lg:grid-cols-[300px_minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 lg:h-full lg:overflow-y-auto lg:pr-1">
          <Panel
            title="好友与群聊"
            hint={contacts.length + ' 位好友 · ' + groupConversations.length + ' 个群聊'}
            bodyClassName="p-2.5"
          >
            <div className="flex flex-wrap gap-1.5 px-1">
              <Button
                variant="soft"
                size="sm"
                aria-expanded={friendPanel === 'add'}
                aria-controls="social-add-friend"
                onClick={() =>
                  setFriendPanel((open) => (open === 'add' ? null : 'add'))
                }
              >
                <UserPlus size={12} />
                添加好友
              </Button>
              <Button
                variant="soft"
                size="sm"
                aria-expanded={friendPanel === 'requests'}
                aria-controls="social-friend-requests"
                onClick={() =>
                  setFriendPanel((open) => (open === 'requests' ? null : 'requests'))
                }
              >
                <Users size={12} />
                好友申请
                {requests.length > 0 ? (
                  <span className="rounded-full border border-white/55 bg-white/30 px-1.5 py-0.5 text-micro text-muted/80">
                    {requests.length}
                  </span>
                ) : null}
              </Button>
            </div>

            <InPlaceExpand
              open={friendPanel === 'add'}
              id="social-add-friend"
              className="mt-2"
            >
              <div className="space-y-2 rounded-lg border border-white/55 bg-white/30 p-2.5">
                <Input
                  value={uidInput}
                  onChange={(event) => setUidInput(event.target.value.toUpperCase())}
                  placeholder="对方的云端 UID"
                  className="h-10 font-mono text-body tracking-[0.12em]"
                  maxLength={12}
                />
                <div className="flex gap-2">
                  <Input
                    value={nameInput}
                    onChange={(event) => setNameInput(event.target.value)}
                    placeholder="备注名（可选）"
                    className="h-10 text-body"
                  />
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => void addFriend()}
                    className="shrink-0"
                    disabled={actionBusy}
                  >
                    发送申请
                  </Button>
                </div>
              </div>
            </InPlaceExpand>

            <InPlaceExpand
              open={friendPanel === 'requests'}
              id="social-friend-requests"
              className="mt-2"
            >
              <div className="rounded-lg border border-white/55 bg-white/30 p-2.5">
                {requests.length === 0 ? (
                  <p className="px-2 py-2 text-meta leading-relaxed text-muted/75">
                    暂无好友申请。发送申请后，对方同意才会成为好友。
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {requests.map((request) => (
                      <li key={request.id} className="rounded-lg px-2 py-2">
                        <div className="flex items-center gap-2">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[rgb(var(--sunken))] text-micro text-[rgb(var(--accent))] shadow-[var(--shadow-inset-sm)]">
                            {request.handle.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-small text-ink/90">
                              {request.handle}
                            </span>
                            <span className="mt-0.5 block truncate font-mono text-micro text-muted/60">
                              @{request.uid} ·{' '}
                              {request.direction === 'incoming' ? '想加你为好友' : '等待对方同意'}
                            </span>
                          </span>
                        </div>
                        {request.direction === 'incoming' ? (
                          <div className="mt-2 flex justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={requestBusy === request.id}
                              onClick={() => void respondRequest(request, false)}
                            >
                              拒绝
                            </Button>
                            <Button
                              variant="soft"
                              size="sm"
                              disabled={requestBusy === request.id}
                              onClick={() => void respondRequest(request, true)}
                            >
                              同意
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </InPlaceExpand>

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between px-2">
                <h3 className="text-meta font-medium tracking-wide text-muted/70">好友</h3>
                <span className="text-meta text-muted/55">{contacts.length} 位</span>
              </div>
              {contacts.length === 0 ? (
                <p className="px-2 py-2 text-meta leading-relaxed text-muted/75">
                  对方同意好友申请后，这里会出现好友。
                </p>
              ) : (
                <ul className="space-y-1">
                  {contacts.map((contact) => (
                    <li key={contact.uid}>
                      <button
                        type="button"
                        data-cloud-friend={contact.uid}
                        disabled={openingFriend === contact.uid}
                        onClick={() => void openFriend(contact)}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-[rgb(var(--surface))]/60 disabled:opacity-60"
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[rgb(var(--sunken))] text-micro text-[rgb(var(--accent))] shadow-[var(--shadow-inset-sm)]">
                          {contact.handle.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body text-ink/90">{contact.handle}</span>
                          <span className="mt-0.5 block truncate font-mono text-micro text-muted/60">
                            @{contact.uid}
                          </span>
                        </span>
                        <span className="shrink-0 text-meta text-muted/50">
                          {openingFriend === contact.uid ? '打开中…' : '对话'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between gap-2 px-2">
                <h3 className="text-meta font-medium tracking-wide text-muted/70">群聊</h3>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setJoinOpen(true)}>
                    <UserPlus size={12} />
                    加入
                  </Button>
                  <Button variant="soft" size="sm" onClick={() => setGroupOpen(true)}>
                    <Plus size={12} />
                    新建
                  </Button>
                </div>
              </div>
              {groupConversations.length === 0 ? (
                <p className="px-2 py-3 text-meta leading-relaxed text-muted/75">
                  {loading ? '正在加载群聊…' : '还没有群聊。加入或新建一个群组。'}
                </p>
              ) : (
                <ul className="space-y-1">
                  {groupConversations.map((conversation) => {
                    const name = displayConversationName(conversation, contacts, profileUid);
                    return (
                      <li key={conversation.id}>
                        <button
                          type="button"
                          data-cloud-conversation={conversation.id}
                          onClick={() => {
                            setActiveId(conversation.id);
                            setFriendPanel(null);
                          }}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left transition-colors',
                            conversation.id === activeId
                              ? 'bg-[rgb(var(--surface))] shadow-[var(--shadow-neu-sm)]'
                              : 'hover:bg-[rgb(var(--surface))]/60',
                          )}
                        >
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[rgb(var(--sunken))] text-muted shadow-[var(--shadow-inset-sm)]">
                            <Users size={13} strokeWidth={1.7} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-body text-ink/90">{name}</span>
                            <span className="mt-0.5 flex items-center gap-1.5 font-mono text-micro text-muted/65">
                              {'群号 ' + (conversation.code ?? '——') + ' · ' + conversation.members.length + ' 人'}
                              {conversation.announcement &&
                              conversation.announcement.updatedAt >
                                (announcementSeen[conversation.id] ?? 0) ? (
                                <span className="flex items-center gap-1 text-[#b4453a]">
                                  <Megaphone size={9} strokeWidth={2} />
                                  公告
                                </span>
                              ) : null}
                            </span>
                          </span>
                          {(unreadCounts[conversation.id] ?? 0) > 0 ? (
                            <span
                              className="ml-1 grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-[#b4453a] px-1.5 font-mono text-micro leading-none text-white"
                              aria-label={unreadCounts[conversation.id] + ' 条未读'}
                            >
                              {(unreadCounts[conversation.id] ?? 0) > 99
                                ? '99+'
                                : unreadCounts[conversation.id]}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Panel>
        </div>

        <Panel
          className="flex min-h-[560px] flex-col lg:h-full lg:min-h-0"
          bodyClassName="flex min-h-0 flex-1 flex-col p-0"
          title={active ? activeName : '对话'}
          hint={
            active
              ? active.kind === 'group'
                ? `${active.members.length} 位成员 · 群号 ${active.code ?? '——'}`
                : undefined
              : '选择左侧好友或群聊'
          }
          action={
            active ? (
              <div className="flex items-center gap-2">
                {active.kind === 'direct' && activeOtherUid ? (
                  <>
                    <ButtonLink
                      href={`/studio/social/friend/${activeOtherUid}`}
                      variant="soft"
                      size="sm"
                    >
                      <Share2 size={12} />
                      空间
                    </ButtonLink>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={openingFriend === activeOtherUid}
                      onClick={() => void removeFriend(activeOtherUid)}
                      aria-label="删除好友"
                    >
                      <Trash2 size={12} />
                      删除好友
                    </Button>
                  </>
                ) : null}
                <span className="flex items-center gap-1.5 font-mono text-micro uppercase tracking-[0.18em] text-muted/55">
                  <Hash size={10} />
                  {active.kind}
                </span>
              </div>
            ) : null
          }
        >
          {!active ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <Users size={22} strokeWidth={1.4} className="text-muted/40" />
              <h3 className="mt-4 font-serif text-subtitle text-ink/80">还没有打开的对话</h3>
              <p className="mt-2 max-w-[40ch] text-meta leading-relaxed text-muted">
                点击左侧好友开始对话，或新建 / 加入一个群组。
              </p>
            </div>
          ) : (
            <>
              {active.kind === 'group' ? (
                <div className="border-b border-[rgb(var(--line))]/55 px-5 py-3">
                  <div className="flex items-center gap-2">
                    <Megaphone size={11} strokeWidth={1.9} className="text-[rgb(var(--copper))]" />
                    <span className="font-mono text-micro uppercase tracking-[0.18em] text-muted/60">
                      公告
                    </span>
                    {active.announcement &&
                    active.announcement.updatedAt > (announcementSeen[active.id] ?? 0) ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#b4453a]" />
                    ) : null}
                    {canAnnounce ? (
                      <button
                        type="button"
                        onClick={openNotice}
                        className="ml-auto flex items-center gap-1 text-micro text-muted transition-colors hover:text-ink"
                      >
                        <Pencil size={10} />
                        {active.announcement ? '修改' : '写公告'}
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-meta leading-relaxed text-ink/75">
                    {active.announcement
                      ? active.announcement.text
                      : '还没有公告。群主或管理员可以在这里发布公告。'}
                  </p>
                </div>
              ) : null}

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <p className="text-meta text-muted/70">
                      这里还没有消息。第一条发出去，其他设备就能收到。
                    </p>
                  </div>
                ) : (
                  messages.map((message) => {
                    const recalled = Boolean(message.recalledAt);
                    const attachment = !recalled ? message.attachment : undefined;
                    const ai = !recalled && isAiMessage(message.text);
                    const mine = message.authorUid === profileUid && !ai;
                    const ownMessage = message.authorUid === profileUid;
                    const pending = message.id.startsWith('pending:');
                    const body = recalled
                      ? '已撤回'
                      : attachment
                        ? ''
                        : ai
                          ? message.text.slice(SOCIAL_AI_PREFIX.length).trim()
                          : message.text;
                    return (
                      <div
                        key={message.id}
                        className={cn(
                          'group render-lazy flex flex-col',
                          mine ? 'items-end' : 'items-start',
                        )}
                      >
                        <div className="mb-1 flex items-center gap-2 px-1 font-mono text-micro text-muted/55">
                          <span
                            className={cn(
                              ai && 'flex items-center gap-1 text-[rgb(var(--accent))]',
                            )}
                          >
                            {ai ? (
                              <>
                                <Sparkles size={10} />
                                AI 助手
                              </>
                            ) : mine ? (
                              '我'
                            ) : (
                              message.authorHandle
                            )}
                          </span>
                          <span>
                            {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {pending ? (
                            <span className="rounded-full bg-[rgb(var(--copper))]/20 px-1.5 py-0.5 text-micro text-[rgb(var(--copper))]">
                              待发送
                            </span>
                          ) : null}
                          {!pending ? (
                            <span className="ml-auto flex items-center gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                              {ownMessage && !recalled ? (
                                <button
                                  type="button"
                                  disabled={messageBusy === message.id}
                                  onClick={() => void recallMessage(message)}
                                  aria-label="撤回消息"
                                  className="rounded px-1.5 py-0.5 text-micro text-muted/55 transition-colors hover:bg-white/40 hover:text-ink disabled:opacity-40"
                                >
                                  撤回
                                </button>
                              ) : null}
                              <button
                                type="button"
                                disabled={messageBusy === message.id}
                                onClick={() => void deleteMessage(message)}
                                aria-label="删除消息"
                                className="rounded px-1.5 py-0.5 text-micro text-muted/55 transition-colors hover:bg-white/40 hover:text-ink disabled:opacity-40"
                              >
                                删除
                              </button>
                            </span>
                          ) : null}
                        </div>
                        <div
                          className={cn(
                            'max-w-[76%] rounded-card px-4 py-2.5 text-body leading-relaxed',
                            attachment
                              ? 'border border-white/50 bg-[rgb(var(--surface))] p-2.5 text-ink shadow-[var(--shadow-neu-sm)]'
                              : recalled
                                ? 'border border-white/40 bg-white/20 italic text-muted/70'
                                : ai
                                  ? 'border border-[rgb(var(--accent))]/30 bg-[rgb(var(--surface))] text-ink/90 shadow-[var(--shadow-neu-sm)]'
                                  : mine
                                    ? 'bg-[rgb(var(--accent))] text-[rgb(var(--paper))]'
                                    : 'bg-[rgb(var(--surface))] text-ink/85 shadow-[var(--shadow-neu-sm)]',
                          )}
                        >
                          {attachment ? (
                            <MessageAttachmentCard
                              attachment={attachment}
                              busy={attachmentBusy === message.id}
                              onImport={
                                attachment.kind === 'project'
                                  ? () => void importAttachment(message)
                                  : undefined
                              }
                              onView={
                                attachment.kind === 'chat'
                                  ? () => setViewingChatAttachment(attachment)
                                  : undefined
                              }
                            />
                          ) : (
                            body
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <div className="border-t border-[rgb(var(--line))]/55 p-3">
                <div className="flex items-end gap-2">
                  {active.kind === 'group' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDraft((current) => {
                          const trimmed = current.trimEnd();
                          return trimmed.includes('@AI')
                            ? current
                            : `${trimmed}${trimmed ? ' ' : ''}@AI `;
                        });
                        window.setTimeout(() => draftRef.current?.focus(), 0);
                      }}
                      className="flex h-11 shrink-0 items-center gap-1 rounded-control border border-[rgb(var(--copper))]/35 bg-white/35 px-2.5 text-meta text-[rgb(var(--accent))] transition-colors hover:bg-white/60"
                      aria-label="插入 @AI"
                      title="@AI 让群聊模型生成回复"
                    >
                      <Sparkles size={12} />
                      @AI
                    </button>
                  ) : null}
                  <textarea
                    ref={draftRef}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        void submitMessage();
                      }
                    }}
                    rows={1}
                    placeholder={
                      active.kind === 'group'
                        ? '写点什么，@AI 可以问模型，Enter 发送'
                        : '写点什么，Enter 发送'
                    }
                    className="max-h-32 min-h-[44px] flex-1 resize-none rounded-control border border-white/55 bg-white/50 px-3.5 py-3 text-body text-ink backdrop-blur-xl outline-none placeholder:text-muted/60 focus:border-white/80"
                  />
                  <Button
                    variant="primary"
                    size="icon"
                    onClick={() => void submitMessage()}
                    disabled={!draft.trim() || sending}
                    aria-label="发送"
                  >
                    <Send size={14} />
                  </Button>
                </div>
                {aiBusy ? (
                  <p
                    className="mt-2 flex items-center gap-1.5 text-meta text-[rgb(var(--accent))]"
                    aria-live="polite"
                  >
                    <Loader2 size={11} className="animate-spin" />
                    AI 正在生成回复并发送到群聊…
                  </p>
                ) : null}
              </div>
            </>
          )}
        </Panel>
      </div>

      <Dialog
        open={noticeOpen}
        onClose={() => setNoticeOpen(false)}
        title="群公告"
        description="保存后会通过 Realtime 同步给所有群成员。"
      >
        <div className="space-y-4">
          <Textarea
            rows={4}
            value={noticeDraft}
            onChange={(event) => setNoticeDraft(event.target.value)}
            placeholder="例如：本周主题是「夜里的光」，周五晚十点前交稿。"
            maxLength={400}
          />
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() => void saveNotice()}
            disabled={actionBusy}
          >
            发布公告
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        title="加入群组"
        description="输入群组里显示的群号。"
      >
        <div className="space-y-4">
          <Input
            value={joinCode}
            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
            placeholder="群号"
            className="h-11 font-mono text-body tracking-[0.12em]"
            maxLength={12}
          />
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() => void joinGroup()}
            disabled={actionBusy}
          >
            加入群组
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(viewingChatAttachment)}
        onClose={() => setViewingChatAttachment(null)}
        title={viewingChatAttachment?.title ?? '对话片段'}
        description={
          viewingChatAttachment?.summary ||
          (sharedChatTurns.length > 0 ? `${sharedChatTurns.length} 轮对话` : undefined)
        }
        width="max-w-lg"
      >
        {sharedChatTurns.length === 0 ? (
          <p className="text-small text-muted">这段分享里没有可显示的文字。</p>
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            {sharedChatTurns.map((turn, index) => (
              <div
                key={`${index}-${turn.role}`}
                className="rounded-control border border-white/50 bg-white/35 p-3"
              >
                <div className="font-mono text-micro uppercase tracking-[0.14em] text-muted/60">
                  {turn.role === 'user' ? '提问' : '回答'}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-small leading-relaxed text-ink/85">
                  {turn.text}
                </p>
              </div>
            ))}
          </div>
        )}
      </Dialog>

      <Dialog
        open={groupOpen}
        onClose={() => setGroupOpen(false)}
        title="新建群组"
        description="群号由云端生成，成员来自云端通讯录。"
      >
        <div className="space-y-4">
          <Input
            value={groupName}
            onChange={(event) => setGroupName(event.target.value)}
            placeholder="群组名称"
          />

          {contacts.length === 0 ? (
            <p className="text-meta text-muted">通讯录还是空的，先添加一个云端 UID。</p>
          ) : (
            <div className="space-y-1.5">
              {contacts.map((contact) => {
                const checked = groupMembers.includes(contact.uid);
                return (
                  <button
                    key={contact.uid}
                    type="button"
                    onClick={() =>
                      setGroupMembers((rows) =>
                        checked
                          ? rows.filter((uid) => uid !== contact.uid)
                          : [...rows, contact.uid],
                      )
                    }
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors',
                      checked
                        ? 'bg-[rgb(var(--surface))] shadow-[var(--shadow-neu-sm)]'
                        : 'hover:bg-[rgb(var(--surface))]/60',
                    )}
                  >
                    <span
                      className={cn(
                        'grid h-4 w-4 place-items-center rounded border',
                        checked
                          ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent))] text-[rgb(var(--paper))]'
                          : 'border-[rgb(var(--line))]',
                      )}
                    >
                      {checked ? <Check size={10} strokeWidth={3} /> : null}
                    </span>
                    <span className="text-small text-ink/85">{contact.handle}</span>
                    <span className="ml-auto font-mono text-micro text-muted/60">{contact.uid}</span>
                  </button>
                );
              })}
            </div>
          )}

          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() => void makeGroup()}
            disabled={actionBusy}
          >
            建立群组
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
