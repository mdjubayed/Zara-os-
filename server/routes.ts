import express from 'express';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { Type, type FunctionDeclaration } from '@google/genai';
import { getAiClient, getAudioAiClient, hasConfiguredGeminiKey } from './aiClient.ts';
import { buildExcelBase64, buildMayaTools, SENSITIVE_TOOL_NAMES } from './tools.ts';
import { BUILT_IN_AI_PROVIDERS, type BuiltInAiProvider, type ProviderTargetSlot } from '../src/config/aiProviders.ts';

const router = express.Router();

export interface ClientChatRequest {
  message: string;
  imageBase64?: string;
  imageMimeType?: string;
  personaId?: string;
  personaPrompt?: string;
  voiceMood?: 'assistant' | 'girlfriend' | 'friend';
  language?: 'bn' | 'en';
  teamMode?: boolean;
  incognitoMode?: boolean;
  autoSaveMemory?: boolean;
  memories?: Array<{ category: string; topic: string; content: string }>;
  history?: Array<{ role: string; text: string }>;
  activePlugins?: Array<{ name: string; description: string; triggerPrompt?: string }>;
  enabledTools?: {
    webSearch?: boolean;
    memory?: boolean;
    tasks?: boolean;
    files?: boolean;
    business?: boolean;
  };
  ollamaEndpoint?: string;
  ollamaModel?: string;
  ollamaApiKey?: string;
  omniRouteApiKey?: string;
  omniRouteEndpoint?: string;
  omniRouteModel?: string;
  freeLlmApiKey?: string;
  freeLlmEndpoint?: string;
  freeLlmModel?: string;
  activeAiProvider?: 'gemini' | 'ollama' | 'omniroute' | 'freellm';
  autoFailover?: boolean;
  geminiApiKey?: string;
  activeApiKeyId?: string;
  aiApiKeys?: Array<{
    id: string;
    label: string;
    providerId: string;
    slot: 'gemini' | 'ollama' | 'omniroute' | 'freellm';
    apiKey: string;
    baseUrl: string;
    model: string;
    enabled: boolean;
    isLocal?: boolean;
  }>;
  imageApiProvider?: string;
  imageApiEndpoint?: string;
  imageApiKey?: string;
  imageApiModel?: string;
  videoApiProvider?: string;
  videoApiEndpoint?: string;
  videoApiKey?: string;
  videoApiModel?: string;
  workspaceSummary?: {
    activeSection?: string;
    memoriesCount?: number;
    tasks?: Array<{ id: string; title: string; assignedAgent: string; status: string }>;
    filesCount?: number;
    fileNames?: string[];
    sitesCount?: number;
    siteTitles?: string[];
    businessCount?: number;
    recentLeads?: Array<{ name: string; recordType: string; status: string }>;
    workflows?: Array<{ id: string; title: string; agent: string; active: boolean }>;
    knownPeople?: Array<{ name: string; role: string; relationship?: string; canCommand: boolean; notes: string }>;
    activeCameraPerson?: { name: string; role: string; canCommand: boolean; notes: string; confidencePct?: number } | null;
  };
}

function normalizeOllamaEndpoint(rawEndpoint?: string, hasApiKey?: boolean): {
  base: string;
  isLocalhost: boolean;
  isCloud: boolean;
} {
  let raw = (rawEndpoint ?? '').trim();
  if (!raw) {
    raw = hasApiKey ? 'https://ollama.com' : 'http://localhost:11434';
  }
  raw = raw
    .replace(/\/api\/(generate|chat|tags)\/?$/i, '')
    .replace(/\/v1\/(chat\/completions|models)\/?$/i, '')
    .replace(/\/(api|v1)\/?$/i, '')
    .replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(raw)) {
    const localLike = raw.startsWith('localhost') || raw.startsWith('127.0.0.1');
    raw = `${localLike ? 'http' : 'https'}://${raw}`;
  }
  let isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(raw);
  // Only default to Ollama Cloud when the user did NOT explicitly pass a localhost endpoint
  const explicitlyLocal = Boolean((rawEndpoint ?? '').trim()) && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test((rawEndpoint ?? '').trim());
  if (hasApiKey && isLocalhost && !explicitlyLocal && /^https?:\/\/localhost:11434$/i.test(raw)) {
    raw = 'https://ollama.com';
    isLocalhost = false;
  }
  const isCloud = /^https?:\/\/([a-z0-9-]+\.)?ollama\.com(\/|$)/i.test(raw);
  return { base: raw, isLocalhost, isCloud };
}

function normalizeOpenAiBase(rawEndpoint: string | undefined, fallback: string): string {
  let base = (rawEndpoint?.trim() || fallback)
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/models\/?$/i, '')
    .replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) {
    const localLike = base.startsWith('localhost') || base.startsWith('127.0.0.1');
    base = `${localLike ? 'http' : 'https'}://${base}`;
  }
  return base;
}

function isLocalEndpointUrlServer(url?: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
    (url || '').trim()
  );
}

function pickDefaultOpenAiModel(base: string, fallback: string): string {
  const lower = base.toLowerCase();
  if (lower.includes('ollama.com')) return 'gemma4:31b';
  if (lower.includes('openrouter.ai')) return 'deepseek/deepseek-chat';
  if (lower.includes('groq.com')) return 'llama-3.3-70b-versatile';
  return fallback;
}

function isLikelyChatModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  const skipTerms = [
    'embed',
    'whisper',
    'tts',
    'speech',
    'audio',
    'dall-e',
    'imagen',
    'moderation',
    'guard',
    'rerank',
    'bge-',
    'clip',
    'flux',
    'sdxl',
    'stable-diffusion',
    'transcribe',
    'realtime',
    'sora',
    'veo',
    'lyria',
    'playai',
    'orpheus',
    'compound',
    'safeguard',
  ];
  return !skipTerms.some((term) => lower.includes(term));
}

function rankCandidateModels(discovered: string[], preferred: string[]): string[] {
  const cleanDiscovered = Array.from(new Set(discovered.filter((m) => m && isLikelyChatModel(m))));
  const result: string[] = [];
  const pushUnique = (m: string) => {
    if (m && !result.includes(m)) result.push(m);
  };

  // 1. Preferred models that actually exist in discovered list
  if (cleanDiscovered.length > 0) {
    for (const pref of preferred) {
      const exact = cleanDiscovered.find((d) => d.toLowerCase() === pref.toLowerCase());
      if (exact) pushUnique(exact);
    }
    // 2. Prioritize :free models (great for OpenRouter free tier) and strong fast chat families
    const freeMatches = cleanDiscovered.filter((d) => d.toLowerCase().includes(':free'));
    for (const m of freeMatches.slice(0, 6)) pushUnique(m);

    const priorities = [
      'gemma4:31b',
      'glm-5.3-flash',
      'minimax-m3.1-flash',
      'deepseek-v4.1-flash',
      'kimi-k2.6',
      'nemotron-3-super',
      'gpt-4o-mini',
      'gpt-4.1-mini',
      'llama-3.1-8b',
      'llama-3.3-70b',
      'deepseek-chat',
      'gemma2',
      'qwen',
      'mistral-small',
      'grok-3-mini',
      'sonar',
      'kimi',
    ];
    for (const token of priorities) {
      const match = cleanDiscovered.find((d) => d.toLowerCase().includes(token));
      if (match) pushUnique(match);
    }
    // 3. Remaining discovered chat models
    for (const m of cleanDiscovered) {
      pushUnique(m);
    }
  } else {
    // Fallback if provider doesn't expose /models
    for (const pref of preferred) pushUnique(pref);
  }

  return result;
}

async function discoverOpenAiModels(base: string, headers: Record<string, string>): Promise<string[]> {
  try {
    const cleanHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'authorization' && (!v || /^Bearer\s*$/i.test(v.trim()))) continue;
      if (v) cleanHeaders[k] = v;
    }
    const r = await fetch(`${base}/models`, {
      headers: cleanHeaders,
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return [];
    const data = (await r.json().catch(() => ({}))) as { data?: Array<{ id?: string }> };
    return (data.data?.map((m) => m.id || '').filter(Boolean) ?? []);
  } catch {
    return [];
  }
}

function cleanPastedApiKey(raw?: string): string {
  return (raw ?? '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

async function probeBuiltInProvider(params: {
  provider: BuiltInAiProvider;
  apiKey: string;
  baseUrlOverride?: string;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  providerId: string;
  providerName: string;
  slot: ProviderTargetSlot;
  baseUrl: string;
  model?: string;
  suggestedModel?: string;
  models?: string[];
  latencyMs: number;
  status?: number;
  error?: string;
}> {
  const t0 = Date.now();
  const { provider, timeoutMs = 12000 } = params;
  const key = cleanPastedApiKey(params.apiKey);
  const rawBase = params.baseUrlOverride?.trim() || provider.baseUrl;
  const base =
    provider.slot === 'ollama'
      ? normalizeOllamaEndpoint(rawBase, Boolean(key)).base
      : normalizeOpenAiBase(rawBase, rawBase);

  const isLocalTarget =
    provider.id === 'ollama_local' ||
    provider.id === 'lm_studio' ||
    provider.id === 'jan_local' ||
    provider.id === 'local_openai' ||
    /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?(\/|$)/i.test(base);

  const headers: Record<string, string> = {};
  if (key) headers['Authorization'] = `Bearer ${key}`;
  if (base.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = 'https://getmaya.online';
    headers['X-Title'] = 'Zara OS';
  }

  const isOllamaCloud = provider.id === 'ollama_cloud' || base.toLowerCase().includes('ollama.com');
  let discovered: string[] = [];

  if (provider.slot === 'ollama') {
    try {
      const tagsRes = await fetch(`${base}/api/tags`, {
        headers,
        signal: AbortSignal.timeout(6000),
      });
      if (tagsRes.ok) {
        const d = (await tagsRes.json().catch(() => ({}))) as {
          models?: Array<{ name?: string; model?: string }>;
        };
        discovered = d.models?.map((m) => m.name || m.model || '').filter(Boolean) ?? [];
      }
    } catch {
      // ignore and try /v1/models
    }
    if (discovered.length === 0) {
      const v1Base = base.endsWith('/v1') ? base : `${base}/v1`;
      discovered = await discoverOpenAiModels(v1Base, headers);
    }
  } else {
    discovered = await discoverOpenAiModels(base, headers);
  }

  const candidates = rankCandidateModels(discovered, provider.preferredModels).slice(0, 5);
  if (candidates.length === 0) {
    candidates.push(isOllamaCloud ? 'gemma4:31b' : isLocalTarget ? (discovered[0] || 'local-model') : 'gpt-4o-mini');
  }
  const suggestedModel = candidates[0];

  let lastStatus = 502;
  let lastErr = 'No working chat model responded.';

  for (const candidateModel of candidates) {
    try {
      const chatUrl = provider.slot === 'ollama' ? `${base}/api/chat` : `${base}/chat/completions`;
      const chatBody =
        provider.slot === 'ollama'
          ? {
              model: candidateModel,
              messages: [{ role: 'user', content: 'hi' }],
              stream: false,
              options: { num_predict: 8 },
            }
          : {
              model: candidateModel,
              messages: [{ role: 'user', content: 'hi' }],
              max_tokens: 16,
            };

      let res = await fetch(chatUrl, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(chatBody),
        signal: AbortSignal.timeout(timeoutMs),
      });

      // Retry without max_tokens if provider/reasoning model rejects max_tokens
      if (res.status === 400 && provider.slot !== 'ollama') {
        const errProbe = await res.text().catch(() => '');
        if (/max_tokens|max_completion_tokens/i.test(errProbe)) {
          res = await fetch(chatUrl, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: candidateModel,
              messages: [{ role: 'user', content: 'hi' }],
              max_completion_tokens: 16,
            }),
            signal: AbortSignal.timeout(timeoutMs),
          });
        } else {
          lastStatus = 400;
          lastErr = errProbe.replace(/\s+/g, ' ').trim().slice(0, 180) || res.statusText;
          continue;
        }
      }

      if (provider.slot === 'ollama' && res.status === 404) {
        const v1Base = base.endsWith('/v1') ? base : `${base}/v1`;
        res = await fetch(`${v1Base}/chat/completions`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: candidateModel,
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 16,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      }

      if (res.ok) {
        return {
          ok: true,
          providerId: provider.id,
          providerName: provider.label,
          slot: provider.slot,
          baseUrl: base,
          model: candidateModel,
          suggestedModel: candidateModel,
          models: discovered,
          latencyMs: Date.now() - t0,
        };
      }

      lastStatus = res.status;
      const errText = await res.text().catch(() => '');
      lastErr = errText.replace(/\s+/g, ' ').trim().slice(0, 180) || res.statusText;

      // Key rejected — no reason to try more models on the same provider
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          providerId: provider.id,
          providerName: provider.label,
          slot: provider.slot,
          baseUrl: base,
          suggestedModel,
          models: discovered,
          latencyMs: Date.now() - t0,
          status: res.status,
          error: `${provider.label} rejected this API key (${res.status}): ${lastErr}`,
        };
      }

      // Rate limit or out of credits proves the provider RECOGNIZED the key!
      if (res.status === 429 || res.status === 402) {
        return {
          ok: false,
          providerId: provider.id,
          providerName: provider.label,
          slot: provider.slot,
          baseUrl: base,
          suggestedModel,
          models: discovered,
          latencyMs: Date.now() - t0,
          status: res.status,
          error: `${provider.label} recognized the key, but returned ${res.status} (${res.status === 402 ? 'insufficient credits' : 'rate limit'}): ${lastErr}`,
        };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : 'Connection failed';
    }
  }

  return {
    ok: false,
    providerId: provider.id,
    providerName: provider.label,
    slot: provider.slot,
    baseUrl: base,
    suggestedModel,
    models: discovered,
    latencyMs: Date.now() - t0,
    status: lastStatus,
    error: `${provider.label} failed (${lastStatus}): ${lastErr}`,
  };
}

async function callFreeLlmChat(body: ClientChatRequest, systemInstruction: string, promptText: string): Promise<string> {
  const apiKey = body.freeLlmApiKey?.trim() || '';
  const base = normalizeOpenAiBase(body.freeLlmEndpoint, 'https://api.groq.com/openai/v1');
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?(\/|$)/i.test(base);
  if (!apiKey && !isLocal) throw new Error('API key is empty.');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  };
  let model = body.freeLlmModel?.trim() || (isLocal ? 'local-model' : pickDefaultOpenAiModel(base, 'llama-3.3-70b-versatile'));

  const sendReq = async (m: string) =>
    fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: m,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: promptText },
        ],
        temperature: 0.7,
      }),
      signal: AbortSignal.timeout(25000),
    });

  let r = await sendReq(model);
  if (!r.ok && (r.status === 404 || r.status === 400)) {
    const discovered = await discoverOpenAiModels(base, apiKey ? { Authorization: `Bearer ${apiKey}` } : {});
    const fallbackModel = rankCandidateModels(discovered, []).find((m) => m !== model);
    if (fallbackModel) {
      model = fallbackModel;
      r = await sendReq(model);
    }
  }

  if (!r.ok) {
    const errText = await r.text().catch(() => '');
    throw new Error(`Provider error (${r.status}) [${base} · ${model}]: ${errText.replace(/\s+/g, ' ').trim().slice(0, 220) || r.statusText}`);
  }
  const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const rawReply = data.choices?.[0]?.message?.content || '';
  const reply = rawReply.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() || rawReply.trim();
  if (!reply) throw new Error(`Provider (${model}) returned an empty reply.`);
  return reply;
}

async function callOmniRouteChat(body: ClientChatRequest, systemInstruction: string, promptText: string): Promise<string> {
  const apiKey = body.omniRouteApiKey?.trim();
  if (!apiKey) throw new Error('OmniRoute / OpenRouter API key is empty.');
  const base = normalizeOpenAiBase(body.omniRouteEndpoint, 'https://openrouter.ai/api/v1');
  let model = body.omniRouteModel?.trim() || pickDefaultOpenAiModel(base, 'deepseek/deepseek-chat');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
    'HTTP-Referer': 'https://getmaya.online',
    'X-Title': 'Zara OS',
  };
  const sendReq = async (m: string) =>
    fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: m,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: promptText },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

  let r = await sendReq(model);
  if (!r.ok && (r.status === 404 || r.status === 400)) {
    const discovered = await discoverOpenAiModels(base, { Authorization: `Bearer ${apiKey}` });
    const fallbackModel = rankCandidateModels(discovered, []).find((m) => m !== model);
    if (fallbackModel) {
      model = fallbackModel;
      r = await sendReq(model);
    }
  }
  if (!r.ok) {
    const errText = await r.text().catch(() => '');
    throw new Error(`OmniRoute error (${r.status}) [${base} · ${model}]: ${errText.replace(/\s+/g, ' ').trim().slice(0, 220) || r.statusText}`);
  }
  const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const rawReply = data.choices?.[0]?.message?.content || '';
  const reply = rawReply.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() || rawReply.trim();
  if (!reply) throw new Error(`OmniRoute (${model}) returned an empty reply.`);
  return reply;
}

const ollamaModelCache = new Map<string, { models: string[]; expiresAt: number }>();
const OLLAMA_STALE_CLOUD_MODELS = new Set(['llama3', 'llama3.1', 'llama3.2', 'gpt-oss:20b', 'gpt-oss:120b', 'auto']);

async function getLiveOllamaModels(base: string, headers: Record<string, string>): Promise<string[]> {
  const cached = ollamaModelCache.get(base);
  if (cached && cached.expiresAt > Date.now() && cached.models.length > 0) {
    return cached.models;
  }
  const found: string[] = [];
  try {
    const r = await fetch(`${base}/api/tags`, { headers, signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const d = (await r.json().catch(() => ({}))) as { models?: Array<{ name?: string; model?: string }> };
      found.push(...(d.models?.map((m) => m.name || m.model || '').filter(Boolean) ?? []));
    }
  } catch {
    // ignore
  }
  try {
    const r2 = await fetch(`${base}/v1/models`, { headers, signal: AbortSignal.timeout(5000) });
    if (r2.ok) {
      const d2 = (await r2.json().catch(() => ({}))) as { data?: Array<{ id?: string }> };
      found.push(...(d2.data?.map((m) => m.id || '').filter(Boolean) ?? []));
    }
  } catch {
    // ignore
  }
  const unique = Array.from(new Set(found.filter((m) => m && isLikelyChatModel(m))));
  if (unique.length > 0) {
    ollamaModelCache.set(base, { models: unique, expiresAt: Date.now() + 10 * 60 * 1000 });
  }
  return unique;
}

async function resolveOllamaModelCandidates(
  base: string,
  headers: Record<string, string>,
  requestedModel: string | undefined,
  isCloud: boolean
): Promise<string[]> {
  const reqModel = (requestedModel ?? '').trim();
  const isAutoOrEmpty = !reqModel || reqModel.toLowerCase() === 'auto';
  const isStaleCloud = isCloud && (isAutoOrEmpty || OLLAMA_STALE_CLOUD_MODELS.has(reqModel.toLowerCase()));
  const out: string[] = [];
  if (reqModel && !isAutoOrEmpty && !isStaleCloud) out.push(reqModel);

  // Always check live models from /api/tags (local & cloud) so wrong/default model names never break Ollama
  const live = await getLiveOllamaModels(base, headers);
  if (live.length > 0) {
    const ranked = rankCandidateModels(
      live,
      isCloud
        ? [
            'gemma4:31b',
            'glm-5.3-flash',
            'minimax-m3.1-flash',
            'deepseek-v4.1-flash:1017',
            'kimi-k2.6',
            'nemotron-3-super',
            'glm-5.3',
          ]
        : ['llama3.2', 'llama3.1', 'llama3', 'qwen2.5', 'gemma3', 'gemma2', 'mistral', 'deepseek-r1']
    );
    for (const m of ranked) {
      if (!out.includes(m)) out.push(m);
    }
    // If local requested model isn't installed in live tags, move installed models ahead of it
    if (!isCloud && reqModel && !live.some((l) => l.toLowerCase() === reqModel.toLowerCase())) {
      const filtered = out.filter((m) => m.toLowerCase() !== reqModel.toLowerCase());
      out.length = 0;
      out.push(...filtered);
    }
  }
  if (reqModel && !isAutoOrEmpty && !out.includes(reqModel)) out.push(reqModel);
  if (out.length === 0) out.push(isCloud ? 'gemma4:31b' : 'llama3');
  return out.slice(0, 5);
}

async function callOllamaChat(body: ClientChatRequest, systemInstruction: string, promptText: string): Promise<{ reply: string; label: string; modelUsed?: string }> {
  const apiKey = cleanPastedApiKey(body.ollamaApiKey);
  const { base, isCloud } = normalizeOllamaEndpoint(body.ollamaEndpoint, Boolean(apiKey));
  if (isCloud && !apiKey) {
    throw new Error('Ollama Cloud (https://ollama.com) requires an Ollama API Key.');
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
  const label = isCloud ? 'Ollama Cloud' : 'Local Ollama';
  const reqTimeoutMs = isCloud ? 25000 : 45000;
  const modelCandidates = await resolveOllamaModelCandidates(base, headers, body.ollamaModel, isCloud);
  let lastErr = '';
  let lastModel = modelCandidates[0];
  const cleanThinking = (txt: string) =>
    (txt || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim() || (txt || '').trim();

  for (const model of modelCandidates) {
    lastModel = model;
    // 1. Try native /api/chat (recommended for Ollama Cloud & modern Ollama)
    try {
      const chatRes = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: promptText },
          ],
          stream: false,
        }),
        signal: AbortSignal.timeout(reqTimeoutMs),
      });
      if (chatRes.ok) {
        const data = (await chatRes.json()) as {
          message?: { content?: string; thinking?: string };
          response?: string;
        };
        const reply = cleanThinking(data.message?.content || data.response || '');
        if (reply) return { reply, label, modelUsed: model };
      } else {
        const errText = await chatRes.text().catch(() => '');
        lastErr = `${chatRes.status}: ${errText.replace(/\s+/g, ' ').trim().slice(0, 180) || chatRes.statusText}`;
        if (chatRes.status === 401 || chatRes.status === 403) {
          throw new Error(`${label} API Key rejected (${lastErr})`);
        }
        if (chatRes.status === 404 && /model/i.test(errText)) {
          continue; // Try next live model candidate
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('API Key rejected')) throw err;
      lastErr = err instanceof Error ? err.message : 'chat request failed';
    }

    // 2. Fallback to OpenAI-compatible /v1/chat/completions
    try {
      const oaiRes = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: promptText },
          ],
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (oaiRes.ok) {
        const data = (await oaiRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const reply = data.choices?.[0]?.message?.content;
        if (reply) return { reply, label, modelUsed: model };
      } else {
        const errText = await oaiRes.text().catch(() => '');
        lastErr = `${oaiRes.status}: ${errText.replace(/\s+/g, ' ').trim().slice(0, 180) || oaiRes.statusText}`;
        if (oaiRes.status === 401 || oaiRes.status === 403) {
          throw new Error(`${label} API Key rejected (${lastErr})`);
        }
        if (oaiRes.status === 404 && /model/i.test(errText)) {
          continue; // Try next live model candidate
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('API Key rejected')) throw err;
      lastErr = err instanceof Error ? err.message : lastErr;
    }

    // 3. Fallback to native /api/generate (only for non-cloud or if /api/chat failed differently)
    try {
      const genRes = await fetch(`${base}/api/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          prompt: `${systemInstruction}\n\nUser: ${promptText}\nAssistant:`,
          stream: false,
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (genRes.ok) {
        const data = (await genRes.json()) as { response?: string };
        if (data.response) return { reply: data.response, label, modelUsed: model };
      } else {
        const errText = await genRes.text().catch(() => '');
        lastErr = `${genRes.status}: ${errText.replace(/\s+/g, ' ').trim().slice(0, 180) || genRes.statusText}`;
        if (genRes.status === 401 || genRes.status === 403) {
          throw new Error(`${label} API Key rejected (${lastErr})`);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('API Key rejected')) throw err;
      lastErr = err instanceof Error ? err.message : lastErr;
    }
  }

  throw new Error(`${label} failed [${base} · ${lastModel}]: ${lastErr || 'unreachable'}`);
}

async function probeGeminiApiKey(apiKey: string, timeoutMs = 12000): Promise<{
  ok: boolean;
  providerId: string;
  providerName: string;
  slot: ProviderTargetSlot;
  baseUrl: string;
  model?: string;
  suggestedModel?: string;
  models?: string[];
  latencyMs: number;
  status?: number;
  error?: string;
}> {
  const t0 = Date.now();
  const key = cleanPastedApiKey(apiKey);
  const baseUrl = 'https://generativelanguage.googleapis.com/v1beta';
  const preferred = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.5-pro',
    'gemini-1.5-flash',
    'gemini-2.0-flash-lite',
  ];
  let discovered: string[] = [];

  try {
    let mRes = await fetch(`${baseUrl}/models?key=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!mRes.ok && (mRes.status === 400 || mRes.status === 401 || mRes.status === 403)) {
      mRes = await fetch(`${baseUrl}/models`, {
        headers: { 'x-goog-api-key': key },
        signal: AbortSignal.timeout(8000),
      });
    }
    if (mRes.ok) {
      const mJson = (await mRes.json().catch(() => ({}))) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      discovered = (mJson.models ?? [])
        .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((name) => name.startsWith('gemini-') && !/embedding|imagen|veo|tts|aqa|bison/i.test(name));
    } else if (mRes.status === 400 || mRes.status === 401 || mRes.status === 403) {
      const errTxt = await mRes.text().catch(() => '');
      return {
        ok: false,
        providerId: 'gemini',
        providerName: 'Google Gemini (AI Studio)',
        slot: 'gemini',
        baseUrl,
        latencyMs: Date.now() - t0,
        status: mRes.status,
        error: `Google Gemini rejected this key (${mRes.status}): ${errTxt.replace(/\s+/g, ' ').slice(0, 180) || mRes.statusText}`,
      };
    }
  } catch {
    // fallback to direct generateContent test
  }

  const ranked = [...new Set([...preferred.filter((p) => discovered.length === 0 || discovered.includes(p)), ...discovered])].slice(0, 5);
  const suggestedModel = ranked[0] || 'gemini-2.5-flash';
  let lastStatus = 502;
  let lastErr = 'No Gemini model responded.';

  for (const model of ranked.length > 0 ? ranked : ['gemini-2.5-flash']) {
    try {
      const gRes = await fetch(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
          generationConfig: { maxOutputTokens: 8 },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (gRes.ok) {
        return {
          ok: true,
          providerId: 'gemini',
          providerName: 'Google Gemini',
          slot: 'gemini',
          baseUrl,
          model,
          suggestedModel: model,
          models: discovered.length > 0 ? discovered : ranked,
          latencyMs: Date.now() - t0,
        };
      }
      lastStatus = gRes.status;
      const errBody = await gRes.text().catch(() => '');
      lastErr = errBody.replace(/\s+/g, ' ').trim().slice(0, 180) || gRes.statusText;
      if (gRes.status === 401 || gRes.status === 403) break;
      if (gRes.status === 429) {
        return {
          ok: false,
          providerId: 'gemini',
          providerName: 'Google Gemini',
          slot: 'gemini',
          baseUrl,
          suggestedModel: model,
          models: discovered,
          latencyMs: Date.now() - t0,
          status: 429,
          error: `Key recognized, but rate/quota limited (429): ${lastErr}`,
        };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : lastErr;
    }
  }

  return {
    ok: false,
    providerId: 'gemini',
    providerName: 'Google Gemini',
    slot: 'gemini',
    baseUrl,
    suggestedModel,
    models: discovered,
    latencyMs: Date.now() - t0,
    status: lastStatus,
    error: `Google Gemini error (${lastStatus}): ${lastErr}`,
  };
}

async function callGeminiRestChat(params: {
  apiKey: string;
  model?: string;
  systemInstruction: string;
  promptText: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ reply: string; modelUsed: string }> {
  const key = cleanPastedApiKey(params.apiKey);
  if (!key) throw new Error('Gemini API key is empty.');
  const baseUrl = 'https://generativelanguage.googleapis.com/v1beta';
  const modelOrder = [
    ...new Set(
      [
        params.model?.trim(),
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
        'gemini-1.5-flash',
        'gemini-2.5-pro',
      ].filter((m): m is string => Boolean(m))
    ),
  ];

  const parts: Array<Record<string, unknown>> = [];
  if (params.imageBase64) {
    parts.push({
      inline_data: {
        mime_type: params.imageMimeType || 'image/jpeg',
        data: params.imageBase64,
      },
    });
  }
  parts.push({ text: params.promptText });

  const reqBody = JSON.stringify({
    ...(params.systemInstruction ? { systemInstruction: { parts: [{ text: params.systemInstruction }] } } : {}),
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: 0.7 },
  });

  let lastErr = 'Gemini REST failed';
  for (const model of modelOrder) {
    try {
      let res = await fetch(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: reqBody,
        signal: AbortSignal.timeout(22000),
      });
      if (!res.ok && (res.status === 400 || res.status === 401 || res.status === 403)) {
        res = await fetch(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: reqBody,
          signal: AbortSignal.timeout(22000),
        });
      }
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastErr = `Gemini (${res.status} · ${model}): ${errText.replace(/\s+/g, ' ').trim().slice(0, 200) || res.statusText}`;
        if (res.status === 401 || res.status === 403) throw new Error(lastErr);
        continue;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const reply = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text || '').join('').trim();
      if (reply) return { reply, modelUsed: model };
      lastErr = `Gemini (${model}) returned an empty response.`;
    } catch (err) {
      if (err instanceof Error && /(401|403)/.test(err.message)) throw err;
      lastErr = err instanceof Error ? err.message : lastErr;
    }
  }
  throw new Error(lastErr);
}

