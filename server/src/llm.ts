import type {
  AppConfig,
  ChatMessage,
  DeckMeta,
  ModelProfile,
  SlidePageData,
} from '../../shared/types.js';

export function buildChatCompletionsUrl(baseUrl: string): string {
  const cleaned = baseUrl.trim().replace(/\/+$/, '');
  if (cleaned.endsWith('/chat/completions')) {
    return cleaned;
  }
  return `${cleaned}/chat/completions`;
}

export function resolveModelProfile(config: AppConfig, profileId?: string): ModelProfile {
  const targetId = profileId || config.activeProfileId;
  const found =
    config.profiles.find((p) => p.id === targetId) || config.profiles[0];
  if (!found) {
    throw new Error('尚未配置 AI 模型，请先点击右上角「AI 设置」填写 API Key 和模型地址。');
  }
  return found;
}

type OpenAIMessageContent =
  | string
  | Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } }
    >;

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: OpenAIMessageContent;
}

export interface BuildChatPayloadArgs {
  config: AppConfig;
  profile: ModelProfile;
  deck: DeckMeta;
  page: SlidePageData;
  question: string;
  slideImageDataUrl?: string;
  cropImageDataUrl?: string;
  slideText?: string;
  includeNeighbors?: boolean;
  prevText?: string;
  nextText?: string;
}

export function buildOpenAIMessages(args: BuildChatPayloadArgs): {
  messages: OpenAIMessage[];
  usedVision: boolean;
} {
  const {
    config,
    profile,
    deck,
    page,
    question,
    slideImageDataUrl,
    cropImageDataUrl,
    slideText,
    includeNeighbors,
    prevText,
    nextText,
  } = args;

  const currentText = (slideText || page.extractedText || '').trim();
  const speakerNotes = (page.speakerNotes || '').trim();

  const contextParts: string[] = [
    config.systemPrompt.trim(),
    '',
    `--- 当前学习课件上下文 ---`,
    `课件名称：《${deck.title}》`,
    `当前页码：第 ${page.pageNumber} 页 / 共 ${deck.pageCount} 页`,
  ];

  if (currentText) {
    contextParts.push(`\n【本页提取文字】\n${currentText.slice(0, 6000)}`);
  }
  if (speakerNotes) {
    contextParts.push(`\n【本页演讲者备注】\n${speakerNotes.slice(0, 3000)}`);
  }
  if (includeNeighbors) {
    if (prevText?.trim()) {
      contextParts.push(`\n【上一页（第 ${page.pageNumber - 1} 页）文字参考】\n${prevText.trim().slice(0, 2500)}`);
    }
    if (nextText?.trim()) {
      contextParts.push(`\n【下一页（第 ${page.pageNumber + 1} 页）文字参考】\n${nextText.trim().slice(0, 2500)}`);
    }
  }

  const messages: OpenAIMessage[] = [
    { role: 'system', content: contextParts.join('\n') },
  ];

  // Include up to last 12 historical messages on this slide for multi-turn continuity
  const recentHistory = page.messages.slice(-12);
  for (const msg of recentHistory) {
    messages.push({
      role: msg.role,
      content: msg.content,
    });
  }

  // Construct current user turn
  const canSendVision = Boolean(
    profile.supportsVision && (slideImageDataUrl || cropImageDataUrl)
  );

  if (canSendVision) {
    const contentParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } }
    > = [];

    let promptText = question.trim();
    if (cropImageDataUrl && slideImageDataUrl) {
      promptText = `[已附上两张图：第 1 张为当前第 ${page.pageNumber} 页整页课件画面，第 2 张为我在该页中框选出的重点局部区域，请结合整页背景重点解答框选区域的问题]\n\n我的问题：${promptText}`;
    } else if (cropImageDataUrl) {
      promptText = `[已附上我在第 ${page.pageNumber} 页中框选的局部区域截图]\n\n我的问题：${promptText}`;
    } else if (slideImageDataUrl) {
      promptText = `[已附上当前第 ${page.pageNumber} 页课件完整画面]\n\n我的问题：${promptText}`;
    }

    contentParts.push({ type: 'text', text: promptText });

    if (slideImageDataUrl) {
      contentParts.push({
        type: 'image_url',
        image_url: { url: slideImageDataUrl, detail: 'high' },
      });
    }
    if (cropImageDataUrl) {
      contentParts.push({
        type: 'image_url',
        image_url: { url: cropImageDataUrl, detail: 'high' },
      });
    }

    messages.push({ role: 'user', content: contentParts });
  } else {
    let textPrompt = question.trim();
    if (cropImageDataUrl) {
      textPrompt = `[提示：用户框选了本页中的某一局部区域，但当前所选模型未开启视觉识图，请基于本页提取文字与上下文尽量解答]\n\n${textPrompt}`;
    }
    messages.push({ role: 'user', content: textPrompt });
  }

  return { messages, usedVision: canSendVision };
}

