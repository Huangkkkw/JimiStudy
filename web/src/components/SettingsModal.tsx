import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Zap,
  RotateCcw,
} from 'lucide-react';
import type { AppConfig, ModelProfile, ProviderPresetId } from '@shared/types';
import { api } from '../lib/api';

interface SettingsModalProps {
  config: AppConfig;
  onSave: (nextConfig: AppConfig) => Promise<void>;
  onClose: () => void;
}

interface PresetTemplate {
  provider: ProviderPresetId;
  label: string;
  baseUrl: string;
  model: string;
  supportsVision: boolean;
  hint: string;
}

const PRESET_TEMPLATES: PresetTemplate[] = [
  {
    provider: 'qwen',
    label: '通义千问 VL',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-max-latest',
    supportsVision: true,
    hint: '阿里云百炼，中文公式图表识别极佳',
  },
  {
    provider: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    supportsVision: false,
    hint: '深度推理强（可改填 deepseek-reasoner），纯文本模式自动读取本页文字',
  },
  {
    provider: 'doubao',
    label: '豆包视觉',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-1-5-vision-pro-32k-250115',
    supportsVision: true,
    hint: '火山方舟（Model 处也可填你的 Endpoint ID）',
  },
  {
    provider: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o',
    supportsVision: true,
    hint: 'GPT-4o / gpt-4.1 等多模态模型',
  },
  {
    provider: 'gemini',
    label: 'Gemini (兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-2.5-flash',
    supportsVision: true,
    hint: 'Google Gemini OpenAI 兼容接口',
  },
  {
    provider: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
    supportsVision: true,
    hint: '一个 Key 聚合全球多模态与推理模型',
  },
  {
    provider: 'ollama',
    label: '本地 Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5vl:7b',
    supportsVision: true,
    hint: '无需 API Key，需本机运行 Ollama',
  },
  {
    provider: 'custom',
    label: '自定义中转站',
    baseUrl: '',
    model: '',
    supportsVision: true,
    hint: '任意兼容 OpenAI Chat Completions 协议的地址',
  },
];

const DEFAULT_PROMPT_FALLBACK = `你是一位耐心、严谨且善于启发思考的学术学习导师。用户正在逐页学习一份课程 PPT/PDF 课件，并向你提问。

请遵循以下原则回答：
1. **紧扣当前页面**：直接基于课件当前页的画面（含公式、图表、框选区域）和文本进行解释，如果用户框选了局部区域，重点聚焦该局部内容。
2. **由浅入深**：先给出一句话直觉/核心结论，再展开严谨推导或关键步骤，必要时结合通俗例子帮助理解。
3. **规范排版**：使用清晰的 Markdown 结构；数学公式统一使用 LaTeX 语法（行内公式用 $...$，独立公式块用 $$...$$）。
4. **凝练实用**：避免客套废话，重点突出，方便用户直接摘录进本页学习笔记。`;

