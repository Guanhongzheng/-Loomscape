'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { ArrowRight, ChevronLeft, ChevronRight, LogIn, Palette } from 'lucide-react';
import { SPRING_NAV } from '@/lib/motion';
import { profileDisplayName, useAuth } from '@/lib/auth';
import { Mark } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { useMagneticMotion } from '@/components/ui/magnetic';
import { Dialog } from '@/components/ui/dialog';
import { SpotlightRing } from '@/components/ui/spotlight';
import { PalettePicker } from '@/components/palette/palette-picker';
import { cn } from '@/lib/cn';
import { WeaveCanvas } from './weave-canvas';
import { IntroBootSkeleton } from './boot-skeleton';
import { AiCursor, AiCursorTrail } from './ai-cursor';
import { SlideAbout, SlideCapabilities, SlideCover, SlideHero, SlideSocial } from './slides';
import { AuthDialog } from './auth-dialog';

// Avoids the server-render warning that useLayoutEffect triggers during SSR.
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const BOOT_KEY = 'loomscape:intro-booted';
const BOOT_MIN_MS = 900;
const BOOT_MAX_MS = 2600;

const SECTIONS = [
  { id: 'cover', label: '首页' },
  { id: 'intro', label: '创作' },
  { id: 'capability', label: '对话' },
  { id: 'social', label: '社交' },
  { id: 'about', label: '光标' },
];

/**
 * Stop-motion easing: the active pill lands in a handful of discrete frames
 * instead of gliding. A spring reads as "floating"; stepped frames read as a
 * drag with weight, which is what the nav should feel like.
 */
const STEP_EASE = (t: number) => Math.floor(t * 5) / 5;

function MagneticNavButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const magnetic = useMagneticMotion<HTMLButtonElement>();
  return <button {...props} {...magnetic} className={className} />;
}

