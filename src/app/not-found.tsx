import Link from 'next/link';
import { Mark } from '@/components/brand';

export default function NotFound() {
  return (
    <main className="grid min-h-[100dvh] place-items-center bg-[rgb(var(--paper))] px-6">
      <div className="text-center">
        <Mark className="mx-auto h-10 w-10 text-ink/70" />
        <p className="mt-8 font-mono text-micro uppercase tracking-[0.36em] text-muted">404</p>
        <h1 className="mt-4 font-serif text-display text-ink">这一页还没有被织出来</h1>
        <p className="mt-3 text-body text-muted">链接可能已经移动，或者从来没存在过。</p>
        <Link
          href="/"
          className="mt-8 inline-flex h-11 items-center rounded-card bg-[rgb(var(--accent))] px-6 text-body text-[rgb(var(--surface))] shadow-[var(--shadow-accent)]"
        >
          回到首页
        </Link>
      </div>
    </main>
  );
}