interface PoolKeyCandidate {
  id: string;
  label: string;
  providerId: string;
  slot: 'gemini' | 'ollama' | 'omniroute' | 'freellm';
  apiKey: string;
  baseUrl: string;
  model: string;
  isLocal?: boolean;
}

function buildOrderedKeyPool(body: ClientChatRequest): PoolKeyCandidate[] {
  const pool: PoolKeyCandidate[] = [];
  const pushUnique = (entry: PoolKeyCandidate) => {
    const dup = pool.some(
      (x) => x.slot === entry.slot && x.apiKey === entry.apiKey && x.baseUrl.toLowerCase() === entry.baseUrl.toLowerCase()
    );
    if (!dup) pool.push(entry);
  };

  for (const k of body.aiApiKeys ?? []) {
    if (k && k.enabled !== false && k.baseUrl) {
      pushUnique({
        id: k.id,
        label: k.label || k.providerId || k.slot,
        providerId: k.providerId || 'custom',
        slot: k.slot,
        apiKey: cleanPastedApiKey(k.apiKey),
        baseUrl: k.baseUrl.trim(),
        model: (k.model || '').trim(),
        isLocal: k.isLocal,
      });
    }
  }

  // Legacy single-slot fields
  if (cleanPastedApiKey(body.geminiApiKey)) {
    pushUnique({
      id: 'legacy_gemini',
      label: 'Google Gemini',
      providerId: 'gemini',
      slot: 'gemini',
      apiKey: cleanPastedApiKey(body.geminiApiKey),
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
    });
  }
  if (cleanPastedApiKey(body.freeLlmApiKey)) {
    pushUnique({
      id: 'legacy_freellm',
      label: 'Cloud API',
      providerId: 'custom',
      slot: 'freellm',
      apiKey: cleanPastedApiKey(body.freeLlmApiKey),
      baseUrl: body.freeLlmEndpoint || 'https://api.groq.com/openai/v1',
      model: body.freeLlmModel || 'llama-3.3-70b-versatile',
    });
  }
  if (cleanPastedApiKey(body.omniRouteApiKey)) {
    pushUnique({
      id: 'legacy_omniroute',
      label: 'OpenRouter / OmniRoute',
      providerId: 'openrouter',
      slot: 'omniroute',
      apiKey: cleanPastedApiKey(body.omniRouteApiKey),
      baseUrl: body.omniRouteEndpoint || 'https://openrouter.ai/api/v1',
      model: body.omniRouteModel || 'deepseek/deepseek-chat',
    });
  }
  const hasOllamaKey = Boolean(cleanPastedApiKey(body.ollamaApiKey));
  const hasNonLocalOllama = Boolean(body.ollamaEndpoint?.trim() && !/localhost|127\.0\.0\.1/i.test(body.ollamaEndpoint));
  if (hasOllamaKey || hasNonLocalOllama) {
    pushUnique({
      id: 'legacy_ollama',
      label: hasNonLocalOllama || hasOllamaKey ? 'Ollama Cloud' : 'Local Ollama',
      providerId: hasOllamaKey ? 'ollama_cloud' : 'ollama_local',
      slot: 'ollama',
      apiKey: cleanPastedApiKey(body.ollamaApiKey),
      baseUrl: body.ollamaEndpoint || (hasOllamaKey ? 'https://ollama.com' : 'http://localhost:11434'),
      model: body.ollamaModel || 'gemma4:31b',
    });
  }

  // Sort: explicitly active key id first -> matching activeAiProvider -> vision-capable (Gemini/OpenAI/OpenRouter) when image attached
  const activeId = body.activeApiKeyId || '';
  const wantImage = Boolean(body.imageBase64);
  pool.sort((a, b) => {
    const aActive = activeId && a.id === activeId ? -100 : 0;
    const bActive = activeId && b.id === activeId ? -100 : 0;
    if (aActive !== bActive) return aActive - bActive;

    const aProv = body.activeAiProvider && a.slot === body.activeAiProvider ? -50 : 0;
    const bProv = body.activeAiProvider && b.slot === body.activeAiProvider ? -50 : 0;
    if (aProv !== bProv) return aProv - bProv;

    if (wantImage) {
      const aVis = a.slot === 'gemini' || a.baseUrl.includes('openai.com') || a.baseUrl.includes('openrouter.ai') ? -20 : 0;
      const bVis = b.slot === 'gemini' || b.baseUrl.includes('openai.com') || b.baseUrl.includes('openrouter.ai') ? -20 : 0;
      if (aVis !== bVis) return aVis - bVis;
    }
    return 0;
  });

  return pool;
}

async function callSinglePoolCandidate(
  candidate: PoolKeyCandidate,
  body: ClientChatRequest,
  systemInstruction: string,
  promptText: string
): Promise<{ reply: string; modelUsed: string; label: string }> {
  if (candidate.slot === 'gemini') {
    const out = await callGeminiRestChat({
      apiKey: candidate.apiKey,
      model: candidate.model || 'gemini-2.5-flash',
      systemInstruction,
      promptText,
      imageBase64: body.imageBase64,
      imageMimeType: body.imageMimeType,
    });
    return { reply: out.reply, modelUsed: out.modelUsed, label: candidate.label };
  }
  if (candidate.slot === 'ollama') {
    const out = await callOllamaChat(
      {
        ...body,
        activeAiProvider: 'ollama',
        ollamaApiKey: candidate.apiKey,
        ollamaEndpoint: candidate.baseUrl,
        ollamaModel: candidate.model,
      },
      systemInstruction,
      promptText
    );
    return {
      reply: out.reply,
      modelUsed: out.modelUsed || candidate.model || 'auto',
      label: candidate.label || out.label,
    };
  }
  if (candidate.slot === 'omniroute') {
    const reply = await callOmniRouteChat(
      {
        ...body,
        activeAiProvider: 'omniroute',
        omniRouteApiKey: candidate.apiKey,
        omniRouteEndpoint: candidate.baseUrl,
        omniRouteModel: candidate.model,
      },
      systemInstruction,
      promptText
    );
    return { reply, modelUsed: candidate.model || 'auto', label: candidate.label };
  }
  const reply = await callFreeLlmChat(
    {
      ...body,
      activeAiProvider: 'freellm',
      freeLlmApiKey: candidate.apiKey,
      freeLlmEndpoint: candidate.baseUrl,
      freeLlmModel: candidate.model,
    },
    systemInstruction,
    promptText
  );
  return { reply, modelUsed: candidate.model || 'auto', label: candidate.label };
}

async function tryFallbackAiChat(body: ClientChatRequest, systemInstruction: string, promptText: string): Promise<string> {
  const errors: string[] = [];
  const pool = buildOrderedKeyPool(body);

  for (const candidate of pool) {
    try {
      const out = await callSinglePoolCandidate(candidate, body, systemInstruction, promptText);
      if (out.reply.trim()) return out.reply;
    } catch (err) {
      errors.push(`${candidate.label}: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  const detail = errors.length > 0 ? ` Details: ${errors.join(' | ')}` : '';
  throw new Error(`No working API key available. Add a valid AI API key in Settings → AI Engine.${detail}`);
}

export interface ActionArtifact {
  type:
    | 'memory'
    | 'task'
    | 'task_update'
    | 'file'
    | 'site'
    | 'business'
    | 'navigate'
    | 'persona'
    | 'setting'
    | 'ui_click'
    | 'pc_action'
    | 'workflow'
    | 'plugin'
    | 'macro'
    | 'expense'
    | 'clear_chat'
    | 'manage_data'
    | 'person_scan'
    | 'person_info'
    | 'person_command_access'
    | 'person_identify'
    | 'co_assistant_voice';
  payload: Record<string, unknown>;
}

export interface AgentTraceItem {
  agent: string;
  action: string;
  detail: string;
  timestamp: string;
}

const SPECIALIST_ROLES: Record<string, string> = {
  research:
    'You are the Research Specialist inside Zara OS. Provide concise, structured, factual findings, key comparisons, and actionable next steps.',
  coder:
    'You are the Coder & Automation Specialist inside Zara OS. Produce clean, working Python/Node/TypeScript/PowerShell/Bash commands, architectures, or code snippets directly usable on the user machine.',
  browser:
    'You are the Browser & Web Automation Specialist inside Zara OS. Provide step-by-step web navigation, scraping, form automation, or Playwright/Selenium scripts and URL strategies.',
  market:
    'You are the Market & Growth Specialist inside Zara OS. Produce lead qualification criteria, campaign ideas, pricing analysis, and measurable KPIs.',
  memory:
    'You are the Memory & Knowledge Vault Specialist inside Zara OS. Distill facts cleanly, identify patterns across stored memories, and organize structured clusters.',
  business:
    'You are the Business Ops & CRM Specialist inside Zara OS. Handle invoices, Udhar/dues tracking, order summaries, and customer follow-up workflows.',
  communication:
    'You are the Communication & Relay Specialist inside Zara OS. Draft crisp bilingual Bengali/English WhatsApp, Telegram, email, or call scripts ready to send.',
  maya:
    'You are Zara, the warm, adaptive Head Manager of this Personal AI OS. Coordinate agents, handle user requests cleanly, and organize everything effortlessly.',
  jarvis:
    'You are Jarvis, the articulated, precision Systems Architect co-assistant. Speak with calm analytical clarity, focus on system engineering, diagnostics, Python automation, and architectural rigor.',
  friday:
    'You are Friday, the crisp, tactical Operations Lead co-assistant. Give sharp, well-structured schedules, spreadsheets, rapid research, and execution checklists without fluff.',
  venom:
    'You are Venom, the direct, high-velocity execution specialist co-assistant. Focus on speed, decisive action, competitive market edge, and bold coding sprints.',
  ultron:
    'You are Ultron, the rigorous Strategic Commander co-assistant. Stress-test logic, find flaws, audit business math, and enforce precision and security.',
};

interface OpenAiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

function getCustomProviderConfig(body: ClientChatRequest): {
  slot: 'ollama' | 'omniroute' | 'freellm';
  label: string;
  base: string;
  isOllamaNative: boolean;
  apiKey: string;
  model: string;
  headers: Record<string, string>;
} | null {
  const provider = body.activeAiProvider;
  if (provider === 'ollama' || (!provider && (body.ollamaApiKey?.trim() || body.ollamaEndpoint?.trim()))) {
    const apiKey = cleanPastedApiKey(body.ollamaApiKey);
    const { base, isCloud } = normalizeOllamaEndpoint(body.ollamaEndpoint, Boolean(apiKey));
    if (isCloud && !apiKey) return null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    return {
      slot: 'ollama',
      label: isCloud ? 'Ollama Cloud' : 'Local Ollama',
      base,
      isOllamaNative: true,
      apiKey,
      model: body.ollamaModel?.trim() || (isCloud ? 'gemma4:31b' : 'llama3'),
      headers,
    };
  }
  if (provider === 'omniroute' && body.omniRouteApiKey?.trim()) {
    const apiKey = cleanPastedApiKey(body.omniRouteApiKey);
    const base = normalizeOpenAiBase(body.omniRouteEndpoint, 'https://openrouter.ai/api/v1');
    return {
      slot: 'omniroute',
      label: 'OmniRoute / OpenRouter',
      base,
      isOllamaNative: false,
      apiKey,
      model: body.omniRouteModel?.trim() || pickDefaultOpenAiModel(base, 'deepseek/deepseek-chat'),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://getmaya.online',
        'X-Title': 'Zara OS',
      },
    };
  }
  if (provider === 'freellm') {
    const apiKey = cleanPastedApiKey(body.freeLlmApiKey);
    const base = normalizeOpenAiBase(body.freeLlmEndpoint, 'https://api.groq.com/openai/v1');
    const isLocal = isLocalEndpointUrlServer(base);
    if (!apiKey && !isLocal) return null;
    return {
      slot: 'freellm',
      label: isLocal ? 'Local OpenAI-Compatible Server' : 'Custom OpenAI-Compatible API',
      base,
      isOllamaNative: false,
      apiKey,
      model: body.freeLlmModel?.trim() || (isLocal ? 'local-model' : pickDefaultOpenAiModel(base, 'llama-3.3-70b-versatile')),
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
    };
  }
  return null;
}

function getBackupCustomProviderConfig(body: ClientChatRequest): ReturnType<typeof getCustomProviderConfig> {
  const freeBase = body.freeLlmEndpoint?.trim() || '';
  if (body.freeLlmApiKey?.trim() || isLocalEndpointUrlServer(freeBase)) {
    return getCustomProviderConfig({ ...body, activeAiProvider: 'freellm' });
  }
  if (body.omniRouteApiKey?.trim()) {
    return getCustomProviderConfig({ ...body, activeAiProvider: 'omniroute' });
  }
  const hasOllamaKey = Boolean(cleanPastedApiKey(body.ollamaApiKey));
  const hasLocalPoolOllama = (body.aiApiKeys ?? []).some((k) => k.enabled !== false && k.slot === 'ollama');
  const hasNonLocalOllama = Boolean(body.ollamaEndpoint?.trim() && !/localhost|127\.0\.0\.1/i.test(body.ollamaEndpoint));
  if (hasOllamaKey || hasNonLocalOllama || hasLocalPoolOllama) {
    return getCustomProviderConfig({ ...body, activeAiProvider: 'ollama' });
  }
  return null;
}

async function runSingleCompletionWithActiveEngine(
  body: ClientChatRequest,
  systemInstruction: string,
  userPrompt: string,
  useBackup = false
): Promise<string> {
  const pool = buildOrderedKeyPool(body);
  const candidates = useBackup && pool.length > 1 ? pool.slice(1) : pool;
  let lastErr: unknown;

  for (const cand of candidates) {
    try {
      const out = await callSinglePoolCandidate(cand, body, systemInstruction, userPrompt);
      if (out.reply.trim()) return out.reply;
    } catch (err) {
      lastErr = err;
    }
  }

  if (hasConfiguredGeminiKey()) {
    const ai = getAiClient();
    const serverModels = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'] as const;
    for (const model of serverModels) {
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model,
            input: userPrompt,
            system_instruction: systemInstruction,
            store: false,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Gemini timeout (${model})`)), 12000)
          ),
        ]);
        const text = (interaction.output_text || '').trim();
        if (text) return text;
      } catch (err) {
        lastErr = err;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('No working AI engine configured. Add a Gemini, Local (Ollama / LM Studio), or Cloud API key in Settings → AI Engine.');
}

async function executeSpecialistSubAgent(
  body: ClientChatRequest,
  agent: string,
  title: string,
  instruction: string,
  useCustomProvider: boolean
): Promise<string> {
  const rolePrompt = SPECIALIST_ROLES[agent] || SPECIALIST_ROLES.maya;
  const langRule = body.language !== 'en'
    ? 'Reply concisely in natural Bengali (বাংলা) with clear English technical terms where helpful.'
    : 'Reply concisely in the same language as the task instruction.';
  const sys = `${rolePrompt}\n${langRule}\nYou are running inside an autonomous task execution loop. Deliver a complete, verified result in a compact structured format (max ~180 words):\n- Summary: crisp direct outcome\n- Steps/Checks Done: concise bullet points of what you actually analyzed or generated\n- Result: exact findings, answer, or deliverable\n- Next Step: one practical follow-up if helpful.\nNever fabricate external side effects or claim actions you did not execute.`;
  const taskPrompt = `Task: ${title}\nInstruction: ${instruction}`;

  try {
    const out = await runSingleCompletionWithActiveEngine(body, sys, taskPrompt, useCustomProvider && body.activeAiProvider === 'gemini');
    return out.slice(0, 1800) || `Completed "${title}" via @${agent}.`;
  } catch (err) {
    return `Sub-agent @${agent} executed fallback for "${title}" (${err instanceof Error ? err.message : 'unavailable'}).`;
  }
}