export function IntroExperience({ onEnter }: { onEnter: () => void }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paging, setPaging] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const { user, hydrate, ready } = useAuth();

  // The curtain is part of the server output, so the first paint is a skeleton.
  // A session flag stops it from replaying when the visitor comes back.
  const [curtainMounted, setCurtainMounted] = useState(true);
  const [curtainVisible, setCurtainVisible] = useState(true);
  const [revealed, setRevealed] = useState(false);

  // Flight progress is written by the pager's own scroll handler; the spring
  // smooths out the difference between snap animation frames.
  const flightRaw = useMotionValue(0);
  const flight = useSpring(flightRaw, { stiffness: 220, damping: 32, mass: 0.7 });

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const requestEnter = useCallback(() => {
    if (!ready) return;
    if (user) onEnter();
    else setAuthOpen(true);
  }, [onEnter, ready, user]);

  useIsoLayoutEffect(() => {
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(BOOT_KEY) === '1';
    } catch {
      seen = false;
    }
    if (seen) {
      setCurtainMounted(false);
      setCurtainVisible(false);
      setRevealed(true);
    }
  }, []);

  useEffect(() => {
    if (!curtainMounted || revealed) return;

    let revealTimer = 0;
    let unmountTimer = 0;
    let done = false;
    const startedAt = performance.now();

    const reveal = () => {
      if (done) return;
      done = true;
      setRevealed(true);
      setCurtainVisible(false);
      unmountTimer = window.setTimeout(() => {
        setCurtainMounted(false);
        try {
          window.sessionStorage.setItem(BOOT_KEY, '1');
        } catch {
          // a blocked storage quota should not keep the curtain up
        }
      }, 520);
    };

    const waitForFonts = document.fonts?.ready ?? Promise.resolve();
    waitForFonts
      .catch(() => undefined)
      .then(() => {
        const elapsed = performance.now() - startedAt;
        revealTimer = window.setTimeout(reveal, Math.max(BOOT_MIN_MS - elapsed, 0));
      });

    const guard = window.setTimeout(reveal, BOOT_MAX_MS);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(unmountTimer);
      window.clearTimeout(guard);
    };
  }, [curtainMounted, revealed]);

  const panels = useCallback(
    () => Array.from(scrollerRef.current?.children ?? []) as HTMLElement[],
    [],
  );

  const goTo = useCallback(
    (target: number) => {
      const el = scrollerRef.current;
      const list = panels();
      if (!el || !list[target]) return;
      el.scrollTo({ left: list[target].offsetLeft, behavior: 'smooth' });
    },
    [panels],
  );

  // Vertical wheel becomes horizontal paging, one gesture per panel. At the
  // last panel the gesture is handed to the page scroller instead, which snaps
  // down to the workspace.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    let accumulated = 0;
    let lastAt = 0;
    let lockedUntil = 0;
    let scrollActive = false;
    let pagingTimer = 0;

    const nearest = () => {
      const list = Array.from(el.children) as HTMLElement[];
      let current = 0;
      let distance = Number.POSITIVE_INFINITY;
      list.forEach((node, i) => {
        const gap = Math.abs(node.offsetLeft - el.scrollLeft);
        if (gap < distance) {
          distance = gap;
          current = i;
        }
      });
      return { list, current };
    };

    const onWheel = (event: WheelEvent) => {
      const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
      const delta = vertical ? event.deltaY : event.deltaX;
      const { list, current } = nearest();
      const atEnd = current >= list.length - 1;

      if (atEnd && delta > 0) {
        // let the document take over so the workspace comes up
        accumulated = 0;
        return;
      }

      if (vertical) event.preventDefault();

      const now = performance.now();
      if (now - lastAt > 240) accumulated = 0;
      lastAt = now;
      accumulated += delta;

      if (now < lockedUntil) return;
      if (Math.abs(accumulated) < 40) return;

      const next = Math.min(Math.max(current + (accumulated > 0 ? 1 : -1), 0), list.length - 1);
      accumulated = 0;
      lockedUntil = now + 640;
      if (list[next]) el.scrollTo({ left: list[next].offsetLeft, behavior: 'smooth' });
    };

    const onScroll = () => {
      const { list, current } = nearest();
      setIndex(current);
      const span = el.scrollWidth - el.clientWidth;
      flightRaw.set(span > 0 ? Math.min(Math.max(el.scrollLeft / span, 0), 1) : 0);

      if (!scrollActive) {
        scrollActive = true;
        setPaging(true);
      }
      window.clearTimeout(pagingTimer);
      pagingTimer = window.setTimeout(() => {
        scrollActive = false;
        setPaging(false);
      }, 120);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const { list, current } = nearest();
      const next = Math.min(
        Math.max(current + (event.key === 'ArrowRight' ? 1 : -1), 0),
        list.length - 1,
      );
      if (list[next]) el.scrollTo({ left: list[next].offsetLeft, behavior: 'smooth' });
    };

    onScroll();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(pagingTimer);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKey);
    };
  }, [flightRaw]);

  return (
    <>
      <main
        data-intro-index={index}
        className="intro-night relative h-[100dvh] w-full overflow-hidden"
      >
        <div className="intro-backdrop pointer-events-none absolute inset-0" />
        <div aria-hidden="true" className="studio-aurora z-[1] opacity-60" />
        <WeaveCanvas
          className="pointer-events-none absolute inset-0 z-0 opacity-100"
          paging={paging}
        />

        <header className="pointer-events-none absolute inset-x-0 top-0 z-40">
          <div
            data-intro-chrome="header"
            className="pointer-events-auto relative flex w-full max-w-none items-center justify-between px-4 py-5 md:px-5 md:py-6"
          >
            <MagneticNavButton
              type="button"
              onClick={() => goTo(0)}
              className="flex items-center gap-3 text-[rgb(var(--paper))]"
            >
              <Mark className="h-[26px] w-[26px]" />
              <span className="flex items-baseline gap-2.5">
                <span className="text-subtitle font-semibold tracking-[0.06em]">织境</span>
                <span className="hidden font-sans text-micro uppercase tracking-[0.3em] text-[rgb(var(--paper))]/55 sm:inline">
                  Loomscape
                </span>
              </span>
            </MagneticNavButton>

            <div className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 md:block">
              <nav
                data-spotlight=""
                className="intro-nav relative flex items-center gap-0.5 rounded-full p-1"
              >
                <SpotlightRing />
                {SECTIONS.map((section, i) => (
                  <MagneticNavButton
                    key={section.id}
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={index === i ? 'page' : undefined}
                    className={cn(
                      'relative rounded-full px-3.5 py-2 text-small transition-[color,background-color,box-shadow] duration-150',
                      index === i
                        ? 'text-[rgb(var(--paper))]'
                        : 'text-[rgb(var(--paper))]/70 hover:bg-white/10 hover:text-[rgb(var(--paper))] hover:ring-1 hover:ring-white/10',
                    )}
                  >
                    {index === i ? (
                      <motion.span
                        layoutId="intro-nav-active"
                        className="absolute inset-0 rounded-full bg-[rgb(var(--copper))]/20 ring-1 ring-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_8px_18px_-14px_rgba(0,0,0,0.85)]"
                        transition={{ type: 'tween', duration: 0.18, ease: STEP_EASE }}
                      >
                        {/* The marker lives inside the travelling pill, so it
                            cannot arrive on a different beat than the active shape. */}
                        <span
                          data-nav-underline
                          className="absolute inset-x-4 bottom-[3px] h-[2px] rounded-full bg-[rgb(var(--copper))]/75"
                        />
                      </motion.span>
                    ) : null}
                    <span className="relative z-10">{section.label}</span>
                  </MagneticNavButton>
                ))}
              </nav>
            </div>

            <div className="flex items-center gap-3">
              <MagneticNavButton
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="打开色卡"
                aria-haspopup="dialog"
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-meta text-[rgb(var(--paper))]/65 transition-colors hover:bg-white/10 hover:text-[rgb(var(--paper))]"
              >
                <Palette size={13} strokeWidth={1.7} />
                <span className="hidden sm:inline">色卡</span>
              </MagneticNavButton>
              <span className="hidden h-1 w-14 overflow-hidden rounded-full bg-white/20 sm:block">
                <span
                  className="block h-full w-full origin-left rounded-full bg-[rgb(var(--copper))]/75 transition-transform duration-500 ease-weave"
                  style={{ transform: `scaleX(${(index + 1) / SECTIONS.length})` }}
                />
              </span>
              <span className="font-sans text-micro tabular-nums text-[rgb(var(--paper))]/70">
                {String(index + 1).padStart(2, '0')}
                <span className="mx-1 text-[rgb(var(--paper))]/35">/</span>
                {String(SECTIONS.length).padStart(2, '0')}
              </span>
            </div>
          </div>
        </header>

        <div
          ref={scrollerRef}
          className="pager no-scrollbar relative z-10 flex h-[100dvh] w-full overflow-x-auto overflow-y-hidden"
        >
          <section className="pager-slide relative h-full w-full shrink-0 overflow-x-hidden overflow-y-auto pb-24 pt-24 md:overflow-hidden">
            <SlideCover onEnter={requestEnter} onLearn={() => goTo(1)} />
          </section>
          <section className="pager-slide relative h-full w-full shrink-0 overflow-x-hidden overflow-y-auto pb-24 pt-24 md:overflow-hidden">
            <SlideHero />
          </section>
          <section className="pager-slide relative h-full w-full shrink-0 overflow-x-hidden overflow-y-auto pb-24 pt-24 md:overflow-hidden">
            <SlideCapabilities />
          </section>
          <section className="pager-slide relative h-full w-full shrink-0 overflow-x-hidden overflow-y-auto pb-24 pt-24 md:overflow-hidden">
            <SlideSocial />
          </section>
          <section className="pager-slide relative h-full w-full shrink-0 overflow-x-hidden overflow-y-auto pb-24 pt-24 md:overflow-hidden">
            <SlideAbout />
          </section>
        </div>

        <AiCursorTrail progress={flight} />
        <AiCursor progress={flight} />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-5 md:pb-6">
          <div
            data-intro-chrome="pager"
            className="intro-nav pointer-events-auto flex h-[52px] w-[560px] max-w-[calc(100vw-2rem)] items-center justify-between gap-2 rounded-full px-3 py-1.5 sm:grid sm:grid-cols-[1fr_auto_1fr]"
          >
            <div className="flex items-center justify-between gap-2">
              {user && !user.guest ? (
                <div className="flex items-center gap-2.5 pr-1">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 font-sans text-micro text-[rgb(var(--paper))]/70">
                    {profileDisplayName(user).slice(0, 1).toUpperCase()}
                  </span>
                  <span className="max-w-[7rem] truncate text-small text-[rgb(var(--paper))]/80">
                    {profileDisplayName(user)}
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-small text-[rgb(var(--paper))]/70 transition-colors hover:bg-white/10 hover:text-[rgb(var(--paper))]"
                >
                  <LogIn size={13} strokeWidth={1.8} />
                  登录
                  {ready ? null : (
                    <span className="h-1 w-1 animate-pulse rounded-full bg-[rgb(var(--paper))]/40" />
                  )}
                </button>
              )}
              <span className="hidden h-5 w-px bg-white/15 sm:block" />
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="上一页"
                onClick={() => goTo(Math.max(index - 1, 0))}
                disabled={index === 0}
                className="hidden h-7 w-7 place-items-center rounded-full text-[rgb(var(--paper))]/55 transition-colors hover:bg-white/10 hover:text-[rgb(var(--paper))] disabled:pointer-events-none disabled:opacity-25 sm:grid"
              >
                <ChevronLeft size={14} strokeWidth={1.8} />
              </button>

              <div className="flex items-center gap-1">
                {SECTIONS.map((section, i) => (
                  <button
                    key={section.id}
                    type="button"
                    aria-label={`前往${section.label}`}
                    aria-current={index === i ? 'step' : undefined}
                    onClick={() => goTo(i)}
                    className="group grid h-6 w-6 place-items-center"
                  >
                    {index === i ? (
                      <motion.span
                        layoutId="intro-pager-active"
                        className="h-1.5 w-5 rounded-full bg-[rgb(var(--copper))]"
                        transition={SPRING_NAV}
                      />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--paper))]/30 transition-colors duration-300 group-hover:bg-[rgb(var(--paper))]/70" />
                    )}
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-label="下一页"
                onClick={() => goTo(Math.min(index + 1, SECTIONS.length - 1))}
                disabled={index === SECTIONS.length - 1}
                className="hidden h-7 w-7 place-items-center rounded-full text-[rgb(var(--paper))]/55 transition-colors hover:bg-white/10 hover:text-[rgb(var(--paper))] disabled:pointer-events-none disabled:opacity-25 sm:grid"
              >
                <ChevronRight size={14} strokeWidth={1.8} />
              </button>
            </div>

            <div
              className={cn(
                'flex items-center justify-between gap-2',
                index === 0 && 'hidden sm:flex',
              )}
            >
              <span className="hidden h-5 w-px bg-white/15 sm:block" />
              <div className="flex items-center gap-1.5">
                <span className="hidden text-micro tracking-wide text-[rgb(var(--paper))]/55 lg:inline">
                  {SECTIONS[index].label}
                </span>
                {index === SECTIONS.length - 1 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={requestEnter}
                    className="intro-primary-glow rounded-full !bg-white/90 px-4 hover:!bg-white"
                  >
                    进入工作台
                    <ArrowRight size={13} strokeWidth={2} />
                  </Button>
                ) : (
                  <span className="hidden items-center text-[rgb(var(--paper))]/65 sm:flex">
                    <span className="sr-only">滚轮 / 方向键翻阅</span>
                    <motion.span
                      aria-hidden="true"
                      animate={{ x: [0, 4, 0] }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                    >
                      <ArrowRight size={15} strokeWidth={1.7} />
                    </motion.span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <motion.div
          aria-hidden="true"
          className="absolute bottom-0 left-0 z-40 h-[2px] origin-left bg-[rgb(var(--copper))]/50"
          style={{ scaleX: flight, width: '100%' }}
        />

        <AuthDialog
          open={authOpen}
          onClose={() => setAuthOpen(false)}
          onSuccess={() => {
            setAuthOpen(false);
            onEnter();
          }}
          allowGuest
          stack="top"
        />

        <Dialog
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          title="色卡"
          description="选择一套色卡，首页与工作台的整体配色会立即更新，并保存在这台设备。"
          width="max-w-2xl"
        >
          <div className="-mx-1 max-h-[62vh] overflow-y-auto px-1 pb-1">
            <PalettePicker />
          </div>
        </Dialog>
      </main>

      {curtainMounted ? (
        <>
          <IntroBootSkeleton visible={curtainVisible} />
          <noscript>
            <style>{`.boot-curtain{display:none!important}`}</style>
          </noscript>
        </>
      ) : null}
    </>
  );
}
