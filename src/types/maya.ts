export type LanguageCode = 'bn' | 'en';

export type PersonaId = 'maya' | 'friday' | 'venom' | 'jarvis' | 'ultron' | 'custom';

export type VoiceMood = 'assistant' | 'girlfriend' | 'friend';

export type GraphicsTier = 'low' | 'medium' | 'high' | 'ultra';

export type MemoryCategory =
  | 'identity'
  | 'relationship'
  | 'preference'
  | 'schedule'
  | 'project'
  | 'device'
  | 'other';

export type AgentSpecialty =
  | 'maya'
  | 'research'
  | 'coder'
  | 'browser'
  | 'market'
  | 'memory'
  | 'business'
  | 'communication';

export type TaskStatus =
  | 'queued'
  | 'in_progress'
  | 'paused'
  | 'waiting_user'
  | 'awaiting_confirmation'
  | 'completed'
  | 'failed';

export type WorkspaceSection =
  | 'dashboard'
  | 'office'
  | 'agents'
  | 'tasks'
  | 'files'
  | 'sites'
  | 'image_studio'
  | 'video_studio'
  | 'studio'
  | 'communication'
  | 'connectivity'
  | 'business'
  | 'plugins'
  | 'memory'
  | 'automation'
  | 'settings';

export type DashboardSubView = 'office' | 'hud' | 'list' | 'memory3d';

export interface UserSettings {
  graphicsTier: GraphicsTier;
  echoGuard: boolean;
  wakeWord: string;
  voiceName: string;
  voiceMood?: VoiceMood;
  teamMode: boolean;
  incognitoMode: boolean;
  autoSaveMemory: boolean;
  performanceMode: 'full' | 'lite';
  themeMode: 'dark' | 'light';
  customPersonaPrompt?: string;
  elevenLabsApiKey?: string;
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
  aiApiKeys?: SavedAiApiKey[];
  imageApiProvider?: string;
  imageApiEndpoint?: string;
  imageApiKey?: string;
  imageApiModel?: string;
  videoApiProvider?: string;
  videoApiEndpoint?: string;
  videoApiKey?: string;
  videoApiModel?: string;
  voiceApiKeys?: SavedVoiceApiKey[];
}

export type ApiKeySlot = 'gemini' | 'ollama' | 'omniroute' | 'freellm';

export interface SavedAiApiKey {
  id: string;
  label: string;
  providerId: string;
  slot: ApiKeySlot;
  apiKey: string;
  baseUrl: string;
  model: string;
  enabled: boolean;
  isLocal?: boolean;
  addedAtMs: number;
}

export interface SavedVoiceApiKey {
  id: string;
  label: string;
  apiKey: string;
  enabled: boolean;
  addedAtMs: number;
}

export type PersonRole = 'commander' | 'family' | 'friend' | 'colleague' | 'guest';

export interface RecognizedPerson {
  id: string;
  name: string;
  role: PersonRole;
  relationship?: string;
  notes: string;
  canCommand: boolean;
  faceDescriptor: number[];
  voiceSignature?: number[];
  thumbnailDataUrl?: string;
  lastSeenAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  language: LanguageCode;
  activePersona: PersonaId;
  onboardingComplete: boolean;
  settings: UserSettings;
}

export interface CitationSource {
  url: string;
  title?: string;
}

export interface AgentTraceStep {
  agent: AgentSpecialty;
  action: string;
  detail: string;
  timestamp: string;
}

export interface PendingConfirmation {
  id: string;
  toolName: string;
  title: string;
  description: string;
  args: Record<string, unknown>;
  callId: string;
  previousInteractionId?: string;
}

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant' | 'agent';
  agentName?: string;
  text: string;
  toolSummary?: string;
  citations?: CitationSource[];
  imagePreviewUrl?: string;
  createdAtMs: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  mode: 'solo' | 'team';
  language: LanguageCode;
  lastMessagePreview?: string;
  messageCount: number;
  updatedAtMs: number;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  topic: string;
  salience: number;
  sourceConversationId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AgentTaskItem {
  id: string;
  title: string;
  prompt: string;
  assignedAgent: AgentSpecialty;
  status: TaskStatus;
  resultSummary?: string;
  progressPct?: number;
  currentStep?: string;
  questionForUser?: string;
  userAnswer?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GeneratedFileItem {
  id: string;
  name: string;
  fileType: 'xlsx' | 'csv' | 'md' | 'html' | 'json';
  contentText: string;
  sizeBytes: number;
  createdAtMs: number;
}

export interface GeneratedSiteItem {
  id: string;
  title: string;
  prompt: string;
  htmlCode: string;
  language: LanguageCode;
  createdAtMs: number;
  updatedAtMs: number;
}

export type BusinessRecordType = 'lead' | 'order' | 'due' | 'catalog' | 'campaign' | 'call_log';

export interface BusinessRecordItem {
  id: string;
  recordType: BusinessRecordType;
  name: string;
  phone?: string;
  status: string;
  amountTotal: number;
  amountPaid: number;
  notes?: string;
  category?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PluginSkillItem {
  id: string;
  name: string;
  description: string;
  triggerPrompt?: string;
  code?: string;
  codeLang?: 'javascript' | 'python';
  testStatus?: 'untested' | 'passed' | 'failed';
  lastOutput?: string;
  category: 'system' | 'custom' | 'integration';
  enabled: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MacroStep {
  kind: 'navigate' | 'click' | 'chat' | 'setting' | 'pc';
  label: string;
  payload: Record<string, unknown>;
}

export interface MacroItem {
  id: string;
  name: string;
  steps: MacroStep[];
  runCount: number;
  createdAtMs: number;
  lastRunAtMs?: number;
}

export interface ExpenseItem {
  id: string;
  merchant: string;
  category: string;
  amount: number;
  currency: string;
  date: string;
  notes?: string;
  createdAtMs: number;
}
