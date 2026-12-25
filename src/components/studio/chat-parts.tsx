'use client';

import { getToolName, isToolUIPart, type UIMessage } from 'ai';

/** Flattens v7 `parts` and legacy saved `content` into displayable text. */
export function textOf(message: UIMessage): string {
  const fromParts = (message.parts ?? [])
    .filter((part) => part.type === 'text')
    .map((part) => (part as { text: string }).text)
    .join('');
  const legacy = (message as { content?: unknown }).content;
  return fromParts || (typeof legacy === 'string' ? legacy : '');
}

export function messageTime(message: UIMessage): number {
  const metadata = message.metadata as { createdAt?: unknown } | undefined;
  const createdAt = metadata?.createdAt;
  if (typeof createdAt === 'number' && Number.isFinite(createdAt)) return createdAt;
  if (typeof createdAt === 'string') {
    const parsed = Date.parse(createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  const legacy = (message as { createdAt?: unknown }).createdAt;
  if (legacy instanceof Date) return legacy.getTime();
  if (typeof legacy === 'string') {
    const parsed = Date.parse(legacy);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function messageImageUrls(message: UIMessage): string[] {
  const images = (message.parts ?? [])
    .filter((part) => part.type === 'file' && typeof (part as { url?: unknown }).url === 'string')
    .map((part) => (part as { url: string }).url);
  const legacy = (message as { experimental_attachments?: Array<{ url?: unknown }> })
    .experimental_attachments;
  for (const item of legacy ?? []) {
    if (typeof item?.url === 'string') images.push(item.url);
  }
  return Array.from(new Set(images));
}

export function ToolBadges({ message }: { message: UIMessage }) {
  const calls = (message.parts ?? []).filter(isToolUIPart);
  if (!calls.length) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {calls.map((part) => {
        const done = part.state === 'output-available' || part.state === 'output-error';
        return (
          <span
            key={part.toolCallId}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-micro tracking-wide text-muted shadow-[var(--shadow-inset-sm)]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--copper))]/70" />
            {getToolName(part)}
            <span className="text-muted/60">{done ? 'done' : 'running'}</span>
          </span>
        );
      })}
    </div>
  );
}