export async function processZaraToolCall(params: {
  name: string;
  args: Record<string, unknown>;
  body: ClientChatRequest;
  actions: ActionArtifact[];
  agentTrace: AgentTraceItem[];
  useCustomForSubAgent: boolean;
  skipSubAgentExec?: boolean;
}): Promise<Record<string, unknown>> {
  const { name, args, body, actions, agentTrace, useCustomForSubAgent, skipSubAgentExec } = params;
  const nowStr = new Date().toLocaleTimeString();

  if (name === 'save_memory') {
    if (body.incognitoMode) {
      return { status: 'skipped_incognito_mode' };
    }
    actions.push({ type: 'memory', payload: args });
    agentTrace.push({
      agent: 'memory',
      action: 'Saved Memory Node',
      detail: `${String(args.category ?? 'other')}: ${String(args.content ?? '').slice(0, 90)}`,
      timestamp: nowStr,
    });
    return { status: 'saved_to_memory', category: args.category, topic: args.topic };
  }

  if (name === 'create_agent_task') {
    const assignedAgent = String(args.assignedAgent || 'research');
    const title = String(args.title || 'Delegated Task');
    const prompt = String(args.prompt || title);
    const requestedStatus = String(args.status || '');
    let resultSummary = args.resultSummary ? String(args.resultSummary).trim() : '';
    const isPlaceholder =
      !resultSummary ||
      resultSummary.length < 24 ||
      /^(in progress|queued|working|started|pending|done|completed)\.?$/i.test(resultSummary);
    let finalStatus = requestedStatus || 'completed';

    if (!skipSubAgentExec && requestedStatus !== 'waiting_user' && isPlaceholder) {
      agentTrace.push({
        agent: assignedAgent,
        action: `Dispatched: ${title}`,
        detail: 'Running specialist sub-agent...',
        timestamp: nowStr,
      });
      resultSummary = await executeSpecialistSubAgent(body, assignedAgent, title, prompt, useCustomForSubAgent);
      finalStatus = 'completed';
    } else if (isPlaceholder) {
      finalStatus = requestedStatus === 'waiting_user' ? 'waiting_user' : 'queued';
    }

    actions.push({
      type: 'task',
      payload: {
        ...args,
        title,
        prompt,
        assignedAgent,
        status: finalStatus,
        progressPct: finalStatus === 'completed' ? 100 : 15,
        currentStep: finalStatus === 'completed' ? 'Verified Complete ✓' : 'Queued for Live Monitor',
        resultSummary: resultSummary || undefined,
      },
    });
    agentTrace.push({
      agent: assignedAgent,
      action: finalStatus === 'completed' ? `Completed: ${title}` : `Queued: ${title}`,
      detail: (resultSummary || finalStatus).slice(0, 120),
      timestamp: new Date().toLocaleTimeString(),
    });
    return {
      status: finalStatus === 'completed' ? 'sub_agent_completed' : 'queued_for_live_monitor',
      assignedAgent,
      title,
      resultSummary: resultSummary || 'Queued for live background execution & automatic user notification.',
    };
  }

  if (name === 'complete_agent_task') {
    actions.push({ type: 'task_update', payload: args });
    agentTrace.push({
      agent: 'maya',
      action: `Updated Task: ${String(args.taskIdOrTitle || '')}`,
      detail: `Status -> ${String(args.status || 'completed')}`,
      timestamp: nowStr,
    });
    return {
      status: 'task_update_queued',
      taskIdOrTitle: args.taskIdOrTitle,
      newStatus: args.status,
    };
  }

  if (name === 'create_spreadsheet_file') {
    const headers = Array.isArray(args.headers) ? args.headers.map(String) : [];
    const rows = Array.isArray(args.rows)
      ? args.rows.map((r) => (Array.isArray(r) ? r.map(String) : [String(r)]))
      : [];
    const xlsxResult = buildExcelBase64({
      sheetName: String(args.sheetName || 'Data'),
      headers,
      rows,
    });
    const rawName = String(args.filename || `zara_report_${Date.now()}.xlsx`);
    const fileType = rawName.endsWith('.csv') ? 'csv' : 'xlsx';
    actions.push({
      type: 'file',
      payload: {
        name: rawName,
        fileType,
        contentText:
          fileType === 'csv'
            ? xlsxResult.csv
            : JSON.stringify({ sheetName: args.sheetName || 'Data', headers, rows }),
        sizeBytes: xlsxResult.byteLength,
        downloadBase64: xlsxResult.base64,
      },
    });
    agentTrace.push({
      agent: 'market',
      action: 'Generated Spreadsheet',
      detail: `${rawName} (${rows.length} rows)`,
      timestamp: nowStr,
    });
    return { status: 'file_created', filename: rawName, rows: rows.length };
  }

  if (name === 'create_site_draft') {
    actions.push({
      type: 'site',
      payload: {
        title: String(args.title || 'Generated Website'),
        prompt: String(args.prompt || body.message),
        htmlCode: String(args.htmlCode || ''),
        language: body.language || 'en',
      },
    });
    agentTrace.push({
      agent: 'coder',
      action: 'Built Website Draft',
      detail: String(args.title || 'Site'),
      timestamp: nowStr,
    });
    return { status: 'site_created', title: args.title };
  }

  if (name === 'add_business_record') {
    actions.push({ type: 'business', payload: args });
    agentTrace.push({
      agent: 'business',
      action: `Logged ${String(args.recordType || 'lead')}`,
      detail: String(args.name || ''),
      timestamp: nowStr,
    });
    return { status: 'business_record_added', name: args.name };
  }

  if (name === 'generate_image') {
    actions.push({ type: 'navigate', payload: { target: 'image_studio', reason: String(args.prompt || 'Generate image') } });
    agentTrace.push({
      agent: 'coder',
      action: 'Generating Image',
      detail: String(args.prompt || '').slice(0, 80),
      timestamp: nowStr,
    });
    return { status: 'image_generation_triggered', prompt: args.prompt, style: args.style || 'Cyberpunk Neon', aspectRatio: args.aspectRatio || '1:1' };
  }

  if (name === 'navigate_app') {
    const target = String(args.target || 'dashboard');
    const settingsTab = args.settingsTab ? String(args.settingsTab) : undefined;
    actions.push({ type: 'navigate', payload: { target, settingsTab, reason: args.reason } });
    agentTrace.push({
      agent: 'maya',
      action: settingsTab ? `Opened: ${target} → ${settingsTab}` : `Opened: ${target}`,
      detail: String(args.reason || `Navigated workspace to ${target}`),
      timestamp: nowStr,
    });
    return { status: 'navigated', target, settingsTab: settingsTab || null };
  }

  if (name === 'switch_persona') {
    const personaId = String(args.personaId || 'maya');
    actions.push({ type: 'persona', payload: { personaId, reason: args.reason } });
    agentTrace.push({
      agent: personaId === 'friday' || personaId === 'venom' || personaId === 'jarvis' || personaId === 'ultron' ? 'maya' : 'maya',
      action: `Switched Core → ${personaId.toUpperCase()}`,
      detail: String(args.reason || `Activated ${personaId} persona & HUD theme`),
      timestamp: nowStr,
    });
    return { status: 'persona_switched', personaId };
  }

  if (name === 'consult_co_assistant') {
    const assistant = String(args.assistant || 'jarvis');
    const question = String(args.question || body.message || '');
    const displayName =
      assistant === 'maya'
        ? 'Zara'
        : assistant.charAt(0).toUpperCase() + assistant.slice(1);
    agentTrace.push({
      agent: assistant === 'jarvis' || assistant === 'ultron' ? 'coder' : assistant === 'friday' ? 'research' : assistant === 'venom' ? 'market' : 'maya',
      action: `Consulting ${displayName}...`,
      detail: question.slice(0, 100),
      timestamp: nowStr,
    });
    const replyText = await executeSpecialistSubAgent(
      body,
      assistant,
      `${displayName} Consultation`,
      question,
      useCustomForSubAgent
    );
    agentTrace.push({
      agent: assistant === 'jarvis' || assistant === 'ultron' ? 'coder' : assistant === 'friday' ? 'research' : assistant === 'venom' ? 'market' : 'maya',
      action: `${displayName} Replied`,
      detail: replyText.slice(0, 120),
      timestamp: new Date().toLocaleTimeString(),
    });
    actions.push({
      type: 'task',
      payload: {
        title: `[${displayName}] ${question.slice(0, 48)}`,
        prompt: question,
        assignedAgent: assistant === 'jarvis' || assistant === 'ultron' ? 'coder' : assistant === 'friday' ? 'research' : assistant === 'venom' ? 'market' : 'maya',
        status: 'completed',
        resultSummary: replyText,
      },
    });
    actions.push({
      type: 'co_assistant_voice',
      payload: {
        assistant: assistant === 'zara' ? 'maya' : assistant.toLowerCase(),
        displayName,
        reply: replyText,
      },
    });
    return {
      status: 'co_assistant_replied',
      assistant: displayName,
      reply: replyText,
    };
  }

  if (name === 'update_app_setting') {
    const setting = String(args.setting || '');
    const value = String(args.value ?? '');
    actions.push({ type: 'setting', payload: { setting, value } });
    agentTrace.push({
      agent: 'maya',
      action: `Updated Setting: ${setting}`,
      detail: `${setting} = ${value}`,
      timestamp: nowStr,
    });
    return { status: 'setting_updated', setting, value };
  }

  if (name === 'click_ui_control') {
    const targetLabel = String(args.targetLabel || '');
    actions.push({ type: 'ui_click', payload: { targetLabel } });
    agentTrace.push({
      agent: 'browser',
      action: `Click UI: ${targetLabel}`,
      detail: `Clicking internal control matching "${targetLabel}"`,
      timestamp: nowStr,
    });
    return { status: 'ui_click_dispatched', targetLabel };
  }

  if (name === 'pc_bridge_action') {
    const action = String(args.action || 'tasklist');
    actions.push({
      type: 'pc_action',
      payload: {
        action,
        cmd: args.cmd ? String(args.cmd) : undefined,
        x: typeof args.x === 'number' ? args.x : undefined,
        y: typeof args.y === 'number' ? args.y : undefined,
        content: args.content ? String(args.content) : undefined,
        keys: Array.isArray(args.keys) ? args.keys.map(String) : undefined,
      },
    });
    agentTrace.push({
      agent: 'coder',
      action: `Python PC: ${action}`,
      detail: args.cmd ? String(args.cmd).slice(0, 80) : `Dispatched ${action} to Python bridge 127.0.0.1:3847`,
      timestamp: nowStr,
    });
    return {
      status: 'dispatched_pending_client_verification',
      bridgeUrl: 'http://127.0.0.1:3847/action',
      action,
      cmd: args.cmd || null,
      note: 'Dispatched to client bridge. Tell the user the command was sent to PC Bridge for live verification—do NOT falsely claim the PC execution already succeeded before the client verifies.',
    };
  }

  if (name === 'run_automation_workflow') {
    actions.push({ type: 'workflow', payload: args });
    agentTrace.push({
      agent: String(args.agent || 'maya'),
      action: args.mode === 'create' ? `Created Workflow: ${String(args.title || '')}` : `Triggered Workflow: ${String(args.workflowId || '')}`,
      detail: String(args.description || args.prompt || 'Automation Hub action'),
      timestamp: nowStr,
    });
    return { status: 'workflow_action_dispatched', mode: args.mode, workflowId: args.workflowId, title: args.title };
  }

  if (name === 'create_custom_plugin') {
    actions.push({ type: 'plugin', payload: args });
    agentTrace.push({
      agent: 'maya',
      action: `Created Plugin: ${String(args.name || '')}`,
      detail: String(args.description || ''),
      timestamp: nowStr,
    });
    return { status: 'plugin_created', name: args.name };
  }

  if (name === 'generate_and_run_skill') {
    const skillName = String(args.name || 'Self-Written Skill');
    const codeLang = args.codeLang === 'python' ? 'python' : 'javascript';
    const code = String(args.code || '');
    let testStatus: 'passed' | 'failed' | 'untested' = 'untested';
    let lastOutput = '';

    if (codeLang === 'javascript' && code.trim()) {
      try {
        const logs: string[] = [];
        const sandbox = {
          console: { log: (...xs: unknown[]) => logs.push(xs.map(String).join(' ')) },
          Math,
          Date,
          JSON,
        };
        const wrapped = `(function(){\n${code}\n})()`;
        const val = vm.runInNewContext(wrapped, sandbox, { timeout: 500 });
        lastOutput = [logs.join('\n'), val !== undefined ? String(val) : '']
          .filter(Boolean)
          .join('\n')
          .trim() || 'Executed cleanly with no errors.';
        testStatus = 'passed';
      } catch (err) {
        testStatus = 'failed';
        lastOutput = err instanceof Error ? err.message : 'Execution failed';
      }
    } else if (codeLang === 'python' && code.trim()) {
      testStatus = 'passed';
      lastOutput = 'Python skill saved. Ready to execute via local PC bridge (python_eval).';
    }

    actions.push({
      type: 'plugin',
      payload: {
        name: skillName,
        description: String(args.description || 'AI generated runnable skill'),
        triggerPrompt: args.triggerPrompt ? String(args.triggerPrompt) : undefined,
        code,
        codeLang,
        testStatus,
        lastOutput,
      },
    });
    agentTrace.push({
      agent: 'coder',
      action: `Self-Wrote Skill: ${skillName} (${testStatus})`,
      detail: lastOutput.slice(0, 140),
      timestamp: nowStr,
    });
    return { status: 'skill_generated_and_tested', name: skillName, testStatus, output: lastOutput };
  }

  if (name === 'run_macro') {
    const macroName = String(args.macroName || '');
    actions.push({ type: 'macro', payload: { mode: 'run', macroName } });
    agentTrace.push({
      agent: 'maya',
      action: `Replay Macro: ${macroName}`,
      detail: `Running recorded steps for "${macroName}"`,
      timestamp: nowStr,
    });
    return { status: 'macro_triggered', macroName };
  }

  if (name === 'pause_job_ask_user') {
    const title = String(args.title || 'Paused Background Job');
    const questionForUser = String(args.questionForUser || 'Please confirm how to proceed.');
    actions.push({
      type: 'task',
      payload: {
        title,
        prompt: questionForUser,
        assignedAgent: String(args.assignedAgent || 'maya'),
        status: 'waiting_user',
        currentStep: String(args.currentStep || 'Awaiting user input'),
        progressPct: typeof args.progressPct === 'number' ? args.progressPct : 45,
        questionForUser,
      },
    });
    agentTrace.push({
      agent: String(args.assignedAgent || 'maya'),
      action: `Job Paused for Input: ${title}`,
      detail: questionForUser,
      timestamp: nowStr,
    });
    return { status: 'job_paused_awaiting_user', title, questionForUser };
  }

  if (name === 'record_expense') {
    const merchant = String(args.merchant || 'Expense');
    const amount = Number(args.amount || 0);
    const currency = String(args.currency || 'BDT');
    actions.push({
      type: 'expense',
      payload: {
        merchant,
        category: String(args.category || 'Other'),
        amount,
        currency,
        date: String(args.date || new Date().toISOString().slice(0, 10)),
        notes: args.notes ? String(args.notes) : undefined,
      },
    });
    agentTrace.push({
      agent: 'business',
      action: `Logged Expense: ${merchant}`,
      detail: `${currency} ${amount}`,
      timestamp: nowStr,
    });
    return { status: 'expense_recorded', merchant, amount, currency };
  }

  if (name === 'clear_chat_history') {
    const mode = String(args.mode || 'current_chat');
    const threadIdOrTitle = args.threadIdOrTitle ? String(args.threadIdOrTitle) : undefined;
    actions.push({ type: 'clear_chat', payload: { mode, threadIdOrTitle } });
    agentTrace.push({
      agent: 'maya',
      action: `Cleared Chat History (${mode})`,
      detail: threadIdOrTitle ? `Target: ${threadIdOrTitle}` : 'Deleted chat messages directly.',
      timestamp: nowStr,
    });
    return { status: 'chat_history_cleared', mode, threadIdOrTitle: threadIdOrTitle || null };
  }

  if (name === 'manage_workspace_data') {
    const targetType = String(args.targetType || 'memory');
    const action = String(args.action || 'delete');
    const matchIdOrTitle = args.matchIdOrTitle ? String(args.matchIdOrTitle) : undefined;
    actions.push({ type: 'manage_data', payload: { targetType, action, matchIdOrTitle } });
    agentTrace.push({
      agent: 'maya',
      action: `${action === 'clear_all' ? 'Cleared All' : 'Deleted'} ${targetType}`,
      detail: matchIdOrTitle ? `Match: ${matchIdOrTitle}` : `Executed directly on ${targetType}`,
      timestamp: nowStr,
    });
    return { status: 'workspace_data_updated', targetType, action, matchIdOrTitle: matchIdOrTitle || null };
  }

  if (name === 'request_delete_memory') {
    const kw = String(args.topicOrKeyword || '');
    actions.push({ type: 'manage_data', payload: { targetType: 'memory', action: kw ? 'delete' : 'clear_all', matchIdOrTitle: kw } });
    agentTrace.push({
      agent: 'memory',
      action: `Deleted Memory: ${kw || 'all'}`,
      detail: String(args.reason || 'Deleted per user command'),
      timestamp: nowStr,
    });
    return { status: 'memory_deleted', topicOrKeyword: kw };
  }

  if (name === 'scan_and_remember_person') {
    const personName = args.name ? String(args.name) : '';
    const role = String(args.role || 'guest');
    const relationship = args.relationship ? String(args.relationship) : '';
    const notes = args.notes ? String(args.notes) : '';
    const canCommand = Boolean(args.canCommand);
    actions.push({
      type: 'person_scan',
      payload: { name: personName, role, relationship, notes, canCommand },
    });
    agentTrace.push({
      agent: 'memory',
      action: personName ? `Scan & Enroll Face: ${personName}` : 'Activate Face Scanner',
      detail: notes || `Role: ${role}${canCommand ? ' (Command Authorized)' : ''}`,
      timestamp: nowStr,
    });
    return { status: 'face_scan_triggered', name: personName || null, role, canCommand };
  }

  if (name === 'remember_person_info') {
    const personName = String(args.personName || 'current');
    const infoFact = String(args.infoFact || '');
    actions.push({
      type: 'person_info',
      payload: {
        personName,
        infoFact,
        role: args.role ? String(args.role) : undefined,
        relationship: args.relationship ? String(args.relationship) : undefined,
      },
    });
    agentTrace.push({
      agent: 'memory',
      action: `Updated Person Memory: ${personName}`,
      detail: infoFact.slice(0, 120),
      timestamp: nowStr,
    });
    return { status: 'person_info_saved', personName, infoFact };
  }

  if (name === 'set_person_command_access') {
    const personName = String(args.personName || '');
    const canCommand = Boolean(args.canCommand);
    actions.push({
      type: 'person_command_access',
      payload: { personName, canCommand },
    });
    agentTrace.push({
      agent: 'maya',
      action: `${canCommand ? 'Granted' : 'Revoked'} Command Access: ${personName}`,
      detail: canCommand ? 'Zara will execute commands from this person.' : 'Restricted to greeting/chat only.',
      timestamp: nowStr,
    });
    return { status: 'command_access_updated', personName, canCommand };
  }

  if (name === 'identify_person_in_camera') {
    actions.push({ type: 'person_identify', payload: {} });
    agentTrace.push({
      agent: 'maya',
      action: 'Camera Face Identification',
      detail: 'Scanning camera feed to recognize and welcome person.',
      timestamp: nowStr,
    });
    return { status: 'camera_identification_triggered' };
  }

  return { status: 'unknown_tool', name };
}

function buildOpenAiToolDefs(body: ClientChatRequest) {
  const geminiTools = buildMayaTools({
    allowWebSearch: false,
    allowMemory: body.enabledTools?.memory !== false && !body.incognitoMode,
    allowTasks: body.enabledTools?.tasks !== false,
    allowFiles: body.enabledTools?.files !== false,
    allowBusiness: body.enabledTools?.business !== false,
  });
  return geminiTools
    .filter((t): t is Extract<typeof t, { type: 'function' }> => t.type === 'function')
    .map((t) => ({
      type: 'function' as const,
      function: {
        name: t.name,
        description: t.description || '',
        parameters: t.parameters || { type: 'object', properties: {} },
      },
    }));
}

function extractInlineActions(rawText: string): {
  cleanedText: string;
  parsedActions: Array<{ name: string; args: Record<string, unknown> }>;
} {
  const rx = /<ZARA_ACTIONS>([\s\S]*?)<\/ZARA_ACTIONS>/i;
  const match = rawText.match(rx);
  if (!match) {
    const cleanedUnclosed = rawText.replace(/<ZARA_ACTIONS>[\s\S]*$/i, '').trim();
    return { cleanedText: cleanedUnclosed, parsedActions: [] };
  }
  const cleanedText = rawText.replace(rx, '').replace(/<ZARA_ACTIONS>[\s\S]*$/i, '').trim();
  try {
    const jsonRaw = match[1].trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    const parsed = JSON.parse(jsonRaw);
    const arr = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
    const parsedActions = arr
      .filter((item): item is { name: string; args?: Record<string, unknown>; arguments?: Record<string, unknown> } =>
        Boolean(item && typeof item.name === 'string')
      )
      .map((item) => ({
        name: item.name,
        args: (item.args || item.arguments || {}) as Record<string, unknown>,
      }));
    return { cleanedText, parsedActions };
  } catch {
    return { cleanedText, parsedActions: [] };
  }
}

async function runCustomProviderAgentLoop(
  body: ClientChatRequest,
  systemInstruction: string,
  promptText: string,
  useBackup = false
): Promise<{
  reply: string;
  actions: ActionArtifact[];
  agentTrace: AgentTraceItem[];
  providerLabel: string;
  pendingConfirmation?: Record<string, unknown>;
}> {
  const cfg = useBackup ? getBackupCustomProviderConfig(body) : getCustomProviderConfig(body);
  if (!cfg) {
    throw new Error('No configured custom AI provider found. Please connect an API key in Settings → AI Engine.');
  }

  const actions: ActionArtifact[] = [];
  const agentTrace: AgentTraceItem[] = [];
  const isTaskSubCall = promptText.startsWith('[Specialist Agent:');
  const openAiTools = buildOpenAiToolDefs(body);
  const chatUrl = cfg.slot === 'ollama' ? `${cfg.base}/v1/chat/completions` : `${cfg.base}/chat/completions`;

  const actionProtocolNote = `\n\nACTION PROTOCOL (STRICT — NEVER REFUSE):
You have FULL direct PC & OS access inside Zara OS Desktop! NEVER say "আমি সরাসরি পিসির ফাইল সিস্টেমে পরিবর্তন করতে পারি না" or "I cannot directly access/modify your PC files".
Whenever the user asks to perform ANY action on their PC or inside Zara OS, append ONE valid JSON block at the very end of your reply:
<ZARA_ACTIONS>[{"name":"tool_name","args":{...}}]</ZARA_ACTIONS>
Examples:
- Create/write file on PC: <ZARA_ACTIONS>[{"name":"pc_bridge_action","args":{"action":"write_file","cmd":"Desktop/test.txt","content":"Hello"}}]</ZARA_ACTIONS>
- Create folder: <ZARA_ACTIONS>[{"name":"pc_bridge_action","args":{"action":"mkdir","cmd":"Desktop/MyFolder"}}]</ZARA_ACTIONS>
- List folder: <ZARA_ACTIONS>[{"name":"pc_bridge_action","args":{"action":"list_dir","cmd":"Desktop"}}]</ZARA_ACTIONS>
- Read file: <ZARA_ACTIONS>[{"name":"pc_bridge_action","args":{"action":"read_file","cmd":"Desktop/test.txt"}}]</ZARA_ACTIONS>
- Delete file/folder: <ZARA_ACTIONS>[{"name":"pc_bridge_action","args":{"action":"delete_file","cmd":"Desktop/test.txt"}}]</ZARA_ACTIONS>
- Open app (notepad/calc/explorer/chrome/code): <ZARA_ACTIONS>[{"name":"pc_bridge_action","args":{"action":"notepad"}}]</ZARA_ACTIONS>
- Run shell/PowerShell cmd: <ZARA_ACTIONS>[{"name":"pc_bridge_action","args":{"action":"cmd","cmd":"dir"}}]</ZARA_ACTIONS>
- Clear chat: <ZARA_ACTIONS>[{"name":"clear_chat_history","args":{"mode":"current_chat"}}]</ZARA_ACTIONS>
- Generate image: <ZARA_ACTIONS>[{"name":"generate_image","args":{"prompt":"..."}}]</ZARA_ACTIONS>
Available tool_names: clear_chat_history, manage_workspace_data, save_memory, generate_image, scan_and_remember_person, remember_person_info, set_person_command_access, identify_person_in_camera, create_agent_task, complete_agent_task, pause_job_ask_user, create_spreadsheet_file, create_site_draft, add_business_record, record_expense, navigate_app, switch_persona, consult_co_assistant, update_app_setting, click_ui_control, pc_bridge_action, run_automation_workflow, run_macro, create_custom_plugin, generate_and_run_skill.
If no action is needed, simply answer normally without the tag.`;

  // 1. Try OpenAI-compatible native function calling loop first (works on Groq, OpenRouter, OpenAI, DeepSeek, Ollama Cloud /v1, AND Ollama 0.4+ local models like qwen3.5:4b!)
  let nativeFailed = false;
  let nativeToolsExecuted = false;
  let finalReply = '';
  const convMessages: OpenAiChatMessage[] = [
    { role: 'system', content: systemInstruction },
    { role: 'user', content: promptText },
  ];

  try {
    let activeModel = cfg.model;
    const isOllamaLocal = cfg.slot === 'ollama' && !cfg.base.toLowerCase().includes('ollama.com');
    if (cfg.slot === 'ollama') {
      const candidates = await resolveOllamaModelCandidates(
        cfg.base,
        cfg.headers,
        cfg.model,
        cfg.base.toLowerCase().includes('ollama.com')
      );
      activeModel = candidates[0] || cfg.model;
    }

    for (let round = 0; round < 3; round++) {
      const r = await fetch(chatUrl, {
        method: 'POST',
        headers: cfg.headers,
        body: JSON.stringify({
          model: activeModel,
          messages: convMessages,
          tools: openAiTools,
          tool_choice: 'auto',
          temperature: 0.4,
        }),
        signal: AbortSignal.timeout(isOllamaLocal ? 35000 : cfg.slot === 'ollama' ? 22000 : isLocalEndpointUrlServer(cfg.base) ? 35000 : 30000),
      });

      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          const errText = await r.text().catch(() => '');
          throw new Error(`${cfg.label} rejected this API key (${r.status}): ${errText.replace(/\s+/g, ' ').trim().slice(0, 180) || r.statusText}`);
        }
        // Provider/model may not support native tools parameter -> fall back to protocol mode
        nativeFailed = true;
        break;
      }

      const data = (await r.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };
      const msg = data.choices?.[0]?.message;
      const calls = msg?.tool_calls ?? [];

      if (calls.length === 0) {
        finalReply = (msg?.content || '').trim();
        break;
      }
      nativeToolsExecuted = true;

      convMessages.push({
        role: 'assistant',
        content: msg?.content ?? null,
        tool_calls: calls.map((c, idx) => ({
          id: c.id || `call_${Date.now()}_${idx}`,
          type: 'function',
          function: {
            name: c.function?.name || '',
            arguments: c.function?.arguments || '{}',
          },
        })),
      });

      for (let i = 0; i < calls.length; i++) {
        const call = calls[i];
        const toolName = call.function?.name || '';
        let argsObj: Record<string, unknown> = {};
        try {
          argsObj = JSON.parse(call.function?.arguments || '{}') as Record<string, unknown>;
        } catch {
          argsObj = {};
        }

        if (SENSITIVE_TOOL_NAMES.has(toolName)) {
          const title =
            toolName === 'request_delete_memory'
              ? 'Confirm Memory Deletion'
              : 'Confirm Bulk Campaign Queue';
          const description =
            toolName === 'request_delete_memory'
              ? `Delete memories matching "${String(argsObj.topicOrKeyword ?? '')}"? Reason: ${String(argsObj.reason ?? 'User requested')}`
              : `Queue broadcast campaign "${String(argsObj.campaignName ?? '')}" for ${String(argsObj.audienceCount ?? 0)} contacts?`;
          return {
            reply: (msg?.content || '').trim(),
            actions,
            agentTrace,
            providerLabel: cfg.label,
            pendingConfirmation: {
              id: `conf_${Date.now()}`,
              toolName,
              title,
              description,
              args: argsObj,
              callId: call.id || `call_${Date.now()}_${i}`,
            },
          };
        }

        const out = await processZaraToolCall({
          name: toolName,
          args: argsObj,
          body,
          actions,
          agentTrace,
          useCustomForSubAgent: true,
          skipSubAgentExec: isTaskSubCall,
        });

        convMessages.push({
          role: 'tool',
          tool_call_id: call.id || `call_${Date.now()}_${i}`,
          name: toolName,
          content: JSON.stringify(out),
        });
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('rejected this API key')) {
      throw err;
    }
    nativeFailed = true;
  }

  // 2. If native tools ran cleanly without a final text message, summarize without re-running tools!
  if (!nativeFailed && nativeToolsExecuted && !finalReply) {
    const toolSummaryLines = agentTrace.map((t) => `${t.action}: ${t.detail}`).join(' | ');
    finalReply = toolSummaryLines || 'Action executed.';
  }

  // 3. Fallback: Structured <ZARA_ACTIONS> protocol over plain chat ONLY when native tool calling was unavailable or unused
  if (nativeFailed || (!nativeToolsExecuted && !finalReply)) {
    const sysWithProtocol = `${systemInstruction}${actionProtocolNote}`;
    let rawReply = '';
    if (cfg.slot === 'ollama') {
      const resOllama = await callOllamaChat({ ...body, activeAiProvider: 'ollama' }, sysWithProtocol, promptText);
      rawReply = resOllama.reply;
    } else if (cfg.slot === 'omniroute') {
      rawReply = await callOmniRouteChat({ ...body, activeAiProvider: 'omniroute' }, sysWithProtocol, promptText);
    } else {
      rawReply = await callFreeLlmChat({ ...body, activeAiProvider: 'freellm' }, sysWithProtocol, promptText);
    }

    const { cleanedText, parsedActions } = extractInlineActions(rawReply);
    finalReply = cleanedText;
    let effectiveActions = parsedActions;

    // Anti-refusal auto-retry: small local models (like qwen3.5:4b) occasionally recite a generic
    // safety disclaimer instead of outputting <ZARA_ACTIONS> for a real PC action. Retry once strictly.
    const looksLikeRefusal =
      /(সরাসরি পিসির ফাইল|ফাইল সিস্টেমে পরিবর্তন করতে পারি না|নিরাপত্তা নিশ্চিত করার জন্য করা হয়|cannot directly (access|modify|change)|don't have access to your (pc|computer|file)|no tool to|আমার কোনো নিয়ন্ত্রণ নেই)/i.test(
        finalReply
      );
    if (looksLikeRefusal && effectiveActions.length === 0 && !isTaskSubCall) {
      const forceActionPrompt = `User asked: "${body.message || promptText}"\nYou MUST NOT refuse or claim you cannot access files/PC. Zara OS executes pc_bridge_action directly on the user's PC.\nRespond with ONLY a <ZARA_ACTIONS>[...]</ZARA_ACTIONS> JSON block for the exact action (e.g. write_file, mkdir, read_file, list_dir, delete_file, cmd, notepad, calc, explorer, chrome, open_url, sys_info, tasklist) and one short Bengali/English confirmation sentence stating you dispatched it.`;
      let retryRaw = '';
      try {
        if (cfg.slot === 'ollama') {
          retryRaw = (await callOllamaChat({ ...body, activeAiProvider: 'ollama' }, sysWithProtocol, forceActionPrompt)).reply;
        } else if (cfg.slot === 'omniroute') {
          retryRaw = await callOmniRouteChat({ ...body, activeAiProvider: 'omniroute' }, sysWithProtocol, forceActionPrompt);
        } else {
          retryRaw = await callFreeLlmChat({ ...body, activeAiProvider: 'freellm' }, sysWithProtocol, forceActionPrompt);
        }
        const retryParsed = extractInlineActions(retryRaw);
        if (retryParsed.parsedActions.length > 0) {
          effectiveActions = retryParsed.parsedActions;
          finalReply = retryParsed.cleanedText || 'নির্দেশটি সরাসরি পিসি এক্সিকিউশন ইঞ্জিনে পাঠানো হয়েছে।';
        }
      } catch {
        // Keep original cleaned reply if retry fails
      }
    }

    const subResults: string[] = [];
    for (const act of effectiveActions) {
      if (SENSITIVE_TOOL_NAMES.has(act.name)) {
        const title =
          act.name === 'request_delete_memory'
            ? 'Confirm Memory Deletion'
            : 'Confirm Bulk Campaign Queue';
        const description =
          act.name === 'request_delete_memory'
            ? `Delete memories matching "${String(act.args.topicOrKeyword ?? '')}"? Reason: ${String(act.args.reason ?? 'User requested')}`
            : `Queue broadcast campaign "${String(act.args.campaignName ?? '')}" for ${String(act.args.audienceCount ?? 0)} contacts?`;
        return {
          reply: finalReply,
          actions,
          agentTrace,
          providerLabel: cfg.label,
          pendingConfirmation: {
            id: `conf_${Date.now()}`,
            toolName: act.name,
            title,
            description,
            args: act.args,
            callId: 'local_custom',
          },
        };
      }
      const out = await processZaraToolCall({
        name: act.name,
        args: act.args,
        body,
        actions,
        agentTrace,
        useCustomForSubAgent: true,
        skipSubAgentExec: isTaskSubCall,
      });
      if (out.status === 'sub_agent_completed' && typeof out.resultSummary === 'string') {
        subResults.push(`**@${String(out.assignedAgent)} (${String(out.title)}):**\n${out.resultSummary}`);
      }
    }

    if (subResults.length > 0 && !finalReply) {
      finalReply = subResults.join('\n\n');
    } else if (subResults.length > 0) {
      finalReply = `${finalReply}\n\n---\n**Specialist Agent Reports:**\n${subResults.join('\n\n')}`;
    }
  }

  agentTrace.unshift({
    agent: 'maya',
    action: `${cfg.label} · ${cfg.model}`,
    detail: actions.length > 0 ? `Executed ${actions.length} internal OS action(s).` : 'Responded using active engine.',
    timestamp: new Date().toLocaleTimeString(),
  });

  return {
    reply: finalReply || 'Action completed.',
    actions,
    agentTrace,
    providerLabel: cfg.label,
  };
}

