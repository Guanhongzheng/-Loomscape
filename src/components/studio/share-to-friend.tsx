'use client';

import { useEffect, useState } from 'react';
import { FolderKanban, Loader2, MessagesSquare, Send } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button-link';
import { Dialog } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { describeError } from '@/lib/errors';
import { usePreferences } from '@/lib/preferences-store';
import { cloudConfigured, getSupabase } from '@/lib/supabase';
import {
  ensureCloudDirect,
  listCloudContacts,
  sendCloudSharedContent,
} from '@/lib/cloud-social';
import type { Contact, MessageAttachment } from '@/lib/social-types';

export type SharePayload = {
  kind: MessageAttachment['kind'];
  title: string;
  summary?: string;
  data: Record<string, unknown>;
};

export function ShareToFriendDialog({
  open,
  onClose,
  payload,
}: {
  open: boolean;
  onClose: () => void;
  payload: SharePayload;
}) {
  const { user } = useAuth();
  const localOnly = usePreferences((state) => state.localOnly);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sendingUid, setSendingUid] = useState('');

  const cloudUserId = user && !user.guest ? user.id : '';
  const title = payload.title.trim() || '未命名内容';
  const summary = payload.summary?.trim() ?? '';

  useEffect(() => {
    if (!open || !cloudUserId) {
      setContacts([]);
      setLoading(false);
      setError('');
      return;
    }
    const client = getSupabase();
    if (!client) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    void listCloudContacts(client, cloudUserId)
      .then((rows) => {
        if (!cancelled) setContacts(rows);
      })
      .catch((cause) => {
        if (!cancelled) setError(describeError(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, cloudUserId]);

  const send = async (contact: Contact) => {
    if (!cloudUserId || sendingUid) return;
    const client = getSupabase();
    if (!client) return;
    setSendingUid(contact.uid);
    try {
      const conversationId = await ensureCloudDirect(client, contact.uid);
      await sendCloudSharedContent(client, conversationId, {
        kind: payload.kind,
        title,
        summary,
        data: payload.data,
      });
      toast(`已分享给 ${contact.handle}`, 'success');
      onClose();
    } catch (cause) {
      toast(describeError(cause), 'error');
    } finally {
      setSendingUid('');
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="分享给好友"
      description="选择好友，内容会发送到你们的云端私聊。"
    >
      {!cloudConfigured ? (
        <p className="rounded-lg bg-[rgb(var(--sunken))] px-3 py-2.5 text-small leading-relaxed text-ink/75">
          云端账号尚未配置，当前无法分享给好友。
        </p>
      ) : !cloudUserId ? (
        <div className="space-y-3">
          <p className="rounded-lg bg-[rgb(var(--sunken))] px-3 py-2.5 text-small leading-relaxed text-ink/75">
            共享内容需要登录云端账号。登录后好友列表会自动出现。
          </p>
          <ButtonLink
            href="/studio/social"
            variant="primary"
            size="sm"
            onClick={onClose}
          >
            去社交页登录
          </ButtonLink>
        </div>
      ) : localOnly ? (
        <p className="rounded-lg bg-[rgb(var(--sunken))] px-3 py-2.5 text-small leading-relaxed text-ink/75">
          纯本机模式已开启，关闭后才能把内容分享给好友。
        </p>
      ) : (
        <div className="space-y-4">
          <div className="rounded-control border border-white/55 bg-white/35 p-3">
            <div className="flex items-center gap-1.5 font-mono text-micro uppercase tracking-[0.14em] text-muted/60">
              {payload.kind === 'project' ? (
                <FolderKanban size={12} />
              ) : (
                <MessagesSquare size={12} />
              )}
              {payload.kind === 'project' ? '作品分享' : '对话片段'}
            </div>
            <div className="mt-1.5 truncate text-section font-medium text-ink">{title}</div>
            {summary ? (
              <p className="mt-1 line-clamp-2 text-small leading-relaxed text-muted">
                {summary}
              </p>
            ) : null}
          </div>

          {loading ? (
            <p className="flex items-center gap-2 text-small text-muted">
              <Loader2 size={13} className="animate-spin" />
              正在读取好友…
            </p>
          ) : error ? (
            <p className="rounded-lg bg-[#f3e2df] px-3 py-2 text-small text-[#8c3b32]">
              {error}
            </p>
          ) : contacts.length === 0 ? (
            <p className="text-small leading-relaxed text-muted">
              还没有好友。先在社交页添加好友，再回来分享。
            </p>
          ) : (
            <ul className="space-y-1.5">
              {contacts.map((contact) => (
                <li key={contact.uid}>
                  <button
                    type="button"
                    disabled={Boolean(sendingUid)}
                    onClick={() => void send(contact)}
                    className="flex w-full items-center gap-2.5 rounded-control border border-white/55 bg-white/35 px-3 py-2.5 text-left transition-colors hover:bg-white/55 disabled:opacity-60"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[rgb(var(--sunken))] text-micro text-[rgb(var(--accent))] shadow-[var(--shadow-inset-sm)]">
                      {contact.handle.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body text-ink/90">
                        {contact.handle}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-micro text-muted/60">
                        @{contact.uid}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-meta text-[rgb(var(--accent))]">
                      {sendingUid === contact.uid ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Send size={12} />
                      )}
                      发送
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  );
}
