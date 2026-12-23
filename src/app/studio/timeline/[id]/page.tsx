'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Clapperboard,
  Download,
  FileText,
  Image as ImageIcon,
  RotateCcw,
  Share2,
} from 'lucide-react';
import { AssetImage } from '@/components/asset-image';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { ShareToFriendDialog } from '@/components/studio/share-to-friend';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { listAssetsForProject, type Asset, type AssetKind } from '@/lib/assets';
import { describeError } from '@/lib/errors';
import {
  getProject,
  listProjectVersions,
  relativeTime,
  restoreProjectVersion,
  type Project,
  type ProjectVersion,
} from '@/lib/projects';
import { KIND_HREF, KIND_LABEL } from '@/lib/workbenches';
import { downloadProjectPack } from '@/lib/project-export';

const ASSET_ICONS: Record<AssetKind, typeof FileText> = {
  image: ImageIcon,
  audio: AudioLines,
  video: Clapperboard,
  file: FileText,
};

const ASSET_LABEL: Record<AssetKind, string> = {
  image: '图像',
  audio: '声音',
  video: '影像',
  file: '文件',
};

function assetSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ProjectTimelinePage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const { user, ready } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [versions, setVersions] = useState<ProjectVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user || !id) return;
    setLoading(true);
    try {
      const next = await getProject(id);
      if (!next || next.owner !== user.id) {
        setProject(null);
        setMissing(true);
        return;
      }
      const [assetRows, versionRows] = await Promise.all([
        listAssetsForProject(id),
        listProjectVersions(id),
      ]);
      setProject(next);
      setAssets(assetRows);
      setVersions(versionRows);
      setMissing(false);
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    if (!ready) return;
    void load();
  }, [load, ready]);

  const exportPack = async () => {
    if (!project) return;
    setExporting(true);
    try {
      await downloadProjectPack(project.id);
      toast('项目包已导出', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setExporting(false);
    }
  };

  const restore = async (versionId: string) => {
    const version = versions.find((row) => row.id === versionId);
    const when = version
      ? new Date(version.savedAt).toLocaleString('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
    if (
      !(await confirmDialog({
        title: '恢复历史版本',
        description: `恢复「${version?.title ?? '这个版本'}」${when ? `（${when}）` : ''}？当前状态会先保存为新的历史版本，不会丢失。`,
        confirmLabel: '恢复',
      }))
    ) {
      return;
    }
    setRestoring(versionId);
    try {
      const restored = await restoreProjectVersion(versionId);
      if (!restored) throw new Error('这个版本已经不存在');
      toast('已恢复到该版本，当前状态也进入了历史', 'success');
      await load();
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setRestoring(null);
    }
  };

  if (loading) {
    return (
      <div>
        <WorkbenchHeader index="05" title="项目时间线" description="正在读取本机版本历史…" />
        <div className="skeleton h-44 rounded-card" />
      </div>
    );
  }

  if (missing || !project) {
    return (
      <div>
        <WorkbenchHeader index="05" title="项目时间线" description="这件作品可能已经被删除。" />
        <EmptyState
          title="没有找到这件作品"
          description="它可能已被删除，或者备份还没有恢复到这台设备。"
          action={
            <ButtonLink href="/studio/timeline" variant="outline" size="sm">
              返回时间线
            </ButtonLink>
          }
        />
      </div>
    );
  }

  const projectHref = KIND_HREF[project.kind] ?? '/studio/create';

  return (
    <div data-project-timeline={project.id}>
      <WorkbenchHeader
        index="05"
        title={project.title}
        description={project.summary || '本机作品的版本与素材时间线。'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="soft" size="sm" onClick={() => setShareOpen(true)}>
              <Share2 size={13} />
              分享给好友
            </Button>
            <ButtonLink href="/studio/timeline" variant="outline" size="sm">
              <ArrowLeft size={13} />
              返回时间线
            </ButtonLink>
          </div>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Panel title="项目" hint="保存在这台设备的 IndexedDB">
            <h2 className="font-serif text-title text-ink">{project.title}</h2>
            <p className="mt-2 text-body text-ink/80">
              {project.summary || '这件作品还没有摘要。'}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-meta text-muted/65">
              <span className="rounded-full border border-white/45 bg-white/25 px-2.5 py-1">
                {KIND_LABEL[project.kind] ?? project.kind}
              </span>
              {project.shared ? (
                <span className="rounded-full border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/10 px-2.5 py-1 text-[rgb(var(--accent))]">
                  共享自 @{project.shared.ownerHandle}
                </span>
              ) : null}
              <span>创建于 {relativeTime(project.createdAt)}</span>
              <span>更新于 {relativeTime(project.updatedAt)}</span>
              <span>素材 {assets.length} 个</span>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <ButtonLink href={projectHref} variant="primary" size="sm">
                继续创作
                <ArrowRight size={13} />
              </ButtonLink>
              <ButtonLink href="/studio/settings" variant="outline" size="sm">
                备份与本地数据
              </ButtonLink>
              <Button
                variant="soft"
                size="sm"
                disabled={exporting}
                onClick={() => void exportPack()}
              >
                <Download size={13} />
                {exporting ? '正在打包…' : '导出项目'}
              </Button>
            </div>
          </Panel>

          <Panel title="素材" hint={assets.length ? `${assets.length} 个素材` : '暂无素材'}>
            {assets.length === 0 ? (
              <p className="text-small leading-relaxed text-muted/75">
                这件作品还没有登记素材。以后从图像或媒体工具保存的内容会出现在这里。
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {assets.map((asset) => {
                  const Icon = ASSET_ICONS[asset.kind];
                  return (
                    <div
                      key={asset.id}
                      className="overflow-hidden rounded-control border border-white/45 bg-white/20"
                    >
                      {asset.kind === 'image' ? (
                        <AssetImage
                          assetId={asset.id}
                          alt={asset.title}
                          className="aspect-[4/3] w-full object-cover"
                        />
                      ) : (
                        <div className="grid aspect-[4/3] w-full place-items-center text-[rgb(var(--copper))]">
                          <Icon size={24} strokeWidth={1.5} />
                        </div>
                      )}
                      <div className="px-2.5 py-2">
                        <p className="truncate text-meta text-ink/85">{asset.title}</p>
                        <p className="mt-0.5 text-micro text-muted/65">
                          {ASSET_LABEL[asset.kind]} · {assetSize(asset.size)}
                        </p>
                        {asset.source ? (
                          <p className="mt-0.5 truncate text-micro text-muted/55">{asset.source}</p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <aside className="space-y-5">
          <Panel title="版本历史" hint="每次保存都会留下上一版">
            {versions.length === 0 ? (
              <p className="text-small leading-relaxed text-muted/75">
                还没有历史版本。再保存一次同一件作品，旧版本就会留在这里。
              </p>
            ) : (
              <ol className="space-y-2.5">
                {versions.map((version) => (
                  <li
                    key={version.id}
                    className="rounded-control border border-white/45 bg-white/20 px-3 py-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-small text-ink/85">{version.title}</p>
                        <p className="mt-1 text-micro text-muted/65">
                          {new Date(version.savedAt).toLocaleString('zh-CN', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                      <Button
                        variant="soft"
                        size="sm"
                        disabled={restoring !== null}
                        onClick={() => void restore(version.id)}
                        className="shrink-0"
                      >
                        <RotateCcw size={11} />
                        {restoring === version.id ? '恢复中' : '恢复'}
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-4 text-micro leading-relaxed text-muted/60">
              恢复历史版本前，当前状态会先保存为新的历史版本，不会丢失。
            </p>
          </Panel>
        </aside>
      </div>

      <ShareToFriendDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        payload={{
          kind: 'project',
          title: project.title,
          summary: project.summary,
          data: { projectKind: project.kind, payload: project.payload },
        }}
      />
    </div>
  );
}
