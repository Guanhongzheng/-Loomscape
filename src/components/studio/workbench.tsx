'use client';

import { useEffect } from 'react';
import { SpotlightRing } from '@/components/ui/spotlight';
import { cn } from '@/lib/cn';
import { useStudioTitle } from '@/lib/studio-title';

export function WorkbenchHeader({
  title,
  description,
  actions,
}: {
  /** Kept as an optional prop for existing call sites; page numbers are no longer painted. */
  index?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  const setStudioTitle = useStudioTitle((state) => state.setTitle);

  useEffect(() => {
    setStudioTitle(title);
    return () => setStudioTitle('');
  }, [setStudioTitle, title]);

  return (
    <div
      className={cn(
        'flex shrink-0 flex-wrap items-start justify-between gap-3',
        description || actions ? 'mb-5' : 'mb-0',
      )}
    >
      <div className="min-w-0">
        <h1 className="sr-only">{title}</h1>
        {description ? <p className="max-w-[78ch] text-body text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="mt-0.5 flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({
  id,
  title,
  hint,
  action,
  children,
  className,
  bodyClassName,
  variant = 'solid',
}: {
  id?: string;
  title?: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  /** `glass` lets the page gradient through instead of the opaque neu surface. */
  variant?: 'solid' | 'glass';
}) {
  return (
    <section
      id={id}
      data-spotlight=""
      className={cn(
        'rounded-card',
        variant === 'glass'
          ? 'grain after:opacity-[0.045] border border-white/70 bg-white/64 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.5),inset_0_-14px_28px_-22px_rgba(61,54,72,0.22),0_20px_44px_-34px_rgba(61,54,72,0.4)] backdrop-blur-2xl'
          : 'neu',
        className,
      )}
    >
      {title ? (
        <header className="flex items-center justify-between gap-3 border-b border-[rgb(var(--line))]/70 px-5 py-4 md:px-6">
          <div>
            <h2 className="text-section font-medium text-ink">{title}</h2>
            {hint ? <p className="mt-1 text-small text-muted/80">{hint}</p> : null}
          </div>
          {action}
        </header>
      ) : null}
      <div className={cn('p-5 text-body md:p-6', bodyClassName)}>{children}</div>
      <SpotlightRing />
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
  compact = false,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      data-spotlight=""
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-white/70 bg-white/30 px-6 text-center backdrop-blur-md',
        compact ? 'py-6' : 'py-10',
        className,
      )}
    >
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-6 w-[3px] rounded-full bg-[rgb(var(--copper))]/45"
            style={{ opacity: 0.55 + i * 0.15 }}
          />
        ))}
      </div>
      <h3 className="mt-4 font-serif text-title text-ink/90">{title}</h3>
      {description ? (
        <p className="mt-2 max-w-[42ch] text-small text-muted">{description}</p>
      ) : null}
      {action ? <div className={compact ? 'mt-4' : 'mt-5'}>{action}</div> : null}
      <SpotlightRing />
    </div>
  );
}
