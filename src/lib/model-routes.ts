/**
 * Single source of truth for cloud model IDs and their endpoints.
 *
 * A provider entry owns the endpoint; every model ID below is mapped to one
 * provider. Providers, defaults and API-key environment names all live here,
 * so moving a model to another endpoint only needs one edit (or one override
 * in the deployment environment for the key side).
 */

export type Channel = 'text' | 'image' | 'speech' | 'embedding' | 'vision';

export type WireShape =
  | 'openai-chat'
  | 'anthropic-chat'
  | 'google-chat'
  | 'openai-image'
  | 'stability'
  | 'openai-audio'
  | 'openai-embedding';

export type ModelProviderSource = 'open-source' | 'commercial' | 'custom';

export type ModelProvider = {
  id: string;
  label: string;
  baseUrl: string;
  shape: WireShape;
  note?: string;
  models: string[];
  /** Server-side key variables, most specific first. */
  envKeys: string[];
  source: ModelProviderSource;
};

export type ModelRoute = {
  channel: Channel;
  model: string;
  preset: string;
  providerLabel: string;
  baseUrl: string;
  shape: WireShape;
  envKeys: string[];
  source: ModelProviderSource;
};

export const MODEL_PROVIDERS: Record<Channel, ModelProvider[]> = {
  text: [
    {
      id: 'openai',
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      shape: 'openai-chat',
      models: ['gpt-4o-mini', 'gpt-4o', 'o4-mini'],
      envKeys: ['OPENAI_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'anthropic',
      label: 'Anthropic Claude',
      baseUrl: 'https://api.anthropic.com/v1',
      shape: 'anthropic-chat',
      note: 'Messages API，支持工具调用',
      models: ['claude-sonnet-4-5', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
      envKeys: ['ANTHROPIC_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'google',
      label: 'Google Gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      shape: 'google-chat',
      models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
      envKeys: ['GOOGLE_API_KEY', 'GEMINI_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'zhipu',
      label: '智谱 AI',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      shape: 'openai-chat',
      models: ['glm-4-plus', 'glm-4-air', 'glm-4-flash'],
      envKeys: ['ZHIPU_API_KEY', 'GLM_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      shape: 'openai-chat',
      models: ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'],
      envKeys: ['DEEPSEEK_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'siliconflow',
      label: '硅基流动 SiliconFlow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      shape: 'openai-chat',
      note: '开源模型聚合；DeepSeek、BGE、Kolors、FLUX、XingChenGSR、SenseVoice 可共用默认开源 Key',
      models: [
        'deepseek-ai/DeepSeek-V3.2',
        'deepseek-ai/DeepSeek-V3.1',
        'Qwen/Qwen3-32B',
        'Qwen/Qwen3-8B',
      ],
      envKeys: ['SILICONFLOW_API_KEY', 'OPEN_SOURCE_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'custom',
      label: '自建 / 兼容端点',
      baseUrl: '',
      shape: 'openai-chat',
      note: '任何兼容 /chat/completions 的服务',
      models: [],
      envKeys: [],
      source: 'custom',
    },
  ],
  image: [
    {
      id: 'openai-image',
      label: 'OpenAI Images',
      baseUrl: 'https://api.openai.com/v1',
      shape: 'openai-image',
      models: ['gpt-image-1', 'dall-e-3'],
      envKeys: ['OPENAI_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'siliconflow-image',
      label: '硅基流动 SiliconFlow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      shape: 'openai-image',
      note: '国内直连；Kolors 与 FLUX 都走 /images/generations',
      models: ['Kwai-Kolors/Kolors', 'black-forest-labs/FLUX.1-schnell'],
      envKeys: ['SILICONFLOW_API_KEY', 'OPEN_SOURCE_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'zhipu-image',
      label: '智谱 CogView',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      shape: 'openai-image',
      models: ['cogview-4', 'cogview-4-flash'],
      envKeys: ['ZHIPU_API_KEY', 'GLM_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'ark-image',
      label: '火山方舟 · 豆包 Seedream',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      shape: 'openai-image',
      note: '模型处填控制台里的推理接入点 ID',
      models: ['doubao-seedream-3-0-t2i-250415'],
      envKeys: ['ARK_API_KEY', 'DOUBAO_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'hunyuan-image',
      label: '腾讯混元 生图',
      baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
      shape: 'openai-image',
      models: ['hy-image-v3'],
      envKeys: ['HUNYUAN_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'stability',
      label: 'Stability AI',
      baseUrl: 'https://api.stability.ai',
      shape: 'stability',
      models: ['sd3.5-large', 'sd3.5-large-turbo', 'core'],
      envKeys: ['STABILITY_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'custom-image',
      label: '自建 / 兼容端点',
      baseUrl: '',
      shape: 'openai-image',
      models: [],
      envKeys: [],
      source: 'custom',
    },
  ],
  embedding: [
    {
      id: 'dashscope-embedding',
      label: '通义千问 Embedding',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      shape: 'openai-embedding',
      note: '国内直连，1024 维，适合中文作品库',
      models: ['text-embedding-v3', 'text-embedding-v4'],
      envKeys: ['DASHSCOPE_API_KEY', 'ALIYUN_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'siliconflow-embedding',
      label: '硅基流动 SiliconFlow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      shape: 'openai-embedding',
      note: 'BGE 系列适合中文作品库，可与默认开源 Key 共用',
      models: ['BAAI/bge-m3', 'BAAI/bge-large-zh-v1.5'],
      envKeys: ['SILICONFLOW_API_KEY', 'OPEN_SOURCE_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'zhipu-embedding',
      label: '智谱 Embedding',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      shape: 'openai-embedding',
      models: ['embedding-3'],
      envKeys: ['ZHIPU_API_KEY', 'GLM_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'jina-embedding',
      label: 'Jina AI',
      baseUrl: 'https://api.jina.ai/v1',
      shape: 'openai-embedding',
      note: '多语言，有免费额度',
      models: ['jina-embeddings-v3'],
      envKeys: ['JINA_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'hunyuan-embedding',
      label: '腾讯混元 Embedding',
      baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
      shape: 'openai-embedding',
      models: ['hunyuan-embedding'],
      envKeys: ['HUNYUAN_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'openai-embedding',
      label: 'OpenAI Embedding',
      baseUrl: 'https://api.openai.com/v1',
      shape: 'openai-embedding',
      models: ['text-embedding-3-small', 'text-embedding-3-large'],
      envKeys: ['OPENAI_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'custom-embedding',
      label: '自建 / 兼容端点',
      baseUrl: '',
      shape: 'openai-embedding',
      models: [],
      envKeys: [],
      source: 'custom',
    },
  ],
  speech: [
    {
      id: 'openai-audio',
      label: 'OpenAI Whisper',
      baseUrl: 'https://api.openai.com/v1',
      shape: 'openai-audio',
      models: ['whisper-1', 'gpt-4o-transcribe'],
      envKeys: ['OPENAI_API_KEY'],
      source: 'commercial',
    },
    {
      id: 'groq-audio',
      label: 'Groq Whisper',
      baseUrl: 'https://api.groq.com/openai/v1',
      shape: 'openai-audio',
      note: '速度最快，有免费额度',
      models: ['whisper-large-v3-turbo', 'whisper-large-v3'],
      envKeys: ['GROQ_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'siliconflow-audio',
      label: '硅基流动语音',
      baseUrl: 'https://api.siliconflow.cn/v1',
      shape: 'openai-audio',
      note: '支持 XingChenGSR、SenseVoice，兼容 /audio/transcriptions',
      models: ['XingChenAGI/XingChenGSR-V1.0', 'FunAudioLLM/SenseVoiceSmall'],
      envKeys: ['SILICONFLOW_API_KEY', 'OPEN_SOURCE_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'deepinfra-audio',
      label: 'DeepInfra Whisper',
      baseUrl: 'https://api.deepinfra.com/v1/openai',
      shape: 'openai-audio',
      models: ['openai/whisper-large-v3'],
      envKeys: ['DEEPINFRA_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'custom-audio',
      label: '自建 / 兼容端点',
      baseUrl: '',
      shape: 'openai-audio',
      models: [],
      envKeys: [],
      source: 'custom',
    },
  ],
  vision: [
    {
      id: 'siliconflow-vision',
      label: '硅基流动 SiliconFlow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      shape: 'openai-chat',
      note: 'PaddleOCR-VL 等视觉模型，走 /chat/completions',
      models: ['PaddlePaddle/PaddleOCR-VL-1.5'],
      envKeys: ['SILICONFLOW_API_KEY', 'OPEN_SOURCE_API_KEY'],
      source: 'open-source',
    },
    {
      id: 'custom-vision',
      label: '自建 / 兼容端点',
      baseUrl: '',
      shape: 'openai-chat',
      models: [],
      envKeys: [],
      source: 'custom',
    },
  ],
};

export const DEFAULT_MODEL_ROUTES: Record<Channel, string> = {
  text: 'gpt-4o-mini',
  image: 'Kwai-Kolors/Kolors',
  embedding: 'BAAI/bge-m3',
  speech: 'XingChenAGI/XingChenGSR-V1.0',
  vision: 'PaddlePaddle/PaddleOCR-VL-1.5',
};

export const MODEL_ROUTES: ModelRoute[] = (
  Object.entries(MODEL_PROVIDERS) as Array<[Channel, ModelProvider[]]>
).flatMap(([channel, providers]) =>
  providers.flatMap((provider) =>
    provider.models.map((model) => ({
      channel,
      model,
      preset: provider.id,
      providerLabel: provider.label,
      baseUrl: provider.baseUrl,
      shape: provider.shape,
      envKeys: provider.envKeys,
      source: provider.source,
    })),
  ),
);

export function providerFor(channel: Channel, preset: string): ModelProvider | undefined {
  return MODEL_PROVIDERS[channel].find((provider) => provider.id === preset);
}

export function findModelRoute(channel: Channel, model: string): ModelRoute | undefined {
  return MODEL_ROUTES.find((route) => route.channel === channel && route.model === model);
}

export function defaultRouteFor(channel: Channel): ModelRoute {
  const model = DEFAULT_MODEL_ROUTES[channel];
  const route = MODEL_ROUTES.find((item) => item.channel === channel && item.model === model);
  if (route) return route;
  const fallback = MODEL_ROUTES.find((item) => item.channel === channel);
  if (!fallback) throw new Error(`没有配置 ${channel} 模型路由`);
  return fallback;
}

export function defaultEndpointFor(channel: Channel): {
  preset: string;
  label: string;
  baseUrl: string;
  model: string;
  shape: WireShape;
} {
  const route = defaultRouteFor(channel);
  return {
    preset: route.preset,
    label: route.providerLabel,
    baseUrl: route.baseUrl,
    model: route.model,
    shape: route.shape,
  };
}
