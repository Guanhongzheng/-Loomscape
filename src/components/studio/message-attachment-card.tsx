'use client';

import { FolderKanban, Loader2, MessagesSquare, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { MessageAttachment } from '@/lib/social-types';
import { KIND_LABEL } from '@/lib/workbenches';

export function MessageAttachmentCard({
  attachment,
  busy = false,
  onImport,
  onView,
}: {
  attachment: MessageAttachment;
  busy?: boolean;
  onImport?: () => void;
  onView?: () => void;
}) {
  const projectKind =
    attachment.kind === 'project' && typeof attachment.data.projectKind === 'string'
      ? attachment.data.projectKind
      : '';
  const turns =
    attachment.kind === 'chat' && Array.isArray(attachment.data.turns)
      ? attachment.data.turns.length
      : 0;

  return (
    <div className="w-[min(68vw,360px)] max-w-full text-left">
      <div className="flex items-center gap-1.5 font-mono text-micro uppercase tracking-[0.14em] text-muted/60">
        {attachment.kind === 'project' ? (
          <FolderKanban size={11} />
        ) : (
          <MessagesSquare size={11} />
        )}
        {attachment.kind === 'project'
          ? `作品分享${projectKind ? ' · ' + (KIND_LABEL[projectKind] ?? projectKind) : ''}`
          : `对话片段${turns ? ' · ' + turns + ' 轮' : ''}`}
      </div>
      <div className="mt-1.5 text-small font-medium leading-snug text-ink">
        {attachment.title || '未命名内容'}
      </div>
      {attachment.summary ? (
        <p className="mt-1 line-clamp-2 text-meta leading-relaxed text-muted">
          {attachment.summary}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {attachment.kind === 'project' && onImport ? (
          <Button variant="soft" size="sm" disabled={busy} onClick={onImport}>
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
            添加到作品库
          </Button>
        ) : null}
        {attachment.kind === 'chat' && onView ? (
          <Button variant="soft" size="sm" onClick={onView}>
            查看对话
          </Button>
        ) : null}
      </div>
    </div>
  );
}