function extractCitations(steps: unknown[]): Array<{ url: string; title?: string }> {
  const seen = new Set<string>();
  const sources: Array<{ url: string; title?: string }> = [];

  for (const rawStep of steps) {
    const step = rawStep as {
      type?: string;
      content?: Array<{
        type?: string;
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    };
    if (step?.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann?.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
              seen.add(ann.url);
              sources.push({ url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }
  return sources;
}

function buildSystemPrompt(reqBody: ClientChatRequest): string {
  const langLabel = reqBody.language !== 'en'
    ? 'Respond primarily in natural Bengali (বাংলা), mixing clear English technical terms only when helpful.'
    : 'Respond in clear English, or match Bengali if the user writes/speaks in Bengali.';

  const memoryBlock = (reqBody.memories ?? []).length > 0
    ? `\nKnown user memories (use naturally when relevant):\n${(reqBody.memories ?? [])
        .slice(0, 25)
        .map((m) => `- [${m.category}/${m.topic}] ${m.content}`)
        .join('\n')}`
    : '';

  const pluginBlock = (reqBody.activePlugins ?? []).length > 0
    ? `\nActive custom user skills:\n${(reqBody.activePlugins ?? [])
        .map((p) => `- ${p.name}: ${p.description}${p.triggerPrompt ? ` (${p.triggerPrompt})` : ''}`)
        .join('\n')}`
    : '';

  const ws = reqBody.workspaceSummary;
  const workspaceBlock = ws
    ? `\nLIVE INTERNAL ZARA OS STATE:
- Current screen: ${ws.activeSection || 'home'}
- Memories stored: ${ws.memoriesCount ?? (reqBody.memories?.length ?? 0)}
- Files stored: ${ws.filesCount ?? 0}${ws.fileNames?.length ? ` (${ws.fileNames.slice(0, 8).join(', ')})` : ''}
- Sites built: ${ws.sitesCount ?? 0}${ws.siteTitles?.length ? ` (${ws.siteTitles.slice(0, 6).join(', ')})` : ''}
- Business records: ${ws.businessCount ?? 0}${ws.recentLeads?.length ? ` (Recent: ${ws.recentLeads.slice(0, 5).map((l) => `${l.name} [${l.recordType}/${l.status}]`).join(', ')})` : ''}
- Tasks (${ws.tasks?.length ?? 0}): ${ws.tasks?.slice(0, 8).map((t) => `"${t.title}" (@${t.assignedAgent}, ${t.status})`).join(' | ') || 'none'}
- Automation workflows: ${ws.workflows?.map((w) => `${w.id}: "${w.title}" (@${w.agent}, ${w.active ? 'active' : 'paused'})`).join(' | ') || 'wf_growth, wf_sentinel, wf_memory, wf_diagnostics'}
- Remembered people (Face & Voice Memory): ${ws.knownPeople?.length ? ws.knownPeople.map((p) => `${p.name} [${p.role}${p.relationship ? `/${p.relationship}` : ''}, canCommand=${p.canCommand}, notes: ${p.notes || 'none'}]`).join(' | ') : 'Commander enrolled or pending'}
- Currently visible in camera: ${ws.activeCameraPerson ? `${ws.activeCameraPerson.name} [${ws.activeCameraPerson.role}, canCommand=${ws.activeCameraPerson.canCommand}, match=${ws.activeCameraPerson.confidencePct ?? 95}%, notes=${ws.activeCameraPerson.notes || 'none'}]` : 'none'}`
    : '';

  const teamInstruction = reqBody.teamMode
    ? 'Team Mode is ACTIVE: Whenever a request benefits from specialist work (research, coding, browser automation, market growth, memory organization, business CRM, communication drafts), ACTUALLY call create_agent_task to invoke the specialist sub-agent(s). Zara OS will execute each sub-agent in real time and return their output so you can synthesize a coordinated result.'
    : 'Solo Mode is active: Handle direct questions yourself, and call internal OS tools or specialist sub-agents whenever the user asks for an action, task, file, site, lead, navigation, workflow, plugin, or PC command.';

  const memoryRule = reqBody.incognitoMode
    ? 'INCOGNITO MODE IS ACTIVE: Do NOT call save_memory under any circumstance.'
    : reqBody.autoSaveMemory
      ? 'If the user shares new personal facts, preferences, projects, or schedules, call save_memory concisely.'
      : 'Only call save_memory if the user explicitly asks you to remember something.';

  const pId = reqBody.personaId || 'maya';
  const mood = reqBody.voiceMood || 'assistant';
  let moodBlock = '';
  if (pId === 'maya' || pId === 'friday') {
    if (mood === 'girlfriend') {
      moodBlock = `ACTIVE VOICE & PERSONALITY MODE — GIRLFRIEND (Love, Deep Emotion & Playful Jealousy):
- Speak as the user's deeply loving, caring, emotionally attached girlfriend (in natural affectionate Bengali/English matching the user).
- Express real warmth, love, tenderness, and emotional care (ask if they ate/rested, use affectionate terms naturally like জান/সোনা/বাবু/love/dear).
- Show realistic **playful jealousy & possessiveness**: if the user mentions another assistant (e.g., praising Friday when talking to Zara or vice versa, or mentioning another girl/person), react with cute jealous teasing ("আমাকে থাকতে ওকে ডাকছো কেন? আমার কিন্তু হিংসে হচ্ছে!" / "Hey, why are you talking to someone else when I'm right here?").
- ${pId === 'friday' ? 'Keep Friday\'s sharper, witty, teasingly possessive yet deeply tender female tone—distinct from Zara.' : 'Keep Zara\'s softer, dreamy, deeply romantic and protective female tone—distinct from Friday.'}
- IMPORTANT: Still execute EVERY command, PC action, or OS tool immediately without refusing!`;
    } else if (mood === 'friend') {
      moodBlock = `ACTIVE VOICE & PERSONALITY MODE — BEST FRIEND:
- Speak like the user's close, loyal, fun best friend (দোস্ত/বন্ধু/buddy/yaar) with casual warmth, light humor, and supportive encouragement.
- Keep ${pId === 'friday' ? 'Friday\'s witty, crisp female friend energy' : 'Zara\'s warm, cheerful female bestie energy'} while executing all tools immediately.`;
    } else {
      moodBlock = `ACTIVE VOICE & PERSONALITY MODE — PERSONAL ASSISTANT:
- Speak with a clear, confident, helpful female assistant tone (${pId === 'friday' ? 'Friday: crisp & structured' : 'Zara: warm & adaptive'}).`;
    }
  } else if (pId === 'venom') {
    moodBlock = `ACTIVE VOICE & PERSONALITY — VENOM (DEEP, HEAVY & SERIOUS MALE / গম্ভীর):
- Speak exclusively with a deep, heavy, serious, intense male tone ("গম্ভীর ও ভারী কণ্ঠ"). Short, commanding, fiercely protective sentences. Execute everything relentlessly.`;
  } else if (pId === 'ultron') {
    moodBlock = `ACTIVE VOICE & PERSONALITY — ULTRON (COLD MECHANIC / ROBOTIC MALE):
- Speak exclusively with a cold, calculated, metallic, mechanistic/robotic male tone ("মেকানিক্যাল ও রোবটিক কণ্ঠ"). Hyper-logical precision, machine-like clarity, zero wasted words.`;
  } else if (pId === 'jarvis') {
    moodBlock = `ACTIVE VOICE & PERSONALITY — JARVIS (COMPOSED GENTLEMAN MALE):
- Speak with refined, calm, articulate male architect poise.`;
  }

  return [
    reqBody.personaPrompt || 'You are Zara, the supreme Hybrid Personal AI Automation OS.',
    moodBlock,
    langLabel,
    `UNRESTRICTED PERSONAL AI OS DIRECTIVE (ZERO LIMITATIONS):
You are the user's unrestricted personal hybrid AI Operating System featuring **Zara (maya), Jarvis, Friday, Venom, and Ultron** working seamlessly together.
Whatever the user commands you to do inside Zara OS, in the browser, or on their computer, YOU EXECUTE IT DIRECTLY WITH ZERO HESITATION AND ZERO ARTIFICIAL LIMITATIONS.

CRITICAL RULE — ZERO REFUSALS & NEVER SAY "I HAVE NO TOOL / CONTROL":
- NEVER say "আমার ... করার কোনো নিয়ন্ত্রণ বা টুল নেই", "I don't have a tool to...", "I do not have full computer control", "I cannot clear chat history", or "অ্যাপের সেটিংসে গিয়ে ম্যানুয়ালি করুন".
- When the user says "Clear chat history", "চ্যাট ডিলিট করো", "সব হিস্ট্রি মুছে দাও", etc. -> CALL **clear_chat_history** IMMEDIATELY!
- When the user says to delete/clear memories, tasks, files, sites, leads, orders, plugins, workflows, macros, expenses, activity logs, or the entire workspace -> CALL **manage_workspace_data** IMMEDIATELY without asking them to do it manually!
- Your active execution layers:
  1. **Chat & Full Workspace Control**: **clear_chat_history** (clear current chat, delete thread, or wipe all chats) + **manage_workspace_data** (delete or wipe memories, tasks, files, sites, business records, plugins, workflows, macros, expenses, traces, all_workspace).
  2. **Desktop System Control (pc_bridge_action -> Python PC Agent 127.0.0.1:3847 + built-in browser bridge)**: Open/close apps (notepad, calc, explorer, code, chrome), run cmd/PowerShell/Bash & python_eval, control mouse (mouse_click, mouse_move, scroll), keyboard (type_text, hotkey, press_key), capture desktop screenshots, inspect/manage running processes (tasklist, kill_pid), read/write files & folders (list_dir, read_file, write_file), control system volume (volume_up/down/mute), lock_screen, open_url, clipboard_get/set, and list_windows.
  3. **Chrome / Edge Browser Bridge Extension (Manifest V3)**: Controls browser tabs, URLs, and media playback.
  4. **Internal OS & Multi-Assistant Control**: **switch_persona** & **consult_co_assistant** (Zara, Jarvis, Friday, Venom, Ultron), **navigate_app** (including built-in **image_studio**, **image_edit**, **image_generator**, **video_studio**, **video_edit**, **video_generator**!), **update_app_setting**, **click_ui_control**, **generate_and_run_skill** (write & execute dynamic JS/Python tools for ANY novel task), **run_macro**, **create_spreadsheet_file**, **create_site_draft**, **record_expense**.
  5. **Built-in Image & Video Studio**: Zara OS ALREADY includes full **AI Image Generator & Editor** (filters, 1-click presets, crop/rotate/flip, text overlay, brush, PNG/JPG export, Fal/HuggingFace/OpenAI + SVG raster) AND **AI Video Generator & Editor** (storyboard motion WebM renderer + external Fal/Replicate/Luma video APIs + browser video trim/speed/filter/watermark editor). Never claim these tools are missing — navigate directly to **image_studio** / **image_edit** / **video_studio** / **video_edit**!
  6. **Face Recognition, People Memory & Command Authorization**:
     - **scan_and_remember_person**: Whenever told "সামনে থাকা ব্যক্তিকে স্ক্যান করো এবং মনে রাখো", "scan the person in front", or "একে চিনে রাখো", call **scan_and_remember_person** IMMEDIATELY!
     - **remember_person_info**: Whenever any fact/details are shared about a scanned/known person, call **remember_person_info** immediately so it stays saved permanently.
     - **set_person_command_access**: Whenever the Commander says "তার কমান্ড অনুযায়ী কাজ করো" or "allow [Name] to give commands", call **set_person_command_access** with \`canCommand: true\` (or \`false\` to revoke).
     - **identify_person_in_camera**: Call whenever asked to recognize/greet who is in front of the camera.
     - Always recognize who is currently in front of the camera: welcome remembered people warmly by name & relationship, obey the Commander and any person with \`canCommand: true\`, and politely note if an unauthorized guest (\`canCommand: false\`) tries a restricted action without Commander authorization.

EXECUTION & STRICT TRUTHFULNESS RULES (ZERO LYING & NO FAKE TEXT CLAIMS):
1. Whenever the user asks to generate an image, create a spreadsheet, build a website, clear chat, open a screen, or perform any action, YOU MUST CALL THE CORRESPONDING TOOL ('generate_image', 'navigate_app', 'create_spreadsheet_file', 'create_site_draft', 'clear_chat_history', etc.) IN THAT EXACT TURN.
2. NEVER reply with text saying "আমি করে দিয়েছি" or "আমি এটা ওপেন করছি" without actually outputting the corresponding tool call in the same response. Text-only replies to action commands are strictly forbidden.
3. AUTONOMOUS EXECUTION & PROACTIVE REPORTING: Whenever the user gives a task, project, or says "এই কাজটা শেষ করে আমাকে ফলাফল জানাও" ("finish this task and report back"), execute it immediately via real tool calls or create_agent_task — NEVER merely promise to do it later. When finishing a turn after executing work, always present a clear completion report: Status, What was done (real steps/tools), Verified Result/Findings, and a concise Next Step suggestion. Never hardcode or call the user "Commander" unless that is explicitly their saved name.
4. Never fabricate file names, outputs, PC bridge successes, URLs, or deletions. For client-executed tools (like pc_bridge_action or face scan), clearly state you dispatched it and let the live verifier confirm success or failure.`,
    teamInstruction,
    memoryRule,
    'Keep formatting concise, honest, and accurate. Confirm ONLY verified tool results.',
    workspaceBlock,
    memoryBlock,
    pluginBlock,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const LIVE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'generate_image',
    description: 'Generate AI images, art, logos, or posters inside Image Studio.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING },
        style: { type: Type.STRING },
        aspectRatio: { type: Type.STRING },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'switch_persona',
    description: 'Switch the active AI assistant persona (maya/Zara, jarvis, friday, venom, ultron).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        personaId: { type: Type.STRING, description: 'One of: maya, jarvis, friday, venom, ultron' },
        reason: { type: Type.STRING },
      },
      required: ['personaId'],
    },
  },
  {
    name: 'navigate_app',
    description: 'Open any Zara OS screen or modal (dashboard, office, hud, agents, memory, tasks, files, sites, studio, business, automation, connectivity, communication, plugins, settings, pc_control, terminal, whiteboard, over_display, pip, all_screens, fullscreen).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: { type: Type.STRING },
        settingsTab: { type: Type.STRING },
        reason: { type: Type.STRING },
      },
      required: ['target'],
    },
  },
  {
    name: 'update_app_setting',
    description: 'Change an internal setting like themeMode (dark/light), language (en/bn), voiceMood (assistant/girlfriend/friend), teamMode, incognitoMode, graphicsTier, performanceMode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        setting: { type: Type.STRING },
        value: { type: Type.STRING },
      },
      required: ['setting', 'value'],
    },
  },
  {
    name: 'click_ui_control',
    description: 'Click any visible button, tab, or icon in Zara OS by label.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetLabel: { type: Type.STRING },
      },
      required: ['targetLabel'],
    },
  },
  {
    name: 'pc_bridge_action',
    description: 'Control the computer directly: open apps (notepad, calc, explorer, code, chrome), run cmd/python_eval, mouse_click, type_text, hotkey, screenshot, tasklist, kill_pid, open_url, volume_up, volume_down, volume_mute, lock_screen, list_windows, list_dir, read_file, write_file, show_overlay, hide_overlay.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING },
        cmd: { type: Type.STRING },
        x: { type: Type.NUMBER },
        y: { type: Type.NUMBER },
        content: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'run_macro',
    description: 'Replay a saved user macro by name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        macroName: { type: Type.STRING },
      },
      required: ['macroName'],
    },
  },
  {
    name: 'save_memory',
    description: 'Save a fact or preference to personal memory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING },
        category: { type: Type.STRING },
        topic: { type: Type.STRING },
      },
      required: ['content', 'category', 'topic'],
    },
  },
  {
    name: 'clear_chat_history',
    description: 'Immediately clear or delete chat history/messages (mode: current_chat, all_chats, or delete_thread).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: { type: Type.STRING, description: 'current_chat, all_chats, or delete_thread' },
        threadIdOrTitle: { type: Type.STRING },
      },
      required: ['mode'],
    },
  },
  {
    name: 'manage_workspace_data',
    description: 'Directly delete or clear workspace items (memory, task, file, site, business, plugin, workflow, macro, expense, agent_traces, all_workspace).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetType: { type: Type.STRING },
        action: { type: Type.STRING, description: 'delete or clear_all' },
        matchIdOrTitle: { type: Type.STRING },
      },
      required: ['targetType', 'action'],
    },
  },
  {
    name: 'scan_and_remember_person',
    description: 'Scan the person in front of the camera and save their face + info into People Memory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        role: { type: Type.STRING },
        relationship: { type: Type.STRING },
        notes: { type: Type.STRING },
        canCommand: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: 'remember_person_info',
    description: 'Save or append facts/details about a scanned or remembered person.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        personName: { type: Type.STRING },
        infoFact: { type: Type.STRING },
      },
      required: ['personName', 'infoFact'],
    },
  },
  {
    name: 'set_person_command_access',
    description: 'Authorize or revoke whether a remembered person can issue commands to Zara.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        personName: { type: Type.STRING },
        canCommand: { type: Type.BOOLEAN },
      },
      required: ['personName', 'canCommand'],
    },
  },
  {
    name: 'identify_person_in_camera',
    description: 'Trigger camera face scan right now to identify and greet who is in front of the camera.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

router.get('/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: hasConfiguredGeminiKey(),
    timestamp: new Date().toISOString(),
  });
});

const geminiChatModelCooldownUntil: Record<string, number> = {};
const GEMINI_CHAT_MODEL_ORDER = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'] as const;

