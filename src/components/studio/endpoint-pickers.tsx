'use client';

import { useState } from 'react';
import { Input, Select } from '@/components/ui/field';
import {
  defaultRouteFor,
  type Channel,
  type ModelProviderSource,
} from '@/lib/model-routes';
import { PRESETS, presetFor } from '@/lib/providers';
import { cn } from '@/lib/cn';

const SOURCE_LABEL: Record<ModelProviderSource, string> = {
  commercial: '官方 / 商业',
  'open-source': '开源 / 聚合',
  custom: '自建 / 兼容',
};

const SOURCE_ORDER: ModelProviderSource[] = ['commercial', 'open-source', 'custom'];
const CUSTOM_MODEL = '__custom_model__';

/**
 * Provider choices are grouped by source and put the route's current default
 * first, so a channel does not open on a list sorted like an implementation
 * detail. The default marker also makes the stock route visible in the UI.
 */
export function ProviderSelect({
  channel,
  value,
  onChange,
  className,
}: {
  channel: Channel;
  value: string;
  onChange: (presetId: string) => void;
  className?: string;
}) {
  const defaultPreset = defaultRouteFor(channel)?.preset;
  const groups = SOURCE_ORDER.map((source) => {
    const items = PRESETS[channel]
      .filter((provider) => provider.source === source)
      .sort((a, b) => Number(b.id === defaultPreset) - Number(a.id === defaultPreset));
    return { source, items, default: items.some((item) => item.id === defaultPreset) };
  }).sort((a, b) => Number(b.default) - Number(a.default));

  return (
    <Select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn('h-9 text-small', className)}
      aria-label="选择服务商"
    >
      {groups.map((group) =>
        group.items.length ? (
          <optgroup key={group.source} label={SOURCE_LABEL[group.source]}>
            {group.items.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
                {provider.id === defaultPreset ? '（默认）' : ''}
              </option>
            ))}
          </optgroup>
        ) : null,
      )}
    </Select>
  );
}

export function ProviderNote({
  channel,
  presetId,
}: {
  channel: Channel;
  presetId: string;
}) {
  const provider = presetFor(channel, presetId);
  if (!provider?.note) return null;
  return (
    <p className="mt-1 text-micro leading-relaxed text-muted/70">{provider.note}</p>
  );
}

/**
 * A known model is a select; "自定义模型…" reveals a free-form ID for
 * providers whose model list is only a hint or for proxy deployments.
 */
export function ModelPicker({
  models,
  value,
  onChange,
  placeholder = 'model-id',
  className,
}: {
  models: string[];
  value: string;
  onChange: (model: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [custom, setCustom] = useState(
    models.length === 0 || (value.trim().length > 0 && !models.includes(value)),
  );

  if (models.length === 0) {
    return (
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={cn('h-9 font-mono text-small', className)}
        spellCheck={false}
      />
    );
  }

  const selected = custom ? CUSTOM_MODEL : models.includes(value) ? value : models[0];

  return (
    <div className="space-y-1.5">
      <Select
        value={selected}
        onChange={(event) => {
          if (event.target.value === CUSTOM_MODEL) {
            setCustom(true);
            return;
          }
          setCustom(false);
          onChange(event.target.value);
        }}
        className={cn('h-9 font-mono text-small', className)}
        aria-label="选择模型"
      >
        {models.map((model) => (
          <option key={model} value={model}>
            {model}
          </option>
        ))}
        <option value={CUSTOM_MODEL}>自定义模型…</option>
      </Select>
      {custom ? (
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className={cn('h-9 font-mono text-small', className)}
          spellCheck={false}
          aria-label="自定义模型 ID"
        />
      ) : null}
    </div>
  );
}
