import type {
  AppConfig,
  ArchiveQaPayload,
  ChatMessage,
  ChatRequestPayload,
  Course,
  CourseColor,
  DeckMeta,
  MasteryStatus,
  ModelProfile,
  NotesDigestResponse,
  PageSummary,
  PinAnnotation,
  QaNoteCard,
  RegionRect,
  SlidePageData,
} from '@shared/types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  if (!resp.ok) {
    let message = `请求失败 (${resp.status})`;
    try {
      const data = await resp.json();
      if (data?.error) message = data.error;
    } catch {
      // keep fallback
    }
    throw new Error(message);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  getConfig(): Promise<AppConfig> {
    return jsonFetch('/api/config');
  },

  saveConfig(config: AppConfig): Promise<AppConfig> {
    return jsonFetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
  },

  testProfile(profile: ModelProfile): Promise<{
    ok: boolean;
    latencyMs: number;
    reply?: string;
    error?: string;
  }> {
    return jsonFetch('/api/config/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
  },

  async listCourses(): Promise<Course[]> {
    const data = await jsonFetch<{ courses: Course[] }>('/api/courses');
    return data.courses;
  },

  async createCourse(payload: {
    name: string;
    color?: CourseColor;
    description?: string;
  }): Promise<Course> {
    const data = await jsonFetch<{ course: Course }>('/api/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data.course;
  },

  async updateCourse(
    courseId: string,
    patch: Partial<Pick<Course, 'name' | 'color' | 'description'>>
  ): Promise<Course> {
    const data = await jsonFetch<{ course: Course }>(`/api/courses/${courseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return data.course;
  },

  deleteCourse(courseId: string): Promise<{ ok: boolean }> {
    return jsonFetch(`/api/courses/${courseId}`, { method: 'DELETE' });
  },

  async reorderCourseDecks(courseId: string, deckIds: string[]): Promise<DeckMeta[]> {
    const data = await jsonFetch<{ decks: DeckMeta[] }>(`/api/courses/${courseId}/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deckIds }),
    });
    return data.decks;
  },

  async reorderDecks(deckIds: string[]): Promise<DeckMeta[]> {
    const data = await jsonFetch<{ decks: DeckMeta[] }>('/api/decks/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deckIds }),
    });
    return data.decks;
  },

  async listDecks(): Promise<DeckMeta[]> {
    const data = await jsonFetch<{ decks: DeckMeta[] }>('/api/decks');
    return data.decks;
  },

  async importDeck(
    file: File,
    courseId?: string | null
  ): Promise<{ deck: DeckMeta; converterUsed?: string }> {
    const form = new FormData();
    form.append('file', file);
    if (courseId && courseId !== '__unassigned__') {
      form.append('courseId', courseId);
    }
    return jsonFetch('/api/decks/import', {
      method: 'POST',
      body: form,
    });
  },

  async getDeck(deckId: string): Promise<DeckMeta> {
    const data = await jsonFetch<{ deck: DeckMeta }>(`/api/decks/${deckId}`);
    return data.deck;
  },

  async updateDeck(
    deckId: string,
    patch: {
      title?: string;
      lastViewedPage?: number;
      pageCount?: number;
      slideTexts?: Record<string, string>;
      courseId?: string | null;
      chapterOrder?: number;
    }
  ): Promise<DeckMeta> {
    const data = await jsonFetch<{ deck: DeckMeta }>(`/api/decks/${deckId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return data.deck;
  },

  deleteDeck(deckId: string): Promise<{ ok: boolean }> {
    return jsonFetch(`/api/decks/${deckId}`, { method: 'DELETE' });
  },

  async getPage(deckId: string, pageNumber: number): Promise<SlidePageData> {
    const data = await jsonFetch<{ page: SlidePageData }>(
      `/api/decks/${deckId}/pages/${pageNumber}`
    );
    return data.page;
  },

  updatePage(
    deckId: string,
    pageNumber: number,
    patch: Partial<
      Pick<SlidePageData, 'note' | 'mastery' | 'extractedText' | 'speakerNotes' | 'pins' | 'overlays'>
    >
  ): Promise<{ page: SlidePageData; summary: PageSummary }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  },

  deleteMessage(
    deckId: string,
    pageNumber: number,
    messageId: string
  ): Promise<{ page: SlidePageData; summary: PageSummary }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/messages/${messageId}`, {
      method: 'DELETE',
    });
  },

  clearMessages(
    deckId: string,
    pageNumber: number
  ): Promise<{ page: SlidePageData; summary: PageSummary }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/messages`, {
      method: 'DELETE',
    });
  },

  deletePin(
    deckId: string,
    pageNumber: number,
    pinId: string
  ): Promise<{ page: SlidePageData; summary: PageSummary }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/pins/${pinId}`, {
      method: 'DELETE',
    });
  },

  uploadAsset(
    deckId: string,
    dataUrl: string,
    prefix = 'snip'
  ): Promise<{ filename: string; url: string }> {
    return jsonFetch(`/api/decks/${deckId}/assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, prefix }),
    });
  },

  addCards(
    deckId: string,
    pageNumber: number,
    payload: {
      items: Array<{ question: string; answer: string }>;
      sourceLabel?: string;
      cropImageDataUrl?: string;
      regionRect?: RegionRect;
    }
  ): Promise<{
    page: SlidePageData;
    summary: PageSummary;
    createdCards: QaNoteCard[];
    pin?: PinAnnotation;
  }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  updateCard(
    deckId: string,
    pageNumber: number,
    cardId: string,
    patch: { question?: string; answer?: string }
  ): Promise<{ page: SlidePageData; summary: PageSummary }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/cards/${cardId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  },

  deleteCard(
    deckId: string,
    pageNumber: number,
    cardId: string
  ): Promise<{ page: SlidePageData; summary: PageSummary }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/cards/${cardId}`, {
      method: 'DELETE',
    });
  },

  archiveWebQa(
    deckId: string,
    pageNumber: number,
    payload: ArchiveQaPayload
  ): Promise<{
    page: SlidePageData;
    summary: PageSummary;
    pin?: PinAnnotation;
    userMessage: ChatMessage;
    assistantMessage: ChatMessage;
  }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/archive-qa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  summarizePageToNotes(
    deckId: string,
    pageNumber: number,
    profileId?: string,
    mode: 'append' | 'replace' = 'append'
  ): Promise<{ page: SlidePageData; summary: PageSummary; summaryText: string }> {
    return jsonFetch(`/api/decks/${deckId}/pages/${pageNumber}/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId, mode }),
    });
  },

  async searchDeck(
    deckId: string,
    query: string
  ): Promise<Array<{ pageNumber: number; source: 'note' | 'qa' | 'slide' | 'speaker'; snippet: string }>> {
    const data = await jsonFetch<{
      hits: Array<{ pageNumber: number; source: 'note' | 'qa' | 'slide' | 'speaker'; snippet: string }>;
    }>(`/api/decks/${deckId}/search?q=${encodeURIComponent(query)}`);
    return data.hits;
  },

  getNotesDigest(params: {
    courseId?: string;
    deckId?: string;
    mastery?: MasteryStatus | 'all';
    includeQa?: boolean;
  }): Promise<NotesDigestResponse> {
    const qs = new URLSearchParams();
    if (params.courseId) qs.set('courseId', params.courseId);
    if (params.deckId) qs.set('deckId', params.deckId);
    if (params.mastery && params.mastery !== 'all') qs.set('mastery', params.mastery);
    if (params.includeQa) qs.set('includeQa', '1');
    return jsonFetch(`/api/notes/digest?${qs.toString()}`);
  },

  classifiedExportUrl(params: {
    courseId?: string;
    deckId?: string;
    groupBy: 'course' | 'mastery';
    mastery?: MasteryStatus | 'all';
    includeQa: boolean;
  }): string {
    const qs = new URLSearchParams();
    if (params.courseId) qs.set('courseId', params.courseId);
    if (params.deckId) qs.set('deckId', params.deckId);
    qs.set('groupBy', params.groupBy);
    if (params.mastery && params.mastery !== 'all') qs.set('mastery', params.mastery);
    qs.set('includeQa', params.includeQa ? '1' : '0');
    return `/api/notes/export?${qs.toString()}`;
  },

  shutdownServer(): Promise<{ ok: boolean }> {
    return jsonFetch('/api/shutdown', { method: 'POST' });
  },

  exportUrl(deckId: string, includeQa = true): string {
    return `/api/decks/${deckId}/export?includeQa=${includeQa ? '1' : '0'}`;
  },

  pdfUrl(deckId: string): string {
    return `/api/decks/${deckId}/pdf`;
  },
};

export interface StreamChatCallbacks {
  onMeta?: (meta: {
    userMessage: ChatMessage;
    pin?: PinAnnotation;
    assistantMessageId: string;
    modelName: string;
    usedVision: boolean;
  }) => void;
  onDelta?: (delta: { content?: string; reasoning?: string }) => void;
  onDone?: (result: {
    assistantMessage: ChatMessage;
    page: SlidePageData;
    summary: PageSummary;
  }) => void;
  onError?: (errorMessage: string) => void;
}

export async function streamPageChat(
  deckId: string,
  pageNumber: number,
  payload: ChatRequestPayload,
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const resp = await fetch(`/api/decks/${deckId}/pages/${pageNumber}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!resp.ok) {
    let msg = `请求失败 (${resp.status})`;
    try {
      const j = await resp.json();
      if (j?.error) msg = j.error;
    } catch {
      // ignore
    }
    callbacks.onError?.(msg);
    return;
  }

  if (!resp.body) {
    callbacks.onError?.('服务器未返回流式数据');
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    try {
      const data = JSON.parse(dataLines.join('\n'));
      if (eventName === 'meta') callbacks.onMeta?.(data);
      else if (eventName === 'delta') callbacks.onDelta?.(data);
      else if (eventName === 'done') callbacks.onDone?.(data);
      else if (eventName === 'error') callbacks.onError?.(data?.error || '对话出错');
    } catch {
      // ignore malformed block
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      if (part.trim()) dispatchBlock(part);
    }
  }
  if (buffer.trim()) {
    dispatchBlock(buffer);
  }
}
