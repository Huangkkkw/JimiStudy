export type MasteryStatus = 'none' | 'difficult' | 'review' | 'mastered';

export type CourseColor = 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet';

export interface Course {
  id: string;
  name: string;
  color: CourseColor;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegionRect {
  /** Normalized 0..1 coordinates relative to slide width/height */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PinAnnotation {
  id: string;
  number: number;
  rect: RegionRect;
  label?: string;
  messageId?: string;
  cropImageUrl?: string;
  createdAt: string;
}

export type OverlayBgStyle = 'none' | 'paper' | 'yellow' | 'indigo';

export interface SlideOverlay {
  id: string;
  type: 'text' | 'image';
  /** Normalized 0..1 coordinates relative to slide width/height */
  x: number;
  y: number;
  width: number;
  /** For images: normalized height; for text: initial box height (auto-expands with lines) */
  height: number;
  /** Text annotation properties */
  text?: string;
  /** Normalized font size as fraction of slide height (e.g. 0.032 ≈ 22px on a 700px tall slide) */
  fontSize?: number;
  color?: string;
  bgStyle?: OverlayBgStyle;
  bold?: boolean;
  /** Image annotation properties */
  imageUrl?: string;
  aspectRatio?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  pinId?: string;
  pinNumber?: number;
  cropImageUrl?: string;
  modelName?: string;
  includeNeighbors?: boolean;
  usedVision?: boolean;
}

export interface QaNoteCard {
  id: string;
  question: string;
  answer: string;
  sourceLabel?: string;
  pinId?: string;
  pinNumber?: number;
  cropImageUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SlidePageData {
  pageNumber: number;
  mastery: MasteryStatus;
  note: string;
  cards: QaNoteCard[];
  messages: ChatMessage[];
  pins: PinAnnotation[];
  overlays: SlideOverlay[];
  extractedText: string;
  speakerNotes: string;
  updatedAt: string;
}

export interface PageSummary {
  mastery: MasteryStatus;
  hasNote: boolean;
  cardCount: number;
  messageCount: number;
  pinCount: number;
  overlayCount?: number;
  hasSpeakerNotes: boolean;
}

export interface DeckMeta {
  id: string;
  title: string;
  originalFileName: string;
  sourceType: 'pdf' | 'pptx' | 'ppt';
  pageCount: number;
  lastViewedPage: number;
  courseId?: string | null;
  chapterOrder?: number;
  createdAt: string;
  updatedAt: string;
  pageSummaries: Record<number, PageSummary>;
}

export type ProviderPresetId =
  | 'openai'
  | 'deepseek'
  | 'qwen'
  | 'doubao'
  | 'gemini'
  | 'openrouter'
  | 'ollama'
  | 'custom';

export interface ModelProfile {
  id: string;
  name: string;
  provider: ProviderPresetId;
  baseUrl: string;
  apiKey: string;
  model: string;
  supportsVision: boolean;
  temperature: number;
  maxTokens: number;
}

export type ChatMode = 'api' | 'web';

export type WebAiTargetId = 'gemini' | 'chatgpt' | 'deepseek' | 'kimi' | 'doubao';

export interface AppConfig {
  activeProfileId: string;
  profiles: ModelProfile[];
  systemPrompt: string;
  theme: 'light' | 'dark';
  defaultIncludeNeighbors: boolean;
  chatMode?: ChatMode;
  webAiTarget?: WebAiTargetId;
}

export interface ArchiveQaPayload {
  question?: string;
  answer: string;
  sourceLabel?: string;
  cropImageDataUrl?: string;
  regionRect?: RegionRect;
  alsoAddToNote?: boolean;
}

export interface ChatRequestPayload {
  question: string;
  profileId?: string;
  includeNeighbors?: boolean;
  /** Full slide image data URL (image/jpeg;base64,...) */
  slideImageDataUrl?: string;
  /** Cropped region image data URL if region-selected */
  cropImageDataUrl?: string;
  /** Region rect if creating a pin on this slide */
  regionRect?: RegionRect;
  /** Optional freshly extracted text for current slide */
  slideText?: string;
  /** Optional text of prev/next slides if not yet cached */
  neighborTexts?: {
    prev?: string;
    next?: string;
  };
}

export interface SummarizeNotesPayload {
  profileId?: string;
  mode?: 'append' | 'replace';
}

export interface DigestPageItem {
  deckId: string;
  deckTitle: string;
  courseId: string | null;
  courseName: string;
  courseColor: CourseColor | 'stone';
  chapterOrder: number;
  pageNumber: number;
  mastery: MasteryStatus;
  note: string;
  cards: QaNoteCard[];
  messages: ChatMessage[];
  updatedAt: string;
}

export interface NotesDigestResponse {
  items: DigestPageItem[];
  courses: Course[];
  stats: {
    totalPages: number;
    notedPages: number;
    difficultPages: number;
    reviewPages: number;
    masteredPages: number;
    qaPages: number;
  };
}