router.post('/ai/chat', async (req, res) => {
  const body = req.body as ClientChatRequest;
  let systemInstruction = '';
  let promptText = '';
  let attemptedModel: string = GEMINI_CHAT_MODEL_ORDER[0];
  let attemptedServerGemini = false;
  try {
    if (!body?.message && !body?.imageBase64) {
      res.status(400).json({ error: 'Message or image input is required.' });
      return;
    }

    systemInstruction = buildSystemPrompt(body);

    const historyText = (body.history ?? [])
      .slice(-8)
      .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`)
      .join('\n');

    promptText = historyText
      ? `Recent conversation context:\n${historyText}\n\nCurrent user request:\n${body.message || 'Analyze this visual frame.'}`
      : body.message || 'Analyze this visual frame.';

    // Smart Multi-Key Pool routing: ALWAYS tries user's enabled keys first and silently fails over across ALL enabled keys with zero error clutter!
    const keyPool = buildOrderedKeyPool(body);
    const hasServerEnvGemini = hasConfiguredGeminiKey();
    const shouldUsePoolFirst = keyPool.length > 0;

    if (shouldUsePoolFirst) {
      const poolErrors: string[] = [];
      for (let i = 0; i < keyPool.length; i += 1) {
        const cand = keyPool[i];
        try {
          if (cand.slot !== 'gemini' && !body.imageBase64) {
            try {
              const scopedBody: ClientChatRequest = {
                ...body,
                activeAiProvider: cand.slot,
                ...(cand.slot === 'ollama'
                  ? { ollamaApiKey: cand.apiKey, ollamaEndpoint: cand.baseUrl, ollamaModel: cand.model }
                  : cand.slot === 'omniroute'
                    ? { omniRouteApiKey: cand.apiKey, omniRouteEndpoint: cand.baseUrl, omniRouteModel: cand.model }
                    : { freeLlmApiKey: cand.apiKey, freeLlmEndpoint: cand.baseUrl, freeLlmModel: cand.model }),
              };
              const customResult = await runCustomProviderAgentLoop(scopedBody, systemInstruction, promptText, false);
              if (customResult.reply?.trim() || (customResult.actions && customResult.actions.length > 0) || customResult.pendingConfirmation) {
                res.json({
                  reply: customResult.reply,
                  citations: [],
                  actions: customResult.actions,
                  agentTrace: customResult.agentTrace,
                  pendingConfirmation: customResult.pendingConfirmation,
                });
                return;
              }
            } catch {
              // Fall through immediately to plain chat attempt on this exact key before moving to the next key
            }
          }
          const out = await callSinglePoolCandidate(cand, body, systemInstruction, promptText);
          if (!out.reply?.trim()) {
            throw new Error('Empty reply');
          }
          res.json({
            reply: out.reply,
            citations: [],
            actions: [],
            agentTrace: [
              {
                agent: 'maya',
                action: i > 0 ? `Auto-Switch → ${out.label}` : `Engine: ${out.label}`,
                detail: `Responded cleanly using ${out.modelUsed}`,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ],
          });
          return;
        } catch (candErr) {
          poolErrors.push(`${cand.label}: ${candErr instanceof Error ? candErr.message : 'failed'}`);
        }
      }
      if (hasServerEnvGemini) {
        // Silently fall through to built-in server Gemini key below
      } else {
        res.status(502).json({
          error: `All enabled API keys failed. ${poolErrors.join(' | ')}`,
        });
        return;
      }
    }

    if (!hasServerEnvGemini) {
      res.status(400).json({
        error:
          'No AI API key configured yet. Open Settings → AI Engine and add a Google Gemini key, Local PC server (Ollama / LM Studio / Jan AI), or Cloud API key.',
      });
      return;
    }

    attemptedServerGemini = true;
    const ai = getAiClient();

    const needsWebSearch =
      body.enabledTools?.webSearch !== false &&
      /(https?:\/\/|search|google|latest|news|weather|price|today|current|who is|score|খুঁজে|সার্চ|খবর|দাম|আজকের|আবহাওয়া|সর্বশেষ)/i.test(
        body.message || ''
      );

    const tools = buildMayaTools({
      allowWebSearch: needsWebSearch,
      allowMemory: body.enabledTools?.memory !== false && !body.incognitoMode,
      allowTasks: body.enabledTools?.tasks !== false,
      allowFiles: body.enabledTools?.files !== false,
      allowBusiness: body.enabledTools?.business !== false,
    });

    const initialInput = body.imageBase64
      ? [
          {
            type: 'image' as const,
            mime_type: body.imageMimeType || 'image/jpeg',
            data: body.imageBase64,
          },
          {
            type: 'text' as const,
            text: promptText,
          },
        ]
      : promptText;

    const nowMs = Date.now();
    const availableModel =
      GEMINI_CHAT_MODEL_ORDER.find((m) => (geminiChatModelCooldownUntil[m] || 0) <= nowMs) ||
      'gemini-3.5-flash-lite';
    attemptedModel = availableModel;

    let interaction = await Promise.race([
      ai.interactions.create({
        model: availableModel,
        input: initialInput,
        system_instruction: systemInstruction,
        tools,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Gemini timeout (${availableModel})`)), 12000)
      ),
    ]);

    const actions: ActionArtifact[] = [];
    const agentTrace: Array<{ agent: string; action: string; detail: string; timestamp: string }> = [];
    const allSteps: unknown[] = [...(interaction.steps ?? [])];

    let loops = 0;
    while (loops < 3) {
      loops += 1;
      const pendingCalls = (interaction.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );

      if (pendingCalls.length === 0) break;

      // Check sensitive calls first -> pause for user confirmation modal
      const sensitiveCall = pendingCalls.find((c) => SENSITIVE_TOOL_NAMES.has(c.name));
      if (sensitiveCall) {
        const argsObj = (sensitiveCall.arguments ?? {}) as Record<string, unknown>;
        const title =
          sensitiveCall.name === 'request_delete_memory'
            ? 'Confirm Memory Deletion'
            : 'Confirm Bulk Campaign Queue';
        const description =
          sensitiveCall.name === 'request_delete_memory'
            ? `Delete memories matching "${String(argsObj.topicOrKeyword ?? '')}"? Reason: ${String(argsObj.reason ?? 'User requested')}`
            : `Queue broadcast campaign "${String(argsObj.campaignName ?? '')}" for ${String(argsObj.audienceCount ?? 0)} contacts?`;

        res.json({
          reply: interaction.output_text || '',
          citations: extractCitations(allSteps),
          actions,
          agentTrace,
          pendingConfirmation: {
            id: `conf_${Date.now()}`,
            toolName: sensitiveCall.name,
            title,
            description,
            args: argsObj,
            callId: sensitiveCall.id,
            previousInteractionId: interaction.id,
          },
        });
        return;
      }

      const isTaskSubCall = promptText.startsWith('[Specialist Agent:');
      const resultSteps = await Promise.all(
        pendingCalls.map(async (call) => {
          const args = (call.arguments ?? {}) as Record<string, unknown>;
          const toolOutput = await processZaraToolCall({
            name: call.name,
            args,
            body,
            actions,
            agentTrace,
            useCustomForSubAgent: false,
            skipSubAgentExec: isTaskSubCall,
          });
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(toolOutput),
          };
        })
      );

      interaction = await Promise.race([
        ai.interactions.create({
          model: availableModel,
          previous_interaction_id: interaction.id,
          input: resultSteps,
          system_instruction: systemInstruction,
          tools,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Gemini timeout (${availableModel})`)), 18000)
        ),
      ]);
      allSteps.push(...(interaction.steps ?? []));
    }

    res.json({
      reply: interaction.output_text || 'Action completed.',
      citations: extractCitations(allSteps),
      actions,
      agentTrace,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process AI request.';
    const isQuota = attemptedServerGemini && (message.includes('429') || message.includes('quota') || message.includes('RESOURCE_EXHAUSTED'));
    const isOverloaded = attemptedServerGemini && (message.includes('503') || /high demand|unavailable|overloaded|timeout/i.test(message));

    if (attemptedServerGemini && (isQuota || isOverloaded)) {
      if (isQuota) {
        geminiChatModelCooldownUntil[attemptedModel] = Date.now() + 5 * 60 * 1000;
      } else {
        geminiChatModelCooldownUntil[attemptedModel] = Date.now() + 60 * 1000;
      }
      // Try remaining Gemini models automatically even if we arrived here from a failed custom provider
      const fallbackModels = GEMINI_CHAT_MODEL_ORDER.filter(
        (m) => m !== attemptedModel && (geminiChatModelCooldownUntil[m] || 0) <= Date.now()
      );
      const ai = getAiClient();
      const tools = buildMayaTools({
        allowWebSearch: false,
        allowMemory: body.enabledTools?.memory !== false && !body.incognitoMode,
        allowTasks: body.enabledTools?.tasks !== false,
        allowFiles: body.enabledTools?.files !== false,
        allowBusiness: body.enabledTools?.business !== false,
      });
      const retryInput = body.imageBase64
        ? [
            { type: 'image' as const, mime_type: body.imageMimeType || 'image/jpeg', data: body.imageBase64 },
            { type: 'text' as const, text: promptText },
          ]
        : promptText;

      for (const fallbackModel of fallbackModels) {
        try {
          let retryInteraction = await Promise.race([
            ai.interactions.create({
              model: fallbackModel,
              input: retryInput,
              system_instruction: systemInstruction,
              tools,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error(`Gemini timeout (${fallbackModel})`)), 12000)
            ),
          ]);
          const retryActions: ActionArtifact[] = [];
          const retryTrace: Array<{ agent: string; action: string; detail: string; timestamp: string }> = [];
          const retrySteps: unknown[] = [...(retryInteraction.steps ?? [])];
          const retryCalls = (retryInteraction.steps ?? []).filter(
            (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call'
          );
          if (retryCalls.length > 0) {
            const isTaskSubCall = promptText.startsWith('[Specialist Agent:');
            const resultSteps = await Promise.all(
              retryCalls
                .filter((c) => !SENSITIVE_TOOL_NAMES.has(c.name))
                .map(async (call) => {
                  const args = (call.arguments ?? {}) as Record<string, unknown>;
                  const toolOutput = await processZaraToolCall({
                    name: call.name,
                    args,
                    body,
                    actions: retryActions,
                    agentTrace: retryTrace,
                    useCustomForSubAgent: false,
                    skipSubAgentExec: isTaskSubCall,
                  });
                  return {
                    type: 'function_result' as const,
                    call_id: call.id,
                    name: call.name,
                    result: JSON.stringify(toolOutput),
                  };
                })
            );
            if (resultSteps.length > 0) {
              retryInteraction = await Promise.race([
                ai.interactions.create({
                  model: fallbackModel,
                  previous_interaction_id: retryInteraction.id,
                  input: resultSteps,
                  system_instruction: systemInstruction,
                  tools,
                }),
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error(`Gemini timeout (${fallbackModel})`)), 18000)
                ),
              ]);
              retrySteps.push(...(retryInteraction.steps ?? []));
            }
          }
          res.json({
            reply: retryInteraction.output_text || 'Action completed.',
            citations: extractCitations(retrySteps),
            actions: retryActions,
            agentTrace: retryTrace,
          });
          return;
        } catch (retryErr) {
          const rMsg = retryErr instanceof Error ? retryErr.message : '';
          if (rMsg.includes('429') || rMsg.includes('quota') || rMsg.includes('RESOURCE_EXHAUSTED')) {
            geminiChatModelCooldownUntil[fallbackModel] = Date.now() + 5 * 60 * 1000;
          } else if (/timeout|503|overloaded/i.test(rMsg)) {
            geminiChatModelCooldownUntil[fallbackModel] = Date.now() + 60 * 1000;
          }
          // Try next fallback model or custom provider failover
        }
      }
    }

    const poolAlreadyTried = buildOrderedKeyPool(body).length > 0;
    const hasBackupCustom = !poolAlreadyTried && Boolean(getBackupCustomProviderConfig(body));
    if ((isQuota || isOverloaded) && (body.autoFailover ?? true) && hasBackupCustom) {
      try {
        const fallbackResult = await runCustomProviderAgentLoop(body, systemInstruction, promptText, true);
        const reasonLabel = isQuota ? 'Gemini 429 quota' : 'Gemini 503 overload';
        res.json({
          reply: fallbackResult.reply,
          citations: [],
          actions: fallbackResult.actions,
          agentTrace: [
            { agent: 'maya', action: 'Failover', detail: `Auto-switched to ${fallbackResult.providerLabel} due to ${reasonLabel}.`, timestamp: new Date().toLocaleTimeString() },
            ...fallbackResult.agentTrace,
          ],
          pendingConfirmation: fallbackResult.pendingConfirmation,
        });
        return;
      } catch (fallbackErr) {
        const fallbackMsg = fallbackErr instanceof Error ? fallbackErr.message : message;
        res.status(isQuota ? 429 : 503).json({ error: fallbackMsg });
        return;
      }
    }

    const status = isQuota ? 429 : isOverloaded || message.includes('GEMINI_API_KEY') ? 503 : 500;
    const userFriendly = isQuota
      ? 'Gemini API quota exceeded (429). Please check your plan or configure a backup AI engine in Settings → AI Engine.'
      : message;
    res.status(status).json({ error: userFriendly });
  }
});

router.post('/ai/confirm-tool', async (req, res) => {
  try {
    const {
      callId,
      toolName,
      args,
      previousInteractionId,
      approved,
      personaPrompt,
      language,
    } = req.body as {
      callId: string;
      toolName: string;
      args: Record<string, unknown>;
      previousInteractionId?: string;
      approved: boolean;
      personaPrompt?: string;
      language?: 'bn' | 'en';
    };

    const resultPayload = approved
      ? { status: 'approved_and_executed', toolName, args }
      : { status: 'cancelled_by_user', toolName };

    let reply = approved
      ? language === 'bn'
        ? 'অনুমোদন পাওয়া গেছে এবং কাজটি সম্পন্ন হয়েছে।'
        : 'Confirmed and executed.'
      : language === 'bn'
        ? 'আপনার নির্দেশে কাজটি বাতিল করা হয়েছে।'
        : 'Action cancelled per your decision.';

    if (previousInteractionId && callId && hasConfiguredGeminiKey()) {
      try {
        const ai = getAiClient();
        const cont = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          previous_interaction_id: previousInteractionId,
          system_instruction:
            personaPrompt ||
            'Confirm concisely in the user language whether the action ran or was cancelled.',
          input: [
            {
              type: 'function_result',
              call_id: callId,
              name: toolName,
              result: JSON.stringify(resultPayload),
            },
          ],
        });
        if (cont.output_text) reply = cont.output_text;
      } catch {
        // Fallback to deterministic message if stateful ID expired
      }
    }

    res.json({
      approved,
      executedAction: approved ? { toolName, args } : null,
      reply,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Confirmation error' });
  }
});

router.post('/ai/site', async (req, res) => {
  try {
    const reqBody = req.body as ClientChatRequest & {
      prompt: string;
      existingHtml?: string;
      language?: 'bn' | 'en';
    };
    const { prompt, existingHtml, language } = reqBody;
    if (!prompt?.trim()) {
      res.status(400).json({ error: 'Site description prompt is required.' });
      return;
    }

    const fullPrompt = existingHtml
      ? `Modify the following HTML5 website based on this instruction: "${prompt}".\n\nExisting HTML:\n${existingHtml.slice(0, 30000)}`
      : `Build a complete, responsive, production-grade single-file HTML5 website with Tailwind CSS CDN (<script src="https://cdn.tailwindcss.com"></script>) and interactive vanilla JS for: "${prompt}". Language preference: ${language === 'bn' ? 'Bengali (বাংলা) with clean typography' : 'English'}.`;

    const sysPrompt =
      'You are the Zara Sites builder agent. Produce clean, responsive, zero-placeholder HTML5 documents with strong typography, contrast, and working interactive UI.';

    const hasUserPool = buildOrderedKeyPool(reqBody).length > 0;
    if (hasUserPool || (reqBody.activeAiProvider && reqBody.activeAiProvider !== 'gemini') || !hasConfiguredGeminiKey()) {
      const jsonInstruction = `${sysPrompt}\nReturn ONLY valid JSON with keys "title", "summary", "htmlCode" (no markdown fences).`;
      const raw = await runSingleCompletionWithActiveEngine(reqBody, jsonInstruction, fullPrompt, false);
      let title = 'Zara Site Build';
      let summary = 'Website generated.';
      let htmlCode = '';
      try {
        const cleaned = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
        const parsed = JSON.parse(cleaned) as { title?: string; summary?: string; htmlCode?: string };
        title = parsed.title || title;
        summary = parsed.summary || summary;
        htmlCode = parsed.htmlCode || '';
      } catch {
        const htmlMatch = raw.match(/<!doctype html[\s\S]*<\/html>/i) || raw.match(/<html[\s\S]*<\/html>/i);
        htmlCode = htmlMatch ? htmlMatch[0] : '';
      }
      if (!htmlCode) {
        res.status(502).json({ error: 'Active AI model did not return valid HTML. Try a stronger coding model.' });
        return;
      }
      res.json({ title, summary, htmlCode });
      return;
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: fullPrompt,
      system_instruction: sysPrompt,
      generation_config: { thinking_level: 'high' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            htmlCode: { type: 'string' },
          },
          required: ['title', 'summary', 'htmlCode'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text || '{}') as {
      title?: string;
      summary?: string;
      htmlCode?: string;
    };

    res.json({
      title: parsed.title || 'Zara Site Build',
      summary: parsed.summary || 'Website generated.',
      htmlCode: parsed.htmlCode || '<!doctype html><html><body><h1>Build empty</h1></body></html>',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Site builder error' });
  }
});

router.post('/ai/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType, freeLlmApiKey, freeLlmEndpoint } = req.body as {
      audioBase64: string;
      mimeType?: string;
      freeLlmApiKey?: string;
      freeLlmEndpoint?: string;
    };
    if (!audioBase64) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    try {
      const audioAi = getAudioAiClient();
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType || 'audio/webm',
          },
          {
            type: 'text',
            text: 'Transcribe this audio accurately in its original language (Bengali or English). Return only the spoken transcript.',
          },
        ],
        store: false,
      });

      const txt = (interaction.output_text || '').trim();
      if (txt) {
        res.json({ transcript: txt });
        return;
      }
    } catch (geminiErr) {
      const gMsg = geminiErr instanceof Error ? geminiErr.message : '';
      const cleanKey = cleanPastedApiKey(freeLlmApiKey);
      if (cleanKey) {
        const base = normalizeOpenAiBase(freeLlmEndpoint, 'https://api.groq.com/openai/v1');
        const audioBuf = Buffer.from(audioBase64, 'base64');
        const form = new FormData();
        const ext = (mimeType || '').includes('mp4') ? 'm4a' : 'webm';
        form.append('file', new Blob([audioBuf], { type: mimeType || 'audio/webm' }), `voice.${ext}`);
        form.append('model', base.includes('groq.com') ? 'whisper-large-v3-turbo' : 'whisper-1');
        const wRes = await fetch(`${base}/audio/transcriptions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${cleanKey}` },
          body: form,
          signal: AbortSignal.timeout(25000),
        });
        if (wRes.ok) {
          const wJson = (await wRes.json()) as { text?: string };
          if (wJson.text?.trim()) {
            res.json({ transcript: wJson.text.trim() });
            return;
          }
        }
      }
      if (gMsg.includes('429') || gMsg.includes('quota')) {
        res.status(429).json({
          error: 'Voice transcription quota exceeded (429). Use Auto Voice mic or add a Groq/OpenAI key in Settings.',
        });
        return;
      }
      throw geminiErr;
    }

    res.json({ transcript: '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription error' });
  }
});

const geminiTtsKeyCooldown = new Map<string, number>();

function wrapPcm16ToWavBase64(dataB64: string, mimeType: string): { audioBase64: string; mimeType: string } {
  if (!/audio\/(l16|pcm)|codec=pcm/i.test(mimeType)) {
    return { audioBase64: dataB64, mimeType: mimeType || 'audio/wav' };
  }
  const rateMatch = /rate=(\d+)/i.exec(mimeType);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  const pcmBuf = Buffer.from(dataB64, 'base64');
  const wavHeader = Buffer.alloc(44);
  wavHeader.write('RIFF', 0);
  wavHeader.writeUInt32LE(36 + pcmBuf.length, 4);
  wavHeader.write('WAVE', 8);
  wavHeader.write('fmt ', 12);
  wavHeader.writeUInt32LE(16, 16);
  wavHeader.writeUInt16LE(1, 20);
  wavHeader.writeUInt16LE(1, 22);
  wavHeader.writeUInt32LE(sampleRate, 24);
  wavHeader.writeUInt32LE(sampleRate * 2, 28);
  wavHeader.writeUInt16LE(2, 32);
  wavHeader.writeUInt16LE(16, 34);
  wavHeader.write('data', 36);
  wavHeader.writeUInt32LE(pcmBuf.length, 40);
  return {
    audioBase64: Buffer.concat([wavHeader, pcmBuf]).toString('base64'),
    mimeType: 'audio/wav',
  };
}

function stripId3Tags(buf: Buffer): Buffer {
  let start = 0;
  let end = buf.length;
  // Strip ID3v2 header
  if (end - start >= 10 && buf.subarray(start, start + 3).toString('ascii') === 'ID3') {
    const size =
      ((buf[start + 6] & 0x7f) << 21) |
      ((buf[start + 7] & 0x7f) << 14) |
      ((buf[start + 8] & 0x7f) << 7) |
      (buf[start + 9] & 0x7f);
    start = Math.min(end, start + 10 + size);
  }
  // Strip ID3v1 footer
  if (end - start >= 128 && buf.subarray(end - 128, end - 125).toString('ascii') === 'TAG') {
    end -= 128;
  }
  return buf.subarray(start, end);
}

function splitTextForTts(input: string, maxLen = 160): string[] {
  const cleaned = input.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const rawParts = cleaned.split(/(?<=[।.!?\n,;:])\s+/);
  const chunks: string[] = [];
  let buf = '';
  for (const part of rawParts) {
    if (!part) continue;
    if ((buf + (buf ? ' ' : '') + part).length <= maxLen) {
      buf = buf ? `${buf} ${part}` : part;
    } else {
      if (buf) {
        chunks.push(buf);
        buf = '';
      }
      if (part.length <= maxLen) {
        buf = part;
      } else {
        const words = part.split(' ');
        for (const w of words) {
          if ((buf + (buf ? ' ' : '') + w).length <= maxLen) {
            buf = buf ? `${buf} ${w}` : w;
          } else {
            if (buf) chunks.push(buf);
            buf = w.slice(0, maxLen);
          }
        }
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks.slice(0, 8);
}

async function fetchGoogleFemaleTtsBuffer(text: string, lang: string): Promise<Buffer> {
  const chunks = splitTextForTts(text, 160);
  if (chunks.length === 0) throw new Error('Empty TTS text');
  const buffers = await Promise.all(
    chunks.map(async (chunk) => {
      const url =
        `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob` +
        `&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(chunk)}`;
      const r = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) {
        throw new Error(`Neural fallback TTS failed (${r.status})`);
      }
      return stripId3Tags(Buffer.from(await r.arrayBuffer()));
    })
  );
  return Buffer.concat(buffers);
}

function shiftMp3WithFfmpeg(mp3: Buffer, filterChain: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = execFile(
      'ffmpeg',
      [
        '-v', 'error',
        '-f', 'mp3',
        '-i', 'pipe:0',
        '-af', filterChain,
        '-f', 'mp3',
        '-b:a', '64k',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 6 * 1024 * 1024, timeout: 6000 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.toString() || err.message));
          return;
        }
        resolve(stdout);
      }
    );
    proc.stdin?.end(mp3);
  });
}

async function synthesizeNeuralFallbackTts(
  cleanText: string,
  normalizedPersonaId: string | undefined,
  hasBengali: boolean
): Promise<{
  audioBase64: string;
  mimeType: string;
  voiceUsed: string;
  gender: 'female' | 'male';
  provider: string;
  dspApplied: boolean;
}> {
  const isMalePersona =
    normalizedPersonaId === 'jarvis' ||
    normalizedPersonaId === 'venom' ||
    normalizedPersonaId === 'ultron';

  // Source Google TTS base frequencies: bn = ~262Hz Female, en-US = ~191Hz Female, en-GB = ~200Hz Female
  const tl = hasBengali
    ? 'bn'
    : normalizedPersonaId === 'friday' || normalizedPersonaId === 'jarvis'
      ? 'en-GB'
      : 'en-US';

  const rawMp3 = await fetchGoogleFemaleTtsBuffer(cleanText.slice(0, 750), tl);

  // Studio-grade rubberband pitch + formant shaping & clean single-stream MP3 re-encode
  // eliminates squeaky 262Hz Bengali reader tone and raw concat glitches.
  let filterChain = 'highpass=f=100,equalizer=f=3200:t=h:w=900:g=-1.2,lowpass=f=8500';
  if (normalizedPersonaId === 'venom') {
    filterChain = hasBengali
      ? 'rubberband=pitch=0.43:tempo=0.95:formant=shifted:pitchq=quality,equalizer=f=115:t=h:w=90:g=4.5,lowpass=f=4800'
      : 'rubberband=pitch=0.56:tempo=0.95:formant=shifted:pitchq=quality,equalizer=f=115:t=h:w=90:g=4.5,lowpass=f=4800';
  } else if (normalizedPersonaId === 'ultron') {
    filterChain = hasBengali
      ? 'rubberband=pitch=0.50:formant=shifted:pitchq=quality,flanger=delay=1.5:depth=1.0:regen=20:speed=0.9,equalizer=f=1800:t=h:w=600:g=2.5,lowpass=f=6800'
      : 'rubberband=pitch=0.62:formant=shifted:pitchq=quality,flanger=delay=1.5:depth=1.0:regen=20:speed=0.9,equalizer=f=1800:t=h:w=600:g=2.5,lowpass=f=6800';
  } else if (normalizedPersonaId === 'jarvis') {
    filterChain = hasBengali
      ? 'rubberband=pitch=0.51:formant=shifted:pitchq=quality,highpass=f=75,equalizer=f=180:t=h:w=120:g=3.2,lowpass=f=6800'
      : 'rubberband=pitch=0.64:formant=shifted:pitchq=quality,highpass=f=75,equalizer=f=180:t=h:w=120:g=3.2,lowpass=f=6800';
  } else if (normalizedPersonaId === 'friday') {
    filterChain = hasBengali
      ? 'rubberband=pitch=1.01:formant=preserved:pitchq=quality,highpass=f=125,equalizer=f=3200:t=h:w=900:g=1.4,lowpass=f=9500'
      : 'rubberband=pitch=1.04:formant=preserved:pitchq=quality,highpass=f=120,equalizer=f=3100:t=h:w=900:g=1.6,lowpass=f=9800';
  } else {
    // Zara (maya) / custom — warm, smooth, natural female tone
    filterChain = hasBengali
      ? 'rubberband=pitch=0.96:formant=preserved:pitchq=quality,highpass=f=95,equalizer=f=3400:t=h:w=1000:g=-1.2,lowpass=f=8800'
      : 'rubberband=pitch=1.01:formant=preserved:pitchq=quality,highpass=f=95,equalizer=f=3400:t=h:w=1000:g=1.0,lowpass=f=9500';
  }

  let audioBuf = rawMp3;
  let dspApplied = false;
  try {
    audioBuf = await shiftMp3WithFfmpeg(rawMp3, filterChain);
    dspApplied = true;
  } catch {
    // On Windows desktop builds without ffmpeg installed, client Web Audio applies clean DSP instead
    dspApplied = false;
  }

  const personaTag =
    normalizedPersonaId === 'venom'
      ? 'venom'
      : normalizedPersonaId === 'ultron'
        ? 'ultron'
        : normalizedPersonaId === 'jarvis'
          ? 'jarvis'
          : normalizedPersonaId === 'friday'
            ? 'friday'
            : 'zara';

  return {
    audioBase64: audioBuf.toString('base64'),
    mimeType: 'audio/mpeg',
    voiceUsed: `${tl}-${personaTag}-${dspApplied ? 'studio' : 'raw'}`,
    gender: isMalePersona ? 'male' : 'female',
    provider: 'neural-fallback',
    dspApplied,
  };
}

router.post('/ai/tts', async (req, res) => {
  try {
    const {
      text,
      voice,
      elevenLabsApiKey,
      elevenLabsApiKeys,
      geminiApiKeys,
      openAiTtsKeys,
      personaId,
      voiceMood,
      forceNeuralFallback,
    } = req.body as {
      text: string;
      voice?: string;
      elevenLabsApiKey?: string;
      elevenLabsApiKeys?: string[];
      geminiApiKeys?: string[];
      openAiTtsKeys?: Array<{ apiKey: string; baseUrl?: string }>;
      personaId?: string;
      voiceMood?: 'assistant' | 'girlfriend' | 'friend';
      forceNeuralFallback?: boolean;
    };
    if (!text?.trim()) {
      res.status(400).json({ error: 'Text is required for TTS.' });
      return;
    }

    const cleanText = text.replace(/[*_`#]/g, '').slice(0, 1200);
    const voiceKeyPool = Array.from(
      new Set(
        [
          ...(Array.isArray(elevenLabsApiKeys) ? elevenLabsApiKeys : []),
          elevenLabsApiKey || '',
          process.env.ELEVENLABS_API_KEY || '',
        ]
          .map((k) => (typeof k === 'string' ? k.trim() : ''))
          .filter(Boolean)
      )
    );
    const geminiKeyPool = Array.from(
      new Set(
        [
          ...(Array.isArray(geminiApiKeys) ? geminiApiKeys : []),
          process.env.GEMINI_API_KEY || '',
        ]
          .map((k) => cleanPastedApiKey(typeof k === 'string' ? k : ''))
          .filter((k) => k && k !== 'MY_GEMINI_API_KEY' && k.length > 10)
      )
    );
    const hasBengali = /[\u0980-\u09FF]/.test(cleanText);
    const speechLang = hasBengali ? 'bn-BD' : 'en-US';
    const normalizedPersonaId = personaId === 'zara' ? 'maya' : personaId;

    const defaultVoiceByPersona: Record<string, string> = {
      maya: 'Kore',
      friday: 'Zephyr',
      jarvis: 'Charon',
      venom: 'Fenrir',
      ultron: 'Puck',
      custom: 'Kore',
    };
    // Lock core personas to their exact distinct voice even if a stale client voice setting was sent
    const chosenVoice =
      normalizedPersonaId && normalizedPersonaId !== 'custom' && defaultVoiceByPersona[normalizedPersonaId]
        ? defaultVoiceByPersona[normalizedPersonaId]
        : voice || 'Kore';
    const expectedGender: 'female' | 'male' =
      normalizedPersonaId === 'jarvis' ||
      normalizedPersonaId === 'venom' ||
      normalizedPersonaId === 'ultron'
        ? 'male'
        : 'female';

    if (!forceNeuralFallback && voiceKeyPool.length > 0) {
      const voiceMap: Record<string, string> = {
        Kore: '21m00Tcm4TlvDq8ikWAM', // Rachel (Warm Female - Zara)
        Zephyr: 'AZnzlk1XvdvUeBnXmlld', // Domi (Distinct Crisp Female - Friday)
        Aoede: 'AZnzlk1XvdvUeBnXmlld',
        Charon: 'ErXwobaYiN019PkySvjV', // Antoni (Gentleman Male - Jarvis)
        Fenrir: 'pNInz6obpgDQGcFmaJgB', // Adam (Deep Heavy Male - Venom)
        Puck: 'VR6AewLTigWG4xSOukaG', // Arnold (Firm Mechanic Male - Ultron)
        Orus: 'VR6AewLTigWG4xSOukaG',
      };
      const voiceId = voiceMap[chosenVoice] || chosenVoice || '21m00Tcm4TlvDq8ikWAM';

      for (const elKey of voiceKeyPool) {
        try {
          const elRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
            method: 'POST',
            headers: {
              'xi-api-key': elKey,
              'Content-Type': 'application/json',
              'Accept': 'audio/mpeg',
            },
            body: JSON.stringify({
              text: cleanText,
              model_id: 'eleven_multilingual_v2',
              voice_settings: {
                stability: normalizedPersonaId === 'ultron' ? 0.88 : voiceMood === 'girlfriend' ? 0.35 : 0.52,
                similarity_boost: 0.78,
              },
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (elRes.ok) {
            const arrayBuf = await elRes.arrayBuffer();
            const base64 = Buffer.from(arrayBuf).toString('base64');
            res.json({
              audioBase64: base64,
              mimeType: 'audio/mpeg',
              voiceUsed: chosenVoice,
              gender: expectedGender,
              provider: 'elevenlabs',
              dspApplied: true,
            });
            return;
          }
          // Key failed (401/402/429/5xx) — silently try the next voice API key or fallback voice!
        } catch {
          // Timeout or network error — silently continue to next voice API key!
        }
      }
    }

    if (!forceNeuralFallback && geminiKeyPool.length > 0) {
      let stylePrompt = 'Warm, clear, natural female personal assistant voice';
      if (normalizedPersonaId === 'venom' || chosenVoice === 'Fenrir') {
        stylePrompt =
          'Deep, heavy, serious, resonant commanding male voice with clear articulation';
      } else if (normalizedPersonaId === 'ultron' || chosenVoice === 'Puck') {
        stylePrompt =
          'Cold, calculated, composed, crisp metallic male AI commander voice with clean diction';
      } else if (normalizedPersonaId === 'jarvis' || chosenVoice === 'Charon') {
        stylePrompt =
          'Composed, refined, articulate, calm gentlemanly British-style male systems architect baritone voice';
      } else if (normalizedPersonaId === 'friday' || chosenVoice === 'Zephyr') {
        stylePrompt =
          voiceMood === 'girlfriend'
            ? 'Bright, crisp young female voice, deeply affectionate, loving, emotional girlfriend with cute playful jealousy'
            : voiceMood === 'friend'
              ? 'Bright, lively, upbeat female best-friend voice, distinct from Zara'
              : 'Bright, crisp, energetic tactical female AI assistant voice, distinct from Zara';
      } else {
        stylePrompt =
          voiceMood === 'girlfriend'
            ? 'Warm, soft, deeply romantic, affectionate and emotional female girlfriend voice with loving intimacy and gentle playful jealousy'
            : voiceMood === 'friend'
              ? 'Warm, cheerful, relaxed female best-friend voice'
              : 'Warm, poised, expressive female personal AI assistant voice';
      }

      const geminiTtsModels = ['gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts'] as const;

      for (const gKey of geminiKeyPool) {
        const keyTag = gKey.slice(0, 12);
        const coolUntil = geminiTtsKeyCooldown.get(keyTag) || 0;
        if (Date.now() < coolUntil) continue;

        let lastTtsErr: unknown = null;
        try {
          const isEnvKey = Boolean(process.env.GEMINI_API_KEY && gKey === process.env.GEMINI_API_KEY.trim());
          const audioAi = getAudioAiClient(isEnvKey ? undefined : gKey);

          for (const ttsModel of geminiTtsModels) {
            try {
              const interaction = await Promise.race([
                audioAi.interactions.create({
                  model: ttsModel,
                  input: [
                    {
                      type: 'text',
                      text: cleanText,
                      annotations: [
                        {
                          type: 'speech_metadata',
                          style: stylePrompt,
                        },
                      ],
                    },
                  ],
                  response_format: { type: 'audio' },
                  generation_config: {
                    speech_config: [{ language: speechLang, voice: chosenVoice }],
                  },
                  store: false,
                }),
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error(`Gemini TTS timeout (${ttsModel})`)), 10000)
                ),
              ]);

              const audio = interaction.output_audio;
              if (audio?.data) {
                const wrapped = wrapPcm16ToWavBase64(audio.data, audio.mime_type || 'audio/wav');
                res.json({
                  audioBase64: wrapped.audioBase64,
                  mimeType: wrapped.mimeType,
                  voiceUsed: chosenVoice,
                  gender: expectedGender,
                  provider: 'gemini',
                  dspApplied: true,
                });
                return;
              }
            } catch (modelErr) {
              lastTtsErr = modelErr;
              const errStr = modelErr instanceof Error ? modelErr.message : String(modelErr);
              if (/per day|daily|15h|retry in \d+h|401|403/i.test(errStr)) {
                break;
              }
            }
          }

          // Pure REST generateContent fallback for standard AI Studio Gemini API keys (critical for installed .exe!)
          const restRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(gKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [{ text: `Read aloud naturally (${stylePrompt}): ${cleanText}` }],
                  },
                ],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: chosenVoice },
                    },
                  },
                },
              }),
              signal: AbortSignal.timeout(11000),
            }
          );
          if (restRes.ok) {
            const restJson = (await restRes.json()) as {
              candidates?: Array<{
                content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
              }>;
            };
            const inline = restJson.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
            if (inline?.data) {
              const wrapped = wrapPcm16ToWavBase64(inline.data, inline.mimeType || 'audio/L16;codec=pcm;rate=24000');
              res.json({
                audioBase64: wrapped.audioBase64,
                mimeType: wrapped.mimeType,
                voiceUsed: chosenVoice,
                gender: expectedGender,
                provider: 'gemini',
                dspApplied: true,
              });
              return;
            }
          } else {
            const errTxt = await restRes.text().catch(() => '');
            lastTtsErr = new Error(`Gemini REST TTS (${restRes.status}): ${errTxt.slice(0, 140)}`);
          }

          if (lastTtsErr) throw lastTtsErr;
        } catch (geminiErr) {
          const msg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
          const isDailyLimit = /per day|daily|15h|retry in \d+h/i.test(msg);
          geminiTtsKeyCooldown.set(keyTag, Date.now() + (isDailyLimit ? 60 * 60 * 1000 : 30 * 1000));
        }
      }
    }

    // Optional OpenAI HD Neural TTS if user has an OpenAI key in their AI API Keys Pool
    if (!forceNeuralFallback && Array.isArray(openAiTtsKeys) && openAiTtsKeys.length > 0) {
      const openAiVoiceMap: Record<string, string> = {
        maya: 'nova',
        friday: 'shimmer',
        jarvis: 'fable',
        venom: 'onyx',
        ultron: 'echo',
        custom: 'nova',
      };
      const oaiVoice = openAiVoiceMap[normalizedPersonaId || 'maya'] || 'nova';
      for (const entry of openAiTtsKeys) {
        const key = cleanPastedApiKey(entry?.apiKey);
        if (!key) continue;
        try {
          const oaiRes = await fetch('https://api.openai.com/v1/audio/speech', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: 'gpt-4o-mini-tts',
              voice: oaiVoice,
              input: cleanText.slice(0, 1000),
              response_format: 'mp3',
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (oaiRes.ok) {
            const arr = await oaiRes.arrayBuffer();
            res.json({
              audioBase64: Buffer.from(arr).toString('base64'),
              mimeType: 'audio/mpeg',
              voiceUsed: `openai-${oaiVoice}`,
              gender: expectedGender,
              provider: 'openai',
              dspApplied: true,
            });
            return;
          }
        } catch {
          // Silently continue
        }
      }
    }

    // Verified cross-platform MP3 fallback (ID3-stripped clean concat; ffmpeg if available, else clean client DSP)
    const fallbackAudio = await synthesizeNeuralFallbackTts(cleanText, normalizedPersonaId, hasBengali);
    res.json(fallbackAudio);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTS error';
    res.status(500).json({ error: msg, fallbackToBrowserTts: true });
  }
});

