import { describe, expect, it } from 'vitest';
import { describeAppStatus } from '@/lib/runtime-status';

describe('describeAppStatus', () => {
  it('prioritises local-only mode and model loading over cloud state', () => {
    expect(
      describeAppStatus({ localOnly: true, loaded: true, online: true, loadingModel: 'Qwen' }),
    ).toMatchObject({ label: '纯本机', tone: 'local' });
    expect(
      describeAppStatus({ localOnly: false, loaded: true, online: true, loadingModel: 'Qwen', progress: 42.6 }),
    ).toMatchObject({ label: '准备模型', detail: 'Qwen 43%', tone: 'loading' });
  });

  it('separates cloud, local fallback and initial loading', () => {
    expect(describeAppStatus({ localOnly: false, loaded: true, online: true })).toMatchObject({
      label: '云端已连接',
      tone: 'cloud',
    });
    expect(describeAppStatus({ localOnly: false, loaded: true, online: false })).toMatchObject({
      label: '本机可用',
      tone: 'offline',
    });
    expect(describeAppStatus({ localOnly: false, loaded: false, online: false })).toMatchObject({
      label: '正在检查',
      tone: 'loading',
    });
  });
});
