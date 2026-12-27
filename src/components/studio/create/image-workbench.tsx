'use client';

import { useEffect, useRef, useState } from 'react';
import { Aperture, Download, Loader2, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, Panel } from '@/components/studio/workbench';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { channelReady, useEndpoints } from '@/lib/endpoint-store';
import { requestImages } from '@/lib/api';
import { renderOfflineArtwork } from '@/lib/demo';
import { compressVariants, downloadDataUrl } from '@/lib/image-utils';
import { callCount, imagesPerCall, MAX_IMAGES } from '@/lib/image-limits';
import { deleteAsset, saveAssetFromDataUrl } from '@/lib/assets';
import { opaqueId } from '@/lib/id';
import { AssetImage } from '@/components/asset-image';
import { listRecentProjects, relativeTime, saveProject, type Project } from '@/lib/projects';
import { getPref, setPref } from '@/lib/db';
import { useCursorHandoff } from '@/lib/cursor/handoff';

type Aspect = '1:1' | '4:3' | '3:4' | '16:9';

const ASPECTS: Array<{ value: Aspect; label: string }> = [
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
];

const API_SIZE: Record<Aspect, string> = {
  '1:1': '1024x1024',
  '4:3': '1536x1024',
  '3:4': '1024x1536',
  '16:9': '1536x1024',
};

const LOCAL_SIZE: Record<Aspect, [number, number]> = {
  '1:1': [896, 896],
  '4:3': [1024, 768],
  '3:4': [768, 1024],
  '16:9': [1152, 648],
};

const ASPECT_CLASS: Record<Aspect, string> = {
  '1:1': 'aspect-square',
  '4:3': 'aspect-[4/3]',
  '3:4': 'aspect-[3/4]',
  '16:9': 'aspect-[16/9]',
};

const IMAGE_DRAFT_PREFIX = 'loomscape:image-draft:v1:';
const PROMPT_MIN_ROWS = 2;
const PROMPT_MAX_HEIGHT = 200;

/**
 * Grow with content (both typed newlines and soft-wrapped lines) up to a fixed
 * ceiling. Past the ceiling the field scrolls internally instead of pushing
 * the page out of its viewport.
 */
function useAutoGrowPrompt(
  ref: { current: HTMLTextAreaElement | null },
  value: string,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const measureTarget = el.parentElement ?? el;
    let lastWidth = measureTarget.clientWidth;

    const fit = () => {
      const styles = window.getComputedStyle(el);
      const lineHeight = Number.parseFloat(styles.lineHeight) || 21;
      const padding =
        (Number.parseFloat(styles.paddingTop) || 0) +
        (Number.parseFloat(styles.paddingBottom) || 0);
      const border =
        (Number.parseFloat(styles.borderTopWidth) || 0) +
        (Number.parseFloat(styles.borderBottomWidth) || 0);
      const minHeight = lineHeight * PROMPT_MIN_ROWS + padding + border;

      el.style.overflowY = 'hidden';
      el.style.height = 'auto';
      const contentHeight = el.scrollHeight + border;
      const nextHeight = Math.min(Math.max(contentHeight, minHeight), PROMPT_MAX_HEIGHT);
      el.style.height = `${nextHeight}px`;
      el.style.overflowY = contentHeight > PROMPT_MAX_HEIGHT ? 'auto' : 'hidden';
    };

    fit();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', fit);
      return () => window.removeEventListener('resize', fit);
    }

    const observer = new ResizeObserver(() => {
      if (measureTarget.clientWidth === lastWidth) return;
      lastWidth = measureTarget.clientWidth;
      fit();
    });
    observer.observe(measureTarget);
    return () => observer.disconnect();
  }, [ref, value]);
}

type Shot = { id: string; src: string; mode: 'live' | 'offline'; prompt: string };

