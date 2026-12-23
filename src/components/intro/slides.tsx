'use client';

import { useState } from 'react';
import {
  ArrowRight,
  AtSign,
  AudioLines,
  BookOpen,
  Cloud,
  Cpu,
  FileText,
  FolderKanban,
  IdCard,
  Image as ImageIcon,
  KeyRound,
  MessagesSquare,
  Monitor,
  UserRound,
  UsersRound,
  Video,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { EASE_WEAVE } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { SpotlightRing } from '@/components/ui/spotlight';
import { cn } from '@/lib/cn';
import { HomePreview } from './home-preview';

/**
 * Slide order matches the nav: 创作 → 对话 → 社交 → 光标.
 *
 * Editorial rule for the four tour spreads: one claim on the left, one stage on
 * the right. The copy only names what the stage cannot show by itself — no
 * paragraphs, no bullet lists, no feature inventory. If a line can be replaced
 * by the stage doing it, the line goes.
 */

const enter = {
  hidden: { opacity: 0, y: 18 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.06 * i, duration: 0.7, ease: EASE_WEAVE },
  }),
};

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 font-sans text-micro uppercase tracking-[0.28em] text-[rgb(var(--copper))]/75">
      <span className="h-px w-8 bg-[rgb(var(--copper))]/30" />
      {children}
    </div>
  );
}

/**
 * Four spreads, four compositions. They share a paper stage and the same type
 * scale, but each one is arranged around what its demo actually is: a tall
 * editor, a wide conversation, a two-sided social boundary, and a spotlight.
 */
const STAGE_BASE =
  'intro-stage intro-palette grain relative flex w-full flex-col justify-start overflow-hidden rounded-[34px] border border-[rgb(var(--line))]/70 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_30px_70px_-46px_rgba(0,0,0,0.55)]';
const STAGE_TALL = cn(STAGE_BASE, 'md:min-h-[clamp(460px,58vh,620px)]');
const STAGE_WIDE = cn(STAGE_BASE, 'md:min-h-[clamp(360px,46vh,470px)]');
const SLIDE_COLUMN = 'relative mx-auto flex min-h-full w-full max-w-[1200px] flex-col justify-center px-4 md:px-0';

const TOOLS = [
  { key: 'text', name: '文本', icon: FileText, active: true },
  { key: 'image', name: '图像', icon: ImageIcon, active: false },
  { key: 'video', name: '影像', icon: Video, active: false },
  { key: 'voice', name: '声音', icon: AudioLines, active: false },
  { key: 'story', name: '故事', icon: BookOpen, active: false },
] as const;

const DRAFT_LINES = [
  '街灯下的便利店',
  '末班地铁的车窗',
  '天台上的一层雾',
  '便利店门口的对话',
  '清晨第一班车',
];

