'use client';

import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { SpotlightRing } from '@/components/ui/spotlight';
import { relativeTime } from '@/lib/projects';
import { sharedWorkPreview } from '@/lib/shared-works';
import type { SharedPost } from '@/lib/shared-posts';
import { KIND_LABEL } from '@/lib/workbenches';

export function SharedPostCard({
  post,
  own,
  workImported = false,
  workBusy = false,
  onSaveContent,
  onAddWork,
  onDelete,
}: {
  post: SharedPost;
  own: boolean;
  workImported?: boolean;
  workBusy?: boolean;
  onSaveContent: (content: string) => Promise<boolean>;
  onAddWork?: () => void;
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.content);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(post.content);
  }, [editing, post.content]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const ok = await onSaveContent(draft);
      if (ok) setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const initial = post.ownerHandle.slice(0, 1).toUpperCase() || '织';
  const edited = post.updatedAt > post.createdAt + 1000;
  const preview = post.work ? sharedWorkPreview(post.work) : '';

  return (
    <article data-shared-post={post.id} data-spotlight="" className="neu relative rounded-card p-4">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[rgb(var(--sunken))] text-meta font-medium text-[rgb(var(--accent))] shadow-[var(--shadow-inset-sm)]">
          {post.ownerAvatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.ownerAvatar} alt="" className="h-full w-full object-cover" />
          ) : (
            initial
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-small font-medium text-ink/90">
            {post.ownerHandle}
          </span>
          <span className="mt-0.5 block text-micro text-muted/65">
            {relativeTime(post.updatedAt)}
            {edited ? ' · 已编辑' : ''}
          </span>
        </span>
        {own && !editing ? (
          <span className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(post.content);
                setEditing(true);
              }}
            >
              <Pencil size={12} />
              编辑
            </Button>
            {onDelete ? (
              <Button variant="ghost" size="sm" onClick={onDelete} aria-label="删除动态">
                <Trash2 size={12} />
              </Button>
            ) : null}
          </span>
        ) : null}
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <Textarea
            rows={3}
            value={draft}
            maxLength={2000}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="编辑动态内容"
            className="text-small"
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                setDraft(post.content);
                setEditing(false);
              }}
            >
              取消
            </Button>
            <Button size="sm" disabled={saving || !draft.trim()} onClick={() => void save()}>
              保存内容
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-3 whitespace-pre-wrap text-small leading-relaxed text-ink/85">
          {post.content}
        </p>
      )}

      {post.work ? (
        <div className="mt-3 flex items-center gap-3 rounded-control border border-white/50 bg-white/30 p-2.5">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt={post.work.title}
              className="h-14 w-14 shrink-0 rounded-lg object-cover"
              loading="lazy"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="text-micro text-muted/55">
              附带创作 · {KIND_LABEL[post.work.kind] ?? post.work.kind}
            </div>
            <div className="truncate text-small font-medium text-ink">{post.work.title}</div>
          </div>
          {onAddWork ? (
            <Button
              variant={workImported ? 'soft' : 'outline'}
              size="sm"
              disabled={workImported || workBusy}
              onClick={onAddWork}
            >
              {workImported ? <Check size={12} /> : <Plus size={12} />}
              {workImported ? '已添加' : '添加到作品库'}
            </Button>
          ) : null}
        </div>
      ) : null}
      <SpotlightRing />
    </article>
  );
}