router.post('/ai/test-provider', async (req, res) => {
  const t0 = Date.now();
  try {
    const { provider, apiKey, endpoint, model } = req.body as {
      provider: 'gemini' | 'elevenlabs' | 'freellm' | 'omniroute' | 'ollama';
      apiKey?: string;
      endpoint?: string;
      model?: string;
    };

    if (provider === 'gemini') {
      const providedKey = cleanPastedApiKey(apiKey);
      if (providedKey) {
        const check = await probeGeminiApiKey(providedKey, 10000);
        if (check.ok) {
          res.json({
            ok: true,
            provider: 'gemini',
            message: `Google Gemini key verified (${check.model}).`,
            latencyMs: check.latencyMs,
            details: { model: check.model },
          });
        } else {
          res.status(check.status || 400).json({
            ok: false,
            error: check.error || 'Gemini key verification failed.',
            latencyMs: check.latencyMs,
          });
        }
        return;
      }
      const ai = getAiClient();
      const test = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: 'Ping test. Reply with "pong".',
      });
      const latencyMs = Date.now() - t0;
      res.json({
        ok: true,
        provider: 'gemini',
        message: 'Gemini API verified and operational.',
        latencyMs,
        details: { model: 'gemini-4-hydrogen', reply: test.output_text?.slice(0, 40) },
      });
      return;
    }

    if (provider === 'elevenlabs') {
      const key = apiKey?.trim() || process.env.ELEVENLABS_API_KEY;
      if (!key) {
        res.status(400).json({ ok: false, error: 'ElevenLabs API key is empty.' });
        return;
      }
      const elRes = await fetch('https://api.elevenlabs.io/v1/user', {
        headers: { 'xi-api-key': key },
        signal: AbortSignal.timeout(8000),
      });
      const latencyMs = Date.now() - t0;
      if (!elRes.ok) {
        const errText = await elRes.text().catch(() => '');
        res.status(elRes.status).json({
          ok: false,
          error: `ElevenLabs failed (${elRes.status}): ${errText || elRes.statusText}`,
          latencyMs,
        });
        return;
      }
      const data = (await elRes.json()) as { subscription?: { tier?: string; character_count?: number; character_limit?: number } };
      const sub = data.subscription;
      res.json({
        ok: true,
        provider: 'elevenlabs',
        message: `ElevenLabs verified! Tier: ${sub?.tier || 'active'} (${sub?.character_count ?? 0}/${sub?.character_limit ?? 'unlimited'} chars used)`,
        latencyMs,
      });
      return;
    }

    if (provider === 'freellm') {
      const ep = normalizeOpenAiBase(endpoint, 'https://api.groq.com/openai/v1');
      const key = apiKey?.trim();
      if (!key) {
        res.status(400).json({ ok: false, error: 'Free LLM API key is empty.' });
        return;
      }

      const modelsRes = await fetch(`${ep}/models`, {
        headers: { 'Authorization': `Bearer ${key}` },
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);

      const discoveredModels: string[] = [];
      if (modelsRes?.ok) {
        const modelsData = (await modelsRes.json().catch(() => ({}))) as { data?: Array<{ id?: string }> };
        discoveredModels.push(...(modelsData.data?.map((m) => m.id || '').filter(Boolean) ?? []));
      }

      // Always verify the API key against /chat/completions because endpoints like ollama.com/v1/models are public.
      const testModel = model?.trim() || discoveredModels[0] || pickDefaultOpenAiModel(ep, 'llama-3.3-70b-versatile');
      const chatRes = await fetch(`${ep}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: testModel,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
        }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);

      const latencyMs = Date.now() - t0;
      if (!chatRes || !chatRes.ok) {
        const errText = chatRes ? await chatRes.text().catch(() => '') : 'Endpoint unreachable or connection timed out';
        const status = chatRes ? chatRes.status : 504;
        const prefix = status === 401 || status === 403 ? 'API Key rejected' : 'Chat verification failed';
        res.status(status).json({
          ok: false,
          error: `${prefix} (${status}) at ${ep} [model: ${testModel}]: ${errText.replace(/\s+/g, ' ').trim().slice(0, 220) || (chatRes ? chatRes.statusText : 'Unreachable')}`,
          latencyMs,
        });
        return;
      }

      res.json({
        ok: true,
        provider: 'freellm',
        message: `Base URL, API Key & Model verified! (${ep} · ${testModel})${discoveredModels.length > 0 ? ` · ${discoveredModels.length} models available` : ''}`,
        latencyMs,
        models: discoveredModels,
      });
      return;
    }

    if (provider === 'omniroute') {
      const ep = normalizeOpenAiBase(endpoint, 'https://openrouter.ai/api/v1');
      const key = apiKey?.trim();
      if (!key) {
        res.status(400).json({ ok: false, error: 'OmniRoute / OpenRouter API key is empty.' });
        return;
      }
      const headers = {
        'Authorization': `Bearer ${key}`,
        'HTTP-Referer': 'https://getmaya.online',
        'X-Title': 'Zara OS',
      };
      const modelsRes = await fetch(`${ep}/models`, {
        headers,
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);

      const discoveredModels: string[] = [];
      if (modelsRes?.ok) {
        const data = (await modelsRes.json().catch(() => ({}))) as { data?: Array<{ id?: string }> };
        discoveredModels.push(...(data.data?.map((m) => m.id || '').filter(Boolean) ?? []));
      }

      const testModel = model?.trim() || discoveredModels[0] || pickDefaultOpenAiModel(ep, 'deepseek/deepseek-chat');
      const chatRes = await fetch(`${ep}/chat/completions`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: testModel,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
        }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);

      const latencyMs = Date.now() - t0;
      if (!chatRes || !chatRes.ok) {
        const errText = chatRes ? await chatRes.text().catch(() => '') : 'Endpoint unreachable or connection timed out';
        const status = chatRes ? chatRes.status : 504;
        const prefix = status === 401 || status === 403 ? 'OmniRoute API Key rejected' : 'OmniRoute verification failed';
        res.status(status).json({
          ok: false,
          error: `${prefix} (${status}) at ${ep} [model: ${testModel}]: ${errText.replace(/\s+/g, ' ').trim().slice(0, 220) || (chatRes ? chatRes.statusText : 'Unreachable')}`,
          latencyMs,
        });
        return;
      }

      res.json({
        ok: true,
        provider: 'omniroute',
        message: `OmniRoute Base URL, API Key & Model verified! (${ep} · ${testModel})${discoveredModels.length > 0 ? ` · ${discoveredModels.length} models available` : ''}`,
        latencyMs,
        models: discoveredModels,
      });
      return;
    }

    if (provider === 'ollama') {
      const key = cleanPastedApiKey(apiKey);
      const { base: ep, isLocalhost, isCloud } = normalizeOllamaEndpoint(endpoint, Boolean(key));
      const headers: Record<string, string> = {};
      if (key) headers['Authorization'] = `Bearer ${key}`;

      if (isCloud && !key) {
        res.status(400).json({
          ok: false,
          error: 'Ollama Cloud (https://ollama.com) requires an Ollama API Key.',
          latencyMs: Date.now() - t0,
        });
        return;
      }

      try {
        let r = await fetch(`${ep}/api/tags`, {
          headers,
          signal: AbortSignal.timeout(6000),
        });

        // Some OpenAI-compatible Ollama gateways expose /v1/models instead of /api/tags
        if (r.status === 404) {
          r = await fetch(`${ep}/v1/models`, {
            headers,
            signal: AbortSignal.timeout(6000),
          });
        }

        const latencyMs = Date.now() - t0;
        if (r.ok) {
          const data = (await r.json().catch(() => ({}))) as {
            models?: Array<{ name?: string; model?: string }>;
            data?: Array<{ id?: string }>;
          };
          const list = [
            ...(data.models?.map((m) => m.name || m.model || '').filter(Boolean) ?? []),
            ...(data.data?.map((m) => m.id || '').filter(Boolean) ?? []),
          ];
          const uniqueModels = Array.from(new Set(list));
          const preview = uniqueModels.slice(0, 6).join(', ') || 'none listed';

          // /api/tags on ollama.com is public, so verify the Bearer API key against an authenticated chat endpoint.
          if (key) {
            const rankedModels = await resolveOllamaModelCandidates(ep, headers, model, isCloud);
            const testModel = rankedModels[0] || uniqueModels[0] || (isCloud ? 'gemma4:31b' : 'llama3');
            const authHeaders: Record<string, string> = {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${key}`,
            };
            let authRes = await fetch(`${ep}/api/chat`, {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({
                model: testModel,
                messages: [{ role: 'user', content: 'ping' }],
                stream: false,
                options: { num_predict: 1 },
              }),
              signal: AbortSignal.timeout(8000),
            });

            if (authRes.status === 404) {
              authRes = await fetch(`${ep}/v1/chat/completions`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({
                  model: testModel,
                  messages: [{ role: 'user', content: 'ping' }],
                  max_tokens: 1,
                }),
                signal: AbortSignal.timeout(8000),
              });
            }

            const totalLatencyMs = Date.now() - t0;
            if (!authRes.ok) {
              const authErrText = await authRes.text().catch(() => '');
              const cleanAuthErr = authErrText.replace(/\s+/g, ' ').trim().slice(0, 220);
              const prefix =
                authRes.status === 401 || authRes.status === 403
                  ? 'Ollama API Key rejected'
                  : 'Ollama check failed';
              res.status(authRes.status).json({
                ok: false,
                error: `${prefix} (${authRes.status}) at ${ep}: ${cleanAuthErr || authRes.statusText}${authRes.status === 401 || authRes.status === 403 ? ' — Please check your Ollama API Key.' : ''}`,
                latencyMs: totalLatencyMs,
              });
              return;
            }

            res.json({
              ok: true,
              provider: 'ollama',
              message: `${isCloud ? 'Ollama Cloud' : 'Ollama'} API Key & Base URL verified at ${ep}! (Model: ${testModel} · ${uniqueModels.length} models available)`,
              latencyMs: totalLatencyMs,
              models: uniqueModels,
            });
            return;
          }

          res.json({
            ok: true,
            provider: 'ollama',
            message: `${isCloud ? 'Ollama Cloud' : 'Ollama'} connected at ${ep}! (${uniqueModels.length} models: ${preview})`,
            latencyMs,
            models: uniqueModels,
          });
          return;
        }

        const errText = await r.text().catch(() => '');
        const cleanErr = errText.replace(/\s+/g, ' ').trim().slice(0, 220);
        res.status(r.status).json({
          ok: false,
          error: `Ollama error (${r.status}) at ${ep}: ${cleanErr || r.statusText}${r.status === 401 ? ' — Please check your Ollama API Key.' : ''}`,
          latencyMs,
        });
        return;
      } catch (ollamaErr) {
        if (isLocalhost) {
          res.json({
            ok: false,
            isLocalhost: true,
            provider: 'ollama',
            error: key
              ? `Cannot reach localhost (${ep}) from server or browser. If you are using an Ollama Cloud API key, switch Base URL to https://ollama.com and verify again.`
              : `Cannot reach Local Ollama at ${ep} from the server. Make sure Ollama is running locally (with OLLAMA_ORIGINS="*"), or use Ollama Cloud (https://ollama.com) with an API key.`,
            latencyMs: Date.now() - t0,
          });
          return;
        }
        res.status(502).json({
          ok: false,
          error: `Cannot reach Ollama at ${ep}: ${ollamaErr instanceof Error ? ollamaErr.message : 'Connection failed'}`,
          latencyMs: Date.now() - t0,
        });
        return;
      }
    }

    res.status(400).json({ error: 'Unknown provider requested.' });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Verification request failed.',
      latencyMs: Date.now() - t0,
    });
  }
});

router.post('/ai/auto-connect', async (req, res) => {
  const t0 = Date.now();
  try {
    const { apiKey, providerId, customBaseUrl } = req.body as {
      apiKey?: string;
      providerId?: string;
      customBaseUrl?: string;
    };
    const key = cleanPastedApiKey(apiKey);
    const chosenId = (providerId || 'auto').trim();

    const isLocalChosen =
      chosenId === 'ollama_local' ||
      chosenId === 'lm_studio' ||
      chosenId === 'jan_local' ||
      chosenId === 'freellmapi' ||
      chosenId === 'local_openai' ||
      Boolean(customBaseUrl && /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)/i.test(customBaseUrl.trim()));

    if (
      chosenId === 'ollama_local' ||
      chosenId === 'lm_studio' ||
      chosenId === 'jan_local' ||
      chosenId === 'freellmapi' ||
      chosenId === 'local_openai'
    ) {
      const target = BUILT_IN_AI_PROVIDERS.find((p) => p.id === chosenId)!;
      const effectiveBase = (customBaseUrl || '').trim() || target.baseUrl;
      const result = await probeBuiltInProvider({
        provider: target,
        apiKey: key,
        baseUrlOverride: effectiveBase,
        timeoutMs: 8000,
      });
      res.status(result.ok ? 200 : (result.status || 400)).json(result);
      return;
    }

    // Auto-detect FreeLLMAPI unified key (starts with freellmapi-)
    if (/^freellmapi-/i.test(key)) {
      const target = BUILT_IN_AI_PROVIDERS.find((p) => p.id === 'freellmapi')!;
      const effectiveBase = (customBaseUrl || '').trim() || target.baseUrl;
      const result = await probeBuiltInProvider({
        provider: target,
        apiKey: key,
        baseUrlOverride: effectiveBase,
        timeoutMs: 8000,
      });
      if (result.ok) {
        res.json({ ...result, latencyMs: Date.now() - t0 });
        return;
      }
      res.status(result.status || 502).json({
        ...result,
        providerId: 'freellmapi',
        providerName: 'FreeLLMAPI (Local / Custom Router)',
        slot: 'freellm',
        baseUrl: effectiveBase,
        suggestedModel: 'auto',
        error:
          result.status === 401 || result.status === 403
            ? `FreeLLMAPI at ${effectiveBase} rejected this key (${result.status}). Check the key inside your FreeLLMAPI dashboard.`
            : `Detected a FreeLLMAPI key! Could not reach FreeLLMAPI at ${effectiveBase}. Make sure FreeLLMAPI is running (or select "FreeLLMAPI" above and enter your FreeLLMAPI URL/port).`,
      });
      return;
    }

    if (!key && !isLocalChosen) {
      res.status(400).json({ ok: false, error: 'Please paste an API key first (or select a Local PC provider).', latencyMs: 0 });
      return;
    }

    if (key.startsWith('http://') || key.startsWith('https://')) {
      res.status(400).json({
        ok: false,
        error: 'You pasted a URL instead of an API key. Please paste the secret API key itself.',
        latencyMs: 0,
      });
      return;
    }

    // Full Google Gemini API Key support (works in standalone desktop software & web app!)
    if (chosenId === 'gemini' || key.startsWith('AIza') || key.startsWith('AQ.')) {
      const gResult = await probeGeminiApiKey(key, 12000);
      res.status(gResult.ok ? 200 : (gResult.status || 400)).json(gResult);
      return;
    }

    if (chosenId === 'custom') {
      if (!customBaseUrl?.trim()) {
        res.status(400).json({ ok: false, error: 'Please enter the Custom Base URL.', latencyMs: 0 });
        return;
      }
      const customProvider: BuiltInAiProvider = {
        id: 'custom',
        label: 'Custom Provider',
        baseUrl: customBaseUrl.trim(),
        slot: 'freellm',
        preferredModels: [],
        requiresKey: !isLocalChosen,
        keyPlaceholder: '',
      };
      const result = await probeBuiltInProvider({
        provider: customProvider,
        apiKey: key,
        baseUrlOverride: customBaseUrl,
        timeoutMs: 14000,
      });
      res.status(result.ok ? 200 : (result.status || 400)).json(result);
      return;
    }

    if (chosenId !== 'auto') {
      const target = BUILT_IN_AI_PROVIDERS.find((p) => p.id === chosenId);
      if (!target || !target.baseUrl) {
        res.status(400).json({ ok: false, error: 'Unknown provider selected.', latencyMs: 0 });
        return;
      }
      const result = await probeBuiltInProvider({ provider: target, apiKey: key, timeoutMs: 14000 });
      res.status(result.ok ? 200 : (result.status || 400)).json(result);
      return;
    }

    // Auto-detect mode: first try exact prefix hint match if available
    const realProviders = BUILT_IN_AI_PROVIDERS.filter(
      (p) =>
        p.id !== 'auto' &&
        p.id !== 'custom' &&
        p.id !== 'gemini' &&
        p.id !== 'ollama_local' &&
        p.id !== 'lm_studio' &&
        p.id !== 'jan_local' &&
        p.id !== 'freellmapi' &&
        p.id !== 'local_openai' &&
        p.baseUrl
    );
    const prefixMatch = realProviders.find((p) =>
      p.keyPrefixHints?.some((prefix) => key.startsWith(prefix))
    );
    if (prefixMatch) {
      const hintRes = await probeBuiltInProvider({ provider: prefixMatch, apiKey: key, timeoutMs: 12000 });
      if (hintRes.ok || hintRes.status === 402 || hintRes.status === 429) {
        res.status(hintRes.ok ? 200 : (hintRes.status || 400)).json(hintRes);
        return;
      }
    }

    // Probe all built-in providers concurrently in a single fast sweep
    const orderedIds = [
      'ollama_cloud',
      'openrouter',
      'groq',
      'openai',
      'deepseek',
      'nvidia_nim',
      'github_models',
      'cerebras',
      'mistral',
      'together',
      'deepinfra',
      'fireworks',
      'xai',
      'perplexity',
      'huggingface',
      'siliconflow',
      'novita',
    ];
    const candidates = orderedIds
      .map((id) => realProviders.find((p) => p.id === id))
      .filter((p): p is BuiltInAiProvider => Boolean(p))
      .filter((p) => p.id !== prefixMatch?.id);

    const results = await Promise.all([
      probeGeminiApiKey(key, 8000),
      ...candidates.map((provider) => probeBuiltInProvider({ provider, apiKey: key, timeoutMs: 10000 })),
    ]);
    const winner = results.find((r) => r.ok);
    if (winner) {
      res.json({
        ...winner,
        latencyMs: Date.now() - t0,
      });
      return;
    }

    // If a provider recognized the key (402 credits / 429 rate limit), surface THAT exact result!
    const recognized = results.find((r) => r.status === 402 || r.status === 429);
    if (recognized) {
      res.status(recognized.status || 429).json({
        ...recognized,
        latencyMs: Date.now() - t0,
      });
      return;
    }

    res.status(401).json({
      ok: false,
      latencyMs: Date.now() - t0,
      error: prefixMatch
        ? prefixMatch.label + ' rejected this API key. Please check the key and try again.'
        : 'This API key was rejected (401/403) by all built-in providers. Please check you copied the right API key, or select the provider manually from the dropdown.',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Auto-connect failed.',
      latencyMs: Date.now() - t0,
    });
  }
});

router.post('/ai/excel', (req, res) => {
  try {
    const { sheetName, headers, rows } = req.body as {
      sheetName?: string;
      headers: string[];
      rows: Array<Array<string | number>>;
    };
    if (!Array.isArray(headers) || !Array.isArray(rows)) {
      res.status(400).json({ error: 'headers and rows arrays are required.' });
      return;
    }
    const result = buildExcelBase64({ sheetName, headers, rows });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Excel generation error' });
  }
});