/** Text: the draft itself, so "five tools" is shown by what a tool produces. */
function TextPane() {
  return (
    <>
      <div className="flex items-baseline justify-between">
        <span className="text-body font-semibold text-ink">城市夜晚 · 提纲</span>
        <span className="font-sans text-micro uppercase tracking-[0.18em] text-muted/70">
          draft
        </span>
      </div>
      <ul className="mt-3 space-y-2.5">
        {DRAFT_LINES.map((line, i) => (
          <li key={line} className="flex items-start gap-1.5 text-small leading-snug text-ink/75">
            <span className="font-sans text-micro text-[rgb(var(--copper))]/70">{i + 1}.</span>
            {line}
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-[48ch] text-meta leading-[1.9] text-ink/55">
        夜里十一点半，便利店的灯还亮着。玻璃门上的雾气被手指擦出一个小口子，露出里面横着的两排饮料。
        收银台后面的人在看手机，屏幕的光把他的下巴照成蓝色。
      </p>
      <div className="mt-auto flex gap-1.5 pt-4">
        {['语气', '字数', '标题'].map((chip) => (
          <span
            key={chip}
            className="rounded-full border border-white/50 bg-white/50 px-2 py-0.5 text-micro text-ink/65"
          >
            {chip}
          </span>
        ))}
      </div>
    </>
  );
}

export function SlideHero() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="intro-slide-prose relative mx-auto grid min-h-full w-full max-w-[1240px] content-center items-center grid-cols-1 gap-8 px-4 md:grid-cols-[minmax(0,1.55fr)_minmax(0,0.55fr)] md:gap-12 md:px-0">
      <div className="order-1 md:order-2">
        <div data-slide-reveal="hero-heading" className="md:flex md:flex-col md:items-end">
          <motion.div
            variants={enter}
            custom={0}
            initial="hidden"
            animate="show"
            className="hidden sm:block"
          >
            <Eyebrow>01 · 创作</Eyebrow>
          </motion.div>

          <motion.h1
            variants={enter}
            custom={1}
            initial="hidden"
            animate="show"
            className="mt-5 text-[clamp(2.5rem,4.1vw,3.7rem)] font-semibold leading-[1.12] tracking-[0.005em] text-[rgb(var(--paper))] text-balance sm:mt-6 md:text-right"
          >
            <span className="block overflow-hidden pb-[0.08em]">
              <motion.span
                className="block"
                initial={reduceMotion ? false : { y: '108%' }}
                animate={{ y: 0 }}
                transition={{ delay: 0.12, duration: 0.85, ease: EASE_WEAVE }}
              >
                五个工具，
              </motion.span>
            </span>
            <span className="block overflow-hidden pb-[0.08em]">
              <motion.span
                className="block"
                initial={reduceMotion ? false : { y: '108%' }}
                animate={{ y: 0 }}
                transition={{ delay: 0.22, duration: 0.9, ease: EASE_WEAVE }}
              >
                一个页面。
              </motion.span>
            </span>
          </motion.h1>

          <motion.span
            aria-hidden="true"
            initial={reduceMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 1.02, duration: 0.75, ease: EASE_WEAVE }}
            className="mt-5 block h-[3px] w-16 origin-left rounded-full bg-[rgb(var(--copper))]/70 md:ml-auto md:origin-right"
          />
        </div>
      </div>

      <motion.div
        variants={enter}
        custom={3}
        initial="hidden"
        animate="show"
        data-slide-reveal="hero-preview"
        className="relative order-2 md:order-1"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 -bottom-3 top-4 rotate-[-1.6deg] rounded-[34px] border border-white/10 bg-white/[0.05] shadow-[0_30px_70px_-50px_rgba(0,0,0,0.8)]"
        />
        <div data-spotlight="" className={cn(STAGE_TALL, 'relative z-10')}>
          <div className="grain relative flex min-h-0 flex-1 flex-col overflow-hidden p-1">
            <div className="flex items-center gap-2 px-2 py-1.5">
              <span className="flex items-center gap-1.5">
                {[0, 1, 2].map((dot) => (
                  <span key={dot} className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--line))]" />
                ))}
              </span>
              <span className="ml-1 font-sans text-micro tracking-wide text-muted/75">
                loomscape / create
              </span>
            </div>

            <div
              data-spotlight=""
              className="mt-2 flex items-center gap-0.5 rounded-control border border-white/50 bg-[rgb(var(--ink))]/[0.055] p-1.5"
            >
              {TOOLS.map((item) => {
                const Icon = item.icon;
                return (
                  <span
                    key={item.key}
                    className={cn(
                      'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-1 py-2',
                      item.active
                        ? 'bg-white/92 text-ink shadow-[var(--shadow-neu-sm)]'
                        : 'text-ink/55',
                    )}
                  >
                    <Icon size={14} strokeWidth={1.8} />
                    <span className="text-meta font-medium">{item.name}</span>
                  </span>
                );
              })}
              <SpotlightRing />
            </div>

            <div className="mt-3 flex min-h-0 flex-1 flex-col rounded-control p-4">
              <TextPane />
            </div>

            <div className="mt-2 flex items-center justify-between gap-3 px-2 pb-1 font-sans text-micro tracking-wide text-muted/80">
              <span className="uppercase tracking-[0.18em] text-muted/55">text</span>
              <span className="shrink-0 text-muted/45">1,280 字 · 3 段</span>
            </div>
          </div>
          <SpotlightRing />
        </div>
      </motion.div>
    </div>
  );
}

