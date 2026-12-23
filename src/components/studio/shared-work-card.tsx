'use client';

import Link from 'next/link';
import { Check, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SpotlightRing } from '@/components/ui/spotlight';
import { cn } from '@/lib/cn';
import { relativeTime } from '@/lib/projects';
import { sharedWorkPreview, type SharedWork } from '@/lib/shared-works';
import { KIND_LABEL } from '@/lib/workbenches';

export function SharedWorkCard({
  work,
  showOwner = true,
  ownerHref,
  imported = false,
  busy = false,
  onAdd,
  onRemove,
}: {
  work: SharedWork;
  showOwner?: boolean;
  ownerHref?: string;
  imported?: boolean;
  busy?: boolean;
  onAdd?: () => void;
  onRemove?: () => void;
}) {
  const preview = sharedWorkPreview(work);
  const initial = work.ownerHandle.slice(0, 1).toUpperCase() || '织';
  const ownerLink = showOwner && ownerHref ? ownerHref : undefined;

  return (
    <article
      data-shared-work={work.id}
      data-spotlight=""
      className="neu relative flex flex-col overflow-hidden rounded-card p-4"
    >
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[rgb(var(--sunken))] text-meta font-medium text-[rgb(var(--accent))] shadow-[var(--shadow-inset-sm)]">
          {work.ownerAvatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={work.ownerAvatar} alt="" className="h-full w-full object-cover" />
          ) : (
            initial
          )}
        </span>
        <span className="min-w-0 flex-1">
          {showOwner ? (
            ownerLink ? (
              <Link
                href={ownerLink}
                className="block truncate text-small font-medium text-ink/90 hover:text-[rgb(var(--accent))]"
              >
                {work.ownerHandle}
              </Link>
            ) : (
              <span className="block truncate text-small font-medium text-ink/90">
                {work.ownerHandle}
              </span>
            )
          ) : (
            <span className="block truncate text-small font-medium text-ink/90">
              {KIND_LABEL[work.kind] ?? work.kind}
            </span>
          )}
          <span className="mt-0.5 block text-micro text-muted/65">
            {KIND_LABEL[work.kind] ?? work.kind} · 共享于 {relativeTime(work.updatedAt)}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <span className="rounded-full border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/10 px-2 py-0.5 text-micro text-[rgb(var(--accent))]">
            共享
          </span>
          {onRemove ? (
            <Button variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
              <Trash2 size={12} />
              取消分享
            </Button>
          ) : null}
        </span>
      </div>

      {preview ? (
        <div className="mt-3 overflow-hidden rounded-control bg-[rgb(var(--sunken))]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt={work.title}
            className="aspect-[4/3] w-full object-cover"
            loading="lazy"
          />
        </div>
      ) : null}

      <h3 className="mt-3 text-section font-medium text-ink">{work.title}</h3>
      <p className="mt-1 line-clamp-2 text-small leading-relaxed text-muted/85">
        {work.summary || '这件作品还没有摘要。'}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {onAdd ? (
          <Button
            variant={imported ? 'soft' : 'primary'}
            size="sm"
            disabled={busy || imported}
            onClick={onAdd}
          >
            {imported ? <Check size={12} /> : <Plus size={12} />}
            {imported ? '已在作品库' : '添加到作品库'}
          </Button>
        ) : null}
        {ownerLink ? (
          <Link
            href={ownerLink}
            className={cn(
              'ml-auto inline-flex items-center text-meta text-[rgb(var(--accent))] hover:underline',
              !onAdd && !onRemove && 'ml-0',
            )}
          >
            查看空间 →
          </Link>
        ) : null}
      </div>
      <SpotlightRing />
    </article>
  );
}