export const SettingsModal: React.FC<SettingsModalProps> = ({ config, onSave, onClose }) => {
  const [draft, setDraft] = useState<AppConfig>(() => structuredClone(config));
  const [selectedId, setSelectedId] = useState<string>(
    config.activeProfileId || config.profiles[0]?.id || ''
  );
  const [activeTab, setActiveTab] = useState<'models' | 'prompt'>('models');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latencyMs: number;
    reply?: string;
    error?: string;
  } | null>(null);

  const currentProfile = draft.profiles.find((p) => p.id === selectedId) || draft.profiles[0];

  const updateCurrentProfile = (patch: Partial<ModelProfile>) => {
    if (!currentProfile) return;
    setTestResult(null);
    setDraft((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => (p.id === currentProfile.id ? { ...p, ...patch } : p)),
    }));
  };

  const addFromPreset = (tpl: PresetTemplate) => {
    const id = `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const newProfile: ModelProfile = {
      id,
      name: tpl.label,
      provider: tpl.provider,
      baseUrl: tpl.baseUrl,
      apiKey: '',
      model: tpl.model,
      supportsVision: tpl.supportsVision,
      temperature: 0.4,
      maxTokens: 2048,
    };
    setDraft((prev) => ({
      ...prev,
      activeProfileId: id,
      profiles: [...prev.profiles, newProfile],
    }));
    setSelectedId(id);
    setTestResult(null);
  };

  const deleteProfile = (id: string) => {
    if (draft.profiles.length <= 1) return;
    const remaining = draft.profiles.filter((p) => p.id !== id);
    const nextActive = draft.activeProfileId === id ? remaining[0].id : draft.activeProfileId;
    setDraft((prev) => ({
      ...prev,
      activeProfileId: nextActive,
      profiles: remaining,
    }));
    if (selectedId === id) {
      setSelectedId(remaining[0].id);
    }
    setTestResult(null);
  };

  const handleTest = async () => {
    if (!currentProfile) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testProfile(currentProfile);
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : '测试失败',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#171a21]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-slate-100">AI 模型与学习设置</h2>
            <div className="flex rounded-lg bg-stone-100 p-0.5 text-xs dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('models')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  activeTab === 'models'
                    ? 'bg-white text-stone-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                模型接口配置
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('prompt')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  activeTab === 'prompt'
                    ? 'bg-white text-stone-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                导师提示词
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {activeTab === 'models' ? (
          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            {/* Left Profile List */}
            <div className="flex w-full shrink-0 flex-col border-b border-stone-200 bg-stone-50/70 p-3 sm:w-56 sm:border-r sm:border-b-0 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-slate-500">
                已保存模型 ({draft.profiles.length})
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto">
                {draft.profiles.map((p) => {
                  const isSelected = p.id === currentProfile?.id;
                  const isActive = p.id === draft.activeProfileId;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        setSelectedId(p.id);
                        setTestResult(null);
                      }}
                      className={`group flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-2 text-xs transition-all ${
                        isSelected
                          ? 'border-indigo-400 bg-white shadow-2xs dark:border-indigo-500 dark:bg-slate-800'
                          : 'border-transparent hover:bg-stone-200/50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-stone-800 dark:text-slate-200">
                            {p.name || '未命名'}
                          </span>
                          {isActive && (
                            <span className="shrink-0 rounded bg-indigo-100 px-1 py-0.2 text-[9px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                              默认
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-stone-400 dark:text-slate-500">
                          {p.supportsVision ? '👁 识图' : '📝 文本'} · {p.model || '未填模型'}
                        </div>
                      </div>
                      {draft.profiles.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteProfile(p.id);
                          }}
                          className="ml-1 rounded p-1 text-stone-400 opacity-0 hover:bg-red-50 hover:text-red-500 group-hover:opacity-100 dark:hover:bg-red-950/40"
                          title="删除此配置"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quick Add from Preset */}
              <div className="mt-3 border-t border-stone-200 pt-2.5 dark:border-slate-800">
                <div className="mb-1.5 text-[11px] font-medium text-stone-500 dark:text-slate-400">
                  + 从模板快速添加
                </div>
                <div className="flex flex-wrap gap-1">
                  {PRESET_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.provider}
                      type="button"
                      onClick={() => addFromPreset(tpl)}
                      className="inline-flex items-center gap-0.5 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] text-stone-600 hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-500"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Profile Editor */}
            {currentProfile && (
              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
                <div className="flex items-center justify-between">
                  <div className="text-xs text-stone-500 dark:text-slate-400">
                    {PRESET_TEMPLATES.find((t) => t.provider === currentProfile.provider)?.hint ||
                      '兼容任意 OpenAI Chat Completions 格式接口'}
                  </div>
                  {draft.activeProfileId !== currentProfile.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, activeProfileId: currentProfile.id }))
                      }
                      className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
                    >
                      设为默认使用
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-slate-300">
                      配置名称
                    </label>
                    <input
                      value={currentProfile.name}
                      onChange={(e) => updateCurrentProfile({ name: e.target.value })}
                      placeholder="例如：通义千问 VL"
                      className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-slate-300">
                      模型名称 (Model)
                    </label>
                    <input
                      value={currentProfile.model}
                      onChange={(e) => updateCurrentProfile({ model: e.target.value })}
                      placeholder="如 qwen-vl-max-latest / gpt-4o / deepseek-chat"
                      className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-slate-300">
                    接口地址 (Base URL)
                  </label>
                  <input
                    value={currentProfile.baseUrl}
                    onChange={(e) => updateCurrentProfile({ baseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                  />
                  <p className="mt-1 text-[11px] text-stone-400">
                    支持填写到 <code>/v1</code>（程序会自动补全 <code>/chat/completions</code>）或直接填完整地址。
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-slate-300">
                    API Key（仅保存在你本机 <code>data/config.json</code>）
                  </label>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={currentProfile.apiKey}
                      onChange={(e) => updateCurrentProfile({ apiKey: e.target.value })}
                      placeholder={
                        currentProfile.provider === 'ollama' ? '本地 Ollama 可留空' : 'sk-...'
                      }
                      className="w-full rounded-xl border border-stone-200 bg-white py-2 pr-10 pl-3 font-mono text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                    >
                      {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Vision Toggle Card */}
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                  <input
                    type="checkbox"
                    checked={currentProfile.supportsVision}
                    onChange={(e) => updateCurrentProfile({ supportsVision: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-stone-800 dark:text-slate-200">
                      支持视觉识图 (Multimodal Vision)
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-stone-500 dark:text-slate-400">
                      开启后，提问时会自动将当前页高清画面与框选局部图发给模型（能看懂复杂图表与数学公式）。若使用纯文本模型（如 DeepSeek-V3 / R1），请取消勾选，系统会自动发送提取的课件文字。
                    </p>
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-slate-300">
                      Temperature ({currentProfile.temperature})
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.1}
                      value={currentProfile.temperature}
                      onChange={(e) =>
                        updateCurrentProfile({ temperature: parseFloat(e.target.value) })
                      }
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-slate-300">
                      最大输出 Token
                    </label>
                    <input
                      type="number"
                      min={256}
                      max={32768}
                      step={256}
                      value={currentProfile.maxTokens}
                      onChange={(e) =>
                        updateCurrentProfile({ maxTokens: parseInt(e.target.value, 10) || 2048 })
                      }
                      className="w-full rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>

                {/* Test Connection */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleTest()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {testing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5 text-amber-500" />
                    )}
                    <span>{testing ? '正在测试连接...' : '测试连接'}</span>
                  </button>

                  {testResult && (
                    <div
                      className={`flex items-center gap-1.5 text-xs ${
                        testResult.ok
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {testResult.ok ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>
                            连接成功（{testResult.latencyMs}ms）：{testResult.reply}
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          <span className="line-clamp-2">{testResult.error}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-stone-800 dark:text-slate-200">
                  学习导师 System Prompt
                </h3>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  决定 AI 回答问题的教学风格与格式规范，可按你的学科偏好自由微调。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, systemPrompt: DEFAULT_PROMPT_FALLBACK }))}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                恢复默认
              </button>
            </div>
            <textarea
              rows={11}
              value={draft.systemPrompt}
              onChange={(e) => setDraft((prev) => ({ ...prev, systemPrompt: e.target.value }))}
              className="w-full rounded-xl border border-stone-200 bg-white p-3.5 text-sm leading-relaxed text-stone-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存设置'}
          </button>
        </div>
      </div>
    </div>
  );
};
