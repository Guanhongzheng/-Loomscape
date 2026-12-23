'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import {
  Loader2,
  LogIn,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  UserRound,
} from 'lucide-react';
import { profileDisplayName, useAuth } from '@/lib/auth';
import { useEndpoints } from '@/lib/endpoint-store';
import { useStudioTitle } from '@/lib/studio-title';
import {
  ALL_LOCAL_MODELS,
  useEngines,
  useModelRuntime,
} from '@/lib/engines';
import { describeError } from '@/lib/errors';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import { Wordmark } from '@/components/brand';
import { DOCK, MOBILE_NAV, RAIL_GROUPS, SYSTEM_NAV } from '@/lib/workbenches';
import { unreadTotal, useUnread } from '@/lib/unread';
import { AuthDialog } from '@/components/intro/auth-dialog';
import { ProfileDialog, SidebarProfile } from './profile';
import { Button } from '@/components/ui/button';
import { NavActivePill } from '@/components/ui/nav-active-pill';
import { Dialog } from '@/components/ui/dialog';
import { useMagneticMotion } from '@/components/ui/magnetic';

/** Failures that come from hitting a browser limit rather than from our code. */
const RUNTIME_LIMIT = /Response|ArrayBuffer|supported range|out of memory|RangeError|WebAssembly/i;

const RAIL_STORAGE_KEY = 'loomscape:rail-collapsed';

function MagneticRailLink(props: ComponentProps<typeof Link>) {
  const magnetic = useMagneticMotion<HTMLAnchorElement>();
  return <Link {...props} {...magnetic} />;
}

/**
 * The workspace splits its navigation in two: a thin top bar carrying the
 * mark, the current location and the account, and a dock along the bottom
 * edge for switching workbenches. Keeping the switch at thumb height leaves
 * the whole width to the workbench itself.
 */
