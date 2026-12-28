// Shared by the Docusaurus page and the Node-only price readers.
export const eciUrl = 'https://epoch.ai/eci';
export const eciFile = 'https://epoch.ai/data/eci_scores.csv';

export const families = {
  GPT: {
    company: 'OpenAI', logo: 'openai', ttl: ['30m', '12h'], min: 1024,
    usd: 'https://developers.openai.com/api/docs/pricing',
    cache: 'https://developers.openai.com/api/docs/guides/prompt-caching',
    note: '采用标准档。12 小时写入适用于 Responses API。',
  },
  Claude: {
    company: 'Anthropic', logo: 'claude', ttl: ['5m', '1h'], min: 512,
    usd: 'https://platform.claude.com/docs/en/about-claude/pricing',
    cache: 'https://platform.claude.com/docs/en/build-with-claude/prompt-caching',
    note: '采用 Claude API 标准价格，命中并刷新缓存只计一次读取费。',
  },
  Gemini: {
    company: 'Google', logo: 'gemini', min: 4096,
    usd: 'https://aistudio.google.com/docs/pricing',
    cache: 'https://aistudio.google.com/docs/caching',
    note: '采用付费标准档的隐式缓存，无存储费。',
  },
  Kimi: {
    company: 'Moonshot AI · 月之暗面', logo: 'kimi', ttl: ['5m', '1h'],
    usd: 'https://platform.kimi.ai/docs/pricing/chat',
    cny: 'https://platform.kimi.com/docs/pricing/chat',
    cache: 'https://platform.kimi.ai/docs/guide/context-caching',
    note: 'K3 系列自动缓存重复前缀。命中后免费续期。',
  },
  GLM: {
    company: 'Z.ai · 智谱', logo: 'zhipu',
    usd: 'https://docs.z.ai/guides/overview/pricing',
    cny: 'https://docs.bigmodel.cn/cn/guide/start/pricing',
    cache: 'https://docs.z.ai/guides/capabilities/cache',
    note: '自动缓存。价目表将缓存存储列为限时免费，未单列写入费，按未命中输入价估算。',
  },
  MiniMax: {
    company: 'MiniMax · 稀宇科技', logo: 'minimax',
    usd: 'https://platform.minimax.io/docs/pricing/overview',
    cny: 'https://platform.minimaxi.com/docs/pricing/overview',
    cache: 'https://platform.minimax.io/docs/api-reference/text-prompt-caching',
    note: '采用官方普通推理档，不含高速版及美国托管溢价。官网只单列缓存读取价，写入按普通输入估算。',
  },
  DeepSeek: {
    company: 'DeepSeek · 深度求索', logo: 'deepseek',
    usd: 'https://api-docs.deepseek.com/quick_start/pricing/',
    cny: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/',
    cache: 'https://api-docs.deepseek.com/guides/kv_cache/',
    note: '北京时间周一至周五 09:00–12:00、14:00–18:00 为高峰，中国法定节假日除外。其余时段采用空闲价。缓存未命中按普通输入计费。',
  },
  Qwen: {
    company: 'Alibaba · 通义千问', logo: 'qwen', ttl: ['5m', '1h'], min: 1024,
    usd: 'https://docs.qwencloud.com/developer-guides/getting-started/pricing',
    cny: 'https://platform.qianwenai.com/docs/developer-guides/getting-started/pricing',
    cache: 'https://help.aliyun.com/zh/model-studio/explicit-cache-qwen4',
    note: '国际站采用新加坡 International 报价，中国站采用百炼北京地域报价。按显式缓存创建计写入，隐式命中与显式读取同价。',
  },
  HY: {
    company: 'Tencent · 腾讯混元', logo: 'hunyuan',
    usd: 'https://www.tencentcloud.com/document/product/1300/78937',
    cny: 'https://cloud.tencent.com/document/product/1823/130055',
    note: '采用腾讯云 TokenHub 后付费目录价。仅命中部分按缓存价计费，未单列写入费。',
  },
};