function formatUpstreamError(status: number, rawBody: string, profile: ModelProfile): string {
  let detail = rawBody.slice(0, 400);
  try {
    const parsed = JSON.parse(rawBody);
    detail =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.detail ||
      detail;
  } catch {
    // keep raw snippet
  }

  if (status === 401 || status === 403) {
    return `API 鉴权失败 (${status})：请检查「${profile.name}」的 API Key 是否正确或已过期。\n(${detail})`;
  }
  if (status === 404) {
    return `接口地址或模型名称不存在 (404)：请检查 Base URL (${profile.baseUrl}) 与模型名 (${profile.model})。\n(${detail})`;
  }
  if (status === 400 && profile.supportsVision && /image|vision|multimodal|content/i.test(detail)) {
    return `模型返回参数错误 (400)：模型「${profile.model}」可能不支持图片输入。请在「AI 设置」中关闭该配置的「支持视觉识图」，或切换为视觉模型。\n(${detail})`;
  }
  return `模型请求失败 (HTTP ${status})：${detail}`;
}

export async function streamChatCompletion(args: {
  profile: ModelProfile;
  messages: OpenAIMessage[];
  signal?: AbortSignal;
  onDelta: (chunk: { content?: string; reasoning?: string }) => void;
}): Promise<{ content: string; reasoning: string }> {
  const { profile, messages, signal, onDelta } = args;

  if (!profile.baseUrl?.trim()) {
    throw new Error('请先在「AI 设置」中填写 Base URL。');
  }
  if (!profile.apiKey?.trim() && profile.provider !== 'ollama') {
    throw new Error(`模型「${profile.name}」尚未填写 API Key，请先在右上角「AI 设置」中配置。`);
  }
  if (!profile.model?.trim()) {
    throw new Error(`模型「${profile.name}」尚未填写模型名称（Model）。`);
  }

  const url = buildChatCompletionsUrl(profile.baseUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (profile.apiKey?.trim()) {
    headers['Authorization'] = `Bearer ${profile.apiKey.trim()}`;
  }

  const body: Record<string, unknown> = {
    model: profile.model.trim(),
    messages,
    stream: true,
  };
  if (typeof profile.temperature === 'number' && !Number.isNaN(profile.temperature)) {
    body.temperature = profile.temperature;
  }
  if (typeof profile.maxTokens === 'number' && profile.maxTokens > 0) {
    body.max_tokens = profile.maxTokens;
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(formatUpstreamError(resp.status, errText, profile));
  }

  if (!resp.body) {
    throw new Error('模型服务未返回响应流');
  }

  // Handle providers that occasionally return non-streaming JSON even when stream=true
  const contentType = resp.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
    };
    const msg = json?.choices?.[0]?.message;
    const text = msg?.content || '';
    const reasoning = msg?.reasoning_content || '';
    if (reasoning) onDelta({ reasoning });
    if (text) onDelta({ content: text });
    return { content: text, reasoning };
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullContent = '';
  let fullReasoning = '';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const parsed = JSON.parse(payload);
      const delta = parsed?.choices?.[0]?.delta;
      if (!delta) return;
      const contentPiece = typeof delta.content === 'string' ? delta.content : '';
      const reasoningPiece =
        typeof delta.reasoning_content === 'string'
          ? delta.reasoning_content
          : typeof delta.reasoning === 'string'
            ? delta.reasoning
            : '';

      if (reasoningPiece) {
        fullReasoning += reasoningPiece;
        onDelta({ reasoning: reasoningPiece });
      }
      if (contentPiece) {
        fullContent += contentPiece;
        onDelta({ content: contentPiece });
      }
    } catch {
      // ignore partial/keepalive frames
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      processLine(line);
    }
  }
  if (buffer.trim()) {
    processLine(buffer);
  }

  return { content: fullContent, reasoning: fullReasoning };
}

export async function summarizeConversationToNote(args: {
  profile: ModelProfile;
  deckTitle: string;
  pageNumber: number;
  slideText: string;
  messages: ChatMessage[];
}): Promise<string> {
  const { profile, deckTitle, pageNumber, slideText, messages } = args;
  if (messages.length === 0) {
    throw new Error('本页还没有 AI 问答记录，无法提炼笔记。');
  }

  const transcript = messages
    .map((m) => `${m.role === 'user' ? '【我的提问】' : '【AI 解答】'}\n${m.content}`)
    .join('\n\n');

  const promptMessages: OpenAIMessage[] = [
    {
      role: 'system',
      content:
        '你是一个高效的学习笔记整理专家。请把用户在某页 PPT 下的多轮 AI 问答，提炼成一份极其清爽、结构化、方便考前 30 秒复习的 Markdown 笔记。保留关键概念、结论、易错点与核心 LaTeX 公式（$...$ / $$...$$），去掉寒暄和重复啰嗦。直接输出 Markdown 正文，不要加多余开场白。',
    },
    {
      role: 'user',
      content: `课件：《${deckTitle}》第 ${pageNumber} 页\n\n【课件原文参考】\n${slideText.slice(0, 2500) || '（无）'}\n\n【本页问答记录】\n${transcript.slice(0, 12000)}\n\n请提炼为本页核心学习笔记：`,
    },
  ];

  const result = await streamChatCompletion({
    profile,
    messages: promptMessages,
    onDelta: () => {},
  });

  return result.content.trim();
}

export async function testModelProfile(profile: ModelProfile): Promise<{
  ok: boolean;
  latencyMs: number;
  reply?: string;
  error?: string;
}> {
  const start = Date.now();
  try {
    const result = await streamChatCompletion({
      profile: { ...profile, maxTokens: Math.min(profile.maxTokens || 64, 64) },
      messages: [{ role: 'user', content: '请只回复“连接成功”四个字。' }],
      onDelta: () => {},
    });
    return {
      ok: true,
      latencyMs: Date.now() - start,
      reply: result.content.trim() || '连接成功',
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