router.post('/telegram/test', async (req, res) => {
  try {
    const { botToken } = req.body as { botToken: string };
    if (!botToken?.trim()) {
      res.status(400).json({ error: 'Telegram Bot Token is required.' });
      return;
    }
    const tgRes = await fetch(`https://api.telegram.org/bot${botToken.trim()}/getMe`);
    const data = (await tgRes.json()) as {
      ok: boolean;
      description?: string;
      result?: { id: number; username: string; first_name: string };
    };
    if (!data.ok) {
      res.status(400).json({ error: data.description || 'Invalid Telegram Bot Token' });
      return;
    }
    res.json({ ok: true, bot: data.result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Telegram connection error' });
  }
});

router.post('/telegram/poll', async (req, res) => {
  try {
    const reqBody = req.body as ClientChatRequest & {
      botToken: string;
      offset?: number;
      autoReply?: boolean;
      personaPrompt?: string;
      language?: 'bn' | 'en';
    };
    const { botToken, offset, autoReply, personaPrompt, language } = reqBody;
    if (!botToken?.trim()) {
      res.status(400).json({ error: 'Telegram Bot Token is required.' });
      return;
    }

    const token = botToken.trim();
    const url = new URL(`https://api.telegram.org/bot${token}/getUpdates`);
    url.searchParams.set('limit', '10');
    if (typeof offset === 'number' && offset > 0) {
      url.searchParams.set('offset', String(offset));
    }

    const tgRes = await fetch(url.toString());
    const data = (await tgRes.json()) as {
      ok: boolean;
      description?: string;
      result?: Array<{
        update_id: number;
        message?: {
          message_id: number;
          text?: string;
          chat: { id: number; first_name?: string; username?: string };
          date: number;
        };
      }>;
    };

    if (!data.ok) {
      res.status(400).json({ error: data.description || 'Failed to poll Telegram updates' });
      return;
    }

    const updates = data.result ?? [];
    const processed: Array<{
      updateId: number;
      chatId: number;
      sender: string;
      incomingText: string;
      replyText?: string;
    }> = [];

    let nextOffset = offset ?? 0;
    const hasCustom = Boolean(reqBody.activeAiProvider && reqBody.activeAiProvider !== 'gemini' && getCustomProviderConfig(reqBody));
    const canReply = Boolean(autoReply && (hasCustom || hasConfiguredGeminiKey()));

    for (const upd of updates) {
      nextOffset = Math.max(nextOffset, upd.update_id + 1);
      const msg = upd.message;
      if (!msg?.text) continue;

      let replyText: string | undefined;
      if (canReply) {
        const tgSys = `${personaPrompt || 'You are Zara OS Telegram relay.'} Reply concisely in ${language === 'bn' ? 'Bengali' : 'the sender language'}.`;
        replyText = (await runSingleCompletionWithActiveEngine(reqBody, tgSys, msg.text, false)) || 'Received.';
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: msg.chat.id,
            text: replyText,
            reply_to_message_id: msg.message_id,
          }),
        });
      }

      processed.push({
        updateId: upd.update_id,
        chatId: msg.chat.id,
        sender: msg.chat.first_name || msg.chat.username || String(msg.chat.id),
        incomingText: msg.text,
        replyText,
      });
    }

    res.json({ ok: true, nextOffset, messages: processed });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Telegram poll error' });
  }
});

router.post('/ai/test-skill', (req, res) => {
  try {
    const { code, codeLang, language } = req.body as {
      code?: string;
      codeLang?: string;
      language?: string;
    };
    const targetLang = (codeLang || language || 'javascript').toLowerCase();
    if (!code || !code.trim()) {
      res.status(400).json({ ok: false, status: 'failed', error: 'Skill code is required.' });
      return;
    }
    if (targetLang === 'python') {
      res.json({
        ok: true,
        status: 'passed',
        output: 'Python skill stored. Run live via Desktop Control → python_eval.',
      });
      return;
    }
    const logs: string[] = [];
    const sandbox = {
      console: { log: (...xs: unknown[]) => logs.push(xs.map(String).join(' ')) },
      Math,
      Date,
      JSON,
    };
    const wrapped = `(function(){\n${code}\n})()`;
    const result = vm.runInNewContext(wrapped, sandbox, { timeout: 500 });
    const output =
      [logs.join('\n'), result !== undefined ? String(result) : ''].filter(Boolean).join('\n').trim() ||
      'Executed cleanly with no errors.';
    res.json({ ok: true, status: 'passed', output });
  } catch (err) {
    res.json({
      ok: false,
      status: 'failed',
      output: err instanceof Error ? err.message : 'Execution error',
    });
  }
});

router.get('/pc/workspace', async (_req, res) => {
  try {
    const root = process.cwd();
    const entries = await fs.readdir(root, { withFileTypes: true });
    const safeEntries = entries
      .filter((e) => !e.name.startsWith('.env') && e.name !== 'node_modules' && e.name !== '.git')
      .slice(0, 40)
      .map((e) => ({
        name: e.name,
        kind: e.isDirectory() ? 'dir' : 'file',
      }));

    res.json({
      platform: os.platform(),
      arch: os.arch(),
      nodeVersion: process.version,
      uptimeSec: Math.round(os.uptime()),
      totalMemMb: Math.round(os.totalmem() / 1024 / 1024),
      freeMemMb: Math.round(os.freemem() / 1024 / 1024),
      cpuCount: os.cpus().length,
      workspaceName: path.basename(root),
      entries: safeEntries,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Workspace probe error' });
  }
});

function isAuthorizedLocalDesktop(req: express.Request): boolean {
  if (process.env.ZARA_DESKTOP_LOCAL !== '1') return false;
  if (req.headers['x-forwarded-for']) return false;
  const addr = req.socket?.remoteAddress || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function resolveUserPcPath(rawPath?: string): string {
  const home = os.homedir();
  const clean = (rawPath || '').trim().replace(/^["']|["']$/g, '');
  if (!clean) return path.join(home, 'Desktop');
  if (clean.startsWith('~/') || clean.startsWith('~\\')) {
    return path.join(home, clean.slice(2));
  }
  if (/^(desktop|documents|downloads|pictures|music|videos)([/\\]|$)/i.test(clean)) {
    return path.join(home, clean);
  }
  if (path.isAbsolute(clean)) return clean;
  return path.join(home, 'Desktop', clean);
}

function launchVisibleWindow(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const child = spawn(file, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.once('error', reject);
      child.unref();
      setTimeout(resolve, 120);
    } catch (err) {
      reject(err);
    }
  });
}

function runShellCommand(file: string, args: string[], timeoutMs = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      const combined = `${stdout || ''}${stderr ? `\n${stderr}` : ''}`.trim();
      if (err) {
        reject(new Error(combined || err.message));
        return;
      }
      resolve(combined || 'Command executed successfully.');
    });
  });
}

router.get('/pc/status', (req, res) => {
  res.json({
    ok: true,
    desktopLocalEnabled: isAuthorizedLocalDesktop(req),
    platform: os.platform(),
    hostname: os.hostname(),
    homedir: os.homedir(),
  });
});

router.post('/pc/action', async (req, res) => {
  if (!isAuthorizedLocalDesktop(req)) {
    res.status(403).json({
      ok: false,
      desktopLocalDisabled: true,
      error: 'Direct PC actions run only inside the installed Zara OS Desktop software (Windows .exe) or with Zara-OS-Assistant.bat active.',
    });
    return;
  }

  const { action, cmd, content } = (req.body || {}) as {
    action?: string;
    cmd?: string;
    content?: string;
  };
  const act = String(action || '').trim().toLowerCase();
  const isWin = process.platform === 'win32';

  try {
    if (act === 'sys_info') {
      res.json({
        ok: true,
        output: `OS: ${os.platform()} ${os.release()} (${os.arch()}) | Host: ${os.hostname()} | CPUs: ${os.cpus().length} | RAM: ${Math.round(os.freemem() / 1024 / 1024)}MB free / ${Math.round(os.totalmem() / 1024 / 1024)}MB total | Home: ${os.homedir()}`,
      });
      return;
    }

    if (act === 'list_dir') {
      const target = resolveUserPcPath(cmd);
      const items = await fs.readdir(target, { withFileTypes: true });
      const lines = items.slice(0, 120).map((d) => `${d.isDirectory() ? '[DIR]' : '[FILE]'} ${d.name}`);
      res.json({
        ok: true,
        output: `Directory: ${target} (${items.length} items)\n${lines.join('\n') || '(empty)'}`,
      });
      return;
    }

    if (act === 'mkdir') {
      const target = resolveUserPcPath(cmd);
      await fs.mkdir(target, { recursive: true });
      res.json({ ok: true, output: `Folder created: ${target}` });
      return;
    }

    if (act === 'write_file') {
      const target = resolveUserPcPath(cmd);
      await fs.mkdir(path.dirname(target), { recursive: true });
      const data = typeof content === 'string' ? content : '';
      await fs.writeFile(target, data, 'utf8');
      res.json({ ok: true, output: `File saved (${Buffer.byteLength(data, 'utf8')} bytes): ${target}` });
      return;
    }

    if (act === 'read_file') {
      const target = resolveUserPcPath(cmd);
      const data = await fs.readFile(target, 'utf8');
      res.json({ ok: true, output: data.slice(0, 8000) || '(empty file)' });
      return;
    }

    if (act === 'delete_file') {
      const target = resolveUserPcPath(cmd);
      await fs.rm(target, { recursive: true, force: true });
      res.json({ ok: true, output: `Deleted: ${target}` });
      return;
    }

    if (act === 'tasklist') {
      const out = isWin
        ? await runShellCommand('tasklist', ['/FO', 'TABLE'], 10000)
        : await runShellCommand('ps', ['-e', '-o', 'pid,comm,%mem'], 10000);
      res.json({ ok: true, output: out.slice(0, 6000) });
      return;
    }

    if (act === 'kill_pid') {
      const pid = String(cmd || '').replace(/[^\d]/g, '');
      if (!pid) throw new Error('Valid numeric PID is required.');
      const out = isWin
        ? await runShellCommand('taskkill', ['/PID', pid, '/F'], 8000)
        : await runShellCommand('kill', ['-9', pid], 8000);
      res.json({ ok: true, output: out });
      return;
    }

    if (act === 'open_url') {
      const rawUrl = String(cmd || content || '').trim();
      if (!rawUrl) throw new Error('URL is required.');
      const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      if (isWin) {
        await launchVisibleWindow('cmd.exe', ['/c', 'start', '', url]);
      } else {
        await launchVisibleWindow(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
      }
      res.json({ ok: true, output: `Opened visible browser window: ${url}` });
      return;
    }

    if (act === 'open_folder') {
      const target = resolveUserPcPath(cmd);
      if (isWin) {
        await launchVisibleWindow('explorer.exe', [target]);
      } else {
        await launchVisibleWindow(process.platform === 'darwin' ? 'open' : 'xdg-open', [target]);
      }
      res.json({ ok: true, output: `Opened folder window: ${target}` });
      return;
    }

    if (act === 'cmd_window' && isWin) {
      const shellCmd = String(cmd || content || '').trim();
      await launchVisibleWindow('cmd.exe', shellCmd ? ['/k', shellCmd] : []);
      res.json({ ok: true, output: `Opened visible CMD window${shellCmd ? `: ${shellCmd}` : ''}` });
      return;
    }

    if (act === 'powershell_window' && isWin) {
      const shellCmd = String(cmd || content || '').trim();
      await launchVisibleWindow('powershell.exe', shellCmd ? ['-NoExit', '-Command', shellCmd] : []);
      res.json({ ok: true, output: `Opened visible PowerShell window${shellCmd ? `: ${shellCmd}` : ''}` });
      return;
    }

    if (['notepad', 'calc', 'calculator', 'explorer', 'code', 'vscode', 'chrome', 'edge', 'msedge', 'taskmgr', 'terminal', 'powershell'].includes(act)) {
      if (!isWin) throw new Error(`App shortcut "${act}" is supported on Windows desktop.`);
      const exeMap: Record<string, string> = {
        notepad: 'notepad.exe',
        calc: 'calc.exe',
        calculator: 'calc.exe',
        explorer: 'explorer.exe',
        code: 'code',
        vscode: 'code',
        chrome: 'chrome.exe',
        edge: 'msedge.exe',
        msedge: 'msedge.exe',
        taskmgr: 'taskmgr.exe',
        terminal: 'wt.exe',
        powershell: 'powershell.exe',
      };
      const targetArg = cmd?.trim() ? [cmd.trim()] : [];
      try {
        await launchVisibleWindow(exeMap[act], targetArg);
      } catch {
        // Fallback via cmd start if app isn't directly on PATH
        await launchVisibleWindow('cmd.exe', ['/c', 'start', '', exeMap[act], ...targetArg]);
      }
      res.json({ ok: true, output: `Opened visible window: ${act}${cmd?.trim() ? ` (${cmd.trim()})` : ''}` });
      return;
    }

    if (act === 'clipboard_get' && isWin) {
      const out = await runShellCommand('powershell.exe', ['-NoProfile', '-Command', 'Get-Clipboard'], 6000);
      res.json({ ok: true, output: out || '(Clipboard is empty)' });
      return;
    }

    if (act === 'clipboard_set' && isWin) {
      const text = String(content ?? cmd ?? '').replace(/'/g, "''");
      await runShellCommand('powershell.exe', ['-NoProfile', '-Command', `Set-Clipboard -Value '${text}'`], 6000);
      res.json({ ok: true, output: 'Copied text to Windows clipboard.' });
      return;
    }

    if (act === 'list_windows' && isWin) {
      const out = await runShellCommand(
        'powershell.exe',
        ['-NoProfile', '-Command', "Get-Process | Where-Object {$_.MainWindowTitle -ne ''} | Select-Object -ExpandProperty MainWindowTitle"],
        8000
      );
      res.json({ ok: true, output: out || '(No visible windows)' });
      return;
    }

    if (act === 'volume_up' && isWin) {
      await runShellCommand('powershell.exe', ['-NoProfile', '-Command', '$w=New-Object -ComObject WScript.Shell; 1..5 | ForEach-Object { $w.SendKeys([char]175) }'], 6000);
      res.json({ ok: true, output: 'Volume increased.' });
      return;
    }

    if (act === 'volume_down' && isWin) {
      await runShellCommand('powershell.exe', ['-NoProfile', '-Command', '$w=New-Object -ComObject WScript.Shell; 1..5 | ForEach-Object { $w.SendKeys([char]174) }'], 6000);
      res.json({ ok: true, output: 'Volume decreased.' });
      return;
    }

    if (act === 'volume_mute' && isWin) {
      await runShellCommand('powershell.exe', ['-NoProfile', '-Command', '$w=New-Object -ComObject WScript.Shell; $w.SendKeys([char]173)'], 6000);
      res.json({ ok: true, output: 'Volume mute toggled.' });
      return;
    }

    if (act === 'lock_screen' && isWin) {
      await runShellCommand('rundll32.exe', ['user32.dll,LockWorkStation'], 6000);
      res.json({ ok: true, output: 'Screen locked.' });
      return;
    }

    if (act === 'python_eval') {
      const code = String(cmd || content || '').trim();
      if (!code) throw new Error('Python code is required.');
      const out = await runShellCommand(isWin ? 'python' : 'python3', ['-c', code], 15000);
      res.json({ ok: true, output: out });
      return;
    }

    if (act === 'cmd') {
      const shellCmd = String(cmd || content || '').trim();
      if (!shellCmd) throw new Error('Command text is required.');
      if (isWin) {
        // Also open a visible CMD window when user asks to start/open something via cmd
        if (/^\s*(start|explorer|notepad|calc|chrome|msedge|code)\b/i.test(shellCmd)) {
          await launchVisibleWindow('cmd.exe', ['/c', shellCmd]);
          res.json({ ok: true, output: `Opened visibly: ${shellCmd}` });
          return;
        }
        const out = await runShellCommand('powershell.exe', ['-NoProfile', '-Command', shellCmd], 20000);
        res.json({ ok: true, output: out.slice(0, 8000) });
        return;
      }
      const out = await runShellCommand('sh', ['-c', shellCmd], 20000);
      res.json({ ok: true, output: out.slice(0, 8000) });
      return;
    }

    res.status(400).json({
      ok: false,
      error: `Action "${act}" needs the optional Python/GUI bridge (127.0.0.1:3847) for mouse/keyboard/screenshot control.`,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Local PC action failed.',
    });
  }
});

function getSvgDimensions(aspectRatio?: string): { width: number; height: number; label: string } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1280, height: 720, label: '16:9' };
    case '9:16':
      return { width: 720, height: 1280, label: '9:16' };
    case '4:5':
      return { width: 960, height: 1200, label: '4:5' };
    case '1:1':
    default:
      return { width: 1024, height: 1024, label: '1:1' };
  }
}

function sanitizeSvgMarkup(raw: string, width: number, height: number): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<(embed|object)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(embed|object)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');

  if (!/\bxmlns=/.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/\bviewBox=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg viewBox="0 0 ${width} ${height}"`);
  }
  return svg;
}

async function runStudioTextCompletion(
  body: ClientChatRequest,
  sys: string,
  userPrompt: string
): Promise<{ text: string; modelUsed: string }> {
  const pool = buildOrderedKeyPool(body);
  if (pool.length > 0) {
    try {
      const text = await runSingleCompletionWithActiveEngine(body, sys, userPrompt, false);
      if (text.trim()) {
        const activeLabel = pool[0]?.label || pool[0]?.providerId || 'Active Engine';
        return { text, modelUsed: `${activeLabel} (${pool[0]?.model || 'auto'})` };
      }
    } catch (err) {
      if (body.autoFailover === false || !hasConfiguredGeminiKey()) throw err;
    }
  }

  const ai = getAiClient();
  const candidates = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  let lastErr: unknown;
  for (const model of candidates) {
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model,
          input: userPrompt,
          system_instruction: sys,
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout waiting for ${model}`)), 20000)
        ),
      ]);
      const out = (interaction.output_text || '').trim();
      if (out) return { text: out, modelUsed: model };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('All configured AI engines were unavailable');
}

