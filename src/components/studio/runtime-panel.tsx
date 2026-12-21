'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Cpu, HardDrive, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/controls';
import { toast } from '@/components/ui/toast';
import { usePreferences } from '@/lib/preferences-store';
import {
  ALL_LOCAL_MODELS,
  findModel,
  formatBytes,
  useEngines,
  useModelRuntime,
} from '@/lib/engines';
import {
  runtimeInfo,
  scanModelCache,
  unloadModel,
} from '@/lib/local-runtime';
import { storageUsage } from '@/lib/storage';

type Snapshot = {
  cores: number;
  isolated: boolean;
  threads: number;
  webgpu: boolean;
  cacheFiles: number;
  cacheBytes: number;
  storageUsed: number;
  storageQuota: number;
};

export function RuntimePanel() {
  const prefs = useEngines((state) => state.prefs);
  const residents = useModelRuntime((state) => state.residents);
  const lowPower = usePreferences((state) => state.lowPower);
  const localOnly = usePreferences((state) => state.localOnly);
  const setLowPower = usePreferences((state) => state.setLowPower);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [unloading, setUnloading] = useState(false);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let alive = true;
    const info = runtimeInfo();
    void (async () => {
      const [cache, usage] = await Promise.all([
        scanModelCache(ALL_LOCAL_MODELS),
        storageUsage(),
      ]);
      let webgpu = false;
      try {
        const gpu = (navigator as unknown as {
          gpu?: { requestAdapter: () => Promise<unknown> };
        }).gpu;
        if (gpu) webgpu = Boolean(await gpu.requestAdapter());
      } catch {
        webgpu = false;
      }
      if (!alive) return;
      setSnapshot({
        cores: info.cores,
        isolated: info.isolated,
        threads: info.threads,
        webgpu,
        cacheFiles: Object.values(cache).reduce((sum, row) => sum + row.files, 0),
        cacheBytes: Object.values(cache).reduce((sum, row) => sum + row.bytes, 0),
        storageUsed: usage?.used ?? 0,
        storageQuota: usage?.quota ?? 0,
      });
    })();
    return () => {
      alive = false;
    };
  }, [tick]);

  const unloadAll = async () => {
    if (residents.length === 0) return;
    setUnloading(true);
    try {
      await unloadModel();
      toast('已释放常驻模型', 'success');
      refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : '释放模型失败', 'error');
    } finally {
      setUnloading(false);
    }
  };

  return (
    <div data-runtime-panel="">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat
          icon={<Cpu size={13} />}
          label="处理器"
          value={snapshot ? `${snapshot.cores} 核` : '读取中'}
          detail={snapshot ? `${snapshot.threads} 线程 · ${snapshot.isolated ? '已隔离' : '未隔离'}` : '正在读取'}
        />
        <Stat
          icon={<Cpu size={13} />}
          label="本地后端"
          value={snapshot ? (snapshot.webgpu ? 'WebGPU 可用' : 'WASM') : '检测中'}
          detail={`偏好：${prefs.backend} · ${prefs.profile}`}
        />
        <Stat
          icon={<HardDrive size={13} />}
          label="模型缓存"
          value={snapshot ? formatBytes(snapshot.cacheBytes) : '读取中'}
          detail={snapshot ? `${snapshot.cacheFiles} 个文件` : '正在读取'}
        />
        <Stat
          icon={<HardDrive size={13} />}
          label="本机存储"
          value={snapshot ? formatBytes(snapshot.storageUsed) : '读取中'}
          detail={
            snapshot && snapshot.storageQuota
              ? `配额 ${formatBytes(snapshot.storageQuota)}`
              : '浏览器估算'
          }
        />
      </div>

      {snapshot?.webgpu && prefs.backend === 'auto' ? (
        <p className="mt-3 text-micro leading-relaxed text-muted/65">
          检测到 WebGPU。当前自动偏好默认使用 WASM；可在「模型与连接 → 引擎」中手动选择 WebGPU 后端。
        </p>
      ) : null}

      <div className="mt-5 border-t border-white/35 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-small font-medium text-ink">常驻模型</p>
            <p className="mt-0.5 text-micro text-muted/65">
              {residents.length
                ? residents.map((row) => `${findModel(row.modelId)?.label ?? row.modelId} · ${formatBytes(row.peakMB * 1024 * 1024)}`).join(' / ')
                : '当前没有常驻模型'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/studio/settings/eval"
              className="inline-flex h-8 items-center rounded-lg border border-white/50 bg-white/20 px-3 text-meta text-muted transition-colors hover:text-ink"
            >
              模型评测
            </Link>
            <Button
              variant="soft"
              size="sm"
              disabled={residents.length === 0 || unloading}
              onClick={() => void unloadAll()}
            >
              <RefreshCw size={11} />
              {unloading ? '释放中' : '释放模型'}
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-4 border-t border-white/35 pt-4">
        <Switch
          checked={lowPower}
          onChange={setLowPower}
          label="低功耗模式"
          description="关闭织线 3D、背景极光与玻璃模糊，保留全部功能和当前配色。也可缓解低端设备或省电场景下的掉帧。"
        />
        {localOnly ? (
          <p className="mt-2 text-micro leading-relaxed text-muted/60">
            纯本机模式会暂停外部 AI 与云端社交；模型缓存与本地推理仍会按需使用内存。
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function LocalModePanel() {
  const localOnly = usePreferences((state) => state.localOnly);
  const setLocalOnly = usePreferences((state) => state.setLocalOnly);

  return (
    <div data-local-mode-panel="">
      <Switch
        checked={localOnly}
        onChange={setLocalOnly}
        label="纯本机模式"
        description="停用外部 AI 接口和云端社交；本地模型、RAG、作品与版本历史继续工作。"
      />
      <div className="mt-4 rounded-control border border-white/45 bg-white/15 px-3.5 py-3 text-meta leading-relaxed text-muted/75">
        <p>
          开启后，外部聊天、图像、嵌入、转写、模型探活和 AI 光标的云端规划会被拦截；协作与社交页不会连接云端工作区。
        </p>
        <p className="mt-1.5 text-muted/55">
          本地模型推理、本地知识库、作品时间线和版本历史仍然可用。需要恢复云端能力时，关闭上面的开关即可。
        </p>
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-control border border-white/45 bg-white/20 px-3 py-3 shadow-[var(--shadow-inset-sm)]">
      <p className="flex items-center gap-1.5 text-meta text-muted/70">
        {icon}
        {label}
      </p>
      <p className="mt-1.5 truncate text-section font-medium text-ink/90">{value}</p>
      <p className="mt-1 truncate text-micro text-muted/60">{detail}</p>
    </div>
  );
}