const SOURCES = [
  {
    index: 1,
    name: '预算评审纪要',
    snippet: '核心点位维持高频巡检，非核心点位可降频或合并…',
    cited: true,
  },
  {
    index: 2,
    name: '渠道复盘',
    snippet: '私域分层后低频客户合并批次，成本下降 18%。',
    cited: true,
  },
  { index: 3, name: '行业季度报告', snippet: '行业平均巡检频次 1.8 次/月。', cited: false },
];

/**
 * Hover or focus a source and the matching [n] in the answer lights up. The
 * link between citation and source is shown, not described.
 */
export function SlideCapabilities() {
  const [active, setActive] = useState<number | null>(null);
  const citation = (index: number) =>
    cn(
      'ml-0.5 rounded px-0.5 font-sans text-micro transition-colors duration-150',
      active === index
        ? 'bg-[rgb(var(--accent))]/15 text-[rgb(var(--accent))]'
        : 'text-[rgb(var(--accent))]/70',
    );

  return (
    <div className="intro-slide-prose relative mx-auto flex min-h-full w-full max-w-[1060px] flex-col justify-center gap-7 px-4 md:px-0">
      <div data-slide-reveal="capability-intro" className="text-center">
        <div className="flex justify-center">
          <Eyebrow>02 · 对话</Eyebrow>
        </div>
        <h2 className="mt-5 text-[clamp(2.3rem,4vw,3.4rem)] font-semibold leading-[1.18] text-[rgb(var(--paper))] text-balance">
          先查资料，再回答。
        </h2>
      </div>

      <div
        data-slide-reveal="capability-answer"
        data-spotlight=""
        className={cn(STAGE_WIDE, 'mx-auto max-w-[1000px]')}
      >
        <div className="grain relative flex min-h-0 flex-1 flex-col overflow-hidden p-1">
          <div className="flex items-center justify-between gap-3 px-2 py-1.5">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5">
                {[0, 1, 2].map((dot) => (
                  <span key={dot} className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--line))]" />
                ))}
              </span>
              <span className="ml-1 font-sans text-micro tracking-wide text-muted/75">
                loomscape / chat
              </span>
            </div>
            <span className="flex items-center gap-1.5 rounded-full border border-white/60 bg-white/45 px-2 py-0.5 font-sans text-micro uppercase tracking-[0.12em] text-[rgb(var(--accent))]">
              <span className="h-1 w-1 rounded-full bg-[#4d7a5c]" />
              cited
            </span>
          </div>

          <div className="mt-2 grid min-h-0 flex-1 grid-cols-1 gap-4 p-2 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] sm:gap-6">
            <div className="flex min-w-0 flex-col">
              <div className="flex items-start gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[rgb(var(--ink))]/[0.07] font-sans text-micro text-ink/70">
                  你
                </span>
                <p
                  data-spotlight=""
                  className="rounded-card rounded-tl-md border border-white/60 bg-white/55 px-3.5 py-2.5 text-small leading-relaxed text-ink/85"
                >
                  预算砍了 30%，巡检方案怎么调？
                  <SpotlightRing />
                </p>
              </div>

              <div className="mt-4 flex items-center gap-2 pl-1">
                <span className="h-2.5 w-px bg-[rgb(var(--line))]" />
                <span className="font-sans text-micro uppercase tracking-[0.2em] text-muted/45">
                  retrieve
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 pl-1 font-sans text-micro text-muted/75">
                <span>资料 8 段</span>
                <ArrowRight size={12} className="text-muted/40" />
                <span className="font-medium text-[rgb(var(--accent))]">命中 3</span>
                <ArrowRight size={12} className="text-muted/40" />
                <span className="text-ink/70">引用 2</span>
              </div>

              <div className="mt-4 flex items-start gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[rgb(var(--accent))]/12 font-sans text-micro text-[rgb(var(--accent))]">
                  AI
                </span>
                <div
                  data-spotlight=""
                  className="min-w-0 flex-1 rounded-card rounded-tl-md border border-white/55 bg-white/35 px-3.5 py-2.5 text-body leading-[1.9] text-ink/85"
                >
                  先砍非核心点位，保住高频巡检
                  <sup className={citation(1)}>[1]</sup>
                  ；私域改分层，低频客户合并批次
                  <sup className={citation(2)}>[2]</sup>。
                  <SpotlightRing />
                </div>
              </div>
            </div>

            <div className="flex min-w-0 flex-col">
              <div className="flex items-center gap-2 rounded-control border border-white/55 bg-white/40 px-3 py-2">
                <span className="font-sans text-micro uppercase tracking-[0.2em] text-muted/55">
                  sources
                </span>
                <span className="ml-auto font-sans text-micro text-muted/50">
                  hover to trace
                </span>
              </div>

              <div className="mt-2 flex flex-1 flex-col justify-center gap-1.5">
                {SOURCES.map((source) => (
                  <button
                    key={source.index}
                    type="button"
                    data-spotlight=""
                    onMouseEnter={() => setActive(source.index)}
                    onFocus={() => setActive(source.index)}
                    onMouseLeave={() => setActive(null)}
                    onBlur={() => setActive(null)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left transition-all duration-150',
                      source.cited ? 'bg-white/45' : 'opacity-40',
                      active === source.index &&
                        'bg-white/85 opacity-100 ring-1 ring-[rgb(var(--accent))]/30',
                    )}
                  >
                    <span className="font-sans text-micro text-[rgb(var(--accent))]">
                      [{source.index}]
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-meta font-medium text-ink/80">
                        {source.name}
                      </span>
                      <span className="mt-0.5 block truncate font-sans text-micro leading-relaxed text-muted/65">
                        {source.snippet}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        source.cited ? 'bg-[#4d7a5c]' : 'bg-[rgb(var(--line))]',
                      )}
                    />
                    <SpotlightRing />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-2 border-t border-[rgb(var(--line))]/60 p-2 pt-3">
            <div className="grid grid-cols-3 gap-2">
              {[
                ['2', '条被引用'],
                ['1', '条没引用'],
                ['1,204', '段资料库'],
              ].map(([value, label]) => (
                <div key={label} className="flex items-baseline gap-1.5">
                  <span className="font-sans text-section text-ink">{value}</span>
                  <span className="text-micro leading-tight text-muted/80">{label}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between font-sans text-micro uppercase tracking-[0.16em] text-muted/45">
              <span>browser retrieval</span>
              <span>cited answers</span>
            </div>
          </div>
        </div>
        <SpotlightRing />
      </div>
    </div>
  );
}

const LOCAL_ITEMS = [
  { icon: FolderKanban, label: '作品', detail: '项目 · 聊天 · 记忆' },
  { icon: KeyRound, label: '密钥', detail: '只在本机加密' },
  { icon: Cpu, label: '模型', detail: '权重留在浏览器' },
  { icon: UserRound, label: '访客', detail: '免登录工作区' },
] as const;

const CLOUD_ITEMS = [
  { icon: AtSign, label: '账号', detail: '一次登录 · 跨设备' },
  { icon: IdCard, label: '资料', detail: '昵称 · 头像 · 个签' },
  { icon: UsersRound, label: '联系人', detail: '用云端 UID 添加' },
  { icon: MessagesSquare, label: '会话', detail: '私聊 · 群聊 · 公告' },
] as const;

export function SlideSocial() {
  return (
    <div className="intro-slide-prose relative mx-auto flex min-h-full w-full max-w-[1200px] flex-col justify-center gap-5 px-4 md:px-0">
      <div
        data-slide-reveal="social-intro"
        className="flex items-center justify-between gap-4"
      >
        <Eyebrow>03 · 社交</Eyebrow>
        <span className="hidden font-sans text-micro uppercase tracking-[0.24em] text-[rgb(var(--paper))]/45 md:inline">
          local-first · cloud social
        </span>
      </div>

      <div
        data-spotlight=""
        className="grid grid-cols-1 overflow-hidden rounded-[36px] border border-[rgb(var(--pal-night-line))]/55 shadow-[0_50px_120px_-60px_rgba(0,0,0,0.9)] md:grid-cols-2"
      >
        <section
          data-slide-reveal="social-local"
          className="intro-paper intro-palette grain relative flex min-h-[440px] flex-col p-6 text-ink md:min-h-[470px] md:p-8"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-body font-semibold">
              <Monitor
                size={15}
                strokeWidth={1.7}
                className="text-[rgb(var(--accent))]"
              />
              本机
            </span>
            <span className="rounded-full border border-ink/10 bg-white/40 px-2.5 py-1 font-sans text-micro uppercase tracking-[0.14em] text-muted/75">
              local-first
            </span>
          </div>

          <h2 className="mt-6 text-[clamp(2rem,3.5vw,3.15rem)] font-semibold leading-[1.16] text-ink text-balance">
            作品留在本机，
          </h2>

          <div className="mt-6 grid grid-cols-1 gap-2">
            {LOCAL_ITEMS.map(({ icon: Icon, label, detail }) => (
              <div
                key={label}
                data-spotlight=""
                className="flex items-center gap-3 rounded-card border border-ink/10 bg-white/40 px-3.5 py-2.5"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control border border-white/75 bg-white/65 text-[rgb(var(--accent))]">
                  <Icon size={15} strokeWidth={1.7} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium leading-tight text-ink/85">
                    {label}
                  </span>
                  <span className="mt-0.5 block truncate font-sans text-micro tracking-wide text-muted/80">
                    {detail}
                  </span>
                </span>
                <SpotlightRing />
              </div>
            ))}
          </div>

          <div className="mt-auto flex items-center justify-between border-t border-ink/10 pt-4 font-sans text-micro uppercase tracking-[0.16em] text-muted/55">
            <span>local workspace</span>
            <span>guest ready</span>
          </div>
        </section>

        <section
          data-slide-reveal="social-cloud"
          className="intro-cloud-panel grain relative flex min-h-[440px] flex-col overflow-hidden p-6 text-[rgb(var(--paper))] md:min-h-[470px] md:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[rgb(var(--copper))]/15 blur-3xl"
          />
          <div className="relative flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-body font-semibold">
              <Cloud
                size={15}
                strokeWidth={1.7}
                className="text-[rgb(var(--copper))]"
              />
              云端账号
            </span>
            <span className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 font-sans text-micro uppercase tracking-[0.14em] text-[rgb(var(--paper))]/70">
              supabase
            </span>
          </div>

          <h2 className="relative mt-6 text-[clamp(2rem,3.5vw,3.15rem)] font-semibold leading-[1.16] text-[rgb(var(--paper))] text-balance">
            社交跟着账号。
          </h2>

          <div className="relative mt-6 grid grid-cols-1 gap-2">
            {CLOUD_ITEMS.map(({ icon: Icon, label, detail }) => (
              <div
                key={label}
                data-spotlight=""
                className="flex items-center gap-3 rounded-card border border-white/10 bg-white/[0.06] px-3.5 py-2.5"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control border border-white/10 bg-white/[0.08] text-[rgb(var(--copper))]">
                  <Icon size={15} strokeWidth={1.7} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium leading-tight text-[rgb(var(--paper))]/90">
                    {label}
                  </span>
                  <span className="mt-0.5 block truncate font-sans text-micro tracking-wide text-[rgb(var(--paper))]/65">
                    {detail}
                  </span>
                </span>
                <SpotlightRing />
              </div>
            ))}
          </div>

          <div className="relative mt-auto flex items-center justify-between border-t border-white/10 pt-4 font-sans text-micro uppercase tracking-[0.16em] text-[rgb(var(--paper))]/45">
            <span>cloud social</span>
            <span>cross-device</span>
          </div>
        </section>
        <SpotlightRing />
      </div>
    </div>
  );
}

export function SlideAbout() {
  return (
    <div className="intro-slide-prose relative mx-auto flex min-h-full w-full max-w-[1060px] flex-col justify-center gap-6 px-4 md:flex-col-reverse md:gap-4 md:px-0">
      <div
        data-slide-reveal="about-copy"
        className="mx-auto flex w-full max-w-[980px] flex-col gap-3 md:flex-row md:items-end md:justify-between"
      >
        <div>
          <Eyebrow>04 · 光标</Eyebrow>
          <h2 className="mt-3 text-[clamp(2.2rem,3.9vw,3.4rem)] font-semibold leading-[1.12] text-[rgb(var(--paper))] text-balance md:whitespace-nowrap">
            直接点，不只是说。
          </h2>
        </div>
        <span className="hidden font-sans text-micro uppercase tracking-[0.2em] text-[rgb(var(--paper))]/40 md:flex md:items-center md:gap-2">
          hover
          <span className="h-1 w-1 rounded-full bg-[rgb(var(--paper))]/20" />
          click
          <span className="h-1 w-1 rounded-full bg-[rgb(var(--paper))]/20" />
          confirm
        </span>
      </div>

      <div
        data-slide-reveal="about-system"
        className="relative mx-auto w-full max-w-[980px]"
      >
        <div
          aria-hidden="true"
          className="intro-console-glow pointer-events-none absolute -inset-x-8 -inset-y-6 rounded-[48px] blur-2xl"
        />
        <div
          data-spotlight=""
          className="intro-console-panel relative overflow-hidden rounded-[38px] border border-[rgb(var(--pal-night-line))]/70 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_40px_100px_-60px_rgba(0,0,0,0.95)]"
        >
          <div className="flex items-center justify-between gap-3 px-2 py-2">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5">
                {[0, 1, 2].map((dot) => (
                  <span
                    key={dot}
                    className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--paper))]/25"
                  />
                ))}
              </span>
              <span className="ml-1 font-sans text-micro tracking-wide text-[rgb(var(--paper))]/55">
                loomscape / home
              </span>
            </div>
            <span className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2 py-0.5 font-sans text-micro uppercase tracking-[0.12em] text-[rgb(var(--paper))]/60">
              <span className="h-1 w-1 rounded-full bg-[rgb(var(--copper))]" />
              live
            </span>
          </div>

          <div
            data-spotlight=""
            className="intro-paper intro-palette rounded-[26px] border border-[rgb(var(--line))]/65 p-4 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_30px_70px_-50px_rgba(0,0,0,0.65)]"
          >
            <HomePreview />
            <SpotlightRing />
          </div>

          <div className="flex items-center justify-between gap-3 px-2 py-2 font-sans text-micro uppercase tracking-[0.16em] text-[rgb(var(--paper))]/40">
            <span>cursor</span>
            <span>one task at a time</span>
          </div>
          <SpotlightRing />
        </div>
      </div>
    </div>
  );
}

