'use client';

import { cn } from '@/lib/cn';

/**
 * Cold-start curtain for the entry page. Rendered on the server so the very
 * first paint is already a skeleton instead of a half-styled document; it
 * fades out once fonts are ready and the reveal animation can play.
 *
 * Shapes follow the current centered cover — tagline, oversized wordmark,
 * paragraph, two actions — so the swap lands on the same composition.
 */
export function IntroBootSkeleton({ visible }: { visible: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'boot-curtain intro-night fixed inset-0 z-[150] overflow-hidden',
        'transition-opacity duration-500 ease-weave',
        visible ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <div className="intro-backdrop pointer-events-none absolute inset-0" />

      <div className="absolute inset-x-0 top-0 h-[2px] overflow-hidden">
        <span className="boot-bar block h-full w-1/3 rounded-full bg-[rgb(var(--copper))]/50" />
      </div>

      {/* header */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 py-5 md:px-5 md:py-6">
        <div className="flex items-center gap-3">
          <div className="skeleton h-[26px] w-[26px] rounded-[7px]" />
          <div className="skeleton h-3 w-16 rounded-full" />
          <div className="skeleton hidden h-2 w-16 rounded-full sm:block" />
        </div>

        <div className="intro-nav absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full p-1 md:flex">
          {[42, 34, 34, 34, 34].map((width, index) => (
            <div
              key={index}
              className="skeleton h-7 rounded-full"
              style={{ width, animationDelay: `${index * 80}ms` }}
            />
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="skeleton hidden h-1 w-14 rounded-full sm:block" />
          <div className="skeleton h-2.5 w-10 rounded-full" />
        </div>
      </div>

      {/* centered cover */}
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center px-4 text-center">
        <div className="skeleton h-2.5 w-[min(56vw,240px)] rounded-full" />

        <div
          className="skeleton mt-5 h-[clamp(2.6rem,11vw,8rem)] w-[min(84vw,1040px)] rounded-[22px]"
          style={{ animationDelay: '80ms' }}
        />

        <div className="mt-7 w-[min(84vw,520px)] space-y-2.5">
          <div className="skeleton h-3 w-full rounded-full" />
          <div className="skeleton h-3 w-[92%] rounded-full" style={{ animationDelay: '60ms' }} />
          <div className="skeleton h-3 w-[68%] rounded-full" style={{ animationDelay: '120ms' }} />
        </div>

        <div className="mt-10 flex items-center gap-3">
          <div className="skeleton h-[3.25rem] w-40 rounded-card" />
          <div
            className="skeleton h-[3.25rem] w-28 rounded-card"
            style={{ animationDelay: '90ms' }}
          />
        </div>
      </div>

      {/* dock */}
      <div className="absolute inset-x-0 bottom-0 flex justify-center pb-5 md:pb-6">
        <div className="flex h-[52px] w-[560px] max-w-[calc(100vw-2rem)] items-center justify-between gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <div className="skeleton h-7 w-20 rounded-full" />
            <span className="hidden h-5 w-px bg-white/15 sm:block" />
          </div>

          <div className="hidden items-center gap-2 sm:flex">
            {[0, 1, 2, 3, 4].map((dot) => (
              <div
                key={dot}
                className="skeleton h-1.5 w-5 rounded-full"
                style={{ animationDelay: `${dot * 60}ms` }}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="skeleton h-7 w-16 rounded-full" />
            <div className="skeleton h-8 w-24 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
