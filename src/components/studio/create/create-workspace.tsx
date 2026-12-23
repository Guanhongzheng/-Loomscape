'use client';

import { useEffect, useState } from 'react';
import {
  AudioLines,
  BookOpen,
  Clapperboard,
  Frame,
  PenLine,
  type LucideIcon,
} from 'lucide-react';
import { WorkbenchHeader } from '@/components/studio/workbench';
import type { CreateTab } from '@/lib/create-tabs';
import { cn } from '@/lib/cn';
import TextWorkbench from './text-workbench';
import ImageWorkbench from './image-workbench';
import VideoWorkbench from './video-workbench';
import VoiceWorkbench from './voice-workbench';
import StoryWorkbench from './story-workbench';

type TabDef = {
  id: CreateTab;
  label: string;
  icon: LucideIcon;
};

const TABS: TabDef[] = [
  {
    id: 'text',
    label: '文本',
    icon: PenLine,
  },
  {
    id: 'image',
    label: '图像',
    icon: Frame,
  },
  {
    id: 'video',
    label: '影像',
    icon: Clapperboard,
  },
  {
    id: 'voice',
    label: '声音',
    icon: AudioLines,
  },
  {
    id: 'story',
    label: '故事',
    icon: BookOpen,
  },
];

/**
 * Five tools that all start from a prompt and end in a file share one module:
 * the dock and the overview were listing them as five equal destinations,
 * which made the workspace read as a menu of pages rather than one studio.
 * Tabs switch the tool; only the active one is mounted, so drafts do not pile
 * up in memory.
 */
export function CreateWorkspace({ initialTab = 'text' }: { initialTab?: CreateTab }) {
  const [tab, setTab] = useState<CreateTab>(initialTab);

  // The route can change ?tab= while this workspace stays mounted (for
  // example when the AI cursor hands a selection to another tool).
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <WorkbenchHeader index="01" title="创作" />

      {/* One row on phones too: wrapping pushed 故事 onto a line of its own. */}
      <div
        role="tablist"
        aria-label="创作工具"
        className="no-scrollbar mb-5 flex shrink-0 gap-1.5 overflow-x-auto"
      >
        {TABS.map((row) => {
          const Icon = row.icon;
          const on = row.id === tab;
          return (
            <button
              key={row.id}
              type="button"
              role="tab"
              aria-selected={on}
              data-cursor-id={`create.tab.${row.id}`}
              data-cursor-label={row.label}
              onClick={() => setTab(row.id)}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-control border px-3.5 py-2 text-body transition-all duration-300 ease-weave',
                on
                  ? 'border-[rgb(var(--accent))]/20 bg-[rgb(var(--accent))] text-[rgb(var(--surface))] shadow-[var(--shadow-accent)]'
                  : 'border-transparent text-muted hover:border-white/55 hover:bg-white/25 hover:text-ink',
              )}
            >
              <Icon
                size={15}
                strokeWidth={1.7}
                className={on ? 'text-[rgb(var(--surface))]' : 'text-muted/80'}
              />
              {row.label}
            </button>
          );
        })}
      </div>

      <div key={tab} className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === 'text' ? <TextWorkbench /> : null}
        {tab === 'image' ? <ImageWorkbench /> : null}
        {tab === 'video' ? <VideoWorkbench /> : null}
        {tab === 'voice' ? <VoiceWorkbench /> : null}
        {tab === 'story' ? <StoryWorkbench /> : null}
      </div>
    </div>
  );
}
