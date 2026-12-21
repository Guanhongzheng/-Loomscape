'use client';

import { Check } from 'lucide-react';
import { PALETTES, paletteById, paletteSwatches } from '@/lib/palette';
import { usePalette } from '@/lib/palette-store';
import { cn } from '@/lib/cn';

/**
 * The color-card grid. The tiny scene in each card uses the same background,
 * surface, ink, accent and copper tokens as the real app, so the preview stays
 * honest as palettes are tuned.
 */
export function PalettePicker({ className }: { className?: string }) {
  const activeId = usePalette((state) => state.id);
  const setPalette = usePalette((state) => state.setPalette);
  const active = paletteById(activeId);

  return (
    <div className={cn('space-y-4', className)}>
      <div
        role="group"
        aria-label="色卡"
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3"
      >
        {PALETTES.map((palette) => {
          const n = palette.night;
          const selected = palette.id === activeId;
          return (
            <button
              key={palette.id}
              type="button"
              data-palette-id={palette.id}
              aria-pressed={selected}
              aria-label={`${palette.name}，${palette.note}${selected ? '（当前）' : ''}`}
              onClick={() => setPalette(palette.id)}
              className={cn(
                'group rounded-card border p-2 text-left transition-[border-color,background-color,transform] duration-300 ease-weave',
                selected
                  ? 'border-[rgb(var(--accent))]/80 bg-[rgb(var(--accent))]/10 shadow-[var(--shadow-neu-sm)]'
                  : 'border-[rgb(var(--line))]/70 bg-white/[0.03] hover:border-[rgb(var(--accent))]/45 hover:bg-white/[0.06]',
              )}
            >
              <div
                aria-hidden="true"
                className="relative h-[86px] overflow-hidden rounded-[13px]"
                style={{
                  backgroundImage: `linear-gradient(145deg, rgb(${n.gradA}), rgb(${n.gradB}) 56%, rgb(${n.gradC}))`,
                }}
              >
                <span
                  className="pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full blur-2xl"
                  style={{ background: `rgb(${n.glowA} / 0.65)` }}
                />
                <span
                  className="pointer-events-none absolute -bottom-12 -right-6 h-24 w-24 rounded-full blur-2xl"
                  style={{ background: `rgb(${n.glowB} / 0.35)` }}
                />
                <div
                  className="absolute inset-x-3 bottom-2.5 top-2.5 overflow-hidden rounded-[10px] border px-2 py-1.5"
                  style={{
                    borderColor: 'rgb(255 255 255 / 0.1)',
                    backgroundColor: `rgb(${n.surface} / 0.82)`,
                    boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 0.08)',
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: `rgb(${n.accent})` }}
                    />
                    <span
                      className="h-1 w-9 rounded-full"
                      style={{ background: `rgb(${n.ink} / 0.34)` }}
                    />
                    <span
                      className="ml-auto h-1 w-4 rounded-full"
                      style={{ background: `rgb(${n.copper} / 0.55)` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span
                      className="h-2 w-11 rounded-full"
                      style={{ background: `rgb(${n.accent})` }}
                    />
                    <span
                      className="h-2 w-6 rounded-full"
                      style={{ background: `rgb(${n.copper} / 0.42)` }}
                    />
                  </div>
                  <div className="mt-2 space-y-1">
                    <span
                      className="block h-1 w-3/4 rounded-full"
                      style={{ background: `rgb(${n.ink} / 0.45)` }}
                    />
                    <span
                      className="block h-1 w-1/2 rounded-full"
                      style={{ background: `rgb(${n.muted} / 0.3)` }}
                    />
                  </div>
                </div>
                {selected ? (
                  <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-[rgb(var(--accent))] text-[rgb(var(--surface))] shadow-[0_4px_12px_-6px_rgba(0,0,0,0.9)]">
                    <Check size={12} strokeWidth={2.5} />
                  </span>
                ) : null}
              </div>

              <span className="mt-2.5 flex items-start gap-2 px-0.5 pb-0.5">
                <span className="min-w-0">
                  <span className="block truncate text-small font-medium text-ink">
                    {palette.name}
                  </span>
                  <span className="mt-0.5 block truncate text-micro text-muted/70">
                    {palette.note}
                  </span>
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-1 pt-1" aria-hidden="true">
                  {paletteSwatches(palette).map((color) => (
                    <span
                      key={color}
                      className="h-3 w-3 rounded-full ring-1 ring-white/15"
                      style={{ background: color }}
                    />
                  ))}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <p className="flex items-center gap-1.5 text-meta leading-relaxed text-muted/70">
        <span className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--accent))]" />
        当前使用 <span className="text-ink/80">{active.name}</span>
        ，切换后立即生效并保存在这台设备。
      </p>
    </div>
  );
}