export function StudioShell({
  children,
  overviewHref = '/studio',
  homeHref = '/',
  onHome,
}: {
  children: React.ReactNode;
  overviewHref?: string;
  homeHref?: string;
  onHome?: () => void;
}) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { user, ready, hydrate, logout, enterAsGuest } = useAuth();
  const load = useEndpoints((state) => state.load);
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const pageTitle = useStudioTitle((state) => state.title);
  const unread = useUnread((state) => unreadTotal(state));
  const loadUnread = useUnread((state) => state.load);

  useEffect(() => {
    loadUnread();
  }, [loadUnread]);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    try {
      setRailCollapsed(window.localStorage.getItem(RAIL_STORAGE_KEY) === '1');
    } catch {
      // Storage may be blocked; the rail still works for this session.
    }
  }, []);

  const toggleRail = () => {
    setRailCollapsed((collapsed) => {
      const next = !collapsed;
      try {
        window.localStorage.setItem(RAIL_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Keep the in-memory state when storage is unavailable.
      }
      return next;
    });
  };

  const loadEngines = useEngines((state) => state.load);
  const models = useModelRuntime((state) => state.models);
  const active = useModelRuntime((state) =>
    ALL_LOCAL_MODELS.find((model) => state.models[model.id]?.state === 'downloading'),
  );

  useEffect(() => {
    void loadEngines();
  }, [loadEngines]);

  /**
   * onnxruntime spawns async work of its own, so a hard failure can surface as
   * a rejection nothing in our call stack awaits — that is how a RangeError
   * from inside the bundle ended up as a full-page overlay. Catch the ones
   * that mean "this model cannot run here" and say so in place.
   */
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      const text = describeError(event.reason);
      if (!RUNTIME_LIMIT.test(text)) return;
      console.error('[loomscape] local runtime rejected', event.reason);
      event.preventDefault();
      toast(`本地模型运行时出错：${text}`, 'error');
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);

  const continueAsGuest = async () => {
    try {
      await enterAsGuest();
    } catch (error) {
      toast(describeError(error), 'error');
    }
  };

  const gated = ready && !user;
  const fixedViewport =
    pathname === '/studio' ||
    pathname === '/studio/create' ||
    pathname === '/studio/social' ||
    pathname === '/studio/shared' ||
    pathname.startsWith('/studio/social/friend/');
  const fullBleed =
    pathname === '/studio' ||
    pathname === '/studio/create' ||
    pathname === '/studio/chat' ||
    pathname === '/studio/timeline' ||
    pathname.startsWith('/studio/timeline/') ||
    pathname === '/studio/social' ||
    pathname.startsWith('/studio/social/friend/') ||
    pathname === '/studio/shared' ||
    pathname === '/studio/settings' ||
    pathname.startsWith('/studio/settings/');
  const fillViewport = pathname === '/studio/chat';
  const viewportLocked = fixedViewport && !gated;
  const progress = active ? Math.round((models[active.id]?.progress ?? 0) * 100) : 0;
  const current = DOCK.find((item) =>
    item.href === '/studio' ? pathname === '/studio' : pathname.startsWith(item.href),
  );
  const moreActive =
    moreOpen ||
    Boolean(current && !MOBILE_NAV.some((item) => item.href === current.href));
  const moreItems = DOCK.filter(
    (item) =>
      item.href === '/studio/social' ||
      item.href === '/studio/shared' ||
      item.href === '/studio/settings',
  );
  const displayTitle = pageTitle || current?.title || '总览';
  const exitToHome = async () => {
    useUnread.getState().reset();
    await logout();
    if (onHome) onHome();
    else window.location.assign(homeHref || '/');
  };
  // Home links use homeHref; overviewHref only addresses the dock's overview
  // entry. Deriving "home" from overviewHref sent `#workspace` clicks straight
  // back to the pane the reader was already on.
  const isActive = (href: string) =>
    href === '/studio'
      ? pathname === '/studio' || overviewHref.startsWith('#')
      : pathname.startsWith(href);

  return (
    <div className="studio-bg studio-dark grain relative flex h-[100dvh] w-full overflow-hidden">
      <a
        href="#studio-main"
        className="sr-only z-[1000] rounded-lg px-4 py-2 text-small focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-[rgb(var(--accent))] focus:text-[rgb(var(--surface))]"
      >
        跳到主要内容
      </a>
      <div aria-hidden="true" className="studio-aurora z-0" />
      {/*
        Desktop gets a real navigation column. A compact dock is the right
        pattern on a phone, where the thumb lives; on a 1440px studio it left
        the workbench floating in one long undifferentiated page. The dark rail
        also gives the warm paper content a hard edge to sit against.
      */}
      <aside
        data-shell-nav=""
        data-rail-collapsed={railCollapsed ? 'true' : undefined}
        className={cn(
          'relative z-10 hidden shrink-0 flex-col overflow-hidden border-r border-white/60 bg-white/45 text-ink shadow-[12px_0_44px_-34px_rgba(61,54,72,0.35)] backdrop-blur-2xl transition-[width] duration-300 ease-weave xl:flex',
          railCollapsed ? 'w-[76px]' : 'w-[232px]',
        )}
      >
        <div
          className={cn(
            'flex items-center pb-3 pt-4',
            railCollapsed ? 'justify-center px-2' : 'justify-between px-4',
          )}
        >
          {!railCollapsed ? (
            <MagneticRailLink href={homeHref} onClick={() => onHome?.()} title="织境">
              <Wordmark size="sm" showMark={false} />
            </MagneticRailLink>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            aria-label={railCollapsed ? '展开导航' : '收起导航'}
            title={railCollapsed ? '展开导航' : '收起导航'}
            onClick={toggleRail}
            className="shrink-0 text-muted hover:text-ink"
          >
            {railCollapsed ? (
              <PanelLeftOpen size={16} strokeWidth={1.7} />
            ) : (
              <PanelLeftClose size={16} strokeWidth={1.7} />
            )}
          </Button>
        </div>

        <div data-uid={user?.uid ?? ''} data-user-id={user?.id ?? ''}>
          <SidebarProfile
            compact={railCollapsed}
            user={user}
            onEdit={() => setProfileOpen(true)}
            onLogin={() => setAuthOpen(true)}
            onLogout={() => {
              useUnread.getState().reset();
              logout();
            }}
          />
        </div>

        <div className={cn('pt-3', railCollapsed ? 'px-2' : 'px-4')}>
          <MagneticRailLink
            href="/studio/create"
            aria-label="新建创作"
            title="新建创作"
            className={cn(
              'flex items-center rounded-control border border-[rgb(var(--copper)/0.55)] bg-[rgb(var(--copper)/0.34)] text-small text-ink/90 transition-colors hover:bg-[rgb(var(--copper)/0.45)]',
              railCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3.5 py-2.5',
            )}
          >
            {railCollapsed ? null : <span>新建创作</span>}
            <Plus size={14} strokeWidth={1.8} />
          </MagneticRailLink>
        </div>

        <motion.nav
          layoutScroll
          aria-label="工作台切换"
          className={cn(
            'mt-4 flex flex-1 flex-col gap-3 overflow-y-auto pb-2',
            railCollapsed ? 'px-2' : 'px-3',
          )}
        >
          <LayoutGroup id="rail-nav">
            {RAIL_GROUPS.map((group) => (
              <div key={group.id}>
                {railCollapsed ? null : (
                  <p className="px-3 pb-2 text-meta font-medium tracking-wide text-muted/70">
                    {group.label}
                  </p>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const href = item.href === '/studio' ? overviewHref : item.href;
                    const active = isActive(item.href);
                    const Icon = item.icon;
                    return (
                      <MagneticRailLink
                        key={item.href}
                        href={href}
                        aria-current={active ? 'page' : undefined}
                        aria-label={railCollapsed ? item.title : undefined}
                        title={item.title}
                        className={cn(
                          'group relative flex items-center overflow-hidden rounded-control text-body transition-colors duration-200',
                          railCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2',
                          active
                            ? 'font-medium text-[rgb(var(--surface))]'
                            : 'text-muted hover:bg-white/[0.06] hover:text-ink',
                        )}
                      >
                        {active ? <NavActivePill layoutId="rail-active" /> : null}
                        <span
                          className={cn(
                            'relative z-10 flex min-w-0 flex-1 items-center',
                            railCollapsed ? 'justify-center' : 'gap-3',
                          )}
                        >
                          <Icon
                            size={17}
                            strokeWidth={1.7}
                            className="shrink-0 transition-transform duration-300 ease-weave group-hover:-translate-y-0.5 group-hover:scale-110"
                          />
                          {railCollapsed ? null : (
                            <span className="truncate">{item.title}</span>
                          )}
                          {item.href === '/studio/social' && unread > 0 ? (
                            railCollapsed ? (
                              <span
                                aria-label={unread + ' 条未读'}
                                className="absolute right-1 top-1.5 h-1.5 w-1.5 rounded-full bg-[#b4453a]"
                              />
                            ) : (
                              <span
                                aria-label={unread + ' 条未读'}
                                className="ml-auto grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[#b4453a] px-1 font-mono text-micro leading-none text-white"
                              >
                                {unread > 99 ? '99+' : unread}
                              </span>
                            )
                          ) : null}
                        </span>
                      </MagneticRailLink>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="mt-auto border-t border-[rgb(var(--ink))]/10 pt-3">
              {SYSTEM_NAV.map((item) => {
                const active = isActive(item.href);
                const Icon = item.icon;
                return (
                  <MagneticRailLink
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    aria-label={railCollapsed ? item.title : undefined}
                    title={item.title}
                    className={cn(
                      'group relative flex items-center overflow-hidden rounded-control text-body transition-colors duration-200',
                      railCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2',
                      active
                        ? 'font-medium text-[rgb(var(--surface))]'
                        : 'text-muted hover:bg-white/[0.06] hover:text-ink',
                    )}
                  >
                    {active ? <NavActivePill layoutId="rail-active" /> : null}
                    <span
                      className={cn(
                        'relative z-10 flex min-w-0 flex-1 items-center',
                        railCollapsed ? 'justify-center' : 'gap-3',
                      )}
                    >
                      <Icon
                        size={17}
                        strokeWidth={1.7}
                        className="shrink-0 transition-transform duration-300 ease-weave group-hover:-translate-y-0.5 group-hover:scale-110"
                      />
                      {railCollapsed ? null : <span className="truncate">{item.title}</span>}
                    </span>
                  </MagneticRailLink>
                );
              })}
            </div>
          </LayoutGroup>
        </motion.nav>
      </aside>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col bg-white/40">
        <header
          data-loading-model={active?.id ?? ''}
          className="relative hidden h-14 shrink-0 items-center gap-4 border-b border-white/45 bg-white/45 px-6 backdrop-blur-2xl xl:flex"
        >
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={displayTitle}
                data-studio-title=""
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: reduceMotion ? 0 : 0.18 }}
                className="block max-w-[36vw] truncate font-serif text-large font-semibold tracking-[0.01em] text-ink"
              >
                {displayTitle}
              </motion.span>
            </AnimatePresence>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={exitToHome}
              aria-label="退出登录"
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-small text-muted transition-colors hover:bg-[rgb(var(--sunken))]/60 hover:text-ink"
            >
              <LogOut size={12.5} strokeWidth={1.8} />
              退出登录
            </button>
          </div>

          {active ? (
            <div
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${active.label} 加载进度`}
              className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-[rgb(var(--line))]/45"
            >
              <div
                className="h-full w-full origin-left bg-[rgb(var(--accent))] transition-transform duration-300 ease-out"
                style={{ transform: `scaleX(${Math.max(progress, 2) / 100})` }}
              />
            </div>
          ) : null}
        </header>

        <header
          data-loading-model={active?.id ?? ''}
          className="relative flex h-14 shrink-0 items-center gap-3 border-b border-white/45 bg-white/45 px-4 backdrop-blur-2xl xl:hidden"
        >
          <Link href={homeHref} onClick={() => onHome?.()} className="shrink-0">
            <Wordmark compact showMark={false} />
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="h-1 w-1 shrink-0 rounded-full bg-[rgb(var(--copper))]" />
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={displayTitle}
                  data-studio-title=""
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: reduceMotion ? 0 : 0.18 }}
                  className="truncate text-section font-medium text-ink"
                >
                  {displayTitle}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>

          {active ? (
            <span className="flex shrink-0 items-center gap-1.5 text-micro text-muted">
              <Loader2 size={11} className="animate-spin" />
              <span className="tabular-nums">{progress}%</span>
            </span>
          ) : null}

          {active ? (
            <div
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${active.label} 加载进度`}
              className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-[rgb(var(--line))]/45"
            >
              <div
                className="h-full w-full origin-left bg-[rgb(var(--accent))] transition-transform duration-300 ease-out"
                style={{ transform: `scaleX(${Math.max(progress, 2) / 100})` }}
              />
            </div>
          ) : null}
        </header>

      <main
        id="studio-main"
        tabIndex={-1}
        className={cn(
          'min-h-0 flex-1 overscroll-contain text-body outline-none',
          viewportLocked ? 'overflow-hidden' : 'overflow-y-auto',
        )}
      >
        {gated ? (
          <div className="mx-auto flex min-h-[58vh] w-full max-w-[480px] flex-col justify-center px-4">
            <div
              data-auth-gate=""
              className="rounded-card bg-[rgb(var(--surface))] p-7 shadow-[var(--shadow-neu)]"
            >
              <h2 className="font-serif text-title text-ink">先建立一个身份</h2>
              <p className="mt-2 text-small leading-relaxed text-muted">
                使用云端账号登录后，社交会话会跨设备同步；作品、密钥与访客数据仍保存在这台设备的浏览器里。
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Button variant="primary" size="md" onClick={() => setAuthOpen(true)}>
                  <LogIn size={14} />
                  登录 / 注册
                </Button>
                <Button variant="ghost" size="md" onClick={() => void continueAsGuest()}>
                  以访客身份继续
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /*
            Route content is a plain keyed div with a CSS entrance. Framer's
            JS-driven opacity used to own the visibility of this subtree: an
            interrupted exit (AnimatePresence mode="wait") or a skipped entrance
            left the outlet mounted but invisible, which reads as a blank page
            until another route resets it. CSS animations always settle on the
            final frame, so the content cannot get stuck hidden.
          */
          <div
            key={pathname}
            className={cn(
              'page-enter mx-auto w-full',
              fullBleed && !gated
                ? 'max-w-none px-4 py-4 md:px-5 md:py-5 xl:px-6'
                : 'max-w-[1400px] px-4 py-6 md:px-8 md:py-8 xl:px-10',
              fixedViewport && 'flex h-full min-h-0 flex-col',
              fillViewport && !gated && 'xl:flex xl:h-full xl:min-h-0 xl:flex-col',
            )}
          >
            {children}
          </div>
        )}
      </main>

      <footer className="shrink-0 bg-gradient-to-t from-[rgb(var(--paper))] via-[rgb(var(--paper))]/85 to-transparent px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2 md:px-6 xl:hidden">
        <motion.nav
          layoutScroll
          aria-label="工作台切换"
          className="nav-surface no-scrollbar mx-auto flex w-full max-w-[760px] items-stretch gap-1 overflow-x-auto rounded-panel p-1.5"
        >
          <LayoutGroup id="dock-nav">
          {MOBILE_NAV.map((item) => {
            const href = item.href === '/studio' ? overviewHref : item.href;
            const active =
              item.href === '/studio'
                ? pathname === '/studio' || overviewHref.startsWith('#')
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex min-w-[52px] flex-1 shrink-0 flex-col items-center gap-1 rounded-control px-2 py-2 transition-[transform,color] duration-300 ease-weave hover:-translate-y-0.5',
                  active ? 'font-medium text-[rgb(var(--surface))]' : 'text-muted hover:text-ink',
                )}
              >
                {active ? <NavActivePill layoutId="dock-active" /> : null}
                <span className="relative z-10 flex flex-col items-center gap-1">
                  <Icon
                    size={17}
                    strokeWidth={1.7}
                    className={cn(
                      'transition-transform duration-300 group-hover:-translate-y-0.5',
                      active ? 'text-[rgb(var(--surface))]' : 'text-muted/80',
                    )}
                  />
                  <span className="text-meta leading-none tracking-wide">{item.title}</span>
                </span>
              </Link>
            );
          })}
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-label={unread > 0 ? `更多导航，社交有 ${unread} 条未读` : '更多导航'}
            onClick={() => setMoreOpen(true)}
            className={cn(
              'group relative flex min-w-[52px] flex-1 shrink-0 flex-col items-center gap-1 rounded-control px-2 py-2 transition-[transform,color] duration-300 ease-weave hover:-translate-y-0.5',
              moreActive ? 'font-medium text-[rgb(var(--surface))]' : 'text-muted hover:text-ink',
            )}
          >
            {moreActive ? <NavActivePill layoutId="dock-active" /> : null}
            <span className="relative z-10 flex flex-col items-center gap-1">
              <span className="relative">
                <MoreHorizontal
                  size={17}
                  strokeWidth={1.7}
                  className={moreActive ? 'text-[rgb(var(--surface))]' : 'text-muted/80'}
                />
                {unread > 0 ? (
                  <span
                    aria-label={`${unread} 条未读`}
                    className="absolute -right-2 -top-1.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-[#b4453a] px-1 font-mono text-micro leading-none text-white"
                  >
                    {unread > 99 ? '99+' : unread}
                  </span>
                ) : null}
              </span>
              <span className="text-meta leading-none tracking-wide">更多</span>
            </span>
          </button>
          </LayoutGroup>
        </motion.nav>
      </footer>
      </div>

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
      <Dialog
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="更多"
        description="社交、共享空间与设置"
        width="max-w-sm"
      >
        <div className="space-y-3">
          {user ? (
            <div className="rounded-control border border-white/45 bg-white/20 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="truncate text-section font-medium text-ink">
                  {profileDisplayName(user)}
                </span>
                {!user.guest ? (
                  <span className="rounded-full border border-[rgb(var(--accent))]/35 px-1.5 py-0.5 text-meta text-[rgb(var(--accent))]">
                    云端
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-meta text-muted/75">
                {user.guest ? '访客数据保存在这台设备' : '已登录云端账号'}
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            {moreItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 rounded-control border border-white/55 bg-white/30 px-4 py-3 text-body text-ink transition-colors hover:bg-white/45"
                >
                  <Icon size={16} strokeWidth={1.7} className="text-muted" />
                  <span>{item.title}</span>
                  {item.href === '/studio/social' && unread > 0 ? (
                    <span className="ml-auto grid h-[19px] min-w-[19px] place-items-center rounded-full bg-[#b4453a] px-1 font-mono text-micro leading-none text-white">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>

          {user ? (
            <div className="space-y-2 border-t border-white/50 pt-2">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setProfileOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-control border border-white/55 bg-white/30 px-4 py-3 text-left text-body text-ink transition-colors hover:bg-white/45"
              >
                <UserRound size={16} strokeWidth={1.7} className="text-muted" />
                编辑资料
              </button>
              {user.guest ? (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    setAuthOpen(true);
                  }}
                  className="flex w-full items-center gap-3 rounded-control border border-white/55 bg-white/30 px-4 py-3 text-left text-body text-ink transition-colors hover:bg-white/45"
                >
                  <LogIn size={16} strokeWidth={1.7} className="text-muted" />
                  登录 / 注册
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void exitToHome();
                }}
                className="flex w-full items-center gap-3 rounded-control border border-white/55 bg-white/30 px-4 py-3 text-left text-body text-ink transition-colors hover:bg-white/45"
              >
                <LogOut size={16} strokeWidth={1.7} className="text-muted" />
                {user.guest ? '离开工作台' : '退出登录'}
              </button>
            </div>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}
