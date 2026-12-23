'use client';

import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { PRESETS, type Endpoint } from '@/lib/providers';
import type { ProviderKeyStatus } from '@/lib/api';

const fieldLabel = 'mb-1.5 block text-meta text-muted';

/**
 * The cloud text endpoint form. State stays in the panel because the status
 * line above it ("云端 · 还没填密钥") is derived from the same draft; only the
 * four fields and their two buttons live here.
 */
export function CloudEndpointForm({
  draft,
  onChange,
  onSave,
  onTest,
  testing,
  ready,
  defaultKey,
}: {
  draft: Endpoint;
  onChange: (next: Endpoint) => void;
  onSave: () => void;
  onTest: () => void;
  testing: boolean;
  ready: boolean;
  defaultKey?: ProviderKeyStatus;
}) {
  const preset = PRESETS.text.find((item) => item.id === draft.preset);
  const hasValue = draft.apiKey.trim().length > 0;

  const patch = (next: Partial<Endpoint>) => onChange({ ...draft, ...next });

  return (
    <div className="rounded-control border border-white/45 bg-white/30 px-4 py-4 backdrop-blur-md">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <label className={fieldLabel}>服务商</label>
          <Select
            value={draft.preset}
            onChange={(event) => {
              const next = PRESETS.text.find((item) => item.id === event.target.value);
              if (!next) return;
              patch({
                preset: next.id,
                label: next.label,
                baseUrl: next.baseUrl,
                shape: next.shape,
                model: next.models[0] ?? draft.model,
              });
            }}
            className="h-9 text-small"
          >
            {PRESETS.text.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label className={fieldLabel}>模型</label>
          {preset && preset.models.length > 0 ? (
            <Select
              value={preset.models.includes(draft.model) ? draft.model : preset.models[0]}
              onChange={(event) => patch({ model: event.target.value })}
              className="h-9 text-small"
            >
              {preset.models.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              value={draft.model}
              onChange={(event) => patch({ model: event.target.value })}
              placeholder="model-id"
              className="h-9 font-mono text-small"
              spellCheck={false}
            />
          )}
        </div>

        <div>
          <label className={fieldLabel}>备用视觉模型（可选）</label>
          <Input
            value={draft.visionModel ?? ''}
            onChange={(event) => patch({ visionModel: event.target.value })}
            placeholder="外部视觉通道不可用时使用；留空则用上方模型"
            className="h-9 font-mono text-small"
            spellCheck={false}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label className="block text-meta text-muted">API Key</label>
            {defaultKey?.configured ? (
              <span className="rounded-full border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/8 px-1.5 py-0.5 text-micro text-[rgb(var(--accent))]">
                {defaultKey?.openSource ? '默认开源 Key' : '服务器默认 Key'}
              </span>
            ) : null}
          </div>
          <Input
            type="password"
            value={draft.apiKey}
            onChange={(event) => patch({ apiKey: event.target.value })}
            placeholder={
              defaultKey?.configured
                ? '留空使用服务器默认 Key'
                : draft.shape === 'anthropic-chat'
                  ? 'sk-ant-...'
                  : 'sk-...'
            }
            className="h-9 font-mono text-small"
            spellCheck={false}
            autoComplete="off"
          />
          {defaultKey?.env.length ? (
            <p className="mt-1 text-micro leading-relaxed text-muted/65">
              {defaultKey.configured
                ? hasValue
                  ? '服务器默认 Key 已配置；当前使用本机填写的 Key。'
                  : `服务器默认 Key 已配置（${defaultKey.source}）；留空即可使用。`
                : hasValue
                  ? '已填写本机 API Key；点击“保存并使用”后生效。'
                  : '未配置服务器默认 Key；直接填写上方 API Key 后保存即可使用。'}
            </p>
          ) : null}
        </div>

        <div>
          <label className={fieldLabel}>Base URL</label>
          <Input
            value={draft.baseUrl}
            onChange={(event) => patch({ baseUrl: event.target.value })}
            placeholder="https://api.example.com/v1"
            className="h-9 font-mono text-small"
            spellCheck={false}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" onClick={onSave}>
          <Check size={12} />
          保存并使用
        </Button>
        <Button variant="ghost" size="sm" onClick={onTest} disabled={testing || !ready}>
          {testing ? <Loader2 size={11} className="animate-spin" /> : null}
          测试连接
        </Button>
        <span className="text-meta text-muted/70">
          浏览器 Key 只写进本机 IndexedDB；留空时由服务器默认 Key 代发，服务端不落盘。
        </span>
      </div>
    </div>
  );
}
