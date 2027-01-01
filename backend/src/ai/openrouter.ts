import { ApiError } from '../problem.js';

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_OPENROUTER_MODEL = 'openai/gpt-4.1-mini';
export const DEFAULT_FALLBACK_MODELS = ['google/gemini-2.5-flash-lite', 'openai/gpt-4o-mini'];
const MODEL_RE = /^[a-zA-Z0-9._:/-]{2,120}$/;

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenRouterCallOptions {
  messages: OpenRouterMessage[];
  model?: string;
  apiKey?: string;
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  referer?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface OpenRouterResult {
  content: string;
  model: string;
}

export function getAiConfig() {
  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  const model = (process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL).trim() || DEFAULT_OPENROUTER_MODEL;
  const fallbacks = (process.env.OPENROUTER_FALLBACK_MODELS || '')
    .split(',')
    .map(s => s.trim())
    .filter(s => MODEL_RE.test(s));
  return {
    configured: apiKey.length > 0,
    apiKey,
    model: MODEL_RE.test(model) ? model : DEFAULT_OPENROUTER_MODEL,
    fallbacks: fallbacks.length ? fallbacks : DEFAULT_FALLBACK_MODELS,
  };
}

/** Extracts a JSON object from an LLM reply, tolerating ```json fences or surrounding prose. */
export function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)?.[1]?.trim();
  const candidate = fenced || trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch { /* fall through to brace extraction */ }
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  }
  throw new Error('Phản hồi AI không phải JSON hợp lệ.');
}

export async function callOpenRouter(opts: OpenRouterCallOptions): Promise<OpenRouterResult> {
  const cfg = getAiConfig();
  const apiKey = (opts.apiKey || cfg.apiKey).trim();
  if (!apiKey) {
    throw new ApiError(503, 'ai_unconfigured', 'Máy chủ chưa cấu hình OPENROUTER_API_KEY. Hãy đặt OPENROUTER_API_KEY trong backend/.env hoặc nhập khóa OpenRouter cá nhân.');
  }

  const chosenModel = (opts.model || '').trim();
  if (chosenModel && !MODEL_RE.test(chosenModel)) {
    throw new ApiError(422, 'invalid_ai_model', 'Tên model OpenRouter không hợp lệ.');
  }

  const primaryModel = chosenModel || cfg.model;
  const models = chosenModel
    ? undefined
    : [primaryModel, ...cfg.fallbacks.filter(m => m !== primaryModel)].slice(0, 3);

  const payload: Record<string, unknown> = {
    model: primaryModel,
    ...(models && models.length > 1 ? { models } : {}),
    messages: opts.messages,
    max_tokens: opts.maxTokens ?? 1024,
    temperature: opts.temperature ?? 0.25,
    ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
  };

  const fetchFn = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchFn(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': opts.referer || 'https://devk4z.github.io/codelens/',
        'X-Title': 'CodeLens',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
    });
  } catch (err: any) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new ApiError(503, 'ai_timeout', 'OpenRouter phản hồi quá chậm. Bạn vẫn có thể xem phân tích cục bộ và thử lại sau.');
    }
    throw new ApiError(503, 'ai_unreachable', 'Không kết nối được tới OpenRouter. Kiểm tra mạng máy chủ và thử lại.');
  }

  const rawText = await res.text().catch(() => '');
  let data: any = null;
  try { data = JSON.parse(rawText); } catch { /* non-JSON upstream error */ }

  if (!res.ok) {
    const upstreamMsg = typeof data?.error?.message === 'string' ? data.error.message : '';
    if (res.status === 401) throw new ApiError(503, 'ai_auth_failed', 'Khóa API OpenRouter không hợp lệ hoặc đã bị thu hồi.');
    if (res.status === 402) throw new ApiError(503, 'ai_quota', 'Tài khoản OpenRouter đã hết hạn mức sử dụng.');
    if (res.status === 429) throw new ApiError(429, 'ai_rate_limited', 'OpenRouter đang giới hạn tần suất yêu cầu. Hãy thử lại sau vài giây.');
    throw new ApiError(503, 'ai_upstream_error', upstreamMsg ? `OpenRouter báo lỗi (${res.status}): ${upstreamMsg.slice(0, 200)}` : `OpenRouter trả về lỗi HTTP ${res.status}.`);
  }

  const message = data?.choices?.[0]?.message;
  const content = typeof message?.content === 'string'
    ? message.content.trim()
    : Array.isArray(message?.content)
    ? message.content.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('').trim()
    : '';
  if (!content) {
    throw new ApiError(503, 'ai_empty', 'OpenRouter không trả về nội dung. Hãy thử lại.');
  }

  return {
    content,
    model: typeof data?.model === 'string' && data.model ? data.model : primaryModel,
  };
}