function reviveShots(value: unknown): Shot[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Partial<Shot>;
      if (typeof row.id !== 'string' || typeof row.src !== 'string' || !row.src) return [];
      if (row.mode !== 'live' && row.mode !== 'offline') return [];
      return [
        {
          id: row.id,
          src: row.src,
          mode: row.mode,
          prompt: typeof row.prompt === 'string' ? row.prompt : '',
        },
      ];
    })
    .slice(0, MAX_IMAGES);
}

export default function ImageWorkbench() {
  const { user } = useAuth();
  const endpoints = useEndpoints((state) => state.endpoints);
  const health = useEndpoints((state) => state.health);
  const live = channelReady({ endpoints, health }, 'image');

  const [prompt, setPrompt] = useState('');
  const [aspect, setAspect] = useState<Aspect>('1:1');
  const [count, setCount] = useState('2');
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const [archive, setArchive] = useState<Project[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [shotsReady, setShotsReady] = useState(false);
  const shotsTouchedRef = useRef(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const ownerId = user?.id ?? null;
  const draftKey = ownerId ? `${IMAGE_DRAFT_PREFIX}${ownerId}` : null;

  useAutoGrowPrompt(promptRef, prompt);

  // CogView and Stability return one image per request, so "4 张" is four calls.
  const perCall = imagesPerCall(endpoints.image);
  const calls = callCount(endpoints.image, Number(count));

  useEffect(() => {
    if (!user) return;
    listRecentProjects(user.id, 'image', 6)
      .then((rows) => setArchive(rows))
      .catch(() => setArchive([]));
  }, [user]);

  useEffect(() => {
    if (!draftKey) {
      setDraftReady(false);
      return;
    }
    setDraftReady(false);
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as {
          prompt?: unknown;
          aspect?: unknown;
          count?: unknown;
        };
        if (typeof draft.prompt === 'string') setPrompt(draft.prompt);
        if (ASPECTS.some((item) => item.value === draft.aspect)) {
          setAspect(draft.aspect as Aspect);
        }
        if (draft.count === '1' || draft.count === '2' || draft.count === '4') {
          setCount(draft.count);
        }
      }
    } catch {
      // Ignore a corrupt draft; the controls keep their defaults.
    }
    setDraftReady(true);
  }, [draftKey]);

  useEffect(() => {
    if (!ownerId) {
      setShotsReady(false);
      return;
    }
    shotsTouchedRef.current = false;
    let alive = true;
    void getPref<{ shots?: unknown }>(`image-draft:v1:${ownerId}`, {})
      .then((saved) => {
        if (!alive) return;
        const restored = reviveShots(saved.shots);
        if (!shotsTouchedRef.current && restored.length) setShots(restored);
        setShotsReady(true);
      })
      .catch(() => {
        if (alive) setShotsReady(true);
      });
    return () => {
      alive = false;
    };
  }, [ownerId]);

  useCursorHandoff('image', (handoff) => {
    setPrompt(handoff.prompt);
    toast('提示词已填入', 'success');
  });

  useEffect(() => {
    if (!draftKey || !draftReady) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          draftKey,
          JSON.stringify({ prompt, aspect, count, savedAt: Date.now() }),
        );
      } catch {
        // A full storage quota should not stop the generation controls.
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftKey, draftReady, prompt, aspect, count]);

  useEffect(() => {
    if (!ownerId || !shotsReady) return;
    const timer = window.setTimeout(() => {
      void setPref(`image-draft:v1:${ownerId}`, { shots, savedAt: Date.now() }).catch(
        () => undefined,
      );
    }, 450);
    return () => window.clearTimeout(timer);
  }, [ownerId, shotsReady, shots]);

  const generate = async () => {
    const brief = prompt.trim();
    if (brief.length < 2) {
      toast('写一句画面描述', 'error');
      return;
    }
    if (busy) return;

    setBusy(true);
    try {
      if (live) {
        const wanted = Number(count);
        const images = await requestImages({
          endpoint: endpoints.image,
          prompt: brief,
          size: API_SIZE[aspect],
          count: wanted,
        });
        shotsTouchedRef.current = true;
        setShots(
          images.map((image, index) => ({
            id: `shot_${Date.now()}_${index}`,
            src: image.dataUrl ?? image.url ?? '',
            mode: 'live' as const,
            prompt: brief,
          })),
        );
        // The route loops for single-image models, so a shortfall means the
        // upstream really did refuse — say it instead of leaving a gap.
        if (images.length < wanted) {
          toast(`上游只返回 ${images.length} 张`, 'error');
        }
      } else {
        const [width, height] = LOCAL_SIZE[aspect];
        const total = Number(count);
        const next: Shot[] = [];
        for (let i = 0; i < total; i += 1) {
          const src = renderOfflineArtwork(`${brief}#${i}`, width, height);
          if (src) {
            next.push({ id: `shot_${Date.now()}_${i}`, src, mode: 'offline', prompt: brief });
          }
        }
        shotsTouchedRef.current = true;
        setShots(next);
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : '生成失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const keep = async (shot: Shot) => {
    if (!user) return;
    let assetId: string | undefined;
    try {
      const projectId = opaqueId('image');
      const [full, preview] = await compressVariants(shot.src, [
        { maxWidth: 640, quality: 0.82 },
        { maxWidth: 200, quality: 0.7 },
      ]);
      const asset = await saveAssetFromDataUrl({
        owner: user.id,
        projectId,
        kind: 'image',
        title: shot.prompt,
        dataUrl: full,
        prompt: shot.prompt,
        source: shot.mode === 'live' ? endpoints.image.model : 'local canvas',
      });
      assetId = asset.id;
      const record = await saveProject({
        id: projectId,
        owner: user.id,
        kind: 'image',
        title: shot.prompt,
        summary: `${aspect} · ${shot.mode === 'live' ? '服务生成' : '程序化构图'}`,
        // The preview keeps legacy list/cursor consumers useful without
        // copying the full image into every project record.
        payload: { prompt: shot.prompt, aspect, src: preview, assetId: asset.id, mode: shot.mode },
      });
      setArchive((rows) => [record, ...rows].slice(0, 6));
      toast('已存入作品库', 'success');
    } catch {
      if (assetId) await deleteAsset(assetId).catch(() => undefined);
      toast('保存失败，可能是存储空间不足', 'error');
    }
  };

  const drop = async (id: string) => {
    const title = archive.find((row) => row.id === id)?.title ?? '这件作品';
    const ok = await confirmDialog({
      title: '删除归档画面',
      description: `删除「${title}」和它的素材？此操作不可撤销。`,
      confirmLabel: '删除',
      danger: true,
    });
    if (!ok) return;
    const { deleteProject } = await import('@/lib/projects');
    await deleteProject(id);
    setArchive((rows) => rows.filter((row) => row.id !== id));
    toast('作品已删除', 'success');
  };

  return (
    <div className="lg:h-full lg:min-h-0">
      <div className="grid grid-cols-1 gap-5 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <div className="min-h-0 space-y-5 lg:flex lg:h-full lg:flex-col lg:gap-5 lg:space-y-0 lg:overflow-y-auto lg:pr-1">
          <Panel title="描述" className="shrink-0">
            <Textarea
              ref={promptRef}
              rows={PROMPT_MIN_ROWS}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="例如：亚麻质感的织物特写，侧逆光，冷灰与铜色，极简构图"
              data-cursor-id="create.prompt"
              data-cursor-label="图像提示词"
            />

            <div className="mt-4 space-y-4">
              <div>
                <div className="mb-2 text-small font-medium tracking-wide text-muted">比例</div>
                <Segmented
                  size="sm"
                  value={aspect}
                  onChange={(next) => setAspect(next)}
                  options={ASPECTS}
                />
              </div>

              <div>
                <div className="mb-2 text-small font-medium tracking-wide text-muted">数量</div>
                <Segmented
                  size="sm"
                  value={count}
                  onChange={(next) => setCount(next)}
                  options={[
                    { value: '1', label: '1 张' },
                    { value: '2', label: '2 张' },
                    { value: '4', label: '4 张' },
                  ]}
                />
              </div>
            </div>

            <Button
              variant="primary"
              size="md"
              className="mt-6 w-full"
              onClick={generate}
              disabled={busy}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Aperture size={14} />}
              {busy ? '正在出图' : '生成'}
            </Button>

            <p className="mt-3 text-meta leading-relaxed text-muted/70">
              {live
                ? perCall < MAX_IMAGES
                  ? `${endpoints.image.model} 每次只出 ${perCall} 张：选 ${count} 张会调用 ${calls} 次，按 ${calls} 次计费。`
                  : `使用 ${endpoints.image.model}，单次最多 ${MAX_IMAGES} 张。`
                : '未配置图像端点：画布由本地程序化生成，适合先定构图与色调。'}
            </p>
          </Panel>

          <Panel
            title="归档"
            className="lg:flex lg:min-h-[100px] lg:flex-1 lg:flex-col"
            bodyClassName="lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
          >
            {archive.length === 0 ? (
              <p className="text-small text-muted/75">还没有归档的画面。</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {archive.map((item) => {
                  const payload = item.payload as { src?: string; assetId?: string };
                  return (
                    <div key={item.id} className="relative overflow-hidden rounded-lg">
                      {payload.assetId || payload.src ? (
                        <AssetImage
                          assetId={payload.assetId}
                          fallbackSrc={payload.src}
                          alt={item.title}
                          className="aspect-square w-full object-cover"
                        />
                      ) : (
                        <div className="aspect-square w-full bg-[rgb(var(--sunken))]" />
                      )}
                      <button
                        type="button"
                        onClick={() => drop(item.id)}
                        aria-label="删除归档画面"
                        className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-md bg-[rgb(var(--paper))]/85 text-muted backdrop-blur transition-colors hover:text-[#a24a3f]"
                      >
                        <Trash2 size={12} />
                      </button>
                      {item.shared ? (
                        <span className="absolute left-1 top-1 rounded-md bg-[rgb(var(--paper))]/90 px-1.5 py-0.5 text-micro text-[rgb(var(--accent))] shadow">
                          共享
                        </span>
                      ) : null}
                      <div className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-[rgba(20,16,28,0.8)] to-transparent px-2 pb-1.5 pt-6 text-micro text-white/85">
                        {relativeTime(item.updatedAt)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <Panel
          title="画布"
          hint={shots.length ? `${shots.length} 张` : '等待生成'}
          bodyClassName="flex min-h-0 flex-1 flex-col overflow-y-auto p-5"
          className="flex min-h-[420px] flex-col lg:h-full lg:min-h-0"
        >
          {busy ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {Array.from({ length: Number(count) }).map((_, index) => (
                <div
                  key={index}
                  className={`skeleton rounded-control ${ASPECT_CLASS[aspect]}`}
                  style={{ animationDelay: `${index * 120}ms` }}
                />
              ))}
            </div>
          ) : shots.length === 0 ? (
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <div className="w-full">
                <EmptyState title="画布是空的" />
              </div>
            </div>
          ) : (
            <div
              className={`grid gap-4 ${
                shots.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {shots.map((shot) => (
                <figure key={shot.id} className="overflow-hidden rounded-control border border-white/40 bg-white/20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shot.src}
                    alt={shot.prompt}
                    className={`w-full object-cover ${ASPECT_CLASS[aspect]}`}
                  />
                  <figcaption className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="text-meta text-muted/75">
                      {shot.mode === 'live' ? '云端生成' : '本机生成'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => downloadDataUrl(shot.src, `loomscape-${Date.now()}.png`)}
                      >
                        <Download size={12} />
                        下载
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => keep(shot)}>
                        <Save size={12} />
                        保存
                      </Button>
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
