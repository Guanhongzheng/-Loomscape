'use client';

import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '@/lib/cn';
import { useMagneticMotion } from './magnetic';

export type ButtonVariant = 'primary' | 'soft' | 'outline' | 'ghost' | 'inset';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const variants: Record<ButtonVariant, string> = {
  primary:
    'btn-primary border border-[rgb(var(--accent))]/25 bg-white/65 text-[rgb(var(--accent))] shadow-[var(--shadow-accent)] backdrop-blur-md hover:bg-white/85',
  soft: 'neu neu-press text-ink',
  outline:
    'border border-white/55 bg-white/25 text-muted hover:bg-white/35 hover:text-ink',
  ghost: 'text-muted hover:text-ink hover:bg-[rgb(var(--surface))]/70',
  inset: 'neu-inset-sm text-ink',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-small gap-1.5 rounded-control',
  md: 'h-11 px-5 text-body gap-2 rounded-control',
  lg: 'h-[3.25rem] px-7 text-large gap-2.5 rounded-control',
  icon: 'h-10 w-10 rounded-control justify-center',
};

const base =
  'inline-flex select-none items-center justify-center whitespace-nowrap font-medium ' +
  'transition-[box-shadow,background-color,color] duration-300 ease-weave ' +
  'disabled:pointer-events-none disabled:opacity-50';

export function buttonClassName({
  variant = 'soft',
  size = 'md',
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(base, variants[variant], sizes[size], className);
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant = 'soft',
    size = 'md',
    type = 'button',
    disabled,
    style,
    onPointerMove,
    onPointerLeave,
    onPointerDown,
    onPointerUp,
    onPointerCancel,
    ...props
  },
  ref,
) {
  const magnetic = useMagneticMotion<HTMLButtonElement>(Boolean(disabled));

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    magnetic.onPointerMove(event);
    onPointerMove?.(event);
  };
  const handlePointerLeave = (event: ReactPointerEvent<HTMLButtonElement>) => {
    magnetic.onPointerLeave();
    onPointerLeave?.(event);
  };
  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    magnetic.onPointerDown(event);
    onPointerDown?.(event);
  };
  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    magnetic.onPointerUp(event);
    onPointerUp?.(event);
  };
  const handlePointerCancel = (event: ReactPointerEvent<HTMLButtonElement>) => {
    magnetic.onPointerCancel();
    onPointerCancel?.(event);
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={buttonClassName({ variant, size, className })}
      style={style}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      {...props}
    />
  );
});
