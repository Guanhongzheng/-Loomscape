export type AppStatusTone = 'cloud' | 'local' | 'loading' | 'offline';

export type AppStatus = {
  label: string;
  detail: string;
  tone: AppStatusTone;
};

/**
 * One vocabulary for the shell, the sidebar and the mobile header. The four
 * states are intentionally about capability, not about adding more technical
 * words to the page: a local-only mode, a loading model, a configured cloud
 * path, and a fully local fallback.
 */
export function describeAppStatus(input: {
  localOnly: boolean;
  loaded: boolean;
  online: boolean;
  loadingModel?: string;
  progress?: number;
}): AppStatus {
  if (input.localOnly) {
    return {
      label: '纯本机',
      detail: '外部 AI 与云端社交已暂停',
      tone: 'local',
    };
  }
  if (input.loadingModel) {
    const progress = Math.max(0, Math.min(100, Math.round(input.progress ?? 0)));
    return {
      label: '准备模型',
      detail: `${input.loadingModel} ${progress}%`,
      tone: 'loading',
    };
  }
  if (!input.loaded) {
    return { label: '正在检查', detail: '读取连接配置', tone: 'loading' };
  }
  if (input.online) {
    return { label: '云端已连接', detail: '本机数据仍留在这台设备', tone: 'cloud' };
  }
  return { label: '本机可用', detail: '云端未连接', tone: 'offline' };
}

export function statusDotClass(tone: AppStatusTone): string {
  return tone === 'offline' || tone === 'loading'
    ? 'bg-[rgb(var(--copper))]'
    : 'bg-[rgb(var(--accent))]';
}