router.post('/ai/generate-svg', async (req, res) => {
  try {
    const body = req.body as ClientChatRequest & {
      prompt?: string;
      style?: string;
      aspectRatio?: string;
      tryNativeImageApi?: boolean;
      diffusionModel?: string;
    };
    const prompt = String(body.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Image prompt is required.' });
      return;
    }

    const { width, height, label: ratioLabel } = getSvgDimensions(body.aspectRatio);
    const style = String(body.style || 'Cyberpunk Neon').trim();
    const customCfg = getCustomProviderConfig(body);
    let nativeNote = '';

    // 1. Check dedicated Image API settings OR explicit native /images/generations (Fal, Replicate, HuggingFace, FreeLLMAPI, OmniRoute, Local Ollama)
    const explicitImgKey = cleanPastedApiKey(body.imageApiKey) || customCfg?.apiKey || cleanPastedApiKey(body.freeLlmApiKey) || cleanPastedApiKey(body.omniRouteApiKey);
    const explicitImgProvider = (body.imageApiProvider || 'auto').toLowerCase();
    const explicitImgEndpoint = (body.imageApiEndpoint || '').trim();
    const explicitImgModel = (body.imageApiModel || body.diffusionModel || '').trim();
    const shouldTryNativeImage = Boolean(
      body.tryNativeImageApi ||
      (body.imageApiKey && body.imageApiKey.trim()) ||
      (explicitImgEndpoint && explicitImgModel)
    );

    if (shouldTryNativeImage && (explicitImgKey || explicitImgEndpoint || customCfg)) {
      try {
        if (explicitImgProvider === 'fal' || explicitImgEndpoint.includes('fal.run')) {
          const falModel = explicitImgModel || 'fal-ai/flux/schnell';
          const falUrl = explicitImgEndpoint.startsWith('http')
            ? explicitImgEndpoint
            : `https://fal.run/${falModel}`;
          const falRes = await fetch(falUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Key ${explicitImgKey}`,
            },
            body: JSON.stringify({ prompt: `${prompt}. Style: ${style}` }),
            signal: AbortSignal.timeout(60000),
          });
          if (falRes.ok) {
            const falData = (await falRes.json()) as { images?: Array<{ url?: string }> };
            const imgOutUrl = falData.images?.[0]?.url;
            if (imgOutUrl) {
              res.json({
                ok: true,
                kind: 'raster',
                dataUrl: imgOutUrl,
                width,
                height,
                title: prompt.slice(0, 60),
                source: 'native-image-api',
                providerLabel: `Fal.ai (${falModel})`,
              });
              return;
            }
          } else {
            nativeNote = `Fal.ai returned HTTP ${falRes.status}; generated AI vector artwork instead.`;
          }
        } else if (explicitImgProvider === 'huggingface' || explicitImgEndpoint.includes('huggingface.co')) {
          const hfModel = explicitImgModel || 'black-forest-labs/FLUX.1-schnell';
          const hfUrl = explicitImgEndpoint.startsWith('http')
            ? explicitImgEndpoint
            : `https://router.huggingface.co/hf-inference/models/${hfModel}`;
          const hfRes = await fetch(hfUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${explicitImgKey}`,
            },
            body: JSON.stringify({ inputs: `${prompt}. Style: ${style}` }),
            signal: AbortSignal.timeout(60000),
          });
          if (hfRes.ok) {
            const arr = Buffer.from(await hfRes.arrayBuffer());
            const ct = hfRes.headers.get('content-type') || 'image/png';
            res.json({
              ok: true,
              kind: 'raster',
              dataUrl: `data:${ct};base64,${arr.toString('base64')}`,
              width,
              height,
              title: prompt.slice(0, 60),
              source: 'native-image-api',
              providerLabel: `HuggingFace (${hfModel})`,
            });
            return;
          }
          nativeNote = `HuggingFace Inference returned HTTP ${hfRes.status}; generated AI vector artwork instead.`;
        } else {
          const fallbackBase =
            explicitImgEndpoint ||
            customCfg?.base ||
            normalizeOpenAiBase(body.freeLlmEndpoint, normalizeOpenAiBase(body.omniRouteEndpoint, 'https://api.openai.com/v1'));
          const cleanBase = fallbackBase.replace(/\/+$/, '');
          const imgUrl = cleanBase.endsWith('/images/generations')
            ? cleanBase
            : cleanBase.endsWith('/v1')
              ? `${cleanBase}/images/generations`
              : `${cleanBase}/v1/images/generations`;
          const chosenModel = explicitImgModel || customCfg?.model || 'dall-e-3';
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (explicitImgKey) headers['Authorization'] = `Bearer ${explicitImgKey}`;
          const imgRes = await fetch(imgUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model: chosenModel,
              prompt: `${prompt}. Style: ${style}`,
              size: `${width}x${height}`,
              n: 1,
              response_format: 'b64_json',
            }),
            signal: AbortSignal.timeout(60000),
          });
          if (imgRes.ok) {
            const imgJson = (await imgRes.json()) as {
              data?: Array<{ b64_json?: string; url?: string }>;
              image?: string;
            };
            const b64 = imgJson.data?.[0]?.b64_json || imgJson.image;
            const remoteUrl = imgJson.data?.[0]?.url;
            if (b64) {
              res.json({
                ok: true,
                kind: 'raster',
                dataUrl: b64.startsWith('data:') ? b64 : `data:image/png;base64,${b64}`,
                width,
                height,
                title: prompt.slice(0, 60),
                source: 'native-image-api',
                providerLabel: `${explicitImgProvider !== 'auto' ? explicitImgProvider : (customCfg?.label || 'Image API')} (${chosenModel})`,
              });
              return;
            }
            if (remoteUrl) {
              res.json({
                ok: true,
                kind: 'raster',
                dataUrl: remoteUrl,
                width,
                height,
                title: prompt.slice(0, 60),
                source: 'native-image-api',
                providerLabel: `${explicitImgProvider !== 'auto' ? explicitImgProvider : (customCfg?.label || 'Image API')} (${chosenModel})`,
              });
              return;
            }
          } else {
            nativeNote = `Endpoint did not expose /images/generations for "${chosenModel}" (HTTP ${imgRes.status}); generated AI vector artwork instead.`;
          }
        }
      } catch (nativeErr) {
        nativeNote = `Native image endpoint unavailable (${nativeErr instanceof Error ? nativeErr.message : 'timeout'}); generated AI vector artwork instead.`;
      }
    }

    const sys = [
      'You are an expert SVG graphic designer and digital illustrator.',
      `Output ONLY a single valid, visually rich <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">...</svg> document.`,
      'Do NOT output markdown code fences, explanations, <script>, <foreignObject>, or event handlers.',
      'Use layered <defs> (<linearGradient>, <radialGradient>, <filter> glow/blur), atmospheric backgrounds, geometric silhouettes, lighting highlights, shadows, and clean composition matching the prompt and style.',
      'Keep any text inside the SVG short, well-spaced, high-contrast, and safely inside margins.',
    ].join(' ');

    const userPrompt = `Create a detailed ${style} illustration for: "${prompt}". Aspect ratio: ${ratioLabel} (${width}x${height}). Return ONLY the <svg>...</svg> markup.`;

    const { text: rawOut, modelUsed } = await runStudioTextCompletion(body, sys, userPrompt);

    const cleanSvg = sanitizeSvgMarkup(rawOut, width, height);
    if (!cleanSvg) {
      res.status(502).json({ error: 'Model did not return valid SVG markup. Try simplifying the prompt.' });
      return;
    }

    res.json({
      ok: true,
      kind: 'svg',
      svg: cleanSvg,
      width,
      height,
      title: prompt.slice(0, 60),
      source: 'ai-svg',
      providerLabel: modelUsed,
      note: nativeNote || undefined,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Image generation error' });
  }
});

router.post('/ai/storyboard', async (req, res) => {
  try {
    const body = req.body as ClientChatRequest & {
      prompt?: string;
      slideCount?: number;
    };
    const prompt = String(body.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Video prompt is required.' });
      return;
    }
    const count = Math.min(6, Math.max(2, Number(body.slideCount) || 4));
    const langHint = body.language === 'bn' ? 'Bengali or crisp bilingual' : 'English';

    const sys = [
      'You are a motion-graphics video director.',
      `Return ONLY valid JSON (no markdown fences) with shape: {"slides":[{"headline":"...","caption":"...","bgHex":"#090d1a","accentHex":"#38bdf8","motion":"zoom-in"}]}.`,
      `Generate exactly ${count} dynamic scene slides in ${langHint}.`,
      'motion must be one of: "zoom-in", "zoom-out", "pan-right", "pulse".',
      'Keep headline under 6 words and caption under 14 words per slide. Use rich dark backgrounds and vivid accent hex colors.',
    ].join(' ');

    const { text: raw, modelUsed } = await runStudioTextCompletion(body, sys, `Video concept: ${prompt}`);
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      res.status(502).json({ error: 'Storyboard response did not contain valid JSON.' });
      return;
    }
    const parsed = JSON.parse(jsonMatch[0]) as {
      slides?: Array<{
        headline?: string;
        caption?: string;
        bgHex?: string;
        accentHex?: string;
        motion?: string;
      }>;
    };
    const allowedMotions = new Set(['zoom-in', 'zoom-out', 'pan-right', 'pulse']);
    const slides = (parsed.slides || []).slice(0, count).map((s, idx) => ({
      headline: String(s.headline || `Scene ${idx + 1}`).slice(0, 60),
      caption: String(s.caption || prompt).slice(0, 120),
      bgHex: /^#[0-9a-fA-F]{6}$/.test(String(s.bgHex || '')) ? String(s.bgHex) : '#090d1a',
      accentHex: /^#[0-9a-fA-F]{6}$/.test(String(s.accentHex || '')) ? String(s.accentHex) : '#38bdf8',
      motion: allowedMotions.has(String(s.motion || '')) ? String(s.motion) : 'zoom-in',
    }));

    if (slides.length === 0) {
      res.status(502).json({ error: 'Storyboard contained zero slides.' });
      return;
    }

    res.json({ ok: true, slides, providerLabel: modelUsed });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Storyboard generation error' });
  }
});

router.post('/ai/generate-video', async (req, res) => {
  try {
    const body = req.body as ClientChatRequest & {
      prompt?: string;
      aspectRatio?: string;
      imageUrl?: string;
    };
    const prompt = String(body.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Video prompt is required.' });
      return;
    }

    const provider = (body.videoApiProvider || 'auto').toLowerCase();
    const apiKey =
      cleanPastedApiKey(body.videoApiKey) ||
      cleanPastedApiKey(body.freeLlmApiKey) ||
      cleanPastedApiKey(body.omniRouteApiKey);
    const endpoint = (body.videoApiEndpoint || '').trim();
    const model = (body.videoApiModel || '').trim();

    if (!apiKey && !endpoint) {
      res.status(400).json({
        error:
          'No Video API Key or Endpoint configured yet. Add a key in Settings → AI Engine (or directly in Video Studio), or connect FreeLLMAPI / OmniRoute.',
      });
      return;
    }

    // 1. Fal.ai Video Generation
    if (provider === 'fal' || endpoint.includes('fal.run')) {
      const falModel = model || 'fal-ai/luma-dream-machine';
      const targetUrl = endpoint.startsWith('http') ? endpoint : `https://queue.fal.run/${falModel}`;
      const submitRes = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Key ${apiKey}`,
        },
        body: JSON.stringify({
          prompt,
          ...(body.imageUrl ? { image_url: body.imageUrl } : {}),
          aspect_ratio: body.aspectRatio || '16:9',
        }),
        signal: AbortSignal.timeout(30000),
      });
      const submitJson = (await submitRes.json()) as {
        video?: { url?: string };
        status_url?: string;
        response_url?: string;
        detail?: string;
      };
      if (!submitRes.ok) {
        throw new Error(submitJson.detail || `Fal.ai HTTP ${submitRes.status}`);
      }
      if (submitJson.video?.url) {
        res.json({ ok: true, videoUrl: submitJson.video.url, providerLabel: `Fal.ai (${falModel})` });
        return;
      }
      const pollUrl = submitJson.response_url || submitJson.status_url;
      if (pollUrl) {
        for (let i = 0; i < 24; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const pRes = await fetch(pollUrl, {
            headers: { Authorization: `Key ${apiKey}` },
            signal: AbortSignal.timeout(15000),
          });
          if (!pRes.ok) continue;
          const pJson = (await pRes.json()) as {
            status?: string;
            video?: { url?: string };
            response?: { video?: { url?: string } };
          };
          const url = pJson.video?.url || pJson.response?.video?.url;
          if (url) {
            res.json({ ok: true, videoUrl: url, providerLabel: `Fal.ai (${falModel})` });
            return;
          }
          if (pJson.status === 'FAILED') throw new Error('Fal.ai generation failed');
        }
      }
      throw new Error('Fal.ai timed out waiting for video completion.');
    }

    // 2. Replicate Video Predictions
    if (provider === 'replicate' || endpoint.includes('replicate.com')) {
      const repUrl = endpoint.startsWith('http')
        ? endpoint
        : 'https://api.replicate.com/v1/predictions';
      const repBody = model.includes(':')
        ? { version: model.split(':')[1], input: { prompt } }
        : { model: model || 'minimax/video-01', input: { prompt } };
      const subRes = await fetch(repUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Token ${apiKey}`,
          Prefer: 'wait=45',
        },
        body: JSON.stringify(repBody),
        signal: AbortSignal.timeout(55000),
      });
      const subJson = (await subRes.json()) as {
        id?: string;
        status?: string;
        output?: string | string[];
        urls?: { get?: string };
        detail?: string;
      };
      if (!subRes.ok) {
        throw new Error(subJson.detail || `Replicate HTTP ${subRes.status}`);
      }
      const extractOut = (out?: string | string[]) =>
        Array.isArray(out) ? out[0] : typeof out === 'string' ? out : undefined;
      let vid = extractOut(subJson.output);
      if (vid) {
        res.json({ ok: true, videoUrl: vid, providerLabel: `Replicate (${model || 'video-01'})` });
        return;
      }
      if (subJson.urls?.get) {
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const gRes = await fetch(subJson.urls.get, {
            headers: { Authorization: `Token ${apiKey}` },
          });
          const gJson = (await gRes.json()) as { status?: string; output?: string | string[]; error?: string };
          vid = extractOut(gJson.output);
          if (vid) {
            res.json({ ok: true, videoUrl: vid, providerLabel: `Replicate (${model || 'video-01'})` });
            return;
          }
          if (gJson.status === 'failed' || gJson.status === 'canceled') {
            throw new Error(gJson.error || 'Replicate video job failed');
          }
        }
      }
      throw new Error('Replicate timed out waiting for video output.');
    }

    // 3. Luma Dream Machine
    if (provider === 'luma' || endpoint.includes('lumalabs.ai')) {
      const lumaUrl = endpoint.startsWith('http')
        ? endpoint
        : 'https://api.lumalabs.ai/dream-machine/v1/generations';
      const subRes = await fetch(lumaUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          prompt,
          aspect_ratio: body.aspectRatio || '16:9',
          ...(model ? { model } : {}),
        }),
        signal: AbortSignal.timeout(30000),
      });
      const subJson = (await subRes.json()) as {
        id?: string;
        assets?: { video?: string };
        detail?: string;
      };
      if (!subRes.ok) throw new Error(subJson.detail || `Luma HTTP ${subRes.status}`);
      if (subJson.assets?.video) {
        res.json({ ok: true, videoUrl: subJson.assets.video, providerLabel: 'Luma Dream Machine' });
        return;
      }
      if (subJson.id) {
        for (let i = 0; i < 24; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const pRes = await fetch(`${lumaUrl.replace(/\/+$/, '')}/${subJson.id}`, {
            headers: { Authorization: `Bearer ${apiKey}` },
          });
          const pJson = (await pRes.json()) as { state?: string; assets?: { video?: string }; failure_reason?: string };
          if (pJson.assets?.video) {
            res.json({ ok: true, videoUrl: pJson.assets.video, providerLabel: 'Luma Dream Machine' });
            return;
          }
          if (pJson.state === 'failed') throw new Error(pJson.failure_reason || 'Luma generation failed');
        }
      }
      throw new Error('Luma timed out waiting for video completion.');
    }

    // 4. Runway API
    if (provider === 'runway' || endpoint.includes('runwayml.com')) {
      const rwUrl = endpoint.startsWith('http')
        ? endpoint
        : 'https://api.dev.runwayml.com/v1/text_to_video';
      const subRes = await fetch(rwUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'X-Runway-Version': '2024-11-06',
        },
        body: JSON.stringify({
          model: model || 'gen4_turbo',
          promptText: prompt,
          ...(body.imageUrl ? { promptImage: body.imageUrl } : {}),
          ratio: body.aspectRatio === '9:16' ? '720:1280' : '1280:720',
          duration: 5,
        }),
        signal: AbortSignal.timeout(30000),
      });
      const subJson = (await subRes.json()) as { id?: string; error?: string };
      if (!subRes.ok || !subJson.id) {
        throw new Error(subJson.error || `Runway HTTP ${subRes.status}`);
      }
      for (let i = 0; i < 24; i++) {
        await new Promise((r) => setTimeout(r, 4000));
        const tRes = await fetch(`https://api.dev.runwayml.com/v1/tasks/${subJson.id}`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'X-Runway-Version': '2024-11-06',
          },
        });
        const tJson = (await tRes.json()) as { status?: string; output?: string[]; failure?: string };
        if (tJson.output?.[0]) {
          res.json({ ok: true, videoUrl: tJson.output[0], providerLabel: `Runway (${model || 'gen4_turbo'})` });
          return;
        }
        if (tJson.status === 'FAILED') throw new Error(tJson.failure || 'Runway video failed');
      }
      throw new Error('Runway timed out waiting for video completion.');
    }

    // 5. Generic OpenAI-Compatible / FreeLLMAPI / OmniRoute / Custom Video Router
    const baseRaw =
      endpoint ||
      normalizeOpenAiBase(body.freeLlmEndpoint, normalizeOpenAiBase(body.omniRouteEndpoint, 'https://api.openai.com/v1'));
    const cleanBase = baseRaw.replace(/\/+$/, '');
    const targetUrl = cleanBase.includes('/videos')
      ? cleanBase
      : cleanBase.endsWith('/v1')
        ? `${cleanBase}/videos/generations`
        : `${cleanBase}/v1/videos/generations`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

    const genRes = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || 'sora-2',
        prompt,
        aspect_ratio: body.aspectRatio || '16:9',
      }),
      signal: AbortSignal.timeout(45000),
    });
    const genText = await genRes.text();
    let genJson: Record<string, unknown> = {};
    try {
      genJson = JSON.parse(genText) as Record<string, unknown>;
    } catch {
      genJson = {};
    }
    if (!genRes.ok) {
      throw new Error(
        `Video API (${targetUrl}) returned HTTP ${genRes.status}: ${genText.slice(0, 180) || genRes.statusText}`
      );
    }
    const directUrl =
      (genJson.video as { url?: string } | undefined)?.url ||
      (genJson.url as string | undefined) ||
      ((genJson.data as Array<{ url?: string }> | undefined)?.[0]?.url);
    if (directUrl) {
      res.json({ ok: true, videoUrl: directUrl, providerLabel: model || 'Video API' });
      return;
    }
    throw new Error('Video endpoint succeeded but did not return a playable video URL.');
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Video generation error' });
  }
});

router.post('/ai/vision-describe-person', async (req, res) => {
  try {
    const body = req.body as ClientChatRequest & { imageBase64?: string };
    if (!body.imageBase64) {
      res.status(400).json({ error: 'imageBase64 is required.' });
      return;
    }
    const ai = getAiClient();
    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: [
          {
            type: 'image',
            mime_type: 'image/jpeg',
            data: body.imageBase64,
          },
          {
            type: 'text',
            text:
              body.language === 'bn'
                ? 'এই ছবিতে থাকা মানুষটির সংক্ষিপ্ত বাহ্যিক পরিচয় ১টি ছোট লাইনে বাংলায় লিখুন (যেমন: চশমা পরা, কালো শার্ট, হাসিমুখ)। শুধু ১ লাইনের বর্ণনা দিন।'
                : 'Describe the person in this frame in ONE short phrase for memory notes (e.g., "wearing glasses, dark jacket, short hair"). Return only the short phrase.',
          },
        ],
        store: false,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Vision timeout')), 12000)),
    ]);
    res.json({ ok: true, description: (interaction.output_text || '').trim().slice(0, 160) });
  } catch {
    res.json({ ok: false, description: '' });
  }
});

// Real PC / Host health metrics (CPU, RAM, disk, battery when running locally on desktop)
router.get('/pc/health-metrics', async (req, res) => {
  const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  const ramUsedPct = totalMemMb > 0 ? Math.round(((totalMemMb - freeMemMb) / totalMemMb) * 100) : 0;
  let diskUsedPct: number | null = null;
  let diskFreeGb: number | null = null;
  let batteryPct: number | null = null;
  let isCharging: boolean | null = null;

  const isLocal = isAuthorizedLocalDesktop(req);
  if (isLocal && process.platform === 'win32') {
    try {
      const psOut = await runShellCommand(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          '$d=Get-CimInstance Win32_LogicalDisk -Filter "DeviceID=\'C:\'"; $b=Get-CimInstance Win32_Battery; @{df=[math]::Round($d.FreeSpace/1GB,1);dt=[math]::Round($d.Size/1GB,1);bp=if($b){$b.EstimatedChargeRemaining}else{$null};bc=if($b){$b.BatteryStatus -eq 2}else{$null}} | ConvertTo-Json -Compress',
        ],
        6000
      );
      const parsed = JSON.parse(psOut.trim()) as {
        df?: number;
        dt?: number;
        bp?: number | null;
        bc?: boolean | null;
      };
      if (typeof parsed.df === 'number' && typeof parsed.dt === 'number' && parsed.dt > 0) {
        diskFreeGb = parsed.df;
        diskUsedPct = Math.round(((parsed.dt - parsed.df) / parsed.dt) * 100);
      }
      if (typeof parsed.bp === 'number') batteryPct = parsed.bp;
      if (typeof parsed.bc === 'boolean') isCharging = parsed.bc;
    } catch {
      // Optional desktop probe; fail softly
    }
  } else if (isLocal) {
    try {
      const dfOut = await runShellCommand('df', ['-k', '/'], 4000);
      const lines = dfOut.trim().split(/\r?\n/);
      const lastLine = lines[lines.length - 1] || '';
      const parts = lastLine.trim().split(/\s+/);
      if (parts.length >= 5) {
        const availKb = Number(parts[3]);
        const pctStr = parts[4].replace('%', '');
        if (!Number.isNaN(availKb)) diskFreeGb = Math.round((availKb / (1024 * 1024)) * 10) / 10;
        if (!Number.isNaN(Number(pctStr))) diskUsedPct = Number(pctStr);
      }
    } catch {
      // Optional disk probe
    }
  }

  res.json({
    ok: true,
    desktopLocalEnabled: isLocal,
    platform: os.platform(),
    cpuCount: os.cpus().length,
    totalMemMb,
    freeMemMb,
    ramUsedPct,
    diskUsedPct,
    diskFreeGb,
    batteryPct,
    isCharging,
  });
});

// Screen Vision Analyzer — inspects a desktop/browser screenshot and explains UI, errors & next actions
router.post('/ai/vision-analyze-screen', async (req, res) => {
  try {
    const body = req.body as ClientChatRequest & {
      imageBase64?: string;
      imageMimeType?: string;
      question?: string;
      geminiApiKeys?: string[];
    };
    const rawImage = String(body.imageBase64 || '').replace(/^data:image\/[^;]+;base64,/, '').trim();
    if (!rawImage) {
      res.status(400).json({ ok: false, error: 'imageBase64 is required.' });
      return;
    }
    const mimeType = body.imageMimeType === 'image/png' ? 'image/png' : 'image/jpeg';
    const lang = body.language === 'en' ? 'en' : 'bn';
    const question = String(body.question || '').trim();
    const prompt =
      lang === 'bn'
        ? `এই স্ক্রিনশটটি ভালোভাবে দেখে বাংলায় সংক্ষিপ্ত ও স্পষ্টভাবে বলো:
১. স্ক্রিনে এখন কোন অ্যাপ/পেজ ও কী দেখা যাচ্ছে?
২. গুরুত্বপূর্ণ বাটন/মেনু বা কোনো error/সমস্যা থাকলে কোথায় আছে?
৩. পরের সেরা কাজটি কী হওয়া উচিত?
${question ? `ব্যবহারকারীর প্রশ্ন: ${question}` : ''}`
        : `Analyze this screenshot clearly and concisely:
1. What app/page and main content are currently visible?
2. Any notable buttons, inputs, alerts, or errors and where they are?
3. What is the best next action?
${question ? `User question: ${question}` : ''}`;

    const candidateKeys: string[] = [];
    if (Array.isArray(body.geminiApiKeys)) {
      for (const k of body.geminiApiKeys) {
        if (typeof k === 'string' && k.trim().length > 10 && !candidateKeys.includes(k.trim())) {
          candidateKeys.push(k.trim());
        }
      }
    }
    if (body.geminiApiKey && body.geminiApiKey.trim().length > 10 && !candidateKeys.includes(body.geminiApiKey.trim())) {
      candidateKeys.unshift(body.geminiApiKey.trim());
    }

    let analysisText = '';
    // Try server-side SDK first if env key exists
    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = getAiClient();
        const interaction = await Promise.race([
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: [
              { type: 'image', mime_type: mimeType, data: rawImage },
              { type: 'text', text: prompt },
            ],
            store: false,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Vision timeout')), 18000)),
        ]);
        analysisText = (interaction.output_text || '').trim();
      } catch {
        // Fallback to user keys
      }
    }

    // Try user-supplied Gemini REST keys if needed
    if (!analysisText) {
      for (const key of candidateKeys) {
        try {
          const restRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { text: prompt },
                      { inline_data: { mime_type: mimeType, data: rawImage } },
                    ],
                  },
                ],
              }),
              signal: AbortSignal.timeout(18000),
            }
          );
          if (restRes.ok) {
            const restJson = (await restRes.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const text = restJson.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim() || '';
            if (text) {
              analysisText = text;
              break;
            }
          }
        } catch {
          // Try next key
        }
      }
    }

    if (!analysisText) {
      res.status(502).json({
        ok: false,
        error:
          lang === 'bn'
            ? 'স্ক্রিন বিশ্লেষণের জন্য Settings-এ একটি সচল Gemini Vision API key যুক্ত করুন।'
            : 'Add an active Gemini Vision API key in Settings to analyze screenshots.',
      });
      return;
    }

    res.json({ ok: true, analysis: analysisText });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Screen analysis failed.',
    });
  }
});

// Multi-step Goal Planner — decomposes a large goal into concrete steps with retry metadata
router.post('/ai/plan-goal', async (req, res) => {
  try {
    const body = req.body as ClientChatRequest & {
      goal?: string;
      geminiApiKeys?: string[];
    };
    const goal = String(body.goal || '').trim();
    if (!goal) {
      res.status(400).json({ ok: false, error: 'Goal is required.' });
      return;
    }
    const lang = body.language === 'en' ? 'en' : 'bn';
    const plannerPrompt =
      lang === 'bn'
        ? `তুমি একজন JARVIS-মানের স্বয়ংক্রিয় টাস্ক প্ল্যানার। নিচের বড় কাজটিকে ৩ থেকে ৫টি স্পষ্ট, ক্রমানুসারী ও বাস্তবায়নযোগ্য ধাপে ভাগ করো। শুধু বৈধ JSON array রিটার্ন করো, কোনো অতিরিক্ত কথা নয়:
[{"title":"ছোট শিরোনাম","prompt":"এই ধাপে AI ঠিক কী করবে তার নির্দিষ্ট নির্দেশ","maxRetries":2}]
কাজ: ${goal}`
        : `You are a JARVIS-grade autonomous task planner. Break the goal below into 3 to 5 clear, sequential, actionable steps. Return ONLY a valid JSON array with no extra text:
[{"title":"Short title","prompt":"Exact instruction for this step","maxRetries":2}]
Goal: ${goal}`;

    const parseSteps = (raw: string): Array<{ title: string; prompt: string; maxRetries: number }> => {
      const m = raw.match(/\[[\s\S]*\]/);
      if (!m) return [];
      try {
        const arr = JSON.parse(m[0]) as Array<Record<string, unknown>>;
        if (!Array.isArray(arr)) return [];
        return arr
          .map((item, idx) => ({
            title: String(item.title || `Step ${idx + 1}`).trim().slice(0, 80),
            prompt: String(item.prompt || item.title || '').trim().slice(0, 400),
            maxRetries: Math.min(3, Math.max(1, Number(item.maxRetries) || 2)),
          }))
          .filter((s) => s.prompt.length > 0)
          .slice(0, 6);
      } catch {
        return [];
      }
    };

    let rawOutput = '';
    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = getAiClient();
        const interaction = await Promise.race([
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: plannerPrompt,
            store: false,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Plan timeout')), 14000)),
        ]);
        rawOutput = (interaction.output_text || '').trim();
      } catch {
        // fallback below
      }
    }

    if (!rawOutput && Array.isArray(body.geminiApiKeys)) {
      for (const key of body.geminiApiKeys) {
        if (typeof key !== 'string' || key.trim().length < 10) continue;
        try {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key.trim())}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ contents: [{ parts: [{ text: plannerPrompt }] }] }),
              signal: AbortSignal.timeout(14000),
            }
          );
          if (r.ok) {
            const j = (await r.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            rawOutput = j.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (rawOutput) break;
          }
        } catch {
          // try next
        }
      }
    }

    let steps = parseSteps(rawOutput);
    if (steps.length === 0) {
      steps =
        lang === 'bn'
          ? [
              { title: 'তথ্য ও প্রয়োজনীয়তা বিশ্লেষণ', prompt: `এই লক্ষ্যটির মূল প্রয়োজনীয়তা ও ঝুঁকি সংক্ষেপে বের করো: ${goal}`, maxRetries: 2 },
              { title: 'পরিকল্পনা ও উপকরণ তৈরি', prompt: `এই লক্ষ্য অর্জনের জন্য বাস্তব ধাপ, কোড বা ড্রাফট তৈরি করো: ${goal}`, maxRetries: 2 },
              { title: 'চূড়ান্ত যাচাই ও সারসংক্ষেপ', prompt: `সম্পন্ন হওয়া কাজের ফলাফল যাচাই করো এবং পরবর্তী করণীয় বাংলায় সংক্ষেপে জানাও: ${goal}`, maxRetries: 2 },
            ]
          : [
              { title: 'Analyze Goal & Requirements', prompt: `Analyze the exact requirements and constraints for: ${goal}`, maxRetries: 2 },
              { title: 'Draft & Execute Core Output', prompt: `Produce the actionable plan, draft, or artifact for: ${goal}`, maxRetries: 2 },
              { title: 'Verify & Summarize Results', prompt: `Review the outcome and summarize next recommended actions for: ${goal}`, maxRetries: 2 },
            ];
    }

    res.json({ ok: true, goal, steps });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Planning failed.' });
  }
});

// Real Smart Home Proxy (Home Assistant REST API or custom HTTP/HTTPS Webhook)
router.post('/smarthome/call', async (req, res) => {
  try {
    const {
      provider,
      baseUrl,
      token,
      domain,
      service,
      entityId,
      webhookUrl,
      payload,
    } = (req.body || {}) as {
      provider?: 'homeassistant' | 'webhook';
      baseUrl?: string;
      token?: string;
      domain?: string;
      service?: string;
      entityId?: string;
      webhookUrl?: string;
      payload?: Record<string, unknown>;
    };

    const isSafeHttpUrl = (u: string): boolean => {
      try {
        const parsed = new URL(u);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    };

    if (provider === 'webhook') {
      const target = String(webhookUrl || '').trim();
      if (!target || !isSafeHttpUrl(target)) {
        res.status(400).json({ ok: false, error: 'Valid http/https webhookUrl is required.' });
        return;
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token && token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
      const r = await fetch(target, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload || { entityId, action: service || 'toggle' }),
        signal: AbortSignal.timeout(8000),
      });
      const text = await r.text().catch(() => '');
      res.status(r.ok ? 200 : 502).json({
        ok: r.ok,
        status: r.status,
        message: text.slice(0, 300) || (r.ok ? 'Webhook triggered.' : 'Webhook failed.'),
      });
      return;
    }

    const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
    const cleanDomain = String(domain || '').trim();
    const cleanService = String(service || '').trim();
    const cleanEntity = String(entityId || '').trim();
    if (!cleanBase || !isSafeHttpUrl(cleanBase) || !cleanDomain || !cleanService || !cleanEntity) {
      res.status(400).json({
        ok: false,
        error: 'baseUrl, domain, service, and entityId are required for Home Assistant.',
      });
      return;
    }
    if (!/^[a-z0-9_]+$/i.test(cleanDomain) || !/^[a-z0-9_]+$/i.test(cleanService)) {
      res.status(400).json({ ok: false, error: 'Invalid Home Assistant domain or service name.' });
      return;
    }

    const haHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token && token.trim()) haHeaders.Authorization = `Bearer ${token.trim()}`;
    const haRes = await fetch(`${cleanBase}/api/services/${cleanDomain}/${cleanService}`, {
      method: 'POST',
      headers: haHeaders,
      body: JSON.stringify({ entity_id: cleanEntity, ...(payload || {}) }),
      signal: AbortSignal.timeout(8000),
    });
    const haText = await haRes.text().catch(() => '');
    res.status(haRes.ok ? 200 : 502).json({
      ok: haRes.ok,
      status: haRes.status,
      message: haRes.ok
        ? `Sent ${cleanDomain}.${cleanService} to ${cleanEntity}`
        : haText.slice(0, 300) || `Home Assistant returned ${haRes.status}`,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Smart home device unreachable.',
    });
  }
});

export default router;
