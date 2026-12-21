import type { HTMLAttributes } from 'react';
import { SpotlightRing } from '@/components/ui/spotlight';
import { cn } from '@/lib/cn';

type CardProps = HTMLAttributes<HTMLDivElement> & {
  inset?: boolean;
  tone?: 'raised' | 'flat';
};

export function Card({ className, inset = false, tone = 'raised', children, ...props }: CardProps) {
  return (
    <div
      data-spotlight=""
      className={cn(
        'rounded-card',
        inset ? 'neu-inset' : tone === 'flat' ? 'neu-flat' : 'neu',
        className,
      )}
      {...props}
    >
      {children}
      <SpotlightRing />
    </div>
  );
}

export function SectionLabel({ className, children }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'font-mono text-micro uppercase tracking-[0.32em] text-muted/80',
        className,
      )}
    >
      {children}
    </div>
  );
}
