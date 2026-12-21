'use client';

import { useId, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { nextTabIndex } from '@/lib/roving';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
  size = 'md',
  tint = false,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (next: T) => void;
  className?: string;
  size?: 'sm' | 'md';
  /** Lavender track instead of the inset grey, matching the overview cards. */
  tint?: boolean;
}) {
  const id = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const reduceMotion = useReducedMotion();
  return (
    <div
      role="tablist"
      aria-orientation="horizontal"
      className={cn(
        'inline-flex rounded-full p-1',
        tint
          ? 'border border-[rgb(var(--copper)/0.5)] bg-[rgb(var(--copper)/0.3)] backdrop-blur-md'
          : 'neu-inset-sm',
        className,
      )}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            role="tab"
            aria-selected={active}
            // Roving tabindex: the group is one stop in the tab order, and the
            // arrow keys move inside it.
            tabIndex={active ? 0 : -1}
            type="button"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              const next = nextTabIndex(index, options.length, event.key);
              if (next === index) return;
              event.preventDefault();
              buttons.current[next]?.focus();
              onChange(options[next].value);
            }}
            className={cn(
              'relative rounded-full font-medium transition-colors duration-300',
              size === 'sm' ? 'h-7 px-3 text-small' : 'h-8 px-4 text-body',
              active ? 'text-ink' : 'text-muted hover:text-ink/80',
            )}
          >
            {active ? (
              <motion.span
                layoutId={`seg-${id}`}
                className={cn(
                  'absolute inset-0 rounded-full border shadow-[0_1px_2px_rgba(44,36,26,0.08)]',
                  tint
                    ? 'border-white/70 bg-white/85'
                    : 'border-[rgb(var(--line))]/70 bg-[rgb(var(--surface))]',
                )}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 34 }
                }
              />
            ) : null}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="min-w-0">
        <div className="text-body font-medium text-ink">{label}</div>
        {description ? (
          <p className="mt-1 text-meta leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-300 ease-weave',
          checked
            ? 'border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]'
            : 'border-[rgb(var(--line))]/80 bg-[rgb(var(--sunken))]',
        )}
      >
        <motion.span
          className="absolute top-1 h-5 w-5 rounded-full bg-[rgb(var(--surface))] shadow-[0_1px_3px_rgba(44,36,26,0.25)]"
          animate={{ left: checked ? 24 : 4 }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 520, damping: 32 }
          }
        >
          <span
            className={cn(
              'absolute inset-[7px] rounded-full transition-colors duration-300',
              checked ? 'bg-[rgb(var(--accent))]' : 'bg-muted/35',
            )}
          />
        </motion.span>
      </button>
    </div>
  );
}

export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  label,
  display,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (next: number) => void;
  label: string;
  display?: string;
}) {
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between">
        <span className="text-small font-medium tracking-wide text-muted">{label}</span>
        <span className="font-mono text-meta tabular-nums text-ink/70">{display ?? value}</span>
      </div>
      <input
        type="range"
        className="range w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