/**
 * Cover screen. It answers "what is this" before the tour explains how it
 * works: brand, one sentence of positioning, and the two ways forward.
 */
export function SlideCover({ onEnter, onLearn }: { onEnter: () => void; onLearn: () => void }) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      data-cover=""
      className="relative mx-auto flex h-full w-full max-w-[1400px] flex-col items-center justify-center px-4 text-center md:px-8"
    >
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: EASE_WEAVE }}
        className="flex flex-col items-center"
      >
        <p className="font-sans text-micro uppercase tracking-[0.32em] text-[rgb(var(--copper))]/75">
          local-first · cloud social
        </p>

        <h1
          aria-label="LOOM SCAPE"
          style={{ wordSpacing: '0.16em' }}
          className="mt-4 whitespace-nowrap font-sans text-[clamp(2.5rem,12vw,8.5rem)] leading-[1.02] tracking-tight text-[rgb(var(--copper))]"
        >
          LOOM SCAPE
        </h1>

        <p className="mt-5 max-w-[46ch] text-large leading-[1.9] text-[rgb(var(--paper))]/80 text-pretty">
          文本、图像、影像、声音、故事与对话收在同一条时间线上；作品留在本机，
          登录后社交随账号跨设备同步，访客也能从本地开始。
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Button
            variant="primary"
            size="lg"
            onClick={onEnter}
            className="intro-primary-glow !bg-white/90 hover:!bg-white"
          >
            进入工作台
            <ArrowRight size={16} strokeWidth={1.8} />
          </Button>
          <Button
            variant="ghost"
            size="lg"
            onClick={onLearn}
            className="border border-white/20 bg-white/[0.06] px-5 text-[rgb(var(--paper))]/90 backdrop-blur-md hover:bg-white/15 hover:text-[rgb(var(--paper))]"
          >
            了解详情
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
