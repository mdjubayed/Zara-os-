import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Bot,
  Box,
  Briefcase,
  Clapperboard,
  Cpu,
  Eye,
  FileSpreadsheet,
  Film,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  Loader2,
  LogIn,
  Maximize2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  Moon,
  Network,
  OctagonX,
  PenTool,
  PhoneOff,
  PictureInPicture2,
  Plug,
  Plus,
  Power,
  Radio,
  ScanFace,
  ScrollText,
  Settings,
  ShieldCheck,
  Sun,
  Terminal,
  Upload,
  Volume2,
  Waves,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { PERSONAS, SPECIALIST_AGENTS } from './config/personas';
import { TOOL_CATEGORIES_25 } from './config/toolCatalog';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  appendChatMessage,
  clearConversationMessages,
  createBusinessRecord,
  createFileRecord,
  createKnownPersonRecord,
  createMemory,
  createNewConversation,
  createPlugin,
  createTask,
  DEFAULT_USER_SETTINGS,
  deleteConversationWithMessages,
  ensureDefaultConversation,
  fetchBusinessRecords,
  fetchConversationMessages,
  fetchConversations,
  fetchFiles,
  fetchKnownPeople,
  fetchMemories,
  fetchPlugins,
  fetchSites,
  fetchTasks,
  loadOrCreateUserProfile,
  removeBusinessRecord,
  removeFileRecord,
  removeKnownPersonRecord,
  removeMemory,
  removePlugin,
  removeSiteRecord,
  removeTask,
  saveSiteRecord,
  togglePluginEnabled,
  touchConversationSummary,
  updateBusinessRecord,
  updateKnownPersonRecord,
  updateTaskStatus,
  updateUserProfile,
} from './lib/firestoreStore';
import {
  getEnabledGeminiApiKeys,
  hydratePoolWithLegacySettings,
  loadActiveApiKeyId,
  loadApiKeyPool,
  loadElevenLabsApiKey,
  loadVoiceApiKeyPool,
} from './lib/apiKeyPool';
import { t } from './lib/i18n';
import {
  speakMultiVoiceSequence,
  speakWithPersonaVoice,
  stopAllPersonaVoice,
  unlockAudioPlayback,
} from './lib/voiceEngine';
import {
  createAuditEntry,
  loadAuditLog,
  saveAuditLog,
  type AuditCategory,
  type AuditLogEntry,
  type AuditStatus,
} from './lib/auditLog';
import {
  loadReminders,
  loadSmartHomeDevices,
  saveReminders,
  saveSmartHomeDevices,
  getTodayKey,
  getLastBriefingDate,
  markBriefingDoneToday,
  buildMorningBriefingText,
  type GoalPlanRun,
  type ScheduledReminder,
  type SmartHomeDevice,
} from './lib/commandData';
import { useProactiveAlerts } from './hooks/useProactiveAlerts';
import {
  CommandCenterDrawer,
  type CommandCenterTab,
} from './components/CommandCenterDrawer';
import type {
  AgentSpecialty,
  AgentTaskItem,
  AgentTraceStep,
  BusinessRecordItem,
  ChatTurnMessage,
  ConversationSummary,
  DashboardSubView,
  ExpenseItem,
  GeneratedFileItem,
  GeneratedSiteItem,
  LanguageCode,
  MacroItem,
  MacroStep,
  MemoryCategory,
  MemoryItem,
  PendingConfirmation,
  PersonaId,
  PersonRole,
  PluginSkillItem,
  RecognizedPerson,
  TaskStatus,
  UserProfile,
  UserSettings,
  VoiceMood,
  WorkspaceSection,
} from './types/maya';
import { AgentOfficeAndHud } from './components/AgentOfficeAndHud';
import { AssistantPanel } from './components/AssistantPanel';
import { FloatingOverDisplayOrb } from './components/FloatingOverDisplayOrb';
import {
  AutomationHub,
  DEFAULT_AUTOMATION_WORKFLOWS,
  type AutomationWorkflow,
} from './components/AutomationHub';
import { BusinessHub } from './components/BusinessHub';
import { ComputerControlModal } from './components/ComputerControlModal';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { ConnectivityAndCommsView, PluginsWorkspace } from './components/ConnectivityAndPlugins';
import { CreatorAndStudioHub, type StudioTab } from './components/CreatorAndStudioHub';
import { FaceVisionPanel, type FaceScanDraft } from './components/FaceVisionPanel';
import { MemoryGraph3D } from './components/MemoryGraph3D';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PersonaAvatar } from './components/PersonaAvatar';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SettingsWorkspace, type SettingsTabId } from './components/SettingsWorkspace';
import { SitesStudio } from './components/SitesStudio';
import { FilesManagerView, TasksManagerView } from './components/TasksAndFilesWorkspace';
import {
  buildFarewellMessage,
  type PowerState,
  ZaraBootOverlay,
  ZaraShutdownOverlay,
} from './components/SystemPowerTransition';
import {
  PersonaSwitchOverlay,
  SystemMonitorCard,
  TerminalModal,
  WhiteboardModal,
} from './components/WorkspaceModals';
import { detectAddressedPersona, detectGenericAssistantCycle } from './utils/personaRouter';

const GUEST_STORAGE_KEY = 'maya_os_guest_state_v1';

const DEFAULT_GUEST_PROFILE: UserProfile = {
  uid: 'guest',
  displayName: 'Commander',
  language: 'bn',
  activePersona: 'maya',
  onboardingComplete: false,
  settings: DEFAULT_USER_SETTINGS,
};

const NAV_ITEMS: Array<{ id: WorkspaceSection; icon: React.ReactNode }> = [
  { id: 'dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'office', icon: <Bot className="w-4 h-4" /> },
  { id: 'agents', icon: <Cpu className="w-4 h-4" /> },
  { id: 'tasks', icon: <ListChecks className="w-4 h-4" /> },
  { id: 'files', icon: <FileSpreadsheet className="w-4 h-4" /> },
  { id: 'sites', icon: <Globe className="w-4 h-4" /> },
  { id: 'image_studio', icon: <ImageIcon className="w-4 h-4 text-sky-400" /> },
  { id: 'video_studio', icon: <Film className="w-4 h-4 text-indigo-400" /> },
  { id: 'studio', icon: <Clapperboard className="w-4 h-4" /> },
  { id: 'communication', icon: <MessageSquare className="w-4 h-4" /> },
  { id: 'connectivity', icon: <Wifi className="w-4 h-4" /> },
  { id: 'business', icon: <Briefcase className="w-4 h-4" /> },
  { id: 'plugins', icon: <Plug className="w-4 h-4" /> },
  { id: 'memory', icon: <Network className="w-4 h-4" /> },
  { id: 'automation', icon: <Zap className="w-4 h-4" /> },
  { id: 'settings', icon: <Settings className="w-4 h-4" /> },
];

function pcmFloatToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(b64: string): Float32Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

const TopBarLiveClock: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-[#0A101F] border border-black/5 dark:border-white/10 leading-tight text-center">
      <div className="font-mono text-sm font-bold tabular-nums tracking-wider text-slate-900 dark:text-white">
        {now.toLocaleTimeString([], { hour12: false })}
      </div>
      <div className="text-[9px] font-mono text-slate-400">
        {now.toLocaleDateString([], { weekday: 'short', month: 'short', day: '2-digit' })}
      </div>
    </div>
  );
};

const TopBarCpuRamTelemetry: React.FC<{ isSending: boolean; activeTaskCount: number }> = ({
  isSending,
  activeTaskCount,
}) => {
  const busy = isSending || activeTaskCount > 0;
  const cpuPct = isSending ? 62 : activeTaskCount > 0 ? 38 : 14;
  const ramPct = Math.min(82, 44 + activeTaskCount * 3);
  return (
    <>
      <div className="hidden 2xl:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0A101F] border border-black/5 dark:border-white/10">
        <div className="leading-tight">
          <div className="text-[8px] font-mono text-slate-400">CPU</div>
          <div className="text-[11px] font-mono font-bold text-sky-400 tabular-nums">{cpuPct}%</div>
        </div>
        <svg viewBox="0 0 36 14" className="w-9 h-3.5" aria-hidden="true">
          <polyline
            fill="none"
            stroke="#38BDF8"
            strokeWidth="1.5"
            points={busy ? '0,11 7,6 14,9 21,3 28,7 36,5' : '0,11 7,10 14,10 21,9 28,10 36,10'}
          />
        </svg>
      </div>

      <div className="hidden 2xl:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0A101F] border border-black/5 dark:border-white/10">
        <div className="leading-tight">
          <div className="text-[8px] font-mono text-slate-400">RAM</div>
          <div className="text-[11px] font-mono font-bold text-indigo-400 tabular-nums">{ramPct}%</div>
        </div>
        <svg viewBox="0 0 36 14" className="w-9 h-3.5" aria-hidden="true">
          <polyline
            fill="none"
            stroke="#818CF8"
            strokeWidth="1.5"
            points="0,7 9,7 18,6 27,7 36,6"
          />
        </svg>
      </div>
    </>
  );
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_GUEST_PROFILE);

  // Core workspace collections
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string>('guest_default');
  const [guestThreads, setGuestThreads] = useState<Record<string, ChatTurnMessage[]>>({});
  const [messages, setMessages] = useState<ChatTurnMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [tasks, setTasks] = useState<AgentTaskItem[]>([]);
  const [files, setFiles] = useState<GeneratedFileItem[]>([]);
  const [sites, setSites] = useState<GeneratedSiteItem[]>([]);
  const [businessRecords, setBusinessRecords] = useState<BusinessRecordItem[]>([]);
  const [plugins, setPlugins] = useState<PluginSkillItem[]>([]);
  const [knownPeople, setKnownPeople] = useState<RecognizedPerson[]>(() => {
    try {
      const saved = localStorage.getItem('zara_known_people_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as RecognizedPerson[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [activeCameraPerson, setActiveCameraPerson] = useState<{
    person: RecognizedPerson;
    confidencePct: number;
  } | null>(null);
  const [faceVisionOpen, setFaceVisionOpen] = useState(false);
  const [faceScanDraft, setFaceScanDraft] = useState<FaceScanDraft | null>(null);
  const [agentTraces, setAgentTraces] = useState<AgentTraceStep[]>([]);

  // UI Navigation & Controls
  const [section, setSection] = useState<WorkspaceSection>('dashboard');
  const [dashboardView, setDashboardView] = useState<DashboardSubView>('office');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileAssistantOpen, setMobileAssistantOpen] = useState(false);
  const [allScreensOpen, setAllScreensOpen] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [pcControlOpen, setPcControlOpen] = useState(false);
  const [commandCenterOpen, setCommandCenterOpen] = useState(false);
  const [commandCenterTab, setCommandCenterTab] = useState<CommandCenterTab>('log');
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>(() => loadAuditLog());
  const [reminders, setReminders] = useState<ScheduledReminder[]>(() => loadReminders());
  const [smartDevices, setSmartDevices] = useState<SmartHomeDevice[]>(() => loadSmartHomeDevices());
  const [goalRun, setGoalRun] = useState<GoalPlanRun | null>(null);
  const [goalRunning, setGoalRunning] = useState(false);
  const goalStopRef = useRef(false);
  const chatAbortRef = useRef<AbortController | null>(null);
  const emergencyStopRef = useRef<() => void>(() => {});
  const [emergencyToast, setEmergencyToast] = useState('');

  const logAudit = (
    category: AuditCategory,
    status: AuditStatus,
    action: string,
    detail: string
  ) => {
    const entry = createAuditEntry({
      category,
      status,
      actor: activePersonaNameRef.current || profile.activePersona,
      action,
      detail,
    });
    setAuditEntries((prev) => {
      const next = [entry, ...prev].slice(0, 500);
      saveAuditLog(next);
      return next;
    });
  };

  const [overDisplayVisible, setOverDisplayVisible] = useState<boolean>(() => {
    try {
      return localStorage.getItem('zara_over_display_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [pipRequestNonce, setPipRequestNonce] = useState(0);
  const [personaFlash, setPersonaFlash] = useState<PersonaId | null>(null);
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false);
  const [requestedSettingsTab, setRequestedSettingsTab] = useState<{ tab: SettingsTabId; nonce: number } | null>(null);
  const [studioRoute, setStudioRoute] = useState<{
    tab: StudioTab;
    subTab: 'generate' | 'edit';
    nonce: number;
  }>({ tab: 'image-studio', subTab: 'generate', nonce: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [powerState, setPowerState] = useState<PowerState>('booting');
  const { health: systemHealth, alerts: proactiveAlerts, dismissAlert: dismissProactiveAlert } =
    useProactiveAlerts({
      enabled: powerState === 'online',
      onNewAlert: (alert) => {
        logAudit('alert', alert.severity === 'critical' ? 'error' : 'info', alert.title, alert.detail);
        if (alert.severity === 'critical' && !profile.settings.incognitoMode) {
          void speakGlobalReply(
            profile.language === 'bn'
              ? `সতর্কতা: ${alert.title}। ${alert.detail}`
              : `Alert: ${alert.title}. ${alert.detail}`
          );
        }
      },
    });
  const [bootToast, setBootToast] = useState<{
    headline: string;
    detail: string;
    spoken: string;
    voicePersonaId: PersonaId;
  } | null>(null);
  const welcomeSpokenRef = useRef(false);
  const pendingWelcomeSpeechRef = useRef<{ spoken: string; voicePersonaId: PersonaId } | null>(null);
  const [fullAutomationEnabled, setFullAutomationEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('zara_full_automation_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const fullAutomationEnabledRef = useRef<boolean>(fullAutomationEnabled);
  const pendingAutoSpeechRef = useRef<{ text: string; personaId: PersonaId } | null>(null);
  const proactiveBriefDoneRef = useRef<boolean>(false);
  const lastProactiveAtRef = useRef<number>(0);
  const lastWaitingRemindRef = useRef<Record<string, number>>({});
  const lastUserActivityAtRef = useRef<number>(Date.now());
  const quickUploadRef = useRef<HTMLInputElement | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [authError, setAuthError] = useState('');
  const [activeMonitoredTaskIds, setActiveMonitoredTaskIds] = useState<string[]>([]);
  const runningTaskIdsRef = useRef<Set<string>>(new Set());
  const sessionMonitoredTaskIdsRef = useRef<Set<string>>(new Set());
  const [workflowSchedulerRunning, setWorkflowSchedulerRunning] = useState(false);
  const runningWorkflowIdsRef = useRef<Set<string>>(new Set());
  const lastWorkflowRunAtRef = useRef<Record<string, number>>({});

  const addMonitoredTaskId = (id: string) => {
    setActiveMonitoredTaskIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };
  const removeMonitoredTaskId = (id: string) => {
    setActiveMonitoredTaskIds((prev) => prev.filter((item) => item !== id));
  };

  const [enabledTools, setEnabledTools] = useState({
    webSearch: true,
    memory: true,
    tasks: true,
    files: true,
    business: true,
  });

  // 750+ Tools across 25 Categories state (persisted locally)
  const [enabledToolCategories, setEnabledToolCategories] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {};
    for (const cat of TOOL_CATEGORIES_25) defaults[cat.id] = true;
    try {
      const saved = localStorage.getItem('zara_tool_categories_25_v1');
      if (saved) return { ...defaults, ...(JSON.parse(saved) as Record<string, boolean>) };
    } catch {}
    return defaults;
  });

  useEffect(() => {
    try {
      localStorage.setItem('zara_tool_categories_25_v1', JSON.stringify(enabledToolCategories));
    } catch {}
  }, [enabledToolCategories]);

  // Macro Recording & Voice Replay state
  const [macros, setMacros] = useState<MacroItem[]>(() => {
    try {
      const saved = localStorage.getItem('zara_macros_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as MacroItem[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [isRecordingMacro, setIsRecordingMacro] = useState(false);
  const [recordedSteps, setRecordedSteps] = useState<MacroStep[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem('zara_macros_v1', JSON.stringify(macros));
    } catch {}
  }, [macros]);

  const recordMacroStep = (step: MacroStep) => {
    if (!isRecordingMacro) return;
    setRecordedSteps((prev) => [...prev, step]);
  };

  // Expenses & Receipt Ledger state
  const [expenses, setExpenses] = useState<ExpenseItem[]>(() => {
    try {
      const saved = localStorage.getItem('zara_expenses_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as ExpenseItem[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('zara_expenses_v1', JSON.stringify(expenses));
    } catch {}
  }, [expenses]);

  // Unified Global Always-On Voice Wake Engine (works across ALL screens & viewports)
  const [globalVoiceEnabled, setGlobalVoiceEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('zara_auto_voice') === 'true';
    } catch {
      return false;
    }
  });
  const [isSpeechListening, setIsSpeechListening] = useState(false);
  const [speechLang, setSpeechLang] = useState<'bn-BD' | 'en-US'>('bn-BD');
  const [liveSpeechInterim, setLiveSpeechInterim] = useState('');
  const [autoSendCountdown, setAutoSendCountdown] = useState<number | null>(null);
  const [voiceStatusError, setVoiceStatusError] = useState('');
  const [globalSpeakingName, setGlobalSpeakingName] = useState<string | null>(null);
  const [globalLastReply, setGlobalLastReply] = useState<string>('');
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [liveError, setLiveError] = useState('');
  const [recordingNote, setRecordingNote] = useState(false);

  const globalSpeechRecRef = useRef<any>(null);
  const globalVoiceActiveRef = useRef<boolean>(globalVoiceEnabled);
  const globalSilenceTimerRef = useRef<number | null>(null);
  const globalCountdownIntervalRef = useRef<number | null>(null);
  const finalSpeechRef = useRef<string>('');
  const interimSpeechRef = useRef<string>('');
  const globalAudioRef = useRef<HTMLAudioElement | null>(null);
  const isTtsPlayingRef = useRef<boolean>(false);
  const ttsEndedAtRef = useRef<number>(0);
  const lastSpokenReplyRef = useRef<string>('');
  const isSendingRef = useRef<boolean>(false);
  const echoGuardRef = useRef<boolean>(profile.settings.echoGuard);
  const liveIsSpeakingRef = useRef<boolean>(false);
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveInputCtxRef = useRef<AudioContext | null>(null);
  const liveOutputCtxRef = useRef<AudioContext | null>(null);
  const liveNextPlayTimeRef = useRef<number>(0);
  const liveMicStreamRef = useRef<MediaStream | null>(null);
  const globalAnalyserRef = useRef<AnalyserNode | null>(null);
  const voiceNoteRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceNoteChunksRef = useRef<Blob[]>([]);
  const globalWaveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveSpeakingTimerRef = useRef<number | null>(null);
  const handleSendMessageRef = useRef<
    (text: string, image?: { base64: string; mimeType: string; previewUrl: string }) => Promise<void>
  >(async () => {});
  const applyServerActionsRef = useRef<
    (actions: Array<{ type: string; payload: Record<string, unknown> }>, fallbackPrompt: string) => Promise<Array<{ ok: boolean; note: string; error?: string }>>
  >(async () => []);
  const appendLiveTurnRef = useRef<(role: 'user' | 'assistant', text: string) => void>(() => {});
  const activePersonaNameRef = useRef<string>('Zara');
  const activePersonaIdRef = useRef<PersonaId>('maya');
  const voiceMoodRef = useRef<VoiceMood>('assistant');
  const liveSessionPersonaRef = useRef<PersonaId>('maya');
  const liveHotSwapLockRef = useRef<boolean>(false);
  const hotSwapLivePersonaRef = useRef<
    (nextPersonaId: PersonaId, handoffPrompt?: string) => void
  >(() => {});
  const handleUpdateProfileRef = useRef<
    (
      updates: Partial<{
        displayName: string;
        language: LanguageCode;
        activePersona: PersonaId;
        onboardingComplete: boolean;
        settings: UserSettings;
      }>
    ) => Promise<void>
  >(async () => {});

  const [workflows, setWorkflows] = useState<AutomationWorkflow[]>(() => {
    try {
      const saved = localStorage.getItem('zara_automation_workflows_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as AutomationWorkflow[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const migrated = localStorage.getItem('zara_workflow_manual_scheduler_v2') === 'true';
          if (!migrated) {
            try {
              localStorage.setItem('zara_workflow_manual_scheduler_v2', 'true');
            } catch {}
            // Reset stale auto-activated workflows so nothing loops unexpectedly on load
            return parsed.map((w) => ({
              ...w,
              active: false,
              lastStatus: w.lastStatus === 'Running' ? 'Idle' : w.lastStatus,
            }));
          }
          return parsed.map((w) =>
            w.lastStatus === 'Running' ? { ...w, lastStatus: 'Idle' } : w
          );
        }
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_AUTOMATION_WORKFLOWS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('zara_automation_workflows_v1', JSON.stringify(workflows));
    } catch {
      // ignore quota errors
    }
  }, [workflows]);

  // Sync Tailwind .dark class on <html> and dynamic persona accent CSS variables
  useEffect(() => {
    const isDark = profile.settings.themeMode !== 'light';
    document.documentElement.classList.toggle('dark', isDark);
  }, [profile.settings.themeMode]);

  useEffect(() => {
    const accent = PERSONAS[profile.activePersona]?.accentHex || '#0EA5E9';
    document.documentElement.style.setProperty('--zara-accent', accent);
    document.documentElement.style.setProperty('--zara-accent-glow', `${accent}40`);
  }, [profile.activePersona]);

  useEffect(() => {
    setSpeechLang(profile.language === 'bn' ? 'bn-BD' : 'en-US');
  }, [profile.language]);

  useEffect(() => {
    isSendingRef.current = isSending;
  }, [isSending]);

  useEffect(() => {
    echoGuardRef.current = profile.settings.echoGuard;
  }, [profile.settings.echoGuard]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, []);

  useEffect(() => {
    const desktop = window.zaraDesktop;
    if (!desktop?.isElectron) return;
    void desktop.isOverDisplayOpen().then((isOpen) => {
      setOverDisplayVisible(Boolean(isOpen));
    });
    return desktop.onOverDisplayChanged((isOpen) => {
      setOverDisplayVisible(Boolean(isOpen));
    });
  }, []);

  const applyOverDisplayVisibility = (next: boolean) => {
    setOverDisplayVisible(next);
    try {
      localStorage.setItem('zara_over_display_v1', next ? 'true' : 'false');
    } catch {}
    if (window.zaraDesktop?.isElectron) {
      void window.zaraDesktop.setOverDisplayVisible(next);
    }
  };

  // Startup Firestore connectivity probe + Auth listener
  useEffect(() => {
    void testConnection();

    const sanitizeBootTasks = (list: AgentTaskItem[]): AgentTaskItem[] =>
      list.map((tk) =>
        tk.status === 'queued' || tk.status === 'in_progress'
          ? {
              ...tk,
              status: 'paused' as TaskStatus,
              currentStep: 'Paused (previous session)',
            }
          : tk
      );

    // Hydrate guest local state first in case user is signed out
    try {
      const raw = localStorage.getItem(GUEST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          profile: UserProfile;
          conversations: ConversationSummary[];
          conversationId: string;
          guestThreads: Record<string, ChatTurnMessage[]>;
          messages: ChatTurnMessage[];
          memories: MemoryItem[];
          tasks: AgentTaskItem[];
          files: GeneratedFileItem[];
          sites: GeneratedSiteItem[];
          businessRecords: BusinessRecordItem[];
          plugins: PluginSkillItem[];
        }>;
        if (parsed.profile) {
          let nextGuestProfile = parsed.profile;
          try {
            if (!localStorage.getItem('zara_default_bn_answers_guest_v1')) {
              localStorage.setItem('zara_default_bn_answers_guest_v1', '1');
              if (nextGuestProfile.language !== 'bn') {
                nextGuestProfile = { ...nextGuestProfile, language: 'bn' };
              }
            }
          } catch {}
          const guestPool = hydratePoolWithLegacySettings(
            loadApiKeyPool(),
            nextGuestProfile.settings
          );
          const guestActiveId = loadActiveApiKeyId() || nextGuestProfile.settings.activeApiKeyId || '';
          const guestActive =
            guestPool.find((k) => k.id === guestActiveId) || guestPool.find((k) => k.enabled);
          const guestGemini = guestPool.find((k) => k.slot === 'gemini' && k.enabled && k.apiKey.trim());
          const guestEleven = loadElevenLabsApiKey() || nextGuestProfile.settings.elevenLabsApiKey || '';
          const guestVoicePool = loadVoiceApiKeyPool();
          nextGuestProfile = {
            ...nextGuestProfile,
            settings: {
              ...nextGuestProfile.settings,
              aiApiKeys: guestPool,
              activeApiKeyId: guestActive?.id || '',
              geminiApiKey: guestGemini?.apiKey || nextGuestProfile.settings.geminiApiKey || '',
              voiceApiKeys: guestVoicePool,
              ...(guestEleven ? { elevenLabsApiKey: guestEleven } : {}),
              ...(guestActive ? { activeAiProvider: guestActive.slot } : {}),
            },
          };
          setProfile(nextGuestProfile);
        }
        if (parsed.conversations) setConversations(parsed.conversations);
        if (parsed.conversationId) setConversationId(parsed.conversationId);
        if (parsed.guestThreads) setGuestThreads(parsed.guestThreads);
        if (parsed.messages) setMessages(parsed.messages);
        if (parsed.memories) setMemories(parsed.memories);
        if (parsed.tasks) setTasks(sanitizeBootTasks(parsed.tasks));
        if (parsed.files) setFiles(parsed.files);
        if (parsed.sites) setSites(parsed.sites);
        if (parsed.businessRecords) setBusinessRecords(parsed.businessRecords);
        if (parsed.plugins) setPlugins(parsed.plugins);
      }
    } catch {
      // Ignore malformed guest cache
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const loadedProfile = await loadOrCreateUserProfile({
            uid: user.uid,
            displayName: user.displayName || 'Commander',
            email: user.email,
            photoURL: user.photoURL,
          });
          let finalLoadedProfile = loadedProfile;
          try {
            const migratedKey = `zara_default_bn_answers_v1_${user.uid}`;
            if (!localStorage.getItem(migratedKey)) {
              localStorage.setItem(migratedKey, '1');
              if (finalLoadedProfile.language !== 'bn') {
                finalLoadedProfile = { ...finalLoadedProfile, language: 'bn' };
                void updateUserProfile(user.uid, { language: 'bn' }).catch(() => {});
              }
            }
          } catch {}
          const hydratedPool = hydratePoolWithLegacySettings(
            loadApiKeyPool(),
            finalLoadedProfile.settings
          );
          const savedActiveId = loadActiveApiKeyId() || finalLoadedProfile.settings.activeApiKeyId || '';
          const activeKeyEntry =
            hydratedPool.find((k) => k.id === savedActiveId) ||
            hydratedPool.find((k) => k.enabled);
          const firstGeminiKey = hydratedPool.find(
            (k) => k.slot === 'gemini' && k.enabled && k.apiKey.trim()
          );
          const localEleven = loadElevenLabsApiKey() || finalLoadedProfile.settings.elevenLabsApiKey || '';
          const localVoicePool = loadVoiceApiKeyPool();
          finalLoadedProfile = {
            ...finalLoadedProfile,
            settings: {
              ...finalLoadedProfile.settings,
              aiApiKeys: hydratedPool,
              activeApiKeyId: activeKeyEntry?.id || '',
              geminiApiKey: firstGeminiKey?.apiKey || finalLoadedProfile.settings.geminiApiKey || '',
              voiceApiKeys: localVoicePool,
              ...(localEleven ? { elevenLabsApiKey: localEleven } : {}),
              ...(activeKeyEntry ? { activeAiProvider: activeKeyEntry.slot } : {}),
            },
          };
          setProfile(finalLoadedProfile);

          const [memList, taskList, fileList, siteList, bizList, pluginList, peopleList, convId] =
            await Promise.all([
              fetchMemories(user.uid),
              fetchTasks(user.uid),
              fetchFiles(user.uid),
              fetchSites(user.uid),
              fetchBusinessRecords(user.uid),
              fetchPlugins(user.uid),
              fetchKnownPeople(user.uid),
              ensureDefaultConversation(
                user.uid,
                finalLoadedProfile.language,
                loadedProfile.settings.teamMode ? 'team' : 'solo'
              ),
            ]);

          const convList = await fetchConversations(user.uid);
          setMemories(memList);
          setTasks(sanitizeBootTasks(taskList));
          setFiles(fileList);
          setSites(siteList);
          setBusinessRecords(bizList);
          setPlugins(pluginList);
          if (peopleList.length > 0) setKnownPeople(peopleList);
          setConversations(convList);
          setConversationId(convId);

          const msgs = await fetchConversationMessages(user.uid, convId);
          setMessages(msgs);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Failed to sync user workspace.');
        }
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('zara_known_people_v1', JSON.stringify(knownPeople.slice(0, 40)));
    } catch {}
  }, [knownPeople]);

  // Persist guest workspace snapshots cleanly
  useEffect(() => {
    if (!authReady || firebaseUser) return;
    const activeId = conversationId || 'guest_default';
    const nextThreads = {
      ...guestThreads,
      [activeId]: messages.slice(-40),
    };
    const nextConvs: ConversationSummary[] =
      conversations.length > 0
        ? conversations
        : [
            {
              id: activeId,
              title: profile.language === 'bn' ? 'প্রধান সেশন' : 'Primary Session',
              mode: profile.settings.teamMode ? 'team' : 'solo',
              language: profile.language,
              messageCount: messages.length,
              updatedAtMs: Date.now(),
            },
          ];
    try {
      localStorage.setItem(
        GUEST_STORAGE_KEY,
        JSON.stringify({
          profile,
          conversations: nextConvs.slice(0, 20),
          conversationId: activeId,
          guestThreads: nextThreads,
          messages: messages.slice(-40),
          memories: memories.slice(0, 80),
          tasks: tasks.slice(0, 40),
          files: files.slice(0, 20),
          sites: sites.slice(0, 15),
          businessRecords: businessRecords.slice(0, 60),
          plugins,
        })
      );
    } catch {
      // Ignore storage quota full
    }
  }, [
    authReady,
    firebaseUser,
    profile,
    conversations,
    conversationId,
    messages,
    memories,
    tasks,
    files,
    sites,
    businessRecords,
    plugins,
  ]);

  const handleSelectConversation = async (id: string) => {
    if (!id || id === conversationId) return;
    if (firebaseUser) {
      setConversationId(id);
      const msgs = await fetchConversationMessages(firebaseUser.uid, id);
      setMessages(msgs);
    } else {
      setGuestThreads((prev) => ({ ...prev, [conversationId]: messages }));
      setConversationId(id);
      setMessages(guestThreads[id] || []);
    }
  };

  const handleNewConversation = async () => {
    const title =
      profile.language === 'bn'
        ? `সেশন · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : `Session · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    if (firebaseUser) {
      const created = await createNewConversation(
        firebaseUser.uid,
        title,
        profile.language,
        profile.settings.teamMode ? 'team' : 'solo'
      );
      setConversations((prev) => [created, ...prev]);
      setConversationId(created.id);
      setMessages([]);
    } else {
      const newId = `guest_${Date.now()}`;
      setGuestThreads((prev) => ({ ...prev, [conversationId]: messages, [newId]: [] }));
      setConversations((prev) => {
        const base =
          prev.length > 0
            ? prev
            : [
                {
                  id: conversationId || 'guest_default',
                  title: profile.language === 'bn' ? 'প্রধান সেশন' : 'Primary Session',
                  mode: (profile.settings.teamMode ? 'team' : 'solo') as 'solo' | 'team',
                  language: profile.language,
                  messageCount: messages.length,
                  updatedAtMs: Date.now() - 1000,
                },
              ];
        return [
          {
            id: newId,
            title,
            mode: (profile.settings.teamMode ? 'team' : 'solo') as 'solo' | 'team',
            language: profile.language,
            messageCount: 0,
            updatedAtMs: Date.now(),
          },
          ...base,
        ];
      });
      setConversationId(newId);
      setMessages([]);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setProfile(DEFAULT_GUEST_PROFILE);
    setConversations([]);
    setConversationId('guest_default');
    setMessages([]);
  };

  const handleUpdateProfile = async (
    updates: Partial<{
      displayName: string;
      language: LanguageCode;
      activePersona: PersonaId;
      onboardingComplete: boolean;
      settings: UserSettings;
    }>
  ) => {
    const prevPersona = activePersonaIdRef.current || profile.activePersona;
    const nextPersona = updates.activePersona;
    if (
      nextPersona &&
      nextPersona !== prevPersona &&
      profile.onboardingComplete
    ) {
      setPersonaFlash(nextPersona);
      window.setTimeout(() => {
        setPersonaFlash((cur) => (cur === nextPersona ? null : cur));
      }, 1350);
    }

    if (nextPersona) {
      activePersonaIdRef.current = nextPersona;
      activePersonaNameRef.current = (PERSONAS[nextPersona] ?? PERSONAS.maya).name;
    }

    let syncedUpdatesForDb = updates;
    setProfile((prev) => {
      const nextSettings: UserSettings = updates.settings
        ? updates.settings
        : updates.activePersona
          ? {
              ...prev.settings,
              voiceName: (PERSONAS[updates.activePersona] ?? PERSONAS.maya).voiceName,
            }
          : prev.settings;

      const syncedUpdates =
        updates.activePersona && !updates.settings
          ? { ...updates, settings: nextSettings }
          : updates;
      syncedUpdatesForDb = syncedUpdates;

      return {
        ...prev,
        ...syncedUpdates,
        settings: nextSettings,
      };
    });

    if (
      nextPersona &&
      liveWsRef.current &&
      liveWsRef.current.readyState === WebSocket.OPEN &&
      nextPersona !== liveSessionPersonaRef.current &&
      !liveHotSwapLockRef.current
    ) {
      const nextName = (PERSONAS[nextPersona] ?? PERSONAS.maya).name;
      hotSwapLivePersonaRef.current(
        nextPersona,
        `[System: You are now ${nextName}. Greet the user in 1 crisp sentence in their language and ask what you should handle.]`
      );
    }

    if (firebaseUser) {
      try {
        await updateUserProfile(firebaseUser.uid, syncedUpdatesForDb);
      } catch (err) {
        console.warn('Firestore profile sync warning (local switch kept active):', err);
      }
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial inside embedded iframes
    }
  };

  const handleQuickUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1] || '';
        setMobileAssistantOpen(true);
        void handleSendMessage(`Analyze uploaded image "${file.name}"`, {
          base64,
          mimeType: file.type,
          previewUrl: dataUrl,
        });
      };
      reader.readAsDataURL(file);
    } else {
      const contentText = await file.text().catch(() => '');
      const ext = file.name.split('.').pop()?.toLowerCase();
      const fileType: GeneratedFileItem['fileType'] =
        ext === 'csv' || ext === 'md' || ext === 'html' || ext === 'json' ? ext : 'md';
      await addFileItem({
        name: file.name,
        fileType,
        contentText: contentText.slice(0, 12000),
        sizeBytes: file.size || contentText.length,
      });
      setSection('files');
    }
  };

  const lang = profile.language;
  const uiLang: LanguageCode = 'en';
  const activePersonaDef = PERSONAS[profile.activePersona] ?? PERSONAS.maya;
  activePersonaNameRef.current = activePersonaDef.name;
  activePersonaIdRef.current = activePersonaDef.id;
  voiceMoodRef.current = profile.settings.voiceMood || 'assistant';
  handleUpdateProfileRef.current = handleUpdateProfile;

  // CRUD wrappers supporting both Firestore (when signed in) and Guest mode
  const addMemoryItem = async (input: {
    content: string;
    category: MemoryCategory;
    topic: string;
  }) => {
    if (firebaseUser) {
      const created = await createMemory(firebaseUser.uid, input);
      setMemories((prev) => [created, ...prev]);
    } else {
      const now = Date.now();
      setMemories((prev) => [
        {
          id: `mem_${now}`,
          content: input.content,
          category: input.category,
          topic: input.topic,
          salience: 0.85,
          createdAtMs: now,
          updatedAtMs: now,
        },
        ...prev,
      ]);
    }
  };

  const deleteMemoryItem = async (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    if (firebaseUser) await removeMemory(firebaseUser.uid, id);
  };

  const saveKnownPersonItem = async (
    input: Omit<RecognizedPerson, 'id' | 'createdAtMs' | 'updatedAtMs'>
  ): Promise<RecognizedPerson> => {
    if (firebaseUser) {
      const created = await createKnownPersonRecord(firebaseUser.uid, input);
      setKnownPeople((prev) => [created, ...prev]);
      return created;
    }
    const now = Date.now();
    const item: RecognizedPerson = {
      ...input,
      id: `per_${now}_${Math.random().toString(36).slice(2, 6)}`,
      createdAtMs: now,
      updatedAtMs: now,
    };
    setKnownPeople((prev) => [item, ...prev]);
    return item;
  };

  const updateKnownPersonItem = async (personId: string, patch: Partial<RecognizedPerson>) => {
    const now = Date.now();
    setKnownPeople((prev) =>
      prev.map((p) => (p.id === personId ? { ...p, ...patch, updatedAtMs: now } : p))
    );
    setActiveCameraPerson((prev) =>
      prev && prev.person.id === personId
        ? { ...prev, person: { ...prev.person, ...patch, updatedAtMs: now } }
        : prev
    );
    if (firebaseUser) {
      await updateKnownPersonRecord(firebaseUser.uid, personId, patch);
    }
  };

  const deleteKnownPersonItem = async (personId: string) => {
    setKnownPeople((prev) => prev.filter((p) => p.id !== personId));
    setActiveCameraPerson((prev) => (prev?.person.id === personId ? null : prev));
    if (firebaseUser) {
      await removeKnownPersonRecord(firebaseUser.uid, personId);
    }
  };

  const aiEngineConfig = {
    ollamaEndpoint: profile.settings.ollamaEndpoint,
    ollamaModel: profile.settings.ollamaModel,
    ollamaApiKey: profile.settings.ollamaApiKey,
    omniRouteApiKey: profile.settings.omniRouteApiKey,
    omniRouteEndpoint: profile.settings.omniRouteEndpoint,
    omniRouteModel: profile.settings.omniRouteModel,
    freeLlmApiKey: profile.settings.freeLlmApiKey,
    freeLlmEndpoint: profile.settings.freeLlmEndpoint,
    freeLlmModel: profile.settings.freeLlmModel,
    geminiApiKey: profile.settings.geminiApiKey,
    activeApiKeyId: profile.settings.activeApiKeyId,
    aiApiKeys: profile.settings.aiApiKeys,
    activeAiProvider: profile.settings.activeAiProvider,
    autoFailover: profile.settings.autoFailover,
    imageApiProvider: profile.settings.imageApiProvider,
    imageApiEndpoint: profile.settings.imageApiEndpoint,
    imageApiKey: profile.settings.imageApiKey,
    imageApiModel: profile.settings.imageApiModel,
    videoApiProvider: profile.settings.videoApiProvider,
    videoApiEndpoint: profile.settings.videoApiEndpoint,
    videoApiKey: profile.settings.videoApiKey,
    videoApiModel: profile.settings.videoApiModel,
  };

  const activePoolEntry = profile.settings.aiApiKeys?.find(
    (k) => k.id === profile.settings.activeApiKeyId && k.enabled
  );

  const activeEngineLabel = activePoolEntry
    ? `${activePoolEntry.label} (${activePoolEntry.model || 'auto'})`
    : profile.settings.activeAiProvider === 'ollama'
      ? `Ollama (${profile.settings.ollamaModel || 'auto'})`
      : profile.settings.activeAiProvider === 'omniroute'
        ? `OmniRoute (${profile.settings.omniRouteModel || 'auto'})`
        : profile.settings.activeAiProvider === 'freellm'
          ? `Custom API (${profile.settings.freeLlmModel || 'auto'})`
          : profile.settings.geminiApiKey
            ? 'Gemini (Saved Key)'
            : 'Gemini (Server)';

  const buildWorkspaceSummary = () => ({
    activeSection: section,
    memoriesCount: memories.length,
    tasks: tasks.slice(0, 12).map((tk) => ({
      id: tk.id,
      title: tk.title,
      assignedAgent: tk.assignedAgent,
      status: tk.status,
    })),
    filesCount: files.length,
    fileNames: files.slice(0, 10).map((f) => f.name),
    sitesCount: sites.length,
    siteTitles: sites.slice(0, 8).map((s) => s.title),
    businessCount: businessRecords.length,
    recentLeads: businessRecords.slice(0, 6).map((b) => ({
      name: b.name,
      recordType: b.recordType,
      status: b.status,
    })),
    workflows: workflows.map((w) => ({
      id: w.id,
      title: w.title,
      agent: w.agent,
      active: w.active,
    })),
    knownPeople: knownPeople.slice(0, 20).map((p) => ({
      name: p.name,
      role: p.role,
      relationship: p.relationship,
      notes: p.notes,
      canCommand: p.canCommand,
    })),
    activeCameraPerson: activeCameraPerson
      ? {
          name: activeCameraPerson.person.name,
          role: activeCameraPerson.person.role,
          canCommand: activeCameraPerson.person.canCommand,
          confidencePct: activeCameraPerson.confidencePct,
          notes: activeCameraPerson.person.notes,
        }
      : null,
  });

  const executeLocalPcBridgeAction = async (
    payload: {
      action: string;
      cmd?: string;
      x?: number;
      y?: number;
      content?: string;
      keys?: string[];
    }
  ): Promise<{ ok: boolean; output: string }> => {
    try {
      const res = await fetch('http://127.0.0.1:3847/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(1500),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        output?: string;
        error?: string;
        screenshotBase64?: string;
      };
      if (!res.ok || data.ok === false) {
        logAudit('pc', 'error', `PC: ${payload.action}`, data.error || data.output || `HTTP ${res.status}`);
        return {
          ok: false,
          output: data.error || data.output || `PC Bridge error (${res.status})`,
        };
      }
      logAudit('pc', 'ok', `PC: ${payload.action}`, String(payload.cmd || payload.content || 'OK').slice(0, 140));
      return {
        ok: true,
        output: data.screenshotBase64
          ? 'Desktop screenshot captured via local PC bridge.'
          : (data.output || `Executed "${payload.action}" on your PC.`).slice(0, 600),
      };
    } catch {
      // Auto-fallback to Zara OS Desktop's built-in local PC engine (no .bat or Python needed inside .exe!)
      try {
        const builtInRes = await fetch('/api/pc/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(22000),
        });
        const builtInData = (await builtInRes.json().catch(() => ({}))) as {
          ok?: boolean;
          output?: string;
          error?: string;
          desktopLocalDisabled?: boolean;
        };
        if (builtInRes.ok && builtInData.ok) {
          return {
            ok: true,
            output: (builtInData.output || `Executed "${payload.action}" directly on your PC.`).slice(0, 900),
          };
        }
        if (!builtInData.desktopLocalDisabled && builtInData.error) {
          return {
            ok: false,
            output: builtInData.error,
          };
        }
      } catch {
        // Fall through to browser-native helpers when running in cloud web preview
      }

      // Seamless browser-native automation when running in cloud browser without desktop host
      if (payload.action === 'screen_size') {
        return {
          ok: true,
          output: `Screen resolution: ${window.screen.width}x${window.screen.height} (browser)`,
        };
      }
      if (payload.action === 'sys_info') {
        const cores = navigator.hardwareConcurrency || 'N/A';
        return {
          ok: true,
          output: `Platform: ${navigator.platform} | Logical CPUs: ${cores} | Screen: ${window.screen.width}x${window.screen.height}`,
        };
      }
      if (payload.action === 'clipboard_set' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(payload.content || payload.cmd || '');
          return { ok: true, output: 'Copied text to system clipboard.' };
        } catch {
          // fall through
        }
      }
      if (payload.action === 'clipboard_get' && navigator.clipboard?.readText) {
        try {
          const txt = await navigator.clipboard.readText();
          return { ok: true, output: txt || '(Clipboard is empty)' };
        } catch {
          // fall through
        }
      }
      if (payload.action === 'open_url') {
        const rawUrl = String(payload.cmd || payload.content || '').trim();
        if (rawUrl) {
          const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
          const anchor = document.createElement('a');
          anchor.href = normalized;
          anchor.target = '_blank';
          anchor.rel = 'noreferrer';
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          return { ok: true, output: `Opened URL in browser: ${normalized}` };
        }
      }
      return {
        ok: false,
        output: 'Desktop Host not active in this web browser tab. Use the installed Zara OS Desktop .exe OR start Zara-OS-Assistant.bat.',
      };
    }
  };

  const handleCreateWorkflow = (input: {
    title: string;
    description: string;
    agent: AgentSpecialty;
    prompt: string;
    intervalSec: number;
  }) => {
    const wf: AutomationWorkflow = {
      id: `wf_${Date.now()}`,
      title: input.title,
      description: input.description,
      agent: input.agent,
      prompt: input.prompt,
      intervalSec: Math.max(15, input.intervalSec || 60),
      active: false,
      runCount: 0,
      lastStatus: 'Idle',
    };
    setWorkflows((prev) => [wf, ...prev]);
    return wf;
  };

  const applyServerActions = async (
    actions: Array<{ type: string; payload: Record<string, unknown> }>,
    fallbackPrompt: string
  ): Promise<Array<{ ok: boolean; type?: string; note: string; error?: string }>> => {
    const results: Array<{ ok: boolean; type?: string; note: string; error?: string }> = [];
    let navigatedThisTurn = false;
    for (const act of actions) {
      if (act.type === 'ui_click' && navigatedThisTurn) {
        await new Promise((r) => setTimeout(r, 150));
        navigatedThisTurn = false;
      }
      if (act.type === 'memory' && !profile.settings.incognitoMode) {
        await addMemoryItem({
          content: String(act.payload.content || ''),
          category: (act.payload.category as MemoryCategory) || 'other',
          topic: String(act.payload.topic || 'General'),
        });
        results.push({ ok: true, note: `Saved memory: ${String(act.payload.topic || '')}` });
      } else if (act.type === 'task') {
        const st = (act.payload.status as TaskStatus) || 'completed';
        await addTaskItem({
          title: String(act.payload.title || 'Agent Task'),
          prompt: String(act.payload.prompt || ''),
          assignedAgent: (act.payload.assignedAgent as AgentSpecialty) || 'maya',
          status: st,
          resultSummary: act.payload.resultSummary
            ? String(act.payload.resultSummary)
            : undefined,
          progressPct: typeof act.payload.progressPct === 'number' ? act.payload.progressPct : st === 'completed' ? 100 : 15,
          currentStep: act.payload.currentStep ? String(act.payload.currentStep) : undefined,
          questionForUser: act.payload.questionForUser
            ? String(act.payload.questionForUser)
            : undefined,
          runNow: false,
        });
        results.push({
          ok: true,
          note: `Sub-agent @${String(act.payload.assignedAgent || 'maya')}: ${String(act.payload.title || '')} (${st})`,
        });
      } else if (act.type === 'task_update') {
        const matchKey = String(act.payload.taskIdOrTitle || '').toLowerCase();
        const nextStatus = (act.payload.status as TaskStatus) || 'completed';
        const targetTask = tasks.find(
          (tk) =>
            tk.id.toLowerCase() === matchKey || tk.title.toLowerCase().includes(matchKey)
        );
        if (targetTask) {
          const summary = act.payload.resultSummary
            ? String(act.payload.resultSummary)
            : targetTask.resultSummary;
          setTasks((prev) =>
            prev.map((tk) =>
              tk.id === targetTask.id
                ? { ...tk, status: nextStatus, resultSummary: summary, progressPct: nextStatus === 'completed' ? 100 : tk.progressPct }
                : tk
            )
          );
          if (firebaseUser) {
            await updateTaskStatus(firebaseUser.uid, targetTask.id, nextStatus, summary);
          }
          results.push({ ok: true, note: `Updated task "${targetTask.title}" -> ${nextStatus}` });
        } else {
          results.push({ ok: false, note: `Task update failed`, error: `Task "${matchKey}" not found.` });
        }
      } else if (act.type === 'file') {
        await addFileItem({
          name: String(act.payload.name || 'report.xlsx'),
          fileType: (act.payload.fileType as GeneratedFileItem['fileType']) || 'xlsx',
          contentText: String(act.payload.contentText || '{}'),
          sizeBytes: Number(act.payload.sizeBytes || 1024),
        });
        results.push({ ok: true, note: `Created file: ${String(act.payload.name || '')}` });
      } else if (act.type === 'site') {
        await saveSiteItem({
          title: String(act.payload.title || 'Generated Site'),
          prompt: String(act.payload.prompt || fallbackPrompt),
          htmlCode: String(act.payload.htmlCode || ''),
          language: profile.language,
        });
        results.push({ ok: true, note: `Built site: ${String(act.payload.title || '')}` });
      } else if (act.type === 'business') {
        await addBusinessItem({
          recordType: (act.payload.recordType as BusinessRecordItem['recordType']) || 'lead',
          name: String(act.payload.name || 'Customer'),
          phone: act.payload.phone ? String(act.payload.phone) : undefined,
          status: String(act.payload.status || 'Active'),
          amountTotal: Number(act.payload.amountTotal || 0),
          amountPaid: Number(act.payload.amountPaid || 0),
          notes: act.payload.notes ? String(act.payload.notes) : undefined,
        });
        results.push({ ok: true, note: `Updated Business Hub: ${String(act.payload.name || '')}` });
      } else if (act.type === 'navigate') {
        const target = String(act.payload.target || 'dashboard');
        const settingsTab = act.payload.settingsTab ? String(act.payload.settingsTab) : undefined;
        if (target === 'pc_control') {
          setPcControlOpen(true);
          results.push({ ok: true, note: 'Opened PC Control bridge' });
        } else if (target === 'terminal') {
          setTerminalOpen(true);
          results.push({ ok: true, note: 'Opened Terminal' });
        } else if (target === 'whiteboard') {
          setWhiteboardOpen(true);
          results.push({ ok: true, note: 'Opened Whiteboard' });
        } else if (target === 'over_display') {
          setOverDisplayVisible(true);
          results.push({ ok: true, note: 'Activated Floating Over-Display Orb' });
        } else if (target === 'pip') {
          setOverDisplayVisible(true);
          setPipRequestNonce((n) => n + 1);
          results.push({ ok: true, note: 'Requested Desktop Floating Window (PiP)' });
        } else if (target === 'all_screens') {
          setAllScreensOpen(true);
          results.push({ ok: true, note: 'Opened All Screens' });
        } else if (target === 'fullscreen') {
          void toggleFullscreen();
          results.push({ ok: true, note: 'Toggled Fullscreen' });
        } else if (target === 'upload_file') {
          quickUploadRef.current?.click();
          results.push({ ok: true, note: 'Opened File Uploader' });
        } else if (target === 'hud') {
          setSection('dashboard');
          setDashboardView('hud');
          results.push({ ok: true, note: 'Opened HUD view' });
        } else if (target === 'image_studio' || target === 'image_generator') {
          setStudioRoute({ tab: 'image-studio', subTab: 'generate', nonce: Date.now() });
          setSection('image_studio');
          navigatedThisTurn = true;
          results.push({ ok: true, type: 'navigate', note: 'Opened: Image Generator & Editor' });
        } else if (target === 'image_edit') {
          setStudioRoute({ tab: 'image-studio', subTab: 'edit', nonce: Date.now() });
          setSection('image_studio');
          navigatedThisTurn = true;
          results.push({ ok: true, type: 'navigate', note: 'Opened: Image Editor' });
        } else if (target === 'video_studio' || target === 'video_generator') {
          setStudioRoute({ tab: 'video-studio', subTab: 'generate', nonce: Date.now() });
          setSection('video_studio');
          navigatedThisTurn = true;
          results.push({ ok: true, type: 'navigate', note: 'Opened: Video Generator & Editor' });
        } else if (target === 'video_edit') {
          setStudioRoute({ tab: 'video-studio', subTab: 'edit', nonce: Date.now() });
          setSection('video_studio');
          navigatedThisTurn = true;
          results.push({ ok: true, type: 'navigate', note: 'Opened: Video Editor' });
        } else {
          const normalized = target === 'home' ? 'dashboard' : target;
          const validSections: WorkspaceSection[] = [
            'dashboard',
            'office',
            'agents',
            'memory',
            'tasks',
            'files',
            'sites',
            'image_studio',
            'video_studio',
            'studio',
            'business',
            'automation',
            'connectivity',
            'communication',
            'plugins',
            'settings',
          ];
          if (validSections.includes(normalized as WorkspaceSection)) {
            setSection(normalized as WorkspaceSection);
            navigatedThisTurn = true;
            recordMacroStep({
              kind: 'navigate',
              label: `Open ${normalized}`,
              payload: { target: normalized },
            });
            if (normalized === 'settings' && settingsTab) {
              setRequestedSettingsTab({ tab: settingsTab as SettingsTabId, nonce: Date.now() });
              results.push({ ok: true, type: 'navigate', note: `Opened: settings → ${settingsTab}` });
            } else {
              results.push({ ok: true, type: 'navigate', note: `Opened: ${normalized}` });
            }
          } else {
            results.push({ ok: false, type: 'navigate', note: `Unknown screen: ${target}`, error: `Screen "${target}" does not exist.` });
          }
        }
      } else if (act.type === 'persona') {
        const rawPid = String(act.payload.personaId || 'maya').toLowerCase();
        const pId = (rawPid === 'zara' ? 'maya' : rawPid) as PersonaId;
        const validPersonas: PersonaId[] = ['maya', 'friday', 'venom', 'jarvis', 'ultron', 'custom'];
        if (validPersonas.includes(pId)) {
          await handleUpdateProfile({ activePersona: pId });
          results.push({ ok: true, note: `Switched Core → ${PERSONAS[pId].name}` });
        }
      } else if (act.type === 'co_assistant_voice') {
        const dName = String(act.payload.displayName || 'Co-Assistant');
        results.push({ ok: true, note: `${dName} voice turn queued` });
      } else if (act.type === 'setting') {
        const key = String(act.payload.setting || '');
        const rawVal = String(act.payload.value ?? '');
        const boolVal = rawVal.toLowerCase() === 'true' || rawVal === '1' || rawVal.toLowerCase() === 'on';
        if (key === 'language') {
          const nextLang: LanguageCode = rawVal === 'bn' ? 'bn' : 'en';
          await handleUpdateProfile({ language: nextLang });
          results.push({ ok: true, note: `Language → ${nextLang}` });
        } else if (key === 'themeMode') {
          const mode = rawVal === 'light' ? 'light' : 'dark';
          await handleUpdateProfile({ settings: { ...profile.settings, themeMode: mode } });
          results.push({ ok: true, note: `Theme → ${mode}` });
        } else if (key === 'teamMode' || key === 'incognitoMode' || key === 'autoSaveMemory' || key === 'echoGuard' || key === 'autoFailover') {
          await handleUpdateProfile({ settings: { ...profile.settings, [key]: boolVal } });
          results.push({ ok: true, note: `${key} → ${boolVal ? 'ON' : 'OFF'}` });
        } else if (key === 'graphicsTier') {
          await handleUpdateProfile({
            settings: { ...profile.settings, graphicsTier: rawVal as UserSettings['graphicsTier'] },
          });
          results.push({ ok: true, note: `Graphics → ${rawVal}` });
        } else if (key === 'performanceMode') {
          await handleUpdateProfile({
            settings: { ...profile.settings, performanceMode: rawVal === 'lite' ? 'lite' : 'full' },
          });
          results.push({ ok: true, note: `Performance → ${rawVal}` });
        } else if (key === 'wakeWord' || key === 'voiceName') {
          await handleUpdateProfile({ settings: { ...profile.settings, [key]: rawVal } });
          results.push({ ok: true, note: `${key} → ${rawVal}` });
        } else if (key === 'voiceMood') {
          const lower = rawVal.toLowerCase();
          const nextMood: VoiceMood =
            lower.includes('girl') || lower.includes('love') || lower.includes('gf')
              ? 'girlfriend'
              : lower.includes('friend') || lower.includes('buddy')
                ? 'friend'
                : 'assistant';
          await handleUpdateProfile({ settings: { ...profile.settings, voiceMood: nextMood } });
          results.push({ ok: true, note: `Voice Mood → ${nextMood}` });
        } else if (key.startsWith('tool_')) {
          const toolKey = key.replace('tool_', '') as keyof typeof enabledTools;
          if (toolKey in enabledTools) {
            setEnabledTools((prev) => ({ ...prev, [toolKey]: boolVal }));
            results.push({ ok: true, note: `Tool ${toolKey} → ${boolVal ? 'ON' : 'OFF'}` });
          }
        }
      } else if (act.type === 'ui_click') {
        const label = String(act.payload.targetLabel || '').trim().toLowerCase();
        if (label) {
          const candidates = Array.from(
            document.querySelectorAll<HTMLElement>('button, a, [role="button"], [role="tab"]')
          ).filter((el) => el.offsetParent !== null && !el.hasAttribute('disabled'));
          const exact = candidates.find((el) => {
            const txt = (el.textContent || '').trim().toLowerCase();
            const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
            const title = (el.getAttribute('title') || '').trim().toLowerCase();
            return txt === label || aria === label || title === label;
          });
          const partial =
            exact ||
            candidates.find((el) => {
              const txt = (el.textContent || '').trim().toLowerCase();
              const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
              const title = (el.getAttribute('title') || '').trim().toLowerCase();
              return txt.includes(label) || aria.includes(label) || title.includes(label);
            });
          if (partial) {
            partial.click();
            results.push({
              ok: true,
              type: 'ui_click',
              note: `Clicked: "${(partial.textContent || partial.getAttribute('aria-label') || label).trim().slice(0, 32)}"`,
            });
          } else {
            results.push({
              ok: false,
              type: 'ui_click',
              note: `Control not found: "${label}"`,
              error: `UI button/control matching "${label}" was not visible on the current screen.`,
            });
          }
        }
      } else if (act.type === 'pc_action') {
        const actionName = String(act.payload.action || 'tasklist');
        const cmdText = act.payload.cmd ? String(act.payload.cmd) : undefined;
        const pcRes = await executeLocalPcBridgeAction({
          action: actionName,
          cmd: cmdText,
          x: typeof act.payload.x === 'number' ? act.payload.x : undefined,
          y: typeof act.payload.y === 'number' ? act.payload.y : undefined,
          content: act.payload.content ? String(act.payload.content) : undefined,
          keys: Array.isArray(act.payload.keys) ? act.payload.keys.map(String) : undefined,
        });
        const traceEntry: AgentTraceStep = {
          agent: 'coder',
          action: pcRes.ok ? `Desktop PC: ${actionName}` : `PC Action Failed (${actionName})`,
          detail: pcRes.output.slice(0, 140),
          timestamp: new Date().toLocaleTimeString(),
        };
        setAgentTraces((prev) => [traceEntry, ...prev].slice(0, 60));
        if (!pcRes.ok) {
          setPcControlOpen(true);
        }
        results.push({
          ok: pcRes.ok,
          type: 'pc_action',
          note: pcRes.ok ? `PC ${actionName}: ${pcRes.output.slice(0, 90)}` : `PC ${actionName} failed`,
          error: pcRes.ok ? undefined : pcRes.output,
        });
      } else if (act.type === 'plugin') {
        const inp: Omit<PluginSkillItem, 'id' | 'createdAtMs' | 'updatedAtMs'> = {
          name: String(act.payload.name || 'Custom Skill'),
          description: String(act.payload.description || 'Added by Zara OS'),
          triggerPrompt: act.payload.triggerPrompt
            ? String(act.payload.triggerPrompt)
            : undefined,
          code: act.payload.code ? String(act.payload.code) : undefined,
          codeLang:
            act.payload.codeLang === 'python'
              ? 'python'
              : act.payload.codeLang === 'js' || act.payload.codeLang === 'javascript'
                ? 'javascript'
                : undefined,
          testStatus:
            act.payload.testStatus === 'passed' ||
            act.payload.testStatus === 'failed' ||
            act.payload.testStatus === 'untested'
              ? act.payload.testStatus
              : undefined,
          lastOutput: act.payload.lastOutput ? String(act.payload.lastOutput) : undefined,
          category: 'custom',
          enabled: true,
        };
        if (firebaseUser) {
          const created = await createPlugin(firebaseUser.uid, inp);
          setPlugins((prev) => [created, ...prev]);
        } else {
          const now = Date.now();
          setPlugins((prev) => [
            { ...inp, id: `plg_${now}`, createdAtMs: now, updatedAtMs: now },
            ...prev,
          ]);
        }
        results.push({ ok: true, note: `Created skill: ${inp.name}` });
      } else if (act.type === 'macro') {
        const macroKey = String(act.payload.macroName || act.payload.macroNameOrId || '');
        const matchMacro = macros.find(
          (m) =>
            m.id.toLowerCase() === macroKey.toLowerCase() ||
            m.name.toLowerCase().includes(macroKey.toLowerCase())
        );
        if (matchMacro) {
          void executeMacro(matchMacro);
          results.push({ ok: true, note: `Replaying macro: ${matchMacro.name}` });
        } else {
          results.push({ ok: false, note: `Macro missing`, error: `Macro "${macroKey}" does not exist.` });
        }
      } else if (act.type === 'expense') {
        const newExp: ExpenseItem = {
          id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          merchant: String(act.payload.merchant || 'Receipt'),
          category: String(act.payload.category || 'Other'),
          amount: Number(act.payload.amount || 0),
          currency: String(act.payload.currency || 'USD'),
          date: String(act.payload.date || act.payload.dateIso || new Date().toISOString().slice(0, 10)),
          notes: act.payload.notes ? String(act.payload.notes) : undefined,
          createdAtMs: Date.now(),
        };
        setExpenses((prev) => [newExp, ...prev]);
        results.push({ ok: true, note: `Logged expense: ${newExp.merchant} (${newExp.amount} ${newExp.currency})` });
      } else if (act.type === 'workflow') {
        if (act.payload.mode === 'create') {
          const createdWf = handleCreateWorkflow({
            title: String(act.payload.title || 'Auto Workflow'),
            description: String(act.payload.description || 'Created via Zara chat'),
            agent: (act.payload.agent as AgentSpecialty) || 'research',
            prompt: String(act.payload.prompt || fallbackPrompt),
            intervalSec: Number(act.payload.intervalSec || 60),
          });
          results.push({ ok: true, note: `Created workflow: ${createdWf.title}` });
        } else {
          const wfId = String(act.payload.workflowId || 'wf_diagnostics');
          const matchWf =
            workflows.find((w) => w.id === wfId) ||
            workflows.find((w) => w.title.toLowerCase().includes(wfId.toLowerCase()));
          if (matchWf) {
            setSection('automation');
            void handleRunWorkflow(matchWf);
            results.push({ ok: true, note: `Triggered workflow: ${matchWf.title}` });
          } else {
            results.push({ ok: false, note: `Workflow not found`, error: `Workflow "${wfId}" was not found.` });
          }
        }
      } else if (act.type === 'clear_chat') {
        const mode = String(act.payload.mode || 'current_chat');
        const threadKey = act.payload.threadIdOrTitle ? String(act.payload.threadIdOrTitle) : undefined;
        await clearChatHistoryAction(mode, threadKey);
        results.push({ ok: true, note: mode === 'all_chats' ? 'Cleared all chat history' : 'Cleared chat history' });
      } else if (act.type === 'manage_data') {
        const targetType = String(act.payload.targetType || 'memory');
        const action = String(act.payload.action || 'delete');
        const matchKey = act.payload.matchIdOrTitle ? String(act.payload.matchIdOrTitle) : undefined;
        const deletedNote = await manageWorkspaceDataAction(targetType, action, matchKey);
        results.push({ ok: true, note: deletedNote });
      } else if (act.type === 'person_scan') {
        setFaceScanDraft({
          name: act.payload.name ? String(act.payload.name) : '',
          role: (act.payload.role as PersonRole) || 'friend',
          relationship: act.payload.relationship ? String(act.payload.relationship) : '',
          notes: act.payload.notes ? String(act.payload.notes) : '',
          canCommand: Boolean(act.payload.canCommand),
          nonce: Date.now(),
        });
        setFaceVisionOpen(true);
        results.push({ ok: true, note: 'Opened Face Scanner for enrollment' });
      } else if (act.type === 'person_identify') {
        setFaceScanDraft({ autoIdentify: true, nonce: Date.now() });
        setFaceVisionOpen(true);
        results.push({ ok: true, note: 'Activated Live Face Recognition Scanner' });
      } else if (act.type === 'person_info') {
        const rawKey = String(act.payload.personName || '').trim().toLowerCase();
        const infoFact = String(act.payload.infoFact || '').trim();
        const matchedPerson =
          rawKey === 'current' || !rawKey
            ? activeCameraPerson?.person || knownPeople[0]
            : knownPeople.find((p) => p.name.toLowerCase().includes(rawKey));
        if (matchedPerson && infoFact) {
          const mergedNotes = matchedPerson.notes ? `${matchedPerson.notes} | ${infoFact}` : infoFact;
          await updateKnownPersonItem(matchedPerson.id, { notes: mergedNotes });
          await addMemoryItem({
            content: `${matchedPerson.name}: ${infoFact}`,
            category: 'other',
            topic: `Person · ${matchedPerson.name}`,
          });
          results.push({ ok: true, note: `Saved info for ${matchedPerson.name}` });
        } else {
          results.push({
            ok: false,
            note: 'Person info update failed',
            error: 'No matching remembered person found yet—scan their face first.',
          });
        }
      } else if (act.type === 'person_command_access') {
        const rawKey = String(act.payload.personName || '').trim().toLowerCase();
        const canCmd = Boolean(act.payload.canCommand);
        const matchedPerson =
          rawKey === 'current' || !rawKey
            ? activeCameraPerson?.person || knownPeople[0]
            : knownPeople.find((p) => p.name.toLowerCase().includes(rawKey));
        if (matchedPerson) {
          await updateKnownPersonItem(matchedPerson.id, { canCommand: canCmd });
          results.push({
            ok: true,
            note: `${matchedPerson.name} command access -> ${canCmd ? 'AUTHORIZED' : 'REVOKED'}`,
          });
        } else {
          results.push({
            ok: false,
            note: 'Command permission update failed',
            error: `Could not find person "${rawKey}" in People Memory.`,
          });
        }
      }
    }
    return results;
  };

  const clearChatHistoryAction = async (mode: string, threadIdOrTitle?: string) => {
    if (mode === 'all_chats') {
      if (firebaseUser) {
        const idsToRemove = conversations.map((c) => c.id);
        if (conversationId && !idsToRemove.includes(conversationId)) idsToRemove.push(conversationId);
        await Promise.all(
          idsToRemove.map((id) => deleteConversationWithMessages(firebaseUser.uid, id).catch(() => undefined))
        );
        const freshId = await ensureDefaultConversation(
          firebaseUser.uid,
          profile.language,
          profile.settings.teamMode ? 'team' : 'solo'
        );
        const freshConvs = await fetchConversations(firebaseUser.uid);
        setConversations(freshConvs);
        setConversationId(freshId);
      } else {
        const freshId = 'guest_default';
        setGuestThreads({ [freshId]: [] });
        setConversations([
          {
            id: freshId,
            title: profile.language === 'bn' ? 'প্রধান সেশন' : 'Primary Session',
            mode: profile.settings.teamMode ? 'team' : 'solo',
            language: profile.language,
            messageCount: 0,
            updatedAtMs: Date.now(),
          },
        ]);
        setConversationId(freshId);
      }
      setMessages([]);
      setGlobalLastReply('');
      return;
    }

    if (mode === 'delete_thread') {
      const key = (threadIdOrTitle || '').toLowerCase();
      const targetConv = key
        ? conversations.find((c) => c.id.toLowerCase() === key || c.title.toLowerCase().includes(key))
        : conversations.find((c) => c.id === conversationId);
      const targetId = targetConv?.id || conversationId;
      if (firebaseUser && targetId) {
        await deleteConversationWithMessages(firebaseUser.uid, targetId).catch(() => undefined);
        let remaining = await fetchConversations(firebaseUser.uid);
        if (remaining.length === 0) {
          const freshId = await ensureDefaultConversation(
            firebaseUser.uid,
            profile.language,
            profile.settings.teamMode ? 'team' : 'solo'
          );
          remaining = await fetchConversations(firebaseUser.uid);
          setConversations(remaining);
          setConversationId(freshId);
          setMessages([]);
        } else {
          setConversations(remaining);
          if (targetId === conversationId) {
            const nextId = remaining[0].id;
            setConversationId(nextId);
            const nextMsgs = await fetchConversationMessages(firebaseUser.uid, nextId);
            setMessages(nextMsgs);
          }
        }
      } else {
        const remaining = conversations.filter((c) => c.id !== targetId);
        setGuestThreads((prev) => {
          const copy = { ...prev };
          delete copy[targetId];
          return copy;
        });
        if (remaining.length === 0) {
          const freshId = `guest_${Date.now()}`;
          setConversations([
            {
              id: freshId,
              title: profile.language === 'bn' ? 'প্রধান সেশন' : 'Primary Session',
              mode: profile.settings.teamMode ? 'team' : 'solo',
              language: profile.language,
              messageCount: 0,
              updatedAtMs: Date.now(),
            },
          ]);
          setConversationId(freshId);
          setMessages([]);
        } else {
          setConversations(remaining);
          if (targetId === conversationId) {
            setConversationId(remaining[0].id);
            setMessages(guestThreads[remaining[0].id] || []);
          }
        }
      }
      setGlobalLastReply('');
      return;
    }

    // Default: current_chat
    if (firebaseUser && conversationId) {
      await clearConversationMessages(firebaseUser.uid, conversationId).catch(() => undefined);
    }
    setGuestThreads((prev) => ({ ...prev, [conversationId]: [] }));
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId ? { ...c, messageCount: 0, lastMessagePreview: '' } : c
      )
    );
    setMessages([]);
    setGlobalLastReply('');
  };

  const manageWorkspaceDataAction = async (
    targetType: string,
    action: string,
    matchIdOrTitle?: string
  ): Promise<string> => {
    const key = (matchIdOrTitle || '').trim().toLowerCase();
    const isClearAll = action === 'clear_all' || !key;

    if (targetType === 'memory' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? memories
        : memories.filter(
            (m) =>
              m.id.toLowerCase() === key ||
              m.topic.toLowerCase().includes(key) ||
              m.content.toLowerCase().includes(key)
          );
      setMemories((prev) => prev.filter((m) => !targets.some((t) => t.id === m.id)));
      if (firebaseUser) {
        await Promise.all(targets.map((m) => removeMemory(firebaseUser.uid, m.id).catch(() => undefined)));
      }
      if (targetType === 'memory') return `Deleted ${targets.length} memory node(s)`;
    }

    if (targetType === 'task' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? tasks
        : tasks.filter(
            (tk) =>
              tk.id.toLowerCase() === key ||
              tk.title.toLowerCase().includes(key) ||
              tk.prompt.toLowerCase().includes(key)
          );
      setTasks((prev) => prev.filter((tk) => !targets.some((t) => t.id === tk.id)));
      if (firebaseUser) {
        await Promise.all(targets.map((tk) => removeTask(firebaseUser.uid, tk.id).catch(() => undefined)));
      }
      if (targetType === 'task') return `Deleted ${targets.length} task(s)`;
    }

    if (targetType === 'file' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? files
        : files.filter((f) => f.id.toLowerCase() === key || f.name.toLowerCase().includes(key));
      setFiles((prev) => prev.filter((f) => !targets.some((t) => t.id === f.id)));
      if (firebaseUser) {
        await Promise.all(targets.map((f) => removeFileRecord(firebaseUser.uid, f.id).catch(() => undefined)));
      }
      if (targetType === 'file') return `Deleted ${targets.length} file(s)`;
    }

    if (targetType === 'site' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? sites
        : sites.filter((s) => s.id.toLowerCase() === key || s.title.toLowerCase().includes(key));
      setSites((prev) => prev.filter((s) => !targets.some((t) => t.id === s.id)));
      if (firebaseUser) {
        await Promise.all(targets.map((s) => removeSiteRecord(firebaseUser.uid, s.id).catch(() => undefined)));
      }
      if (targetType === 'site') return `Deleted ${targets.length} site(s)`;
    }

    if (targetType === 'business' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? businessRecords
        : businessRecords.filter(
            (b) =>
              b.id.toLowerCase() === key ||
              b.name.toLowerCase().includes(key) ||
              (b.notes || '').toLowerCase().includes(key)
          );
      setBusinessRecords((prev) => prev.filter((b) => !targets.some((t) => t.id === b.id)));
      if (firebaseUser) {
        await Promise.all(targets.map((b) => removeBusinessRecord(firebaseUser.uid, b.id).catch(() => undefined)));
      }
      if (targetType === 'business') return `Deleted ${targets.length} business record(s)`;
    }

    if (targetType === 'plugin' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? plugins
        : plugins.filter((p) => p.id.toLowerCase() === key || p.name.toLowerCase().includes(key));
      setPlugins((prev) => prev.filter((p) => !targets.some((t) => t.id === p.id)));
      if (firebaseUser) {
        await Promise.all(targets.map((p) => removePlugin(firebaseUser.uid, p.id).catch(() => undefined)));
      }
      if (targetType === 'plugin') return `Deleted ${targets.length} plugin(s)`;
    }

    if (targetType === 'workflow' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? workflows
        : workflows.filter((w) => w.id.toLowerCase() === key || w.title.toLowerCase().includes(key));
      setWorkflows((prev) => prev.filter((w) => !targets.some((t) => t.id === w.id)));
      if (targetType === 'workflow') return `Deleted ${targets.length} workflow(s)`;
    }

    if (targetType === 'macro' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? macros
        : macros.filter((m) => m.id.toLowerCase() === key || m.name.toLowerCase().includes(key));
      setMacros((prev) => prev.filter((m) => !targets.some((t) => t.id === m.id)));
      if (targetType === 'macro') return `Deleted ${targets.length} macro(s)`;
    }

    if (targetType === 'expense' || targetType === 'all_workspace') {
      const targets = isClearAll
        ? expenses
        : expenses.filter((e) => e.id.toLowerCase() === key || e.merchant.toLowerCase().includes(key));
      setExpenses((prev) => prev.filter((e) => !targets.some((t) => t.id === e.id)));
      if (targetType === 'expense') return `Deleted ${targets.length} expense(s)`;
    }

    if (targetType === 'agent_traces' || targetType === 'all_workspace') {
      setAgentTraces([]);
      if (targetType === 'agent_traces') return 'Cleared agent activity logs';
    }

    if (targetType === 'all_workspace') {
      await clearChatHistoryAction('all_chats');
      return 'Cleared entire workspace & chat history';
    }
    return `Updated ${targetType}`;
  };

  const executeMacro = async (macroOrId: MacroItem | string) => {
    const mac =
      typeof macroOrId === 'string' ? macros.find((m) => m.id === macroOrId) : macroOrId;
    if (!mac) return;
    setMacros((prev) =>
      prev.map((m) =>
        m.id === mac.id ? { ...m, runCount: m.runCount + 1, lastRunAtMs: Date.now() } : m
      )
    );
    for (const step of mac.steps) {
      if (step.kind === 'navigate' && typeof step.payload.target === 'string') {
        setSection(step.payload.target as WorkspaceSection);
      } else if (step.kind === 'chat' && typeof step.payload.message === 'string') {
        await handleSendMessageRef.current(step.payload.message);
      } else if (step.kind === 'pc' && typeof step.payload.action === 'string') {
        await executeLocalPcBridgeAction({
          action: step.payload.action,
          cmd: typeof step.payload.cmd === 'string' ? step.payload.cmd : undefined,
        });
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  };

  const handleAiGenerateSkill = async (prompt: string) => {
    await handleSendMessage(
      `Use generate_and_run_skill to write clean runnable JavaScript code, test it in the sandbox, and save it as a skill for this request: ${prompt}`
    );
  };

  const handleTestSkill = async (skillId: string) => {
    const plg = plugins.find((p) => p.id === skillId);
    if (!plg?.code) return;
    try {
      const res = await fetch('/api/ai/test-skill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: plg.code, language: plg.codeLang || 'js' }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        status?: 'passed' | 'failed';
        output?: string;
      };
      setPlugins((prev) =>
        prev.map((p) =>
          p.id === skillId
            ? {
                ...p,
                testStatus: data.status || (data.ok ? 'passed' : 'failed'),
                lastOutput: data.output || '',
                updatedAtMs: Date.now(),
              }
            : p
        )
      );
    } catch {
      setPlugins((prev) =>
        prev.map((p) =>
          p.id === skillId ? { ...p, testStatus: 'failed', lastOutput: 'Network error testing skill' } : p
        )
      );
    }
  };

  const handleAnswerTaskQuestion = async (taskId: string, answer: string) => {
    const tk = tasks.find((tItem) => tItem.id === taskId);
    if (!tk) return;
    setTasks((prev) =>
      prev.map((item) =>
        item.id === taskId
          ? {
              ...item,
              status: 'in_progress',
              userAnswer: answer,
              questionForUser: undefined,
              currentStep: `Resuming with user input: ${answer.slice(0, 60)}`,
              progressPct: Math.max(item.progressPct ?? 50, 65),
            }
          : item
      )
    );
      if (firebaseUser) {
      await updateTaskStatus(firebaseUser.uid, taskId, 'in_progress');
    }
    sessionMonitoredTaskIdsRef.current.add(taskId);
    await handleSendMessage(
      `Resume paused job "${tk.title}" (taskId: ${tk.id}). User answered your question "${tk.questionForUser || ''}" with: "${answer}". Complete the job and call complete_agent_task with status="completed".`
    );
  };

  const handleRunWorkflow = async (wf: AutomationWorkflow) => {
    if (runningWorkflowIdsRef.current.has(wf.id)) return;
    runningWorkflowIdsRef.current.add(wf.id);
    setWorkflows((prev) =>
      prev.map((w) => (w.id === wf.id ? { ...w, lastStatus: 'Running' } : w))
    );
    try {
      const createdTask = await addTaskItem({
        title: `[Workflow] ${wf.title}`,
        prompt: wf.prompt,
        assignedAgent: wf.agent,
        runNow: true,
      });
      const ok = createdTask.status === 'completed';
      setWorkflows((prev) =>
        prev.map((w) =>
          w.id === wf.id
            ? {
                ...w,
                runCount: w.runCount + 1,
                lastStatus: ok ? 'Success' : 'Error',
                lastRunTime: new Date().toLocaleTimeString(),
              }
            : w
        )
      );
    } finally {
      runningWorkflowIdsRef.current.delete(wf.id);
    }
  };

  const addTaskItem = async (input: {
    title: string;
    prompt: string;
    assignedAgent: AgentSpecialty;
    status?: TaskStatus;
    resultSummary?: string;
    progressPct?: number;
    currentStep?: string;
    questionForUser?: string;
    runNow?: boolean;
  }): Promise<AgentTaskItem> => {
    let created: AgentTaskItem;
    const status = input.status || (input.runNow ? 'in_progress' : 'queued');
    if (firebaseUser) {
      created = await createTask(firebaseUser.uid, {
        title: input.title,
        prompt: input.prompt,
        assignedAgent: input.assignedAgent,
        status,
        resultSummary: input.resultSummary,
      });
      created = {
        ...created,
        progressPct: input.progressPct,
        currentStep: input.currentStep,
        questionForUser: input.questionForUser,
      };
    } else {
      const now = Date.now();
      created = {
        id: `task_${now}_${Math.random().toString(36).slice(2, 6)}`,
        title: input.title,
        prompt: input.prompt,
        assignedAgent: input.assignedAgent,
        status,
        resultSummary: input.resultSummary,
        progressPct: input.progressPct,
        currentStep: input.currentStep,
        questionForUser: input.questionForUser,
        createdAtMs: now,
        updatedAtMs: now,
      };
    }
    if (input.runNow) {
      runningTaskIdsRef.current.add(created.id);
      addMonitoredTaskId(created.id);
      announceTaskStart(input.title, input.assignedAgent);
    } else if (status === 'queued' || status === 'in_progress') {
      sessionMonitoredTaskIdsRef.current.add(created.id);
      addMonitoredTaskId(created.id);
      announceTaskStart(input.title, input.assignedAgent);
    }
    setTasks((prev) => [created, ...prev]);

    if (input.runNow) {
      try {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: `[Specialist Agent: ${input.assignedAgent}] [Autonomous Task Execution — deliver a complete structured report with Summary, Steps Done, Result, and Next Step.] Execute task "${input.title}": ${input.prompt}`,
            personaId: profile.activePersona,
            personaPrompt: activePersonaDef.systemPrompt,
            voiceMood: profile.settings.voiceMood || 'assistant',
            language: profile.language,
            teamMode: false,
            incognitoMode: profile.settings.incognitoMode,
            autoSaveMemory: profile.settings.autoSaveMemory,
            memories: memories.slice(0, 15).map((m) => ({
              category: m.category,
              topic: m.topic,
              content: m.content,
            })),
            activePlugins: plugins
              .filter((p) => p.enabled)
              .map((p) => ({
                name: p.name,
                description: p.description,
                triggerPrompt: p.triggerPrompt,
              })),
            enabledTools,
            workspaceSummary: buildWorkspaceSummary(),
            ...aiEngineConfig,
          }),
        });
        const data = (await res.json()) as {
          reply?: string;
          error?: string;
          actions?: Array<{ type: string; payload: Record<string, unknown> }>;
          agentTrace?: AgentTraceStep[];
        };
        if (data.agentTrace && data.agentTrace.length > 0) {
          setAgentTraces((prev) => [...data.agentTrace!, ...prev].slice(0, 60));
        }
        const actionResults = data.actions
          ? await applyServerActions(
              data.actions.filter(
                (a) => a.type !== 'task' && a.type !== 'navigate' && a.type !== 'ui_click'
              ),
              input.prompt
            )
          : [];
        const failedAction = actionResults.find((r) => !r.ok);
        const toolNotes = actionResults.map((r) => (r.ok ? r.note : `✗ ${r.error || r.note}`));
        const traceNotes = (data.agentTrace || []).map((st) => `${st.action}: ${st.detail}`);
        const stepsDone = [...toolNotes, ...traceNotes].slice(0, 6);
        const finalStatus: TaskStatus = res.ok && !failedAction ? 'completed' : 'failed';
        const baseSummary = data.reply || data.error || 'Task finished.';
        const summary =
          toolNotes.length > 0 ? `${baseSummary}\n[Actions: ${toolNotes.join(' · ')}]` : baseSummary;
        created = {
          ...created,
          status: finalStatus,
          progressPct: 100,
          currentStep: finalStatus === 'completed' ? 'Verified Complete ✓' : 'Failed',
          resultSummary: summary,
        };
        setTasks((prev) =>
          prev.map((tk) => (tk.id === created.id ? created : tk))
        );
        if (firebaseUser) {
          await updateTaskStatus(firebaseUser.uid, created.id, finalStatus, summary);
        }
        pushLiveTaskUpdateToChat(
          input.title,
          input.assignedAgent,
          baseSummary,
          finalStatus === 'completed',
          { steps: stepsDone }
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Execution Error';
        created = { ...created, status: 'failed', currentStep: 'Execution Error', resultSummary: errMsg };
        setTasks((prev) =>
          prev.map((tk) =>
            tk.id === created.id
              ? { ...tk, status: 'failed', currentStep: 'Execution Error', resultSummary: errMsg }
              : tk
          )
        );
        pushLiveTaskUpdateToChat(input.title, input.assignedAgent, errMsg, false);
      } finally {
        runningTaskIdsRef.current.delete(created.id);
        removeMonitoredTaskId(created.id);
      }
    }
    return created;
  };

  // Helper: safe user display name (never uses hardcoded "Commander")
  const getSafeUserName = (): string => {
    const raw = (profile.displayName || '').trim();
    if (!raw || /^(commander|কমান্ডার|user)$/i.test(raw)) return '';
    return raw;
  };

  const getAutonomousFemalePersona = (): PersonaId =>
    profile.activePersona === 'friday' ? 'friday' : 'maya';

  const trimForNaturalSpeech = (rawText: string, maxChars = 360): string => {
    const cleaned = rawText
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*#_`>•|[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length <= maxChars) return cleaned;
    const slice = cleaned.slice(0, maxChars);
    const lastStop = Math.max(slice.lastIndexOf('।'), slice.lastIndexOf('.'), slice.lastIndexOf('!'), slice.lastIndexOf('?'));
    return lastStop > 80 ? slice.slice(0, lastStop + 1).trim() : `${slice.trim()}...`;
  };

  const queueAutonomousSpeech = (spokenText: string, forcePersona?: PersonaId) => {
    const clean = trimForNaturalSpeech(spokenText, 380);
    if (!clean) return;
    if (!fullAutomationEnabledRef.current && !globalVoiceActiveRef.current) return;
    if (liveWsRef.current || isTtsPlayingRef.current) return;
    const targetPersona: PersonaId = forcePersona || getAutonomousFemalePersona();
    const userHasInteracted = Boolean(
      (navigator as unknown as { userActivation?: { hasBeenActive?: boolean } }).userActivation
        ?.hasBeenActive
    );
    if (!userHasInteracted) {
      pendingAutoSpeechRef.current = { text: clean, personaId: targetPersona };
      return;
    }
    pendingAutoSpeechRef.current = null;
    unlockAudioPlayback();
    void speakGlobalReply(clean, targetPersona);
  };

  const announceTaskStart = (title: string, agent: string) => {
    const safeName = getSafeUserName();
    const isBn = profile.language === 'bn';
    const startLine = isBn
      ? `${safeName ? `${safeName}, ` : ''}আমি "${title}" কাজটি (@${agent}) এখন শুরু করেছি। শেষ হলে নিজেই বিস্তারিত রিপোর্ট জানাচ্ছি।`
      : `${safeName ? `${safeName}, ` : ''}I have started "${title}" (@${agent}). I will automatically report back with full details once it finishes.`;
    setGlobalLastReply(`${PERSONAS[getAutonomousFemalePersona()].name}: ${startLine}`);
    if (fullAutomationEnabledRef.current) {
      queueAutonomousSpeech(startLine, getAutonomousFemalePersona());
    }
  };

  // Autonomous Live Background Task Monitor & Proactive Auto-Reporter
  const pushLiveTaskUpdateToChat = (
    title: string,
    agent: string,
    reportText: string,
    ok: boolean,
    meta?: { steps?: string[]; nextStep?: string }
  ) => {
    const isBn = profile.language === 'bn';
    const safeName = getSafeUserName();
    const header = ok
      ? isBn
        ? `✅ **[স্বয়ংক্রিয় রিপোর্ট — সম্পন্ন: ${title}]**`
        : `✅ **[Autonomous Report — Completed: ${title}]**`
      : isBn
        ? `⚠️ **[স্বয়ংক্রিয় রিপোর্ট — ব্যর্থ: ${title}]**`
        : `⚠️ **[Autonomous Report — Failed: ${title}]**`;
    const metaLine = isBn
      ? `অবস্থা: ${ok ? 'সফলভাবে সম্পন্ন ✓' : 'সমস্যা হয়েছে ✗'} · এজেন্ট: @${agent}`
      : `Status: ${ok ? 'Completed & Verified ✓' : 'Failed ✗'} · Agent: @${agent}`;
    const stepsBlock =
      meta?.steps && meta.steps.length > 0
        ? `\n\n${isBn ? '**সম্পন্ন ধাপসমূহ:**' : '**Steps Done:**'}\n${meta.steps.map((s) => `- ${s}`).join('\n')}`
        : '';
    const resultBlock = `\n\n${isBn ? '**ফলাফল:**' : '**Result:**'}\n${reportText.trim()}`;
    const nextLine = meta?.nextStep
      ? `\n\n${isBn ? '**পরবর্তী প্রস্তাব:**' : '**Next Step:**'} ${meta.nextStep}`
      : ok
        ? isBn
          ? '\n\nআরও কোনো কাজ থাকলে বলুন, আমি নিজেই চালিয়ে দেব।'
          : '\n\nLet me know if you want me to run the next step automatically.'
        : isBn
          ? '\n\nআমি কি এই কাজটি আবার চেষ্টা করবো?'
          : '\n\nWould you like me to retry this task?';
    const fullText = `${header}\n${metaLine}${stepsBlock}${resultBlock}${nextLine}`;
    const msgId = `msg_auto_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const femaleHostName = PERSONAS[getAutonomousFemalePersona()].name;
    setMessages((prev) => [
      ...prev,
      {
        id: msgId,
        role: 'assistant',
        agentName: `${femaleHostName} (@${agent})`,
        text: fullText,
        toolSummary: ok ? `✓ Auto-Reported Complete: ${title}` : `✗ Auto-Reported Failed: ${title}`,
        createdAtMs: Date.now(),
      },
    ]);
    setGlobalLastReply(`${femaleHostName}: ${trimForNaturalSpeech(reportText, 160)}`);
    lastProactiveAtRef.current = Date.now();
    if (fullAutomationEnabledRef.current || globalVoiceActiveRef.current) {
      const spokenPrefix = isBn
        ? `${safeName ? `${safeName}, ` : ''}"${title}" কাজটি ${ok ? 'সফলভাবে সম্পন্ন হয়েছে।' : 'সম্পন্ন করা যায়নি।'}`
        : `${safeName ? `${safeName}, ` : ''}the task "${title}" ${ok ? 'has been completed successfully.' : 'could not be completed.'}`;
      queueAutonomousSpeech(
        `${spokenPrefix} ${trimForNaturalSpeech(reportText, 240)}`,
        getAutonomousFemalePersona()
      );
    }
    if (firebaseUser && conversationId) {
      void appendChatMessage(firebaseUser.uid, conversationId, {
        role: 'assistant',
        agentName: femaleHostName,
        text: fullText,
        toolSummary: ok ? `✓ Auto-Reported Complete: ${title}` : `✗ Auto-Reported Failed: ${title}`,
      });
    }
  };

  useEffect(() => {
    const pendingTasks = tasks.filter(
      (tk) =>
        (tk.status === 'queued' || tk.status === 'in_progress') &&
        sessionMonitoredTaskIdsRef.current.has(tk.id) &&
        !runningTaskIdsRef.current.has(tk.id)
    );
    if (pendingTasks.length === 0) return;

    for (const tk of pendingTasks) {
      runningTaskIdsRef.current.add(tk.id);
      sessionMonitoredTaskIdsRef.current.delete(tk.id);
      void (async () => {
        try {
          setTasks((prev) =>
            prev.map((item) =>
              item.id === tk.id
                ? { ...item, status: 'in_progress', progressPct: 25, currentStep: 'Executing & Monitoring...' }
                : item
            )
          );
          if (firebaseUser) {
            void updateTaskStatus(firebaseUser.uid, tk.id, 'in_progress');
          }

          const progressTimer = window.setInterval(() => {
            setTasks((prev) =>
              prev.map((item) =>
                item.id === tk.id && item.status === 'in_progress'
                  ? {
                      ...item,
                      progressPct: Math.min(88, (item.progressPct ?? 25) + 18),
                      currentStep: 'Verifying live output...',
                    }
                  : item
              )
            );
          }, 2200);

          const res = await fetch('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `[Specialist Agent: ${tk.assignedAgent}] [Background Task Execution ONLY — answer the prompt accurately and deliver the result. Do NOT navigate screens, click UI buttons, open Face Scanner, or wipe chat.] Task "${tk.title}": ${tk.prompt}`,
              personaId: profile.activePersona,
              personaPrompt: activePersonaDef.systemPrompt,
              voiceMood: profile.settings.voiceMood || 'assistant',
              language: profile.language,
              teamMode: false,
              incognitoMode: profile.settings.incognitoMode,
              autoSaveMemory: profile.settings.autoSaveMemory,
              memories: memories.slice(0, 12).map((m) => ({
                category: m.category,
                topic: m.topic,
                content: m.content,
              })),
              enabledTools,
              workspaceSummary: buildWorkspaceSummary(),
              ...aiEngineConfig,
            }),
          });
          window.clearInterval(progressTimer);

          const data = (await res.json()) as {
            reply?: string;
            error?: string;
            actions?: Array<{ type: string; payload: Record<string, unknown> }>;
            agentTrace?: AgentTraceStep[];
          };
          if (data.agentTrace?.length) {
            setAgentTraces((prev) => [...data.agentTrace!, ...prev].slice(0, 60));
          }
          const actionResults = data.actions
            ? await applyServerActionsRef.current(
                data.actions.filter(
                  (a) =>
                    a.type !== 'task' &&
                    a.type !== 'task_update' &&
                    a.type !== 'navigate' &&
                    a.type !== 'ui_click' &&
                    a.type !== 'clear_chat' &&
                    a.type !== 'person_scan' &&
                    a.type !== 'person_identify'
                ),
                tk.prompt
              )
            : [];
          const failedAct = actionResults.find((r) => !r.ok);
          const ok = res.ok && !failedAct;
          const finalStatus: TaskStatus = ok ? 'completed' : 'failed';
          const summary = failedAct
            ? `Execution failed: ${failedAct.error || failedAct.note}`
            : data.reply || data.error || 'Task finished.';
          const stepNotes = [
            ...actionResults.map((r) => (r.ok ? r.note : `✗ ${r.error || r.note}`)),
            ...(data.agentTrace || []).map((st) => `${st.action}: ${st.detail}`),
          ].slice(0, 6);

          setTasks((prev) =>
            prev.map((item) =>
              item.id === tk.id
                ? {
                    ...item,
                    status: finalStatus,
                    progressPct: 100,
                    currentStep: ok ? 'Verified Complete ✓' : 'Failed',
                    resultSummary: summary,
                  }
                : item
            )
          );
          if (firebaseUser) {
            await updateTaskStatus(firebaseUser.uid, tk.id, finalStatus, summary);
          }
          pushLiveTaskUpdateToChat(tk.title, tk.assignedAgent, summary, ok, { steps: stepNotes });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Background monitor error';
          setTasks((prev) =>
            prev.map((item) =>
              item.id === tk.id
                ? { ...item, status: 'failed', progressPct: 100, currentStep: 'Failed', resultSummary: errMsg }
                : item
            )
          );
          pushLiveTaskUpdateToChat(tk.title, tk.assignedAgent, errMsg, false);
        } finally {
          runningTaskIdsRef.current.delete(tk.id);
          removeMonitoredTaskId(tk.id);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  // Controlled Workflow Pulse Scheduler — ONLY runs while user explicitly turns Start Auto-Pilot ON inside Automation Hub
  useEffect(() => {
    if (!workflowSchedulerRunning) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      for (const wf of workflows) {
        if (!wf.active || runningWorkflowIdsRef.current.has(wf.id)) continue;
        const last = lastWorkflowRunAtRef.current[wf.id] || 0;
        if (last === 0) {
          lastWorkflowRunAtRef.current[wf.id] = now;
          continue;
        }
        if (now - last >= Math.max(60, wf.intervalSec) * 1000) {
          lastWorkflowRunAtRef.current[wf.id] = now;
          void handleRunWorkflow(wf);
        }
      }
    }, 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowSchedulerRunning, workflows]);

  const addFileItem = async (input: Omit<GeneratedFileItem, 'id' | 'createdAtMs'>) => {
    if (firebaseUser) {
      const created = await createFileRecord(firebaseUser.uid, input);
      setFiles((prev) => [created, ...prev]);
    } else {
      setFiles((prev) => [
        { ...input, id: `file_${Date.now()}`, createdAtMs: Date.now() },
        ...prev,
      ]);
    }
  };

  const saveSiteItem = async (input: {
    id?: string;
    title: string;
    prompt: string;
    htmlCode: string;
    language: LanguageCode;
  }): Promise<GeneratedSiteItem> => {
    if (firebaseUser) {
      const saved = await saveSiteRecord(firebaseUser.uid, input);
      setSites((prev) => {
        const exists = prev.some((s) => s.id === saved.id);
        return exists ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev];
      });
      return saved;
    }
    const now = Date.now();
    const item: GeneratedSiteItem = {
      id: input.id || `site_${now}`,
      title: input.title,
      prompt: input.prompt,
      htmlCode: input.htmlCode,
      language: input.language,
      createdAtMs: now,
      updatedAtMs: now,
    };
    setSites((prev) => {
      const exists = prev.some((s) => s.id === item.id);
      return exists ? prev.map((s) => (s.id === item.id ? item : s)) : [item, ...prev];
    });
    return item;
  };

  const addBusinessItem = async (
    input: Omit<BusinessRecordItem, 'id' | 'createdAtMs' | 'updatedAtMs'>
  ) => {
    if (firebaseUser) {
      const created = await createBusinessRecord(firebaseUser.uid, input);
      setBusinessRecords((prev) => [created, ...prev]);
    } else {
      const now = Date.now();
      setBusinessRecords((prev) => [
        { ...input, id: `biz_${now}`, createdAtMs: now, updatedAtMs: now },
        ...prev,
      ]);
    }
  };

  // Core Multimodal Chat + Instant Voice/Name Routing + Tool Persistence Pipeline
  const handleSendMessage = async (
    text: string,
    image?: { base64: string; mimeType: string; previewUrl: string }
  ) => {
    lastUserActivityAtRef.current = Date.now();
    unlockAudioPlayback();
    const addressed = detectAddressedPersona(text);
    const cycledPersona = !addressed
      ? detectGenericAssistantCycle(text, activePersonaIdRef.current || profile.activePersona)
      : null;
    const switchedToId = addressed?.personaId ?? cycledPersona;
    const effectivePersonaId: PersonaId = switchedToId ?? profile.activePersona;
    const effectivePersonaDef = PERSONAS[effectivePersonaId] ?? activePersonaDef;
    const effectivePersonaPrompt =
      effectivePersonaId === 'custom' && profile.settings.customPersonaPrompt
        ? profile.settings.customPersonaPrompt
        : effectivePersonaDef.systemPrompt;

    // Zero-click instant switch when the user calls Zara, Jarvis, Friday, Venom, or Ultron by name or says "change assistant"
    if (switchedToId && switchedToId !== profile.activePersona) {
      void handleUpdateProfile({ activePersona: switchedToId });
    }

    const aiRequestText =
      addressed?.onlyNameCalled || cycledPersona
        ? `${text}\n[System: The Commander just switched active assistant to you (${effectivePersonaDef.name}). Greet in 1-2 crisp sentences as ${effectivePersonaDef.name} and ask what task you should handle.]`
        : text;

    const userMsg: ChatTurnMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      text,
      imagePreviewUrl: image?.previewUrl,
      createdAtMs: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    if (firebaseUser && conversationId) {
      void appendChatMessage(firebaseUser.uid, conversationId, {
        role: 'user',
        text,
      });
    }

    try {
      chatAbortRef.current?.abort();
      const abortCtrl = new AbortController();
      chatAbortRef.current = abortCtrl;
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortCtrl.signal,
        body: JSON.stringify({
          message: aiRequestText,
          imageBase64: image?.base64,
          imageMimeType: image?.mimeType,
          personaId: effectivePersonaId,
          personaPrompt: effectivePersonaPrompt,
          voiceMood: profile.settings.voiceMood || 'assistant',
          language: profile.language,
          teamMode: profile.settings.teamMode,
          incognitoMode: profile.settings.incognitoMode,
          autoSaveMemory: profile.settings.autoSaveMemory,
          memories: memories.slice(0, 20).map((m) => ({
            category: m.category,
            topic: m.topic,
            content: m.content,
          })),
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          activePlugins: plugins
            .filter((p) => p.enabled)
            .map((p) => ({
              name: p.name,
              description: p.description,
              triggerPrompt: p.triggerPrompt,
            })),
          enabledTools,
          workspaceSummary: buildWorkspaceSummary(),
          ...aiEngineConfig,
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        citations?: Array<{ url: string; title?: string }>;
        actions?: Array<{ type: string; payload: Record<string, unknown> }>;
        agentTrace?: AgentTraceStep[];
        pendingConfirmation?: PendingConfirmation;
        error?: string;
      };

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `msg_err_${Date.now()}`,
            role: 'assistant',
            agentName: effectivePersonaDef.name,
            text: data.error || 'Request failed.',
            createdAtMs: Date.now(),
          },
        ]);
        return;
      }

      if (data.agentTrace && data.agentTrace.length > 0) {
        setAgentTraces((prev) => [...data.agentTrace!, ...prev].slice(0, 60));
      }

      // Execute ALL internal OS actions, sub-agents, navigation, workflows & PC bridge calls
      const didClearChat = (data.actions ?? []).some(
        (a) => a.type === 'clear_chat' || (a.type === 'manage_data' && a.payload.targetType === 'all_workspace')
      );
      let actionResults = await applyServerActions(data.actions ?? [], text);

      // Direct visible multi-window PC fallback when user explicitly asks to open apps/URLs
      // but the AI model failed to emit any tool call.
      if ((data.actions ?? []).length === 0 && actionResults.length === 0) {
        const lowerMsg = text.toLowerCase();
        const wantsOpen =
          /(খুল|খুলে|চালু কর|ওপেন|open|launch|start|run)/i.test(text);
        const multiTargets: Array<{ action: string; cmd?: string; label: string }> = [];
        if (wantsOpen) {
          if (/\b(notepad|নোটপ্যাড)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'notepad', label: 'Notepad' });
          }
          if (/\b(calc|calculator|ক্যালকুলেটর)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'calc', label: 'Calculator' });
          }
          if (/\b(chrome|ক্রোম)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'chrome', label: 'Chrome' });
          }
          if (/\b(edge|msedge|এজ)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'edge', label: 'Microsoft Edge' });
          }
          if (/\b(explorer|file manager|ফাইল ম্যানেজার|ফোল্ডার)\b/i.test(lowerMsg) && !/\bcreate|বানাও|তৈরি\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'explorer', label: 'File Explorer' });
          }
          if (/\b(vs ?code|vscode|ভিএস কোড)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'code', label: 'VS Code' });
          }
          if (/\b(task ?manager|taskmgr|টাস্ক ম্যানেজার)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'taskmgr', label: 'Task Manager' });
          }
          if (/\b(cmd|command prompt|কমান্ড প্রম্পট)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'cmd_window', label: 'CMD Window' });
          }
          if (/\b(powershell|পাওয়ারশেল)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'powershell_window', label: 'PowerShell Window' });
          }
          if (/\b(terminal|টার্মিনাল)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'terminal', label: 'Terminal' });
          }
          if (/\b(youtube|ইউটিউব)\b/i.test(lowerMsg)) {
            multiTargets.push({ action: 'open_url', cmd: 'https://www.youtube.com', label: 'YouTube' });
          }
          if (/\b(google|গুগল)\b/i.test(lowerMsg) && !/google\s+(account|sync|drive|calendar)/i.test(lowerMsg)) {
            multiTargets.push({ action: 'open_url', cmd: 'https://www.google.com', label: 'Google' });
          }
        }
        if (multiTargets.length > 0) {
          const directResults: typeof actionResults = [];
          for (const tgt of multiTargets) {
            const pcRes = await executeLocalPcBridgeAction({ action: tgt.action, cmd: tgt.cmd });
            directResults.push({
              type: 'pc_bridge_action',
              ok: pcRes.ok,
              note: pcRes.ok ? `${tgt.label}: ${pcRes.output}` : `${tgt.label}`,
              error: pcRes.ok ? undefined : `${tgt.label}: ${pcRes.output}`,
            });
          }
          actionResults = directResults;
        }
      }

      const failedResults = actionResults.filter((r) => !r.ok);
      const succeededResults = actionResults.filter((r) => r.ok);
      const toolNotes = actionResults.map((r) => (r.ok ? `✓ ${r.note}` : `✗ ${r.error || r.note}`));

      const switchedAction = (data.actions ?? []).find((a) => a.type === 'persona');
      const finalPersonaId = switchedAction
        ? (String(switchedAction.payload.personaId || effectivePersonaId) as PersonaId)
        : effectivePersonaId;
      const finalPersonaName = PERSONAS[finalPersonaId]?.name || effectivePersonaDef.name;

      if (data.pendingConfirmation) {
        setPendingConfirmation(data.pendingConfirmation);
      }

      if (data.reply) {
        let verifiedReply = data.reply;

        // Truthfulness guardrail: NEVER claim an action succeeded when reality didn't execute it
        if (failedResults.length > 0) {
          const hasCriticalFailure =
            succeededResults.length === 0 || failedResults.some((f) => f.type !== 'ui_click');
          const failureSummary = failedResults
            .map((f) => `- ${f.error || f.note}`)
            .join('\n');
          const successSummary = succeededResults
            .map((s) => `- ${s.note}`)
            .join('\n');
          if (hasCriticalFailure) {
            verifiedReply =
              profile.language === 'bn'
                ? `${succeededResults.length > 0 ? `✅ যা বাস্তবে চালু হয়েছে:\n${successSummary}\n\n` : ''}⚠️ **বাস্তবে হয়নি (সত্যতা যাচাই):** নিচের কাজটি সম্পন্ন হয়নি:\n${failureSummary}`
                : `${succeededResults.length > 0 ? `✅ Actually opened/executed:\n${successSummary}\n\n` : ''}⚠️ **Not Completed (Real Verification):**\n${failureSummary}`;
          } else {
            verifiedReply +=
              profile.language === 'bn'
                ? `\n\nℹ️ [নোট]: ${failureSummary}`
                : `\n\nℹ️ [Note]: ${failureSummary}`;
          }
        } else if (succeededResults.length > 0 && (data.actions ?? []).length === 0) {
          const doneList = succeededResults.map((s) => `✓ ${s.note}`).join('\n');
          verifiedReply =
            profile.language === 'bn'
              ? `✅ সরাসরি পিসিতে ওপেন/সম্পন্ন করা হয়েছে:\n${doneList}`
              : `✅ Directly opened/executed on your PC:\n${doneList}`;
        } else if ((data.actions ?? []).length === 0 && succeededResults.length === 0) {
          const looksLikeFalseClaim =
            /(কাজ হয়ে গেছে|সম্পন্ন হয়েছে|সম্পন্ন করেছি|করে দিয়েছি|তৈরি করে দিয়েছি|বানিয়ে দিয়েছি|খুলে দিয়েছি|খুলে ফেলেছি|চালু করে দিয়েছি|বন্ধ করে দিয়েছি|সেভ করে দিয়েছি|পাঠিয়ে দিয়েছি|সার্চ করেছি|চেক করেছি|লিখে দিয়েছি|মুছে দিয়েছি|ডিলিট করে দিয়েছি|কমান্ড চালিয়েছি|i have (opened|deleted|executed|cleared|scanned|created|saved|sent|finished|completed|launched|run|ran|written|done)|task (is )?(done|completed|finished)|already (opened|created|deleted|done)|successfully (opened|created|deleted|executed|launched|saved|sent))/i.test(
              verifiedReply
            );
          const userAskedAction =
            /(ডিলিট|মুছে|delete|clear|স্ক্যান|scan|পিসি|pc|notepad|chrome|cmd|টার্মিনাল|terminal|ফোল্ডার|folder|ফাইল|file|খুল|খুলে|open|launch|create|বানাও|তৈরি|চালু|বন্ধ|close|kill|youtube|ইউটিউব|কমান্ড|command|পাঠাও|send)/i.test(
              text
            );
          if (looksLikeFalseClaim && userAskedAction) {
            verifiedReply =
              profile.language === 'bn'
                ? `⚠️ **কাজটি বাস্তবে হয়নি!** AI কোনো আসল সিস্টেম/PC কমান্ড চালায়নি — তাই শুধু মেসেজে বিশ্বাস করবেন না।\n\nকারণ: পিসি ব্রিজ (` +
                  'Zara OS Desktop .exe অথবা `Zara-OS-Assistant.bat` / `zara_pc_agent.py`) চালু না থাকলে বা কমান্ডটি স্পষ্ট না হলে সরাসরি কাজ হয় না। অনুগ্রহ করে স্পষ্ট করে বলুন (যেমন: "notepad আর chrome খুলে দাও" বা "Desktop-এ test নামে folder বানাও")।'
                : '⚠️ **No Real Action Happened!** The AI reply claimed completion, but zero real system/PC tools actually executed.\n\nMake sure Zara OS Desktop (.exe) or the local PC bridge (`Zara-OS-Assistant.bat` / `zara_pc_agent.py`) is running, and restate the command clearly (e.g., "open notepad and chrome" or "create folder test on Desktop").';
          }
        }

        const coVoices = (data.actions ?? [])
          .filter((a) => a.type === 'co_assistant_voice')
          .map((a) => {
            const rawPid = String(a.payload.assistant || 'jarvis').toLowerCase();
            const pid = (rawPid === 'zara' ? 'maya' : rawPid) as PersonaId;
            return {
              personaId: (PERSONAS[pid] ? pid : 'jarvis') as PersonaId,
              displayName: String(a.payload.displayName || PERSONAS[pid]?.name || 'Assistant'),
              text: String(a.payload.reply || ''),
            };
          })
          .filter((cv) => cv.text.trim().length > 0);

        const coMessages: ChatTurnMessage[] = coVoices.map((cv, idx) => ({
          id: `msg_co_${Date.now()}_${idx}`,
          role: 'assistant',
          agentName: cv.displayName,
          text: cv.text,
          createdAtMs: Date.now() + idx,
        }));

        const botMsg: ChatTurnMessage = {
          id: `msg_a_${Date.now() + coVoices.length + 1}`,
          role: 'assistant',
          agentName: finalPersonaName,
          text: verifiedReply,
          toolSummary: toolNotes.length > 0 ? toolNotes.join(' · ') : undefined,
          citations: data.citations,
          createdAtMs: Date.now() + coVoices.length + 1,
        };
        setMessages((prev) =>
          didClearChat ? [...coMessages, botMsg] : [...prev, ...coMessages, botMsg]
        );
        setGlobalLastReply(`${finalPersonaName}: ${verifiedReply.slice(0, 140)}`);

        // Speak automatically across ALL screens whenever Global Voice Wake OR Full Automation is ON
        if (globalVoiceActiveRef.current || fullAutomationEnabledRef.current) {
          if (coVoices.length > 0) {
            const seqItems = [
              ...coVoices.map((cv) => ({ personaId: cv.personaId, text: cv.text.slice(0, 320) })),
              { personaId: finalPersonaId, text: trimForNaturalSpeech(verifiedReply, 420) },
            ];
            lastSpokenReplyRef.current = verifiedReply.toLowerCase();
            isTtsPlayingRef.current = true;
            void speakMultiVoiceSequence({
              items: seqItems,
              voiceName: profile.settings.voiceName,
              voiceMood: profile.settings.voiceMood || 'assistant',
              elevenLabsApiKey: profile.settings.elevenLabsApiKey,
              speechLang,
              audioRef: globalAudioRef,
              onPersonaStart: (pid) => {
                isTtsPlayingRef.current = true;
                setGlobalSpeakingName((PERSONAS[pid] ?? PERSONAS.maya).name);
              },
              onAllEnd: () => {
                isTtsPlayingRef.current = false;
                ttsEndedAtRef.current = Date.now();
                setGlobalSpeakingName(null);
              },
            });
          } else {
            void speakGlobalReply(trimForNaturalSpeech(verifiedReply, 460), finalPersonaId);
          }
        }

        if (firebaseUser && conversationId && !didClearChat) {
          void appendChatMessage(firebaseUser.uid, conversationId, {
            role: 'assistant',
            agentName: finalPersonaName,
            text: verifiedReply,
            toolSummary: botMsg.toolSummary,
          });
          const nextTitle = messages.length === 0 ? text.slice(0, 48) : undefined;
          void touchConversationSummary(
            firebaseUser.uid,
            conversationId,
            verifiedReply,
            messages.length + 2,
            nextTitle
          );
          if (nextTitle) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === conversationId
                  ? { ...c, title: nextTitle, lastMessagePreview: verifiedReply.slice(0, 120) }
                  : c
              )
            );
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_net_${Date.now()}`,
          role: 'assistant',
          agentName: activePersonaDef.name,
          text: 'Network error reaching Zara OS backend.',
          createdAtMs: Date.now(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  handleSendMessageRef.current = handleSendMessage;
  applyServerActionsRef.current = applyServerActions;

  const appendLiveTurn = (role: 'user' | 'assistant', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setMessages((prev) => [
      ...prev,
      {
        id: `live_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role,
        agentName: role === 'assistant' ? activePersonaNameRef.current : undefined,
        text: clean,
        createdAtMs: Date.now(),
      },
    ]);
    if (role === 'assistant') {
      setGlobalLastReply(`${activePersonaNameRef.current}: ${clean.slice(0, 140)}`);
    }
  };
  appendLiveTurnRef.current = appendLiveTurn;

  const speakGlobalReply = async (text: string, personaOverride?: PersonaId) => {
    const cleanText = text.replace(/[*#_`>]/g, '').trim();
    if (!cleanText) return;
    const pId = personaOverride || profile.activePersona;
    const pDef = PERSONAS[pId] ?? PERSONAS.maya;
    const targetVoice =
      pId === 'custom'
        ? profile.settings.voiceName || pDef.voiceName
        : pDef.voiceName;

    lastSpokenReplyRef.current = cleanText.toLowerCase();
    isTtsPlayingRef.current = true;
    await speakWithPersonaVoice({
      text: cleanText,
      personaId: pId,
      voiceName: targetVoice,
      voiceMood: profile.settings.voiceMood || 'assistant',
      elevenLabsApiKey: profile.settings.elevenLabsApiKey,
      speechLang,
      audioRef: globalAudioRef,
      onStart: () => {
        isTtsPlayingRef.current = true;
        setGlobalSpeakingName(pDef.name);
      },
      onEnd: () => {
        isTtsPlayingRef.current = false;
        ttsEndedAtRef.current = Date.now();
        setGlobalSpeakingName(null);
      },
    });
  };

  // Global Emergency STOP — halts every running subsystem immediately
  const handleEmergencyStop = () => {
    goalStopRef.current = true;
    setGoalRunning(false);
    setGoalRun((prev) =>
      prev && prev.status === 'running'
        ? {
            ...prev,
            status: 'stopped',
            steps: prev.steps.map((s) =>
              s.status === 'running' || s.status === 'pending' ? { ...s, status: 'stopped' } : s
            ),
          }
        : prev
    );
    try {
      chatAbortRef.current?.abort();
    } catch {}
    chatAbortRef.current = null;
    stopAllPersonaVoice(globalAudioRef);
    stopGlobalSpeechRecognition();
    stopGlobalLiveSession();
    setGlobalVoiceEnabled(false);
    setFullAutomationEnabled(false);
    setWorkflowSchedulerRunning(false);
    setPendingConfirmation(null);
    setIsSending(false);
    setGlobalSpeakingName(null);
    logAudit(
      'security',
      'stopped',
      'EMERGENCY STOP ALL',
      'Cancelled AI fetch, voice playback, live WS, speech wake, planner, and auto-pilot.'
    );
    setEmergencyToast(
      profile.language === 'bn'
        ? 'সব কাজ তাৎক্ষণিকভাবে থামানো হয়েছে।'
        : 'All AI, voice, and automation tasks stopped immediately.'
    );
    window.setTimeout(() => setEmergencyToast(''), 3500);
  };
  emergencyStopRef.current = handleEmergencyStop;

  // Persist Reminders & Smart Home Devices
  useEffect(() => {
    saveReminders(reminders);
  }, [reminders]);

  useEffect(() => {
    saveSmartHomeDevices(smartDevices);
  }, [smartDevices]);

  // Exact-time Calendar & Reminder Alarm Watcher
  useEffect(() => {
    const checkDue = () => {
      const now = new Date();
      const todayKey = getTodayKey();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setReminders((prev) => {
        let changed = false;
        const next = prev.map((r) => {
          if (r.completed || r.lastTriggeredDate === todayKey) return r;
          const timePart = r.datetimeIso.slice(11, 16);
          const datePart = r.datetimeIso.slice(0, 10);
          const isDue = r.repeatDaily
            ? hhmm === timePart
            : datePart === todayKey && hhmm >= timePart;
          if (!isDue) return r;
          changed = true;
          logAudit('reminder', 'info', `Reminder Due: ${r.title}`, r.notes || r.datetimeIso);
          void speakGlobalReply(
            profile.language === 'bn'
              ? `রিমাইন্ডার: ${r.title}`
              : `Reminder: ${r.title}`
          );
          return { ...r, lastTriggeredDate: todayKey };
        });
        return changed ? next : prev;
      });
    };
    const timer = window.setInterval(checkDue, 20_000);
    return () => window.clearInterval(timer);
  }, [profile.language]);

  // Daily Morning Briefing once per morning when online
  useEffect(() => {
    if (powerState !== 'online' || profile.settings.incognitoMode) return;
    const hr = new Date().getHours();
    if (hr < 5 || hr >= 12) return;
    if (getLastBriefingDate() === getTodayKey()) return;
    markBriefingDoneToday();
    const text = buildMorningBriefingText({
      lang: profile.language,
      userName: profile.displayName,
      personaName: activePersonaDef.name,
      tasks,
      reminders,
      memories,
      health: systemHealth,
    });
    logAudit('ai', 'info', 'Daily Morning Briefing', text.slice(0, 180));
    setBootToast({
      headline: profile.language === 'bn' ? 'সুপ্রভাত! আজকের ব্রিফিং প্রস্তুত' : 'Morning Briefing Ready',
      detail: text.split('\n')[1] || 'Tap to listen to your daily briefing.',
      spoken: text,
      voicePersonaId: profile.activePersona,
    });
  }, [powerState]);

  // Desktop Global Push-to-Talk Hotkey + Emergency Stop Shortcut
  useEffect(() => {
    const cleanVoice = window.zaraDesktop?.onGlobalHotkey?.(() => {
      unlockAudioPlayback();
      setGlobalVoiceEnabled((v) => !v);
      logAudit('voice', 'info', 'Global Hotkey Pressed', 'Toggled hands-free voice from another app.');
    });
    const cleanStop = window.zaraDesktop?.onEmergencyStop?.(() => {
      emergencyStopRef.current();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        emergencyStopRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cleanVoice?.();
      cleanStop?.();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Screen Vision capture (Desktop local bridge first, browser getDisplayMedia fallback)
  const handleAnalyzeScreen = async (
    question: string
  ): Promise<{ ok: boolean; analysis?: string; previewUrl?: string; error?: string }> => {
    try {
      let base64 = '';
      let mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg';
      try {
        const localRes = await fetch('http://127.0.0.1:3847/screenshot', {
          signal: AbortSignal.timeout(2500),
        });
        if (localRes.ok) {
          const localData = (await localRes.json()) as { ok?: boolean; screenshotBase64?: string };
          if (localData.ok && localData.screenshotBase64) {
            base64 = localData.screenshotBase64;
          }
        }
      } catch {
        // fallback to browser screen capture
      }
      if (!base64) {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          return { ok: false, error: 'Screen capture not supported in this browser.' };
        }
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();
        await new Promise((r) => setTimeout(r, 250));
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(1280, video.videoWidth || 1280);
        canvas.height = Math.round(
          (canvas.width / Math.max(1, video.videoWidth || 1280)) * (video.videoHeight || 720)
        );
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        stream.getTracks().forEach((tr) => tr.stop());
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        base64 = dataUrl.split(',')[1] || '';
      }
      if (!base64) {
        return { ok: false, error: 'No screen frame captured.' };
      }
      const previewUrl = `data:${mimeType};base64,${base64}`;
      const res = await fetch('/api/ai/vision-analyze-screen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          imageMimeType: mimeType,
          question,
          language: profile.language,
          geminiApiKeys: getEnabledGeminiApiKeys(profile.settings.geminiApiKey),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; analysis?: string; error?: string };
      if (!res.ok || !data.ok || !data.analysis) {
        logAudit('vision', 'error', 'Screen Vision Failed', data.error || 'Vision API failed');
        return { ok: false, previewUrl, error: data.error || 'Could not analyze screen.' };
      }
      logAudit('vision', 'ok', 'Screen Vision Analyzed', data.analysis.slice(0, 140));
      return { ok: true, previewUrl, analysis: data.analysis };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screen capture cancelled.';
      logAudit('vision', 'error', 'Screen Vision Error', msg);
      return { ok: false, error: msg };
    }
  };

  // Autonomous Multi-Step Goal Planner with Auto-Retry
  const handleStartGoalPlan = async (goal: string) => {
    if (goalRunning) return;
    goalStopRef.current = false;
    setGoalRunning(true);
    logAudit('planner', 'info', 'Goal Plan Started', goal);
    try {
      const planRes = await fetch('/api/ai/plan-goal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          language: profile.language,
          geminiApiKeys: getEnabledGeminiApiKeys(profile.settings.geminiApiKey),
        }),
      });
      const planData = (await planRes.json()) as {
        ok?: boolean;
        steps?: Array<{ title: string; prompt: string; maxRetries?: number }>;
      };
      const rawSteps = planData.steps || [];
      if (!rawSteps.length) {
        throw new Error('Could not decompose goal into steps.');
      }
      const runId = `plan_${Date.now()}`;
      let stepsState = rawSteps.map((s, idx) => ({
        id: `${runId}_${idx}`,
        title: s.title,
        prompt: s.prompt,
        maxRetries: s.maxRetries || 2,
        attempts: 0,
        status: 'pending' as GoalPlanRun['steps'][number]['status'],
        output: undefined as string | undefined,
        error: undefined as string | undefined,
      }));
      setGoalRun({ id: runId, goal, status: 'running', steps: stepsState, createdAtMs: Date.now() });

      let previousContext = '';
      for (let i = 0; i < stepsState.length; i++) {
        if (goalStopRef.current) {
          stepsState = stepsState.map((s, idx) => (idx >= i ? { ...s, status: 'stopped' } : s));
          setGoalRun({ id: runId, goal, status: 'stopped', steps: stepsState, createdAtMs: Date.now() });
          return;
        }
        let succeeded = false;
        let lastErr = '';
        for (let attempt = 1; attempt <= stepsState[i].maxRetries; attempt++) {
          if (goalStopRef.current) break;
          stepsState = stepsState.map((s, idx) =>
            idx === i ? { ...s, status: 'running', attempts: attempt, error: undefined } : s
          );
          setGoalRun({ id: runId, goal, status: 'running', steps: stepsState, createdAtMs: Date.now() });
          try {
            const stepRes = await fetch('/api/ai/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                message: `${stepsState[i].prompt}${previousContext ? `\n\nContext from previous step:\n${previousContext.slice(0, 600)}` : ''}`,
                personaId: profile.activePersona,
                personaPrompt: activePersonaDef.systemPrompt,
                language: profile.language,
                teamMode: false,
                incognitoMode: profile.settings.incognitoMode,
                autoSaveMemory: false,
                memories: [],
                history: [],
                ...aiEngineConfig,
              }),
            });
            const stepJson = (await stepRes.json()) as { reply?: string; error?: string };
            if (!stepRes.ok || !stepJson.reply) {
              throw new Error(stepJson.error || `HTTP ${stepRes.status}`);
            }
            succeeded = true;
            previousContext = stepJson.reply;
            stepsState = stepsState.map((s, idx) =>
              idx === i ? { ...s, status: 'done', output: stepJson.reply } : s
            );
            setGoalRun({ id: runId, goal, status: 'running', steps: stepsState, createdAtMs: Date.now() });
            logAudit('planner', 'ok', `Step ${i + 1}: ${stepsState[i].title}`, `Completed on try ${attempt}`);
            break;
          } catch (err) {
            lastErr = err instanceof Error ? err.message : 'Step execution error';
            logAudit('planner', 'error', `Step ${i + 1} retry ${attempt}`, lastErr);
            await new Promise((r) => setTimeout(r, 900));
          }
        }
        if (!succeeded && !goalStopRef.current) {
          stepsState = stepsState.map((s, idx) =>
            idx === i ? { ...s, status: 'failed', error: lastErr || 'Failed after retries' } : s
          );
          setGoalRun({ id: runId, goal, status: 'failed', steps: stepsState, createdAtMs: Date.now() });
          return;
        }
      }
      if (!goalStopRef.current) {
        setGoalRun({ id: runId, goal, status: 'completed', steps: stepsState, createdAtMs: Date.now() });
        logAudit('planner', 'ok', 'Goal Plan Completed', goal);
        void speakGlobalReply(
          profile.language === 'bn'
            ? `কাজটি সব ধাপসহ সফলভাবে শেষ হয়েছে: ${goal}`
            : `All steps completed for: ${goal}`
        );
      }
    } catch (err) {
      logAudit('planner', 'error', 'Goal Plan Error', err instanceof Error ? err.message : 'Failed');
    } finally {
      setGoalRunning(false);
    }
  };

  // Real Smart Home Device Toggle Handler
  const handleToggleSmartDevice = async (dev: SmartHomeDevice, action: 'turn_on' | 'turn_off') => {
    try {
      const domain = dev.entityId?.split('.')[0] || dev.kind || 'switch';
      const res = await fetch('/api/smarthome/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: dev.provider,
          baseUrl: dev.baseUrl,
          token: dev.token,
          domain,
          service: action,
          entityId: dev.entityId,
          webhookUrl: dev.webhookUrl,
          payload: { entityId: dev.entityId || dev.name, action },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      logAudit(
        'smarthome',
        res.ok && data.ok ? 'ok' : 'error',
        `${dev.name}: ${action}`,
        data.message || data.error || ''
      );
      if (res.ok && data.ok) {
        setSmartDevices((prev) =>
          prev.map((d) =>
            d.id === dev.id ? { ...d, lastKnownState: action === 'turn_on' ? 'on' : 'off' } : d
          )
        );
      }
    } catch (err) {
      logAudit('smarthome', 'error', `${dev.name}: ${action}`, err instanceof Error ? err.message : 'Network error');
    }
  };

  const stopGlobalSpeechRecognition = () => {
    if (globalSilenceTimerRef.current) {
      window.clearTimeout(globalSilenceTimerRef.current);
      globalSilenceTimerRef.current = null;
    }
    if (globalCountdownIntervalRef.current) {
      window.clearInterval(globalCountdownIntervalRef.current);
      globalCountdownIntervalRef.current = null;
    }
    finalSpeechRef.current = '';
    interimSpeechRef.current = '';
    setAutoSendCountdown(null);
    if (globalSpeechRecRef.current) {
      try {
        globalSpeechRecRef.current.abort();
      } catch {}
      globalSpeechRecRef.current = null;
    }
    setIsSpeechListening(false);
    setLiveSpeechInterim('');
  };

  const startGlobalSpeechRecognition = () => {
    const SpeechRecAPI =
      typeof window !== 'undefined'
        ? ((window as unknown as { SpeechRecognition?: any }).SpeechRecognition ||
           (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition)
        : null;
    if (!SpeechRecAPI) {
      setVoiceStatusError(
        profile.language === 'bn'
          ? 'এই ব্রাউজারে কন্টিনিউয়াস ভয়েস সাপোর্ট নেই; AI Chat এর Voice Note বাটন ব্যবহার করুন।'
          : 'Web Speech API is unsupported in this browser. Use Chrome/Edge or Voice Note.'
      );
      return;
    }
    stopGlobalSpeechRecognition();
    try {
      const rec = new SpeechRecAPI();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = speechLang;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsSpeechListening(true);
        setVoiceStatusError('');
      };

      rec.onresult = (event: any) => {
        if (
          (isTtsPlayingRef.current && echoGuardRef.current) ||
          isSendingRef.current ||
          (echoGuardRef.current && Date.now() - ttsEndedAtRef.current < 1200)
        ) {
          return;
        }
        let newFinal = '';
        let newInterim = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const chunk = String(event.results[i][0]?.transcript || '').trim();
          if (!chunk) continue;
          if (event.results[i].isFinal) {
            newFinal += (newFinal ? ' ' : '') + chunk;
          } else {
            newInterim += (newInterim ? ' ' : '') + chunk;
          }
        }
        if (newFinal) {
          finalSpeechRef.current = (
            finalSpeechRef.current ? `${finalSpeechRef.current} ${newFinal}` : newFinal
          ).trim();
          interimSpeechRef.current = '';
        } else if (newInterim) {
          interimSpeechRef.current = newInterim;
        }

        const displayBuffer = (
          finalSpeechRef.current
            ? `${finalSpeechRef.current}${interimSpeechRef.current ? ` ${interimSpeechRef.current}` : ''}`
            : interimSpeechRef.current
        ).trim();
        if (!displayBuffer) return;
        setLiveSpeechInterim(displayBuffer);

        if (globalSilenceTimerRef.current) {
          window.clearTimeout(globalSilenceTimerRef.current);
          globalSilenceTimerRef.current = null;
        }
        if (globalCountdownIntervalRef.current) {
          window.clearInterval(globalCountdownIntervalRef.current);
          globalCountdownIntervalRef.current = null;
        }

        let remMs = 1300;
        setAutoSendCountdown(1.3);
        globalCountdownIntervalRef.current = window.setInterval(() => {
          remMs -= 200;
          if (remMs <= 0) {
            if (globalCountdownIntervalRef.current) {
              window.clearInterval(globalCountdownIntervalRef.current);
              globalCountdownIntervalRef.current = null;
            }
            setAutoSendCountdown(null);
          } else {
            setAutoSendCountdown(Math.ceil(remMs / 100) / 10);
          }
        }, 200);

        globalSilenceTimerRef.current = window.setTimeout(async () => {
          const textToSubmit = (
            finalSpeechRef.current
              ? `${finalSpeechRef.current}${interimSpeechRef.current ? ` ${interimSpeechRef.current}` : ''}`
              : interimSpeechRef.current
          ).trim();
          finalSpeechRef.current = '';
          interimSpeechRef.current = '';
          setAutoSendCountdown(null);
          setLiveSpeechInterim('');

          const cleanLetters = textToSubmit.replace(/[^\p{L}\p{N}]/gu, '');
          if (cleanLetters.length < 2) return;
          if (
            echoGuardRef.current &&
            lastSpokenReplyRef.current &&
            textToSubmit.length >= 6 &&
            lastSpokenReplyRef.current.includes(textToSubmit.toLowerCase())
          ) {
            return;
          }
          if (!isSendingRef.current) {
            recordMacroStep({
              kind: 'chat',
              label: textToSubmit.slice(0, 40),
              payload: { message: textToSubmit },
            });
            await handleSendMessageRef.current(textToSubmit);
          }
        }, 1300);
      };

      rec.onerror = (err: any) => {
        if (err.error === 'not-allowed' || err.error === 'service-not-allowed') {
          setVoiceStatusError('Microphone access blocked. Allow mic permission in browser.');
          setGlobalVoiceEnabled(false);
        }
        setIsSpeechListening(false);
      };

      rec.onend = () => {
        setIsSpeechListening(false);
        if (globalVoiceActiveRef.current && !liveWsRef.current) {
          window.setTimeout(() => {
            if (globalVoiceActiveRef.current && !liveWsRef.current) {
              try {
                rec.start();
              } catch {}
            }
          }, 350);
        }
      };

      globalSpeechRecRef.current = rec;
      rec.start();
    } catch {
      setIsSpeechListening(false);
    }
  };

  const stopGlobalLiveSession = () => {
    liveHotSwapLockRef.current = false;
    liveIsSpeakingRef.current = false;
    if (liveSpeakingTimerRef.current) {
      window.clearTimeout(liveSpeakingTimerRef.current);
      liveSpeakingTimerRef.current = null;
    }
    try {
      liveWsRef.current?.close();
    } catch {}
    liveWsRef.current = null;
    liveMicStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    liveMicStreamRef.current = null;
    globalAnalyserRef.current = null;
    liveInputCtxRef.current?.close().catch(() => undefined);
    liveInputCtxRef.current = null;
    liveOutputCtxRef.current?.close().catch(() => undefined);
    liveOutputCtxRef.current = null;
    setLiveConnected(false);
    setLiveConnecting(false);
    setGlobalSpeakingName((cur) => (cur && !isTtsPlayingRef.current ? null : cur));
    if (globalVoiceActiveRef.current && !globalSpeechRecRef.current) {
      window.setTimeout(() => {
        if (globalVoiceActiveRef.current && !liveWsRef.current) {
          startGlobalSpeechRecognition();
        }
      }, 250);
    }
  };

  const openLiveWebSocket = (targetPersonaId: PersonaId, handoffPrompt?: string) => {
    const pDef = PERSONAS[targetPersonaId] ?? PERSONAS.maya;
    liveSessionPersonaRef.current = targetPersonaId;
    activePersonaIdRef.current = targetPersonaId;
    activePersonaNameRef.current = pDef.name;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const liveVoiceName =
      pDef.id === 'custom'
        ? profile.settings.voiceName || pDef.voiceName
        : pDef.voiceName;
    const qs = new URLSearchParams({
      voice: liveVoiceName,
      lang: profile.language,
      persona: pDef.name,
      personaId: pDef.id,
      mood: voiceMoodRef.current || 'assistant',
    });
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/live?${qs.toString()}`);
    liveWsRef.current = ws;

    ws.onopen = () => {
      if (liveWsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
      const geminiKeys = getEnabledGeminiApiKeys(profile.settings.geminiApiKey);
      ws.send(JSON.stringify({ type: 'auth', geminiApiKey: geminiKeys[0] || '' }));
    };

    let outBuf = '';
    let inBuf = '';

    ws.onmessage = async (event) => {
      if (liveWsRef.current !== ws) return;
      const msg = JSON.parse(event.data as string) as {
        type: string;
        data?: string;
        text?: string;
        message?: string;
        actions?: Array<{ type: string; payload: Record<string, unknown> }>;
        agentTrace?: AgentTraceStep[];
      };

      if (msg.type === 'ready') {
        liveHotSwapLockRef.current = false;
        setLiveConnecting(false);
        setLiveConnected(true);
        if (handoffPrompt && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ text: handoffPrompt }));
        }
      } else if (msg.type === 'error') {
        const errMsg = msg.message || 'Live connection error';
        setLiveError(errMsg);
        setVoiceStatusError(errMsg);
        stopGlobalLiveSession();
      } else if (msg.type === 'input_transcript' && msg.text) {
        inBuf += msg.text;
        setLiveTranscript(`You: ${inBuf}`);
        const hit = detectAddressedPersona(inBuf);
        const cycled = !hit ? detectGenericAssistantCycle(inBuf, liveSessionPersonaRef.current) : null;
        const nextPid = hit?.personaId ?? cycled;
        if (nextPid && nextPid !== liveSessionPersonaRef.current && !liveHotSwapLockRef.current) {
          const nextName = (PERSONAS[nextPid] ?? PERSONAS.maya).name;
          const cmdText = hit?.strippedText?.trim();
          const userPhrase = inBuf.trim();
          inBuf = '';
          outBuf = '';
          if (userPhrase) appendLiveTurnRef.current('user', userPhrase);
          void handleUpdateProfileRef.current({ activePersona: nextPid });
          hotSwapLivePersonaRef.current(
            nextPid,
            cmdText
              ? cmdText
              : `[System: User just switched to you (${nextName}). Respond briefly in 1 sentence and ask how to help.]`
          );
        }
      } else if (msg.type === 'output_transcript' && msg.text) {
        if (inBuf.trim()) {
          appendLiveTurnRef.current('user', inBuf.trim());
          inBuf = '';
        }
        outBuf += msg.text;
        setLiveTranscript(`${activePersonaNameRef.current}: ${outBuf}`);
        setGlobalSpeakingName(activePersonaNameRef.current);
      } else if (msg.type === 'audio' && msg.data && liveOutputCtxRef.current) {
        const ctx = liveOutputCtxRef.current;
        const samples = base64PcmToFloat32(msg.data);
        const audioBuf = ctx.createBuffer(1, samples.length, 24000);
        audioBuf.copyToChannel(new Float32Array(samples), 0);
        const node = ctx.createBufferSource();
        node.buffer = audioBuf;
        node.connect(ctx.destination);
        const startAt = Math.max(ctx.currentTime, liveNextPlayTimeRef.current);
        node.start(startAt);
        liveNextPlayTimeRef.current = startAt + audioBuf.duration;
        liveIsSpeakingRef.current = true;
        setGlobalSpeakingName(activePersonaNameRef.current);
        if (liveSpeakingTimerRef.current) window.clearTimeout(liveSpeakingTimerRef.current);
        liveSpeakingTimerRef.current = window.setTimeout(() => {
          liveIsSpeakingRef.current = false;
          setGlobalSpeakingName(null);
        }, Math.max(600, Math.round((startAt - ctx.currentTime + audioBuf.duration) * 1000) + 450));
      } else if (msg.type === 'actions') {
        if (msg.agentTrace && msg.agentTrace.length > 0) {
          setAgentTraces((prev) => [...msg.agentTrace!, ...prev].slice(0, 60));
        }
        if (msg.actions && msg.actions.length > 0) {
          await applyServerActionsRef.current(msg.actions, inBuf || outBuf || '');
        }
      } else if (msg.type === 'turn_complete' || msg.type === 'interrupted') {
        if (inBuf.trim()) {
          appendLiveTurnRef.current('user', inBuf.trim());
          inBuf = '';
        }
        if (outBuf.trim()) {
          appendLiveTurnRef.current('assistant', outBuf.trim());
          outBuf = '';
        }
        if (msg.type === 'interrupted' && liveOutputCtxRef.current) {
          liveNextPlayTimeRef.current = liveOutputCtxRef.current.currentTime;
          liveIsSpeakingRef.current = false;
          setGlobalSpeakingName(null);
        }
      }
    };

    ws.onclose = () => {
      if (inBuf.trim()) appendLiveTurnRef.current('user', inBuf.trim());
      if (outBuf.trim()) appendLiveTurnRef.current('assistant', outBuf.trim());
      if (liveHotSwapLockRef.current || liveWsRef.current !== ws) {
        // Intentional hot-swap to another assistant; keep mic & audio contexts alive
        return;
      }
      setLiveTranscript('');
      stopGlobalLiveSession();
    };
  };

  hotSwapLivePersonaRef.current = (nextPersonaId: PersonaId, handoffPrompt?: string) => {
    if (!liveInputCtxRef.current || !liveOutputCtxRef.current || !liveMicStreamRef.current) return;
    liveHotSwapLockRef.current = true;
    liveIsSpeakingRef.current = false;
    if (liveSpeakingTimerRef.current) {
      window.clearTimeout(liveSpeakingTimerRef.current);
      liveSpeakingTimerRef.current = null;
    }
    liveNextPlayTimeRef.current = liveOutputCtxRef.current.currentTime;
    setGlobalSpeakingName(null);
    setLiveConnecting(true);
    setLiveTranscript(`Switching to ${(PERSONAS[nextPersonaId] ?? PERSONAS.maya).name}...`);
    const prevWs = liveWsRef.current;
    liveWsRef.current = null;
    try {
      prevWs?.close();
    } catch {}
    openLiveWebSocket(nextPersonaId, handoffPrompt);
  };

  const toggleGlobalLiveSession = async () => {
    if (liveConnected || liveConnecting) {
      stopGlobalLiveSession();
      return;
    }
    setLiveError('');
    setVoiceStatusError('');
    setLiveConnecting(true);
    unlockAudioPlayback();
    stopGlobalSpeechRecognition();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: profile.settings.echoGuard,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      liveMicStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      liveInputCtxRef.current = inputCtx;
      liveOutputCtxRef.current = outputCtx;
      liveNextPlayTimeRef.current = outputCtx.currentTime;

      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 128;
      globalAnalyserRef.current = analyser;

      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      source.connect(analyser);
      analyser.connect(processor);
      processor.connect(inputCtx.destination);

      openLiveWebSocket(activePersonaIdRef.current || profile.activePersona);

      processor.onaudioprocess = (e) => {
        const ws = liveWsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const inputSamples = e.inputBuffer.getChannelData(0);
        if (echoGuardRef.current && liveIsSpeakingRef.current) {
          let sq = 0;
          for (let i = 0; i < inputSamples.length; i++) {
            sq += inputSamples[i] * inputSamples[i];
          }
          const rms = Math.sqrt(sq / Math.max(1, inputSamples.length));
          // Drop speaker-bleed tail unless user explicitly speaks loud enough to barge in
          if (rms < 0.065) return;
        }
        const b64 = pcmFloatToBase64(inputSamples);
        ws.send(JSON.stringify({ audio: b64 }));
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Live Voice';
      setLiveError(msg);
      setVoiceStatusError(msg);
      stopGlobalLiveSession();
    }
  };

  const sendLiveVideoFrame = (base64: string) => {
    const ws = liveWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ video: base64 }));
    }
  };

  const toggleGlobalVoiceNote = async (
    attachedImage?: { base64: string; mimeType: string; previewUrl: string },
    onImageSent?: () => void
  ) => {
    if (recordingNote && voiceNoteRecorderRef.current) {
      voiceNoteRecorderRef.current.stop();
      setRecordingNote(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      liveMicStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      voiceNoteChunksRef.current = [];
      voiceNoteRecorderRef.current = recorder;

      const audioCtx = new AudioContext();
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      globalAnalyserRef.current = analyser;

      let lastSpeechTime = Date.now();
      let hasSpoken = false;
      const freqBuffer = new Uint8Array(analyser.frequencyBinCount);
      const vadCheckInterval = window.setInterval(() => {
        if (!globalAnalyserRef.current) return;
        globalAnalyserRef.current.getByteFrequencyData(freqBuffer);
        let sum = 0;
        for (let i = 0; i < freqBuffer.length; i++) sum += freqBuffer[i];
        const average = sum / freqBuffer.length;
        if (average > 16) {
          hasSpoken = true;
          lastSpeechTime = Date.now();
        } else if (hasSpoken && Date.now() - lastSpeechTime > 1500) {
          window.clearInterval(vadCheckInterval);
          if (recorder.state === 'recording') {
            recorder.stop();
            setRecordingNote(false);
          }
        }
      }, 150);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceNoteChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        window.clearInterval(vadCheckInterval);
        stream.getTracks().forEach((tr) => tr.stop());
        globalAnalyserRef.current = null;
        audioCtx.close().catch(() => undefined);

        const blob = new Blob(voiceNoteChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1];
          if (!base64) return;
          try {
            const res = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64: base64,
                mimeType: blob.type || 'audio/webm',
                freeLlmApiKey: profile.settings.freeLlmApiKey,
                freeLlmEndpoint: profile.settings.freeLlmEndpoint,
              }),
            });
            const data = (await res.json()) as { transcript?: string; error?: string };
            if (data.transcript) {
              await handleSendMessageRef.current(data.transcript, attachedImage);
              onImageSent?.();
            } else if (data.error) {
              setLiveError(data.error);
            }
          } catch {
            setLiveError('Transcription request failed.');
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setRecordingNote(true);
    } catch {
      setLiveError('Microphone access denied for voice note.');
    }
  };

  useEffect(() => {
    const canvas = globalWaveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let phase = 0;
    const freqData = new Uint8Array(64);

    const draw = () => {
      const w = (canvas.width = canvas.clientWidth || 180);
      const h = (canvas.height = 30);
      ctx.clearRect(0, 0, w, h);

      let energy = 0;
      if (globalAnalyserRef.current) {
        globalAnalyserRef.current.getByteFrequencyData(freqData);
        for (let i = 0; i < freqData.length; i++) energy += freqData[i];
        energy = energy / (freqData.length * 255);
      } else if (isSpeechListening || liveSpeechInterim || liveConnected) {
        energy = liveSpeechInterim ? 0.5 : 0.25;
      } else if (globalSpeakingName || isSending) {
        energy = 0.42;
      } else if (globalVoiceEnabled) {
        energy = 0.14;
      }

      phase += 0.09 + energy * 0.15;
      const bars = 26;
      const barW = Math.max(2, (w - (bars - 1) * 2) / bars);
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, liveConnected ? '#F43F5E' : '#06B6D4');
      grad.addColorStop(0.5, '#0EA5E9');
      grad.addColorStop(1, '#8B5CF6');

      for (let i = 0; i < bars; i++) {
        const idx = Math.floor((i / bars) * freqData.length);
        const fftAmp = globalAnalyserRef.current ? freqData[idx] / 255 : 0;
        const synthAmp = energy > 0 ? (Math.sin(phase + i * 0.42) * 0.5 + 0.5) * energy : 0.06;
        const amp = Math.max(0.08, Math.min(1, fftAmp || synthAmp));
        const barH = Math.max(3, amp * (h - 6));
        const x = i * (barW + 2);
        const y = (h - barH) / 2;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, [2]);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [
    globalVoiceEnabled,
    liveConnected,
    liveConnecting,
    recordingNote,
    globalSpeakingName,
    isSpeechListening,
    liveSpeechInterim,
    isSending,
  ]);

  useEffect(() => {
    globalVoiceActiveRef.current = globalVoiceEnabled;
    try {
      localStorage.setItem('zara_auto_voice', globalVoiceEnabled ? 'true' : 'false');
    } catch {}
    if (globalVoiceEnabled && !liveWsRef.current) {
      startGlobalSpeechRecognition();
    } else if (!globalVoiceEnabled) {
      stopGlobalSpeechRecognition();
    }
    return () => {
      stopGlobalSpeechRecognition();
    };
  }, [globalVoiceEnabled, speechLang]);

  useEffect(() => {
    return () => {
      stopGlobalLiveSession();
    };
  }, []);

  const handleConfirmDecision = async (approved: boolean) => {
    if (!pendingConfirmation || confirming) return;
    setConfirming(true);
    const conf = pendingConfirmation;

    try {
      if (approved) {
        if (conf.toolName === 'request_delete_memory') {
          if (typeof conf.args.memoryId === 'string') {
            await deleteMemoryItem(conf.args.memoryId);
          } else {
            const kw = String(conf.args.topicOrKeyword || '').toLowerCase();
            const matches = memories.filter(
              (m) =>
                m.topic.toLowerCase().includes(kw) || m.content.toLowerCase().includes(kw)
            );
            for (const m of matches) {
              await deleteMemoryItem(m.id);
            }
          }
        } else if (conf.toolName === 'request_bulk_campaign_queue') {
          await addBusinessItem({
            recordType: 'campaign',
            name: String(conf.args.campaignName || 'Broadcast Campaign'),
            status: 'Queued (Approved)',
            amountTotal: Number(conf.args.audienceCount || 1),
            amountPaid: 0,
            notes: String(conf.args.messageDraft || ''),
          });
        }
      }

      if (conf.callId !== 'local_ui') {
        const res = await fetch('/api/ai/confirm-tool', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callId: conf.callId,
            toolName: conf.toolName,
            args: conf.args,
            previousInteractionId: conf.previousInteractionId,
            approved,
            personaPrompt: activePersonaDef.systemPrompt,
            language: profile.language,
          }),
        });
        const data = (await res.json()) as { reply?: string };
        if (data.reply) {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg_conf_${Date.now()}`,
              role: 'assistant',
              agentName: activePersonaDef.name,
              text: data.reply!,
              createdAtMs: Date.now(),
            },
          ]);
        }
      }
    } finally {
      setConfirming(false);
      setPendingConfirmation(null);
    }
  };

  const handleExportJsonBackup = () => {
    const payload = JSON.stringify(
      { profile, memories, tasks, sites, businessRecords, plugins },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zara-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const speakFemaleWelcomeOnce = (
    spoken: string,
    voicePersonaId: PersonaId,
    fromGesture = false
  ) => {
    if (welcomeSpokenRef.current) return;
    const userHasInteracted =
      fromGesture ||
      Boolean(
        (navigator as unknown as { userActivation?: { hasBeenActive?: boolean } }).userActivation
          ?.hasBeenActive
      );
    if (!userHasInteracted) {
      pendingWelcomeSpeechRef.current = { spoken, voicePersonaId };
      return;
    }
    welcomeSpokenRef.current = true;
    pendingWelcomeSpeechRef.current = null;
    unlockAudioPlayback();
    void speakGlobalReply(spoken, voicePersonaId);
  };

  useEffect(() => {
    fullAutomationEnabledRef.current = fullAutomationEnabled;
    try {
      localStorage.setItem('zara_full_automation_v1', fullAutomationEnabled ? 'true' : 'false');
    } catch {}
  }, [fullAutomationEnabled]);

  useEffect(() => {
    const onFirstGesture = () => {
      lastUserActivityAtRef.current = Date.now();
      if (powerState === 'booting' && pendingWelcomeSpeechRef.current && !welcomeSpokenRef.current) {
        const pending = pendingWelcomeSpeechRef.current;
        speakFemaleWelcomeOnce(pending.spoken, pending.voicePersonaId, true);
        return;
      }
      if (pendingAutoSpeechRef.current && fullAutomationEnabledRef.current && !isTtsPlayingRef.current && !liveWsRef.current) {
        const pendingAuto = pendingAutoSpeechRef.current;
        pendingAutoSpeechRef.current = null;
        unlockAudioPlayback();
        void speakGlobalReply(pendingAuto.text, pendingAuto.personaId);
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [powerState]);

  // Proactive Autonomous Speech & Live Briefing Heartbeat
  useEffect(() => {
    if (powerState !== 'online' || !fullAutomationEnabled) return;

    const runProactiveBriefing = () => {
      if (proactiveBriefDoneRef.current) return;
      if (isTtsPlayingRef.current || liveWsRef.current || isSendingRef.current) return;
      proactiveBriefDoneRef.current = true;

      const safeName = getSafeUserName();
      const isBn = profile.language === 'bn';
      const queuedCount = tasks.filter((tk) => tk.status === 'queued' || tk.status === 'in_progress').length;
      const waitingTasks = tasks.filter((tk) => tk.status === 'waiting_user');
      const failedCount = tasks.filter((tk) => tk.status === 'failed').length;
      const activeWfCount = workflows.filter((w) => w.active).length;

      let brief = '';
      if (waitingTasks.length > 0) {
        brief = isBn
          ? `${safeName ? `${safeName}, ` : ''}"${waitingTasks[0].title}" কাজটি আপনার উত্তরের অপেক্ষায় আছে। উত্তর দিলে আমি এখনই শেষ করে রিপোর্ট দেব।`
          : `${safeName ? `${safeName}, ` : ''}the task "${waitingTasks[0].title}" is waiting for your answer. Reply anytime and I will finish it and report back.`;
      } else if (queuedCount > 0 || failedCount > 0) {
        brief = isBn
          ? `${safeName ? `${safeName}, ` : ''}আপনার ${queuedCount}টি চলমান টাস্ক${failedCount > 0 ? ` ও ${failedCount}টি ব্যর্থ টাস্ক` : ''} রয়েছে। কোনো কাজ শুরু করতে বলুন, আমি নিজেই শেষ করে জানাবো।`
          : `${safeName ? `${safeName}, ` : ''}you have ${queuedCount} active task${queuedCount === 1 ? '' : 's'}${failedCount > 0 ? ` and ${failedCount} failed` : ''}. Tell me what to handle and I will complete it and report back automatically.`;
      } else {
        brief = isBn
          ? `${safeName ? `${safeName}, ` : ''}আমি অটোপাইলট মোডে প্রস্তুত আছি${activeWfCount > 0 ? `, ${activeWfCount}টি অটোমেশন চালু আছে` : ''}। আমাকে যেকোনো কাজ দিন—আমি শেষ করে নিজেই পুরো রিপোর্ট জানিয়ে দেব।`
          : `${safeName ? `${safeName}, ` : ''}I am live in Autopilot mode${activeWfCount > 0 ? ` with ${activeWfCount} active workflow${activeWfCount === 1 ? '' : 's'}` : ''}. Assign any task and I will execute it and report back automatically.`;
      }

      lastProactiveAtRef.current = Date.now();
      setGlobalLastReply(`${PERSONAS[getAutonomousFemalePersona()].name}: ${brief}`);
      setMessages((prev) => {
        if (prev.some((m) => m.id.startsWith('msg_proactive_boot_'))) return prev;
        return [
          ...prev,
          {
            id: `msg_proactive_boot_${Date.now()}`,
            role: 'assistant',
            agentName: PERSONAS[getAutonomousFemalePersona()].name,
            text: isBn
              ? `🤖 **[অটোপাইলট প্রস্তুত]**\n${brief}`
              : `🤖 **[Autopilot Ready]**\n${brief}`,
            toolSummary: 'Autonomous Mode Active',
            createdAtMs: Date.now(),
          },
        ];
      });
      queueAutonomousSpeech(brief, getAutonomousFemalePersona());
    };

    const bootBriefTimer = window.setTimeout(runProactiveBriefing, welcomeSpokenRef.current ? 9000 : 4500);

    const heartbeat = window.setInterval(() => {
      if (!fullAutomationEnabledRef.current || isTtsPlayingRef.current || liveWsRef.current || isSendingRef.current) {
        return;
      }
      const now = Date.now();
      const isBn = profile.language === 'bn';
      const safeName = getSafeUserName();

      // Priority 1: remind gently about any task paused waiting for user input
      const waitingTask = tasks.find(
        (tk) =>
          tk.status === 'waiting_user' &&
          now - (lastWaitingRemindRef.current[tk.id] || 0) > 180000
      );
      if (waitingTask) {
        lastWaitingRemindRef.current[waitingTask.id] = now;
        lastProactiveAtRef.current = now;
        const msg = isBn
          ? `${safeName ? `${safeName}, ` : ''}মনে করিয়ে দিচ্ছি—"${waitingTask.title}" কাজটি আপনার উত্তরের জন্য অপেক্ষা করছে। উত্তর দিলে আমি সাথে সাথে সম্পন্ন করবো।`
          : `${safeName ? `${safeName}, ` : ''}quick reminder—"${waitingTask.title}" is waiting for your input so I can finish and report back.`;
        setGlobalLastReply(`${PERSONAS[getAutonomousFemalePersona()].name}: ${msg}`);
        queueAutonomousSpeech(msg, getAutonomousFemalePersona());
        return;
      }

      // Priority 2: single gentle check-in when idle for >= 3 minutes
      const idleMs = now - lastUserActivityAtRef.current;
      const sinceProactiveMs = now - lastProactiveAtRef.current;
      if (idleMs > 180000 && sinceProactiveMs > 240000) {
        lastProactiveAtRef.current = now;
        const queuedCount = tasks.filter((tk) => tk.status === 'queued' || tk.status === 'in_progress').length;
        const checkIn = isBn
          ? `${safeName ? `${safeName}, ` : ''}${queuedCount > 0 ? `এখন ${queuedCount}টি টাস্ক নজরে আছে।` : 'আমি ব্যাকগ্রাউন্ডে সচল আছি।'} নতুন কোনো কাজ দিতে চাইলে বলুন, আমি নিজেই শেষ করে জানাবো।`
          : `${safeName ? `${safeName}, ` : ''}${queuedCount > 0 ? `I am still tracking ${queuedCount} active task${queuedCount === 1 ? '' : 's'}.` : 'I am standing by in Autopilot mode.'} Let me know if you want me to handle anything next.`;
        setGlobalLastReply(`${PERSONAS[getAutonomousFemalePersona()].name}: ${checkIn}`);
        queueAutonomousSpeech(checkIn, getAutonomousFemalePersona());
      }
    }, 60000);

    return () => {
      window.clearTimeout(bootBriefTimer);
      window.clearInterval(heartbeat);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [powerState, fullAutomationEnabled, tasks, workflows, profile.language, profile.displayName]);

  const handleBootComplete = (summary: {
    serverOk: boolean;
    latencyMs: number | null;
    pcBridgeOk: boolean;
    headline: string;
    subtitle: string;
    spoken: string;
  }) => {
    setPowerState('online');
    const hostId: PersonaId = profile.activePersona === 'friday' ? 'friday' : 'maya';
    const detail =
      profile.language === 'bn'
        ? `${summary.serverOk ? `সার্ভার সচল${summary.latencyMs ? ` (${summary.latencyMs}ms)` : ''}` : 'অফলাইন'} · ${memories.length} মেমোরি · ${tasks.filter((tk) => tk.status === 'queued' || tk.status === 'in_progress').length} টাস্ক · ${summary.pcBridgeOk ? 'PC সংযুক্ত' : 'PC স্ট্যান্ডবাই'}`
        : `${summary.serverOk ? `Server OK${summary.latencyMs ? ` (${summary.latencyMs}ms)` : ''}` : 'Offline'} · ${memories.length} Memories · ${tasks.filter((tk) => tk.status === 'queued' || tk.status === 'in_progress').length} Pending · ${summary.pcBridgeOk ? 'PC Connected' : 'PC Standby'}`;
    setGlobalLastReply(`${PERSONAS[hostId].name}: ${summary.spoken}`);
    setBootToast({
      headline: summary.headline,
      detail,
      spoken: summary.spoken,
      voicePersonaId: hostId,
    });
    // Clear deferred auto-speech once online so subsequent clicks do not fire surprise background audio.
    pendingWelcomeSpeechRef.current = null;
    window.setTimeout(() => {
      setBootToast((cur) => (cur?.headline === summary.headline ? null : cur));
    }, 5200);
  };

  const handlePowerOff = () => {
    if (powerState === 'shutting_down' || powerState === 'standby') return;
    const farewell = buildFarewellMessage(
      profile.language,
      profile.activePersona,
      profile.displayName
    );
    unlockAudioPlayback();
    void speakGlobalReply(farewell.spoken, farewell.voicePersonaId);
    stopGlobalLiveSession();
    setGlobalVoiceEnabled(false);
    setWorkflowSchedulerRunning(false);
    pendingAutoSpeechRef.current = null;
    proactiveBriefDoneRef.current = false;
    setBootToast(null);
    setPowerState('shutting_down');
    window.setTimeout(() => {
      setPowerState('standby');
    }, 1550);
  };

  const handlePowerOnFromStandby = () => {
    unlockAudioPlayback();
    welcomeSpokenRef.current = false;
    pendingWelcomeSpeechRef.current = null;
    setPowerState('booting');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#040711] text-sky-200 flex flex-col items-center justify-center gap-4 text-sm font-mono">
        <div className="w-12 h-12 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
        <span>Initializing Zara OS Core...</span>
      </div>
    );
  }

  // Onboarding Wizard Gate on First Run
  if (!profile.onboardingComplete) {
    return (
      <OnboardingWizard
        initialName={profile.displayName}
        initialLanguage={profile.language}
        initialPersona={profile.activePersona}
        initialSettings={profile.settings}
        isSignedIn={Boolean(firebaseUser)}
        onGoogleSignIn={handleGoogleSignIn}
        onComplete={(res) => {
          void handleUpdateProfile({
            displayName: res.displayName,
            language: res.language,
            activePersona: res.activePersona,
            settings: res.settings,
            onboardingComplete: true,
          });
          if (
            res.commanderBiometrics?.faceDescriptor?.length ||
            res.commanderBiometrics?.voiceSignature?.length
          ) {
            const existingCmd = knownPeople.find((p) => p.role === 'commander');
            if (existingCmd) {
              void updateKnownPersonItem(existingCmd.id, {
                name: res.displayName || existingCmd.name,
                ...(res.commanderBiometrics.faceDescriptor
                  ? { faceDescriptor: res.commanderBiometrics.faceDescriptor }
                  : {}),
                ...(res.commanderBiometrics.voiceSignature
                  ? { voiceSignature: res.commanderBiometrics.voiceSignature }
                  : {}),
                ...(res.commanderBiometrics.thumbnailDataUrl
                  ? { thumbnailDataUrl: res.commanderBiometrics.thumbnailDataUrl }
                  : {}),
              });
            } else {
              void saveKnownPersonItem({
                name: res.displayName || 'Commander',
                role: 'commander',
                relationship: 'Primary Commander / Owner',
                notes: 'Enrolled during first-time setup with Face & Voice Biometrics.',
                canCommand: true,
                faceDescriptor: res.commanderBiometrics.faceDescriptor || [],
                voiceSignature: res.commanderBiometrics.voiceSignature,
                thumbnailDataUrl: res.commanderBiometrics.thumbnailDataUrl,
                lastSeenAtMs: Date.now(),
              });
            }
            void addMemoryItem({
              content: `Primary Commander is ${res.displayName}. Face and Voice biometric signatures enrolled.`,
              category: 'identity',
              topic: 'Commander Biometrics',
            });
          }
        }}
      />
    );
  }

  const busyAgentCount = Math.min(8, Math.max(isSending ? 2 : 1, activeMonitoredTaskIds.length + 1));

  return (
    <div className="h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#050811] text-slate-900 dark:text-slate-100 overflow-hidden">
      <input
        ref={quickUploadRef}
        type="file"
        onChange={(e) => void handleQuickUploadFile(e)}
        className="hidden"
      />

      {/* Top OS Telemetry Header */}
      <header className="h-14 shrink-0 border-b border-black/10 dark:border-white/10 bg-white dark:bg-[#070C18] px-2 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-2 overflow-hidden">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink">
          <button
            type="button"
            onClick={() => setMobileNavOpen((o) => !o)}
            className="lg:hidden p-1.5 sm:p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 min-h-[38px] min-w-[38px] flex items-center justify-center shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setSection('dashboard')}
            className="flex items-center gap-2 whitespace-nowrap min-w-0 text-left"
          >
            <PersonaAvatar personaId={profile.activePersona} size="sm" />
            <div className="leading-tight min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs sm:text-[15px] font-bold tracking-wide text-slate-900 dark:text-white truncate">
                  ZARA OS
                </span>
                <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[9px] font-mono text-sky-400">
                  v8.0.0
                </span>
              </div>
              <div className="hidden sm:block text-[9px] font-mono tracking-[0.18em] text-sky-400/90 uppercase truncate">
                AI OFFICE · {t(uiLang, section)}
              </div>
            </div>
          </button>
        </div>

        {/* Center Live Clock & Telemetry Strip */}
        <div className="hidden md:flex items-center gap-2">
          <TopBarLiveClock />

          <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Online
          </div>

          <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="max-w-[90px] truncate">{profile.displayName}</span>
          </div>

          <div className="relative hidden xl:flex">
            <button
              type="button"
              onClick={() => setPersonaMenuOpen((o) => !o)}
              className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0A101F] border border-black/5 dark:border-white/10 hover:border-sky-500/40 text-[11px] transition-colors"
              title="Switch AI Assistant Core (Zara, Jarvis, Friday, Venom, Ultron)"
            >
              <PersonaAvatar personaId={profile.activePersona} size="sm" />
              <div className="leading-tight text-left">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  {activePersonaDef.name}{' '}
                  <span className="text-[10px] font-normal text-sky-400">▾</span>
                </div>
                <div className="text-[9px] text-emerald-400">
                  Core · {busyAgentCount} online
                </div>
              </div>
            </button>

            {personaMenuOpen && (
              <div
                className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-sky-500/30 bg-[#0A101F] shadow-2xl p-2 z-50 space-y-1"
                onMouseLeave={() => setPersonaMenuOpen(false)}
              >
                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Switch AI Core Assistant
                </div>
                {(['maya', 'jarvis', 'friday', 'venom', 'ultron'] as PersonaId[]).map((pid) => {
                  const p = PERSONAS[pid];
                  const active = profile.activePersona === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        setPersonaMenuOpen(false);
                        void handleUpdateProfile({ activePersona: pid });
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                        active
                          ? 'bg-sky-500/15 border border-sky-500/40 text-white'
                          : 'hover:bg-white/5 border border-transparent text-slate-300'
                      }`}
                    >
                      <PersonaAvatar personaId={pid} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {active && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {p.roleEn}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <TopBarCpuRamTelemetry
            isSending={isSending}
            activeTaskCount={activeMonitoredTaskIds.length}
          />

          <div className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0A101F] border border-black/5 dark:border-white/10 text-[11px] font-mono">
            <span className="text-slate-400">AGENTS</span>
            <span className="text-sky-400 font-bold">{busyAgentCount}/8</span>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Global Live Voice Session Button (Bidirectional real-time audio across ALL screens) */}
          <button
            type="button"
            onClick={() => void toggleGlobalLiveSession()}
            disabled={liveConnecting}
            className={`inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              liveConnected
                ? 'bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.45)] animate-pulse'
                : 'border border-sky-500/40 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20'
            }`}
            title="Real-time Live Voice I/O across ALL OS screens (even with AI Chat closed)"
          >
            {liveConnecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : liveConnected ? (
              <PhoneOff className="w-3.5 h-3.5" />
            ) : (
              <Radio className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {liveConnected ? 'Stop Live' : 'Live Voice'}
            </span>
          </button>

          {/* Global Always-On Voice Wake Button (works across ALL screens & mobile) */}
          <button
            type="button"
            onClick={() => setGlobalVoiceEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              globalVoiceEnabled
                ? 'bg-gradient-to-r from-emerald-600 to-sky-500 text-white shadow-[0_0_16px_rgba(16,185,129,0.4)]'
                : 'border border-black/10 dark:border-sky-500/30 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20'
            }`}
            title="Global Always-On Voice Wake: say Hey Jarvis, Friday, Venom, Ultron or Zara from any screen"
          >
            {globalVoiceEnabled ? (
              <Mic className="w-3.5 h-3.5 animate-pulse" />
            ) : (
              <MicOff className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {globalVoiceEnabled ? 'Voice ON' : 'Voice Wake'}
            </span>
          </button>

          {/* Full Autonomous Autopilot Toggle (Proactive speech + auto execute + auto report) */}
          <button
            type="button"
            onClick={() => {
              unlockAudioPlayback();
              setFullAutomationEnabled((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              fullAutomationEnabled
                ? 'bg-gradient-to-r from-cyan-600 to-emerald-500 text-white shadow-[0_0_16px_rgba(6,182,212,0.4)]'
                : 'border border-black/10 dark:border-white/15 bg-black/5 dark:bg-white/5 text-slate-400 hover:text-white'
            }`}
            title="Autopilot: proactively speaks, executes tasks, and auto-reports completion"
          >
            <Bot className={`w-3.5 h-3.5 ${fullAutomationEnabled ? 'animate-pulse' : ''}`} />
            <span className="hidden md:inline">
              {fullAutomationEnabled ? 'Auto Pilot ON' : 'Auto Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="hidden sm:inline-flex p-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5"
            aria-label="Toggle fullscreen"
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setFaceVisionOpen(true)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
              activeCameraPerson
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-black/10 dark:border-white/10 hover:border-sky-500/40 text-slate-400 hover:text-sky-300'
            }`}
            title="Face Recognition, Commander Biometrics & Auto-Greet Vision"
          >
            <ScanFace className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">
              {activeCameraPerson ? activeCameraPerson.person.name : 'Face ID'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => applyOverDisplayVisibility(!overDisplayVisible)}
            className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
              overDisplayVisible
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-400'
                : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-slate-400'
            }`}
            title="Toggle floating Over-Display orb over your entire PC desktop"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span>Over-Display</span>
          </button>

          <button
            type="button"
            onClick={() => setAllScreensOpen(true)}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium whitespace-nowrap"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-sky-400" />
            {t(uiLang, 'allScreens')}
          </button>

          <button
            type="button"
            onClick={() =>
              void handleUpdateProfile({ language: lang === 'en' ? 'bn' : 'en' })
            }
            title="AI Answer & Voice Language (Software UI stays English)"
            className="px-2 sm:px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 text-xs font-medium whitespace-nowrap"
          >
            {lang === 'bn' ? 'BN Ans' : 'EN Ans'}
          </button>

          <button
            type="button"
            onClick={() =>
              void handleUpdateProfile({
                settings: {
                  ...profile.settings,
                  themeMode: profile.settings.themeMode === 'dark' ? 'light' : 'dark',
                },
              })
            }
            aria-label="Toggle theme"
            className="p-1.5 sm:p-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5"
          >
            {profile.settings.themeMode === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <PWAInstallButton lang={uiLang} />

          {!firebaseUser ? (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white text-xs font-medium whitespace-nowrap shadow-lg shadow-blue-600/20"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t(uiLang, 'signInGoogle')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSection('settings')}
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 text-xs"
            >
              <span className="max-w-[70px] sm:max-w-[100px] truncate font-medium">{profile.displayName}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCommandCenterTab('vision');
              setCommandCenterOpen(true);
            }}
            className="hidden sm:inline-flex p-1.5 sm:p-2 rounded-lg border border-black/10 dark:border-white/10 hover:border-sky-500/40 text-sky-400 transition-colors shrink-0"
            title="Screen Vision — capture and analyze what is on screen"
            aria-label="Screen Vision"
          >
            <Eye className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setCommandCenterTab('log');
              setCommandCenterOpen(true);
            }}
            className="inline-flex items-center gap-1 p-1.5 sm:px-2 sm:py-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-sky-500/40 text-slate-300 text-xs transition-colors shrink-0"
            title="Command Center: Audit Log, Goal Planner, Morning Briefing, Calendar & Smart Home"
            aria-label="Command Center"
          >
            <ScrollText className="w-4 h-4 text-sky-400" />
            <span className="hidden 2xl:inline">Log</span>
          </button>

          <button
            type="button"
            onClick={() => emergencyStopRef.current()}
            aria-label="STOP ALL"
            title="EMERGENCY STOP — instantly stops AI, voice, live session, planner, and auto-pilot (Ctrl+Shift+X)"
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-[0_0_12px_rgba(244,63,94,0.4)] transition-colors shrink-0"
          >
            <OctagonX className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">STOP</span>
          </button>

          <button
            type="button"
            onClick={handlePowerOff}
            aria-label="Power Off / Standby"
            title="Power Off / Standby"
            className="p-1.5 sm:p-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 hover:text-rose-300 transition-colors shrink-0"
          >
            <Power className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileAssistantOpen((o) => !o)}
            className="lg:hidden px-2 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium min-h-[36px] whitespace-nowrap"
          >
            AI Chat
          </button>
        </div>
      </header>

      {authError && (
        <div className="px-4 py-2 bg-rose-500/15 border-b border-rose-500/30 text-xs text-rose-300 flex items-center justify-between">
          <span>{authError}</span>
          <button type="button" onClick={() => setAuthError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live Task Monitor Bar — shown ONLY while a real task requested in this session is running */}
      {activeMonitoredTaskIds.length > 0 && (() => {
        const runningList = tasks.filter(
          (tk) =>
            activeMonitoredTaskIds.includes(tk.id) &&
            (tk.status === 'in_progress' || tk.status === 'queued')
        );
        if (runningList.length === 0) return null;
        const head = runningList[0];
        return (
          <div className="px-4 py-1.5 bg-sky-500/10 border-b border-sky-500/25 text-xs text-sky-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
              <span className="font-semibold truncate">
                {`Live Monitor (${runningList.length}): "${head.title}"`}
              </span>
              <span className="text-[11px] text-sky-300/80 hidden sm:inline truncate">
                · {head.currentStep || 'Processing...'} ({head.progressPct ?? 25}%)
                {fullAutomationEnabled ? ' · Auto-Report ON' : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSection('tasks')}
              className="px-2 py-0.5 rounded border border-sky-400/30 hover:bg-sky-500/20 text-[11px] font-medium shrink-0"
            >
              View Tasks
            </button>
          </div>
        );
      })()}

      {/* 3-Column OS Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Left Navigation Rail + Quick Create Dock */}
        <aside
          className={`${
            mobileNavOpen ? 'fixed inset-y-14 left-0 z-40 flex' : 'hidden'
          } lg:static lg:flex w-60 shrink-0 flex-col border-r border-black/10 dark:border-white/10 bg-white dark:bg-[#070C18] p-3 overflow-y-auto`}
        >
          <div className="space-y-1 flex-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'image_studio') {
                    setStudioRoute({ tab: 'image-studio', subTab: 'generate', nonce: Date.now() });
                  } else if (item.id === 'video_studio') {
                    setStudioRoute({ tab: 'video-studio', subTab: 'generate', nonce: Date.now() });
                  }
                  setSection(item.id);
                  setMobileNavOpen(false);
                  recordMacroStep({
                    kind: 'navigate',
                    label: `Open ${item.id}`,
                    payload: { target: item.id },
                  });
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all min-h-[38px] ${
                  section === item.id
                    ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-lg shadow-blue-600/20'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {item.icon}
                <span className="truncate">{t(uiLang, item.id)}</span>
              </button>
            ))}
          </div>

          {/* + QUICK CREATE Dock */}
          <div className="pt-3 mt-3 border-t border-black/10 dark:border-white/10 space-y-1.5">
            <div className="px-2 pb-1 text-[10px] font-mono tracking-wider text-slate-400 font-semibold uppercase">
              + Quick Create
            </div>
            <button
              type="button"
              onClick={() => {
                setSection('agents');
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white text-xs font-semibold shadow-md shadow-blue-600/20"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">New Agent</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('tasks');
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#0A101F] hover:border-sky-500/40 text-xs font-medium text-left"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">New Task</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioRoute({ tab: 'image-studio', subTab: 'edit', nonce: Date.now() });
                setSection('image_studio');
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#0A101F] hover:border-sky-500/40 text-xs font-medium text-left"
            >
              <ImageIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">Image Editor</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStudioRoute({ tab: 'video-studio', subTab: 'edit', nonce: Date.now() });
                setSection('video_studio');
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#0A101F] hover:border-indigo-500/40 text-xs font-medium text-left"
            >
              <Film className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">Video Editor</span>
            </button>
            <button
              type="button"
              onClick={() => quickUploadRef.current?.click()}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#0A101F] hover:border-sky-500/40 text-xs font-medium text-left"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">Upload File</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTerminalOpen(true);
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#0A101F] hover:border-sky-500/40 text-xs font-medium text-left"
            >
              <Terminal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">Open Terminal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWhiteboardOpen(true);
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#0A101F] hover:border-sky-500/40 text-xs font-medium text-left"
            >
              <PenTool className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <span className="truncate">Whiteboard</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPcControlOpen(true);
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-cyan-500/25 bg-cyan-500/10 hover:border-cyan-400/60 text-xs font-medium text-cyan-200 text-left"
            >
              <Monitor className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">PC Control</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAllScreensOpen(true);
                setMobileNavOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-xs text-slate-400 hover:text-slate-200 text-left"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">All screens...</span>
            </button>
          </div>

          <div className="pt-3 mt-3 border-t border-black/10 dark:border-white/10 flex items-center gap-2.5 px-2">
            <PersonaAvatar personaId={profile.activePersona} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{activePersonaDef.name}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {firebaseUser ? t(uiLang, 'cloudSynced') : t(uiLang, 'localGuest')}
              </div>
            </div>
          </div>
        </aside>

        {/* Center Main Workspace */}
        <main className="flex-1 overflow-y-auto p-4 md:p-5 pb-20 lg:pb-6 space-y-5 min-w-0">
          {section === 'dashboard' && (
            <>
              {/* View Switcher Ribbon */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-[#0A101F] border border-black/5 dark:border-white/10">
                  {(
                    [
                      { id: 'office', label: t(uiLang, 'officeView') },
                      { id: 'hud', label: t(uiLang, 'hudView') },
                      { id: 'list', label: t(uiLang, 'listView') },
                      { id: 'memory3d', label: t(uiLang, 'memory3dView') },
                    ] as Array<{ id: DashboardSubView; label: string }>
                  ).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setDashboardView(v.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                        dashboardView === v.id
                          ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {memories.length} Memories · {tasks.length} Tasks · {files.length} Files
                </div>
              </div>

              {/* Flagship Multi-Assistant Quick Switcher Bar */}
              <div className="flex flex-wrap items-center gap-2">
                {(['maya', 'jarvis', 'friday', 'venom', 'ultron'] as PersonaId[]).map((pid) => {
                  const p = PERSONAS[pid];
                  const isActive = profile.activePersona === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => void handleUpdateProfile({ activePersona: pid })}
                      style={isActive ? { borderColor: p.accentHex, boxShadow: `0 0 14px ${p.accentHex}33` } : undefined}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all ${
                        isActive
                          ? 'bg-[#0A101F] text-white'
                          : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F]/60 text-slate-600 dark:text-slate-300 hover:border-sky-500/40'
                      }`}
                    >
                      <PersonaAvatar personaId={pid} size="sm" />
                      <span>{p.name}</span>
                      {isActive && (
                        <span
                          className="w-1.5 h-1.5 rounded-full animate-pulse"
                          style={{ backgroundColor: p.accentHex }}
                        />
                      )}
                    </button>
                  );
                })}
                <div className="flex items-center gap-2 ml-auto flex-wrap">
                  <button
                    type="button"
                    onClick={() => void toggleGlobalLiveSession()}
                    disabled={liveConnecting}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium ${
                      liveConnected
                        ? 'border-rose-500/50 bg-rose-600 text-white animate-pulse'
                        : 'border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400'
                    }`}
                  >
                    {liveConnecting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : liveConnected ? (
                      <PhoneOff className="w-3.5 h-3.5" />
                    ) : (
                      <Radio className="w-3.5 h-3.5" />
                    )}
                    {liveConnected ? 'Stop Live Voice' : 'Live Voice'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGlobalVoiceEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium ${
                      globalVoiceEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400'
                    }`}
                  >
                    <Mic className={`w-3.5 h-3.5 ${globalVoiceEnabled ? 'animate-pulse' : ''}`} />
                    {globalVoiceEnabled ? 'Hands-Free Voice ON' : 'Hands-Free Voice'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPcControlOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-medium"
                    title="Open 1-Click Assistant System & PC Control (Zero Extra Software)"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Desktop Control
                  </button>
                </div>
              </div>

              {dashboardView === 'memory3d' ? (
                <MemoryGraph3D
                  lang={uiLang}
                  memories={memories}
                  conversationsCount={Math.max(1, conversations.length)}
                  incognitoMode={profile.settings.incognitoMode}
                  autoSaveMemory={profile.settings.autoSaveMemory}
                  graphicsTier={profile.settings.graphicsTier}
                  onToggleIncognito={() =>
                    void handleUpdateProfile({
                      settings: {
                        ...profile.settings,
                        incognitoMode: !profile.settings.incognitoMode,
                      },
                    })
                  }
                  onToggleAutoSave={() =>
                    void handleUpdateProfile({
                      settings: {
                        ...profile.settings,
                        autoSaveMemory: !profile.settings.autoSaveMemory,
                      },
                    })
                  }
                  onAddMemory={addMemoryItem}
                  onDeleteMemory={(mem) => {
                    setPendingConfirmation({
                      id: `conf_mem_${Date.now()}`,
                      toolName: 'request_delete_memory',
                      title: 'Confirm Memory Deletion',
                      description: `Delete memory "${mem.content.slice(0, 80)}"?`,
                      args: { memoryId: mem.id, topicOrKeyword: mem.topic },
                      callId: 'local_ui',
                    });
                  }}
                  onExportJson={handleExportJsonBackup}
                />
              ) : (
                <AgentOfficeAndHud
                  mode={dashboardView}
                  lang={uiLang}
                  personaId={profile.activePersona}
                  userName={profile.displayName}
                  tasks={tasks}
                  traces={agentTraces}
                  memoriesCount={memories.length}
                  filesCount={files.length}
                  sitesCount={sites.length}
                  enabledToolCategories={enabledToolCategories}
                  onToggleToolCategory={(catId) =>
                    setEnabledToolCategories((prev) => ({ ...prev, [catId]: !prev[catId] }))
                  }
                  onNavigate={setSection}
                  onQuickPrompt={(p) => {
                    setMobileAssistantOpen(true);
                    void handleSendMessage(p);
                  }}
                />
              )}

              {/* Bottom 3-Column Row: File Manager | Task Manager | System Monitor */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <FilesManagerView
                  lang={uiLang}
                  files={files}
                  onOpenPcControl={() => setPcControlOpen(true)}
                  onCreateExcel={async (filename, colsCsv, rowsTxt) => {
                    const headers = colsCsv.split(',').map((s) => s.trim()).filter(Boolean);
                    const rows = rowsTxt
                      .split('\n')
                      .map((line) => line.split(',').map((c) => c.trim()))
                      .filter((r) => r.length > 0 && r[0] !== '');
                    const res = await fetch('/api/ai/excel', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ sheetName: 'Sheet1', headers, rows }),
                    });
                    const data = (await res.json()) as { byteLength?: number };
                    await addFileItem({
                      name: filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`,
                      fileType: 'xlsx',
                      contentText: JSON.stringify({ sheetName: 'Sheet1', headers, rows }),
                      sizeBytes: data.byteLength || 1024,
                    });
                  }}
                  onDeleteFile={async (id) => {
                    setFiles((prev) => prev.filter((f) => f.id !== id));
                    if (firebaseUser) await removeFileRecord(firebaseUser.uid, id);
                  }}
                />

                <TasksManagerView
                  lang={uiLang}
                  tasks={tasks}
                  onCreateTask={async (inp) => {
                    await addTaskItem(inp);
                  }}
                  onUpdateTaskStatus={async (id, st) => {
                    setTasks((prev) =>
                      prev.map((tk) => (tk.id === id ? { ...tk, status: st } : tk))
                    );
                    if (firebaseUser) await updateTaskStatus(firebaseUser.uid, id, st);
                  }}
                  onAnswerTaskQuestion={handleAnswerTaskQuestion}
                  onDeleteTask={async (id) => {
                    setTasks((prev) => prev.filter((tk) => tk.id !== id));
                    if (firebaseUser) await removeTask(firebaseUser.uid, id);
                  }}
                />

                <SystemMonitorCard
                  lang={uiLang}
                  tasks={tasks}
                  memoriesCount={memories.length}
                  filesCount={files.length}
                  isSending={isSending}
                />
              </div>
            </>
          )}

          {section === 'office' && (
            <AgentOfficeAndHud
              mode="office"
              lang={uiLang}
              personaId={profile.activePersona}
              userName={profile.displayName}
              tasks={tasks}
              traces={agentTraces}
              memoriesCount={memories.length}
              filesCount={files.length}
              sitesCount={sites.length}
              onNavigate={setSection}
              onQuickPrompt={(p) => {
                setMobileAssistantOpen(true);
                void handleSendMessage(p);
              }}
            />
          )}

          {section === 'agents' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    Flagship AI Co-Assistants
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Switch the active HUD core anytime or consult Zara, Jarvis, Friday, Venom, and Ultron directly in chat.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {(['maya', 'jarvis', 'friday', 'venom', 'ultron'] as PersonaId[]).map((pid) => {
                    const p = PERSONAS[pid];
                    const isActive = profile.activePersona === pid;
                    return (
                      <div
                        key={pid}
                        style={isActive ? { borderColor: p.accentHex, boxShadow: `0 0 18px ${p.accentHex}28` } : undefined}
                        className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <PersonaAvatar personaId={pid} size="md" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {p.name}
                              </span>
                              {isActive && (
                                <span
                                  className="px-2 py-0.5 rounded-full text-[10px] font-mono text-white"
                                  style={{ backgroundColor: p.accentHex }}
                                >
                                  ACTIVE
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-medium" style={{ color: p.accentHex }}>
                              {p.roleEn}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                              {p.descriptionEn}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-2 border-t border-black/5 dark:border-white/10">
                          <button
                            type="button"
                            onClick={() => void handleUpdateProfile({ activePersona: pid })}
                            className="flex-1 py-1.5 rounded-lg border border-black/10 dark:border-white/15 hover:bg-white/5 text-xs font-medium"
                          >
                            {isActive ? 'Active Core' : `Activate ${p.name}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMobileAssistantOpen(true);
                              void handleSendMessage(`Consult ${p.name} and ask how they can help optimize my current Zara OS workspace and tasks.`);
                            }}
                            className="flex-1 py-1.5 rounded-lg text-white text-xs font-semibold"
                            style={{ backgroundColor: p.accentHex }}
                          >
                            Consult {p.name}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-base font-semibold">Specialist Office Agents</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {SPECIALIST_AGENTS.map((ag) => (
                    <div
                      key={ag.id}
                      className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#11151C] p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-semibold">
                          {ag.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{ag.station}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileAssistantOpen(true);
                            void handleSendMessage(`Delegate a helpful check to @${ag.id} on my current workspace.`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400 text-xs font-medium"
                        >
                          Run Now
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('tasks')}
                          className="px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/10 text-xs font-medium"
                        >
                          Assign Task
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'tasks' && (
            <TasksManagerView
              lang={uiLang}
              tasks={tasks}
              onCreateTask={async (inp) => {
                await addTaskItem(inp);
              }}
              onUpdateTaskStatus={async (id, st) => {
                setTasks((prev) => prev.map((tk) => (tk.id === id ? { ...tk, status: st } : tk)));
                if (firebaseUser) await updateTaskStatus(firebaseUser.uid, id, st);
              }}
              onAnswerTaskQuestion={handleAnswerTaskQuestion}
              onDeleteTask={async (id) => {
                setTasks((prev) => prev.filter((tk) => tk.id !== id));
                if (firebaseUser) await removeTask(firebaseUser.uid, id);
              }}
            />
          )}

          {section === 'files' && (
            <FilesManagerView
              lang={uiLang}
              files={files}
              onOpenPcControl={() => setPcControlOpen(true)}
              onCreateExcel={async (filename, colsCsv, rowsTxt) => {
                const headers = colsCsv.split(',').map((s) => s.trim()).filter(Boolean);
                const rows = rowsTxt
                  .split('\n')
                  .map((line) => line.split(',').map((c) => c.trim()))
                  .filter((r) => r.length > 0 && r[0] !== '');
                const res = await fetch('/api/ai/excel', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ sheetName: 'Sheet1', headers, rows }),
                });
                const data = (await res.json()) as { byteLength?: number };
                await addFileItem({
                  name: filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`,
                  fileType: 'xlsx',
                  contentText: JSON.stringify({ sheetName: 'Sheet1', headers, rows }),
                  sizeBytes: data.byteLength || 1024,
                });
              }}
              onDeleteFile={async (id) => {
                setFiles((prev) => prev.filter((f) => f.id !== id));
                if (firebaseUser) await removeFileRecord(firebaseUser.uid, id);
              }}
            />
          )}

          {section === 'sites' && (
            <SitesStudio
              lang={uiLang}
              answerLang={lang}
              sites={sites}
              aiEngineConfig={aiEngineConfig}
              onSaveSite={saveSiteItem}
              onDeleteSite={async (id) => {
                setSites((prev) => prev.filter((s) => s.id !== id));
                if (firebaseUser) await removeSiteRecord(firebaseUser.uid, id);
              }}
            />
          )}

          {(section === 'studio' || section === 'image_studio' || section === 'video_studio') && (
            <CreatorAndStudioHub
              lang={uiLang}
              answerLang={lang}
              activePersona={profile.activePersona}
              aiEngineConfig={aiEngineConfig}
              expenses={expenses}
              initialTab={
                section === 'image_studio'
                  ? 'image-studio'
                  : section === 'video_studio'
                    ? 'video-studio'
                    : studioRoute.tab
              }
              initialSubTab={studioRoute.subTab}
              navNonce={studioRoute.nonce}
              onAddExpense={(exp) =>
                setExpenses((prev) => [
                  { ...exp, id: `exp_${Date.now()}`, createdAtMs: Date.now() },
                  ...prev,
                ])
              }
              onDeleteExpense={(id) => setExpenses((prev) => prev.filter((e) => e.id !== id))}
              onSpeakText={(txt, pId) => speakGlobalReply(txt, pId)}
            />
          )}

          {(section === 'communication' || section === 'connectivity') && (
            <ConnectivityAndCommsView
              mode={section}
              lang={uiLang}
              answerLang={lang}
              personaPrompt={activePersonaDef.systemPrompt}
              aiEngineConfig={aiEngineConfig}
              onQuickChatPrompt={(p) => {
                setMobileAssistantOpen(true);
                void handleSendMessage(p);
              }}
            />
          )}

          {section === 'business' && (
            <BusinessHub
              lang={uiLang}
              records={businessRecords}
              onAddRecord={addBusinessItem}
              onUpdateRecord={async (id, upd) => {
                setBusinessRecords((prev) =>
                  prev.map((r) => (r.id === id ? { ...r, ...upd } : r))
                );
                if (firebaseUser) await updateBusinessRecord(firebaseUser.uid, id, upd);
              }}
              onDeleteRecord={async (id) => {
                setBusinessRecords((prev) => prev.filter((r) => r.id !== id));
                if (firebaseUser) await removeBusinessRecord(firebaseUser.uid, id);
              }}
              onRequestCampaignQueue={(cName, count, draft) => {
                setPendingConfirmation({
                  id: `conf_camp_${Date.now()}`,
                  toolName: 'request_bulk_campaign_queue',
                  title: 'Confirm Bulk Campaign Queue',
                  description: `Queue broadcast campaign "${cName}" for ${count} leads?`,
                  args: { campaignName: cName, audienceCount: count, messageDraft: draft },
                  callId: 'local_ui',
                });
              }}
            />
          )}

          {section === 'plugins' && (
            <PluginsWorkspace
              lang={uiLang}
              plugins={plugins}
              onAiGenerateSkill={handleAiGenerateSkill}
              onTestSkill={handleTestSkill}
              onCreatePlugin={async (inp) => {
                if (firebaseUser) {
                  const created = await createPlugin(firebaseUser.uid, inp);
                  setPlugins((prev) => [created, ...prev]);
                } else {
                  const now = Date.now();
                  setPlugins((prev) => [
                    { ...inp, id: `plg_${now}`, createdAtMs: now, updatedAtMs: now },
                    ...prev,
                  ]);
                }
              }}
              onTogglePlugin={async (id, enabled) => {
                setPlugins((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, enabled } : p))
                );
                if (firebaseUser) await togglePluginEnabled(firebaseUser.uid, id, enabled);
              }}
              onDeletePlugin={async (id) => {
                setPlugins((prev) => prev.filter((p) => p.id !== id));
                if (firebaseUser) await removePlugin(firebaseUser.uid, id);
              }}
            />
          )}

          {section === 'memory' && (
            <MemoryGraph3D
              lang={uiLang}
              memories={memories}
              conversationsCount={Math.max(1, conversations.length)}
              incognitoMode={profile.settings.incognitoMode}
              autoSaveMemory={profile.settings.autoSaveMemory}
              graphicsTier={profile.settings.graphicsTier}
              onToggleIncognito={() =>
                void handleUpdateProfile({
                  settings: {
                    ...profile.settings,
                    incognitoMode: !profile.settings.incognitoMode,
                  },
                })
              }
              onToggleAutoSave={() =>
                void handleUpdateProfile({
                  settings: {
                    ...profile.settings,
                    autoSaveMemory: !profile.settings.autoSaveMemory,
                  },
                })
              }
              onAddMemory={addMemoryItem}
              onDeleteMemory={(mem) => {
                setPendingConfirmation({
                  id: `conf_mem_${Date.now()}`,
                  toolName: 'request_delete_memory',
                  title: 'Confirm Memory Deletion',
                  description: `Delete memory "${mem.content.slice(0, 80)}"?`,
                  args: { memoryId: mem.id, topicOrKeyword: mem.topic },
                  callId: 'local_ui',
                });
              }}
              onExportJson={handleExportJsonBackup}
            />
          )}

          {section === 'automation' && (
            <AutomationHub
              lang={uiLang}
              personaId={profile.activePersona}
              activeEngineLabel={activeEngineLabel}
              workflows={workflows}
              tasks={tasks}
              traces={agentTraces}
              memoriesCount={memories.length}
              filesCount={files.length}
              sitesCount={sites.length}
              businessCount={businessRecords.length}
              pluginsCount={plugins.length}
              macros={macros}
              isRecordingMacro={isRecordingMacro}
              recordedStepsCount={recordedSteps.length}
              onToggleRecordMacro={() => {
                setIsRecordingMacro((prev) => {
                  if (!prev) setRecordedSteps([]);
                  return !prev;
                });
              }}
              onSaveMacro={(name) => {
                const newMac: MacroItem = {
                  id: `mac_${Date.now()}`,
                  name,
                  steps: recordedSteps,
                  runCount: 0,
                  createdAtMs: Date.now(),
                };
                setMacros((prev) => [newMac, ...prev]);
                setRecordedSteps([]);
                setIsRecordingMacro(false);
              }}
              onRunMacro={(id) => executeMacro(id)}
              onDeleteMacro={(id) => setMacros((prev) => prev.filter((m) => m.id !== id))}
              onToggleWorkflow={(id) => {
                setWorkflows((prev) =>
                  prev.map((w) => {
                    if (w.id !== id) return w;
                    const nextActive = !w.active;
                    if (nextActive) {
                      lastWorkflowRunAtRef.current[id] = Date.now();
                    }
                    return { ...w, active: nextActive };
                  })
                );
              }}
              onCreateWorkflow={handleCreateWorkflow}
              onDeleteWorkflow={(id) =>
                setWorkflows((prev) => prev.filter((w) => w.id !== id))
              }
              onRunWorkflow={handleRunWorkflow}
              autoPilot={workflowSchedulerRunning}
              onToggleAutoPilot={() => setWorkflowSchedulerRunning((v) => !v)}
              onQuickPrompt={(p) => {
                setMobileAssistantOpen(true);
                void handleSendMessage(p);
              }}
            />
          )}

          {section === 'settings' && (
            <SettingsWorkspace
              profile={profile}
              isSignedIn={Boolean(firebaseUser)}
              enabledTools={enabledTools}
              requestedTab={requestedSettingsTab}
              onToggleTool={(k) =>
                setEnabledTools((prev) => ({ ...prev, [k]: !prev[k] }))
              }
              onUpdateProfile={handleUpdateProfile}
              onGoogleSignIn={handleGoogleSignIn}
              onSignOut={handleSignOut}
              onRerunOnboarding={() =>
                void handleUpdateProfile({ onboardingComplete: false })
              }
              onExportBackup={handleExportJsonBackup}
            />
          )}
        </main>

        {/* Persistent Right Assistant Panel (desktop fixed, mobile overlay drawer) */}
        <div
          className={`${
            mobileAssistantOpen
              ? 'fixed inset-0 top-14 z-40 flex'
              : 'hidden lg:flex'
          } h-full`}
        >
          <AssistantPanel
            lang={uiLang}
            personaId={profile.activePersona}
            voiceName={profile.settings.voiceName}
            voiceMood={profile.settings.voiceMood || 'assistant'}
            onChangeVoiceMood={(mood) =>
              void handleUpdateProfile({
                settings: { ...profile.settings, voiceMood: mood },
              })
            }
            echoGuard={profile.settings.echoGuard}
            teamMode={profile.settings.teamMode}
            incognitoMode={profile.settings.incognitoMode}
            elevenLabsApiKey={profile.settings.elevenLabsApiKey}
            conversations={conversations}
            activeConversationId={conversationId}
            messages={messages}
            agentTraces={agentTraces}
            activeTasks={tasks}
            isSending={isSending}
            globalVoiceEnabled={globalVoiceEnabled}
            onToggleGlobalVoice={() => setGlobalVoiceEnabled((v) => !v)}
            isSpeechListening={isSpeechListening}
            speechLang={speechLang}
            onToggleSpeechLang={() => setSpeechLang((c) => (c === 'bn-BD' ? 'en-US' : 'bn-BD'))}
            liveSpeechInterim={liveSpeechInterim}
            autoSendCountdown={autoSendCountdown}
            voiceStatusError={voiceStatusError}
            liveConnected={liveConnected}
            liveConnecting={liveConnecting}
            liveTranscript={liveTranscript}
            liveError={liveError}
            onClearLiveError={() => setLiveError('')}
            recordingNote={recordingNote}
            globalAnalyserRef={globalAnalyserRef}
            onToggleLiveSession={() => void toggleGlobalLiveSession()}
            onToggleVoiceNote={(img, clearImg) => void toggleGlobalVoiceNote(img, clearImg)}
            onSendLiveVideoFrame={sendLiveVideoFrame}
            globalSpeakingName={globalSpeakingName}
            onStopSpeaking={() => {
              stopAllPersonaVoice(globalAudioRef);
              isTtsPlayingRef.current = false;
              ttsEndedAtRef.current = Date.now();
              setGlobalSpeakingName(null);
            }}
            fullAutomationEnabled={fullAutomationEnabled}
            onSelectConversation={(id) => void handleSelectConversation(id)}
            onNewConversation={() => void handleNewConversation()}
            onClearChat={() => void clearChatHistoryAction('current_chat')}
            onToggleTeamMode={() =>
              void handleUpdateProfile({
                settings: { ...profile.settings, teamMode: !profile.settings.teamMode },
              })
            }
            onToggleIncognito={() =>
              void handleUpdateProfile({
                settings: {
                  ...profile.settings,
                  incognitoMode: !profile.settings.incognitoMode,
                },
              })
            }
            onSendMessage={handleSendMessage}
            onOpenPcControl={() => setPcControlOpen(true)}
            onAppendLiveTurn={appendLiveTurn}
          />
        </div>
      </div>

      {/* Unified Global Live Voice + Auto Voice + Waveform HUD Bar (active on Dashboard & ALL Screens) */}
      {(globalVoiceEnabled ||
        liveConnected ||
        liveConnecting ||
        recordingNote ||
        globalSpeakingName ||
        isSpeechListening ||
        liveTranscript ||
        liveError ||
        voiceStatusError) && (
        <div className="fixed bottom-16 lg:bottom-4 left-3 right-3 lg:left-64 lg:right-[410px] z-30 pointer-events-none flex justify-center">
          <div className="pointer-events-auto max-w-3xl w-full rounded-2xl border border-sky-500/40 bg-[#070C18]/95 backdrop-blur-md px-3.5 py-2.5 shadow-[0_0_28px_rgba(14,165,233,0.32)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-28 sm:w-36 shrink-0 rounded-lg bg-black/50 border border-sky-500/25 px-1.5 py-0.5">
                <canvas ref={globalWaveCanvasRef} className="w-full h-[30px]" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-mono text-sky-400 flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      liveConnected
                        ? 'bg-rose-500 animate-ping'
                        : recordingNote
                          ? 'bg-amber-400 animate-ping'
                          : 'bg-emerald-400 animate-ping'
                    }`}
                  />
                  <span className="truncate">
                    {liveConnecting
                      ? 'Connecting Live Voice...'
                      : liveConnected
                        ? `Live Voice Connected (${activePersonaDef.name})`
                        : recordingNote
                          ? 'Recording Voice Note...'
                          : globalSpeakingName
                            ? `${globalSpeakingName} speaking...`
                            : autoSendCountdown !== null
                              ? `Sending in ${autoSendCountdown}s...`
                              : isSpeechListening
                                ? 'Listening globally (Jarvis / Friday / Venom / Ultron / Zara)...'
                                : 'Voice System Ready'}
                  </span>
                  {globalSpeakingName && <Volume2 className="w-3.5 h-3.5 text-emerald-400 animate-pulse shrink-0" />}
                </div>
                {(liveTranscript || liveSpeechInterim || globalLastReply || liveError || voiceStatusError) && (
                  <div
                    className={`text-xs truncate ${
                      liveError || voiceStatusError ? 'text-rose-300' : 'text-white'
                    }`}
                  >
                    {liveError || voiceStatusError
                      ? liveError || voiceStatusError
                      : liveTranscript
                        ? liveTranscript
                        : liveSpeechInterim
                          ? `"${liveSpeechInterim}"`
                          : globalLastReply}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => void toggleGlobalLiveSession()}
                disabled={liveConnecting}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  liveConnected
                    ? 'bg-rose-600 text-white'
                    : 'border border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                }`}
              >
                {liveConnected ? <PhoneOff className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                <span>{liveConnected ? 'Stop Live' : 'Live Voice'}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleGlobalVoiceNote()}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  recordingNote
                    ? 'bg-amber-600 text-white animate-pulse'
                    : 'border border-white/15 bg-white/5 text-slate-200 hover:text-white'
                }`}
              >
                <Mic className="w-3 h-3" />
                <span>{recordingNote ? 'Finish' : 'Voice Note'}</span>
              </button>
              <button
                type="button"
                onClick={() => setGlobalVoiceEnabled((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  globalVoiceEnabled
                    ? 'bg-emerald-600/90 text-white'
                    : 'border border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                <Waves className="w-3 h-3" />
                <span>{globalVoiceEnabled ? 'Auto ON' : 'Auto'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSpeechLang((c) => (c === 'bn-BD' ? 'en-US' : 'bn-BD'))}
                className="px-2 py-1 rounded-lg border border-white/15 text-[10px] font-mono text-sky-300"
              >
                {speechLang === 'bn-BD' ? 'বাংলা' : 'EN'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setGlobalVoiceEnabled(false);
                  stopGlobalLiveSession();
                  setLiveError('');
                  setVoiceStatusError('');
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white text-[11px] font-semibold"
              >
                Stop
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb Navigation (<= 15% height, >= 44px touch targets) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-black/10 dark:border-white/10 bg-white/95 dark:bg-[#070C18]/95 backdrop-blur-md grid grid-cols-5 items-center">
        {(
          [
            { id: 'dashboard', icon: <LayoutDashboard className="w-5 h-5" />, label: 'Home' },
            { id: 'memory', icon: <Box className="w-5 h-5" />, label: 'Memory' },
            { id: 'sites', icon: <Globe className="w-5 h-5" />, label: 'Sites' },
            { id: 'business', icon: <Briefcase className="w-5 h-5" />, label: 'Business' },
          ] as Array<{ id: WorkspaceSection; icon: React.ReactNode; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setMobileAssistantOpen(false);
              setSection(tab.id);
            }}
            className={`h-full flex flex-col items-center justify-center text-[10px] font-medium ${
              section === tab.id && !mobileAssistantOpen
                ? 'text-sky-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMobileAssistantOpen((o) => !o)}
          className={`h-full flex flex-col items-center justify-center text-[10px] font-medium ${
            mobileAssistantOpen ? 'text-sky-400' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          <span>Zara</span>
        </button>
      </nav>

      {/* All Screens Quick Launcher Modal */}
      {allScreensOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setAllScreensOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-sky-500/25 bg-[#0A101F] p-6 space-y-4 shadow-[0_0_40px_rgba(14,165,233,0.18)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">{t(uiLang, 'allScreens')}</h3>
              <button
                type="button"
                onClick={() => setAllScreensOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setAllScreensOpen(false);
                  }}
                  className="p-3.5 rounded-xl border border-white/10 bg-[#050811] hover:border-sky-500/50 flex items-center gap-2.5 text-left text-xs font-medium text-slate-200 transition-colors"
                >
                  <span className="text-sky-400">{item.icon}</span>
                  <span>{t(uiLang, item.id)}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  applyOverDisplayVisibility(!overDisplayVisible);
                  setAllScreensOpen(false);
                }}
                className="p-3.5 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:border-sky-400 flex items-center gap-2.5 text-left text-xs font-medium text-sky-300 transition-colors"
              >
                <PictureInPicture2 className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{overDisplayVisible ? 'Over-Display ON' : 'Enable Over-Display'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAllScreensOpen(false);
                  welcomeSpokenRef.current = false;
                  pendingWelcomeSpeechRef.current = null;
                  setPowerState('booting');
                }}
                className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:border-emerald-400 flex items-center gap-2.5 text-left text-xs font-medium text-emerald-300 transition-colors"
              >
                <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Replay Welcome</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAllScreensOpen(false);
                  handlePowerOff();
                }}
                className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:border-rose-400 flex items-center gap-2.5 text-left text-xs font-medium text-rose-300 transition-colors"
              >
                <Power className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Power Off</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <TerminalModal
        open={terminalOpen}
        lang={uiLang}
        userName={profile.displayName}
        personaId={profile.activePersona}
        memories={memories}
        tasks={tasks}
        onClose={() => setTerminalOpen(false)}
        onRunPrompt={(p) => {
          setTerminalOpen(false);
          setMobileAssistantOpen(true);
          void handleSendMessage(p);
        }}
      />

      <WhiteboardModal
        open={whiteboardOpen}
        lang={uiLang}
        onClose={() => setWhiteboardOpen(false)}
        onAnalyzeSketch={(prompt, image) => {
          setMobileAssistantOpen(true);
          void handleSendMessage(prompt, image);
        }}
      />

      <ComputerControlModal
        open={pcControlOpen}
        lang={uiLang}
        onClose={() => setPcControlOpen(false)}
        onAnalyzeWithZara={(prompt, image) => {
          setMobileAssistantOpen(true);
          void handleSendMessage(prompt, image);
        }}
      />

      <FaceVisionPanel
        open={faceVisionOpen}
        onClose={() => setFaceVisionOpen(false)}
        lang={lang}
        people={knownPeople}
        activePerson={activeCameraPerson}
        onActivePersonChange={setActiveCameraPerson}
        onSavePerson={saveKnownPersonItem}
        onUpdatePerson={updateKnownPersonItem}
        onDeletePerson={deleteKnownPersonItem}
        onSpeakText={(txt) =>
          speakGlobalReply(txt, profile.activePersona === 'friday' ? 'friday' : 'maya')
        }
        aiEngineConfig={aiEngineConfig}
        scanRequestDraft={faceScanDraft}
      />

      <PersonaSwitchOverlay
        personaId={personaFlash}
        onDismiss={() => setPersonaFlash(null)}
      />

      <ConfirmActionModal
        confirmation={pendingConfirmation}
        lang={uiLang}
        loading={confirming}
        onDecision={handleConfirmDecision}
      />

      <FloatingOverDisplayOrb
        lang={uiLang}
        personaId={profile.activePersona}
        voiceMood={profile.settings.voiceMood || 'assistant'}
        onChangeVoiceMood={(mood) =>
          void handleUpdateProfile({
            settings: { ...profile.settings, voiceMood: mood },
          })
        }
        visible={overDisplayVisible}
        onToggleVisible={(next) => applyOverDisplayVisibility(next)}
        globalVoiceEnabled={globalVoiceEnabled}
        onToggleGlobalVoice={() => setGlobalVoiceEnabled((v) => !v)}
        liveConnected={liveConnected}
        liveConnecting={liveConnecting}
        onToggleLiveSession={() => void toggleGlobalLiveSession()}
        isSpeechListening={isSpeechListening}
        globalSpeakingName={globalSpeakingName}
        onStopSpeaking={() => {
          stopAllPersonaVoice(globalAudioRef);
          isTtsPlayingRef.current = false;
          ttsEndedAtRef.current = Date.now();
          setGlobalSpeakingName(null);
        }}
        liveSpeechInterim={liveSpeechInterim}
        liveTranscript={liveTranscript}
        globalLastReply={globalLastReply}
        isSending={isSending}
        messages={messages}
        onSendMessage={handleSendMessage}
        onSwitchPersona={(pid) => void handleUpdateProfile({ activePersona: pid })}
        onOpenPcControl={() => setPcControlOpen(true)}
        pipRequestNonce={pipRequestNonce}
      />

      <OfflineIndicator lang={uiLang} />

      {/* Sleek Auto-Fading Startup Automation Notification HUD (NOT a chatbot bubble) */}
      {bootToast && powerState === 'online' && (
        <div
          onClick={() => {
            speakFemaleWelcomeOnce(bootToast.spoken, bootToast.voicePersonaId, true);
            setBootToast(null);
          }}
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] rounded-xl border border-sky-500/40 bg-[#070C18]/95 backdrop-blur-md px-4 py-2.5 shadow-[0_12px_36px_rgba(14,165,233,0.28)] cursor-pointer animate-zara-fade-in"
          role="status"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {bootToast.headline}
              </div>
              <div className="text-[11px] font-mono text-sky-300/90 truncate mt-0.5">
                {bootToast.detail}
              </div>
            </div>
            <Volume2 className="w-4 h-4 text-sky-400 shrink-0" />
          </div>
        </div>
      )}

      {powerState === 'booting' && (
        <ZaraBootOverlay
          lang={lang}
          personaId={profile.activePersona}
          displayName={profile.displayName}
          memoriesCount={memories.length}
          pendingTasksCount={
            tasks.filter((tk) => tk.status === 'queued' || tk.status === 'in_progress').length
          }
          activeWorkflowsCount={workflows.filter((w) => w.active).length}
          activeEngineLabel={activeEngineLabel}
          onSpeakWelcome={speakFemaleWelcomeOnce}
          onComplete={handleBootComplete}
        />
      )}

      {(powerState === 'shutting_down' || powerState === 'standby') && (
        <ZaraShutdownOverlay
          mode={powerState}
          lang={lang}
          personaId={profile.activePersona}
          displayName={profile.displayName}
          onPowerOn={handlePowerOnFromStandby}
        />
      )}
      <CommandCenterDrawer
        open={commandCenterOpen}
        initialTab={commandCenterTab}
        lang={uiLang}
        userName={profile.displayName}
        personaName={activePersonaDef.name}
        auditEntries={auditEntries}
        onClearAudit={() => {
          setAuditEntries([]);
          saveAuditLog([]);
        }}
        health={systemHealth}
        tasks={tasks}
        memories={memories}
        reminders={reminders}
        onAddReminder={(item) => {
          const newRem: ScheduledReminder = {
            ...item,
            id: `rem_${Date.now()}`,
            completed: false,
            createdAtMs: Date.now(),
          };
          setReminders((prev) => [newRem, ...prev]);
          logAudit('reminder', 'ok', `Added Reminder: ${newRem.title}`, newRem.datetimeIso);
        }}
        onToggleReminder={(id) =>
          setReminders((prev) =>
            prev.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r))
          )
        }
        onDeleteReminder={(id) =>
          setReminders((prev) => prev.filter((r) => r.id !== id))
        }
        smartDevices={smartDevices}
        onAddSmartDevice={(dev) => {
          const created: SmartHomeDevice = {
            ...dev,
            id: `sh_${Date.now()}`,
            lastKnownState: 'unknown',
            createdAtMs: Date.now(),
          };
          setSmartDevices((prev) => [...prev, created]);
          logAudit('smarthome', 'ok', `Added Device: ${created.name}`, created.provider);
        }}
        onDeleteSmartDevice={(id) =>
          setSmartDevices((prev) => prev.filter((d) => d.id !== id))
        }
        onToggleSmartDevice={handleToggleSmartDevice}
        goalRun={goalRun}
        goalRunning={goalRunning}
        onStartGoalPlan={handleStartGoalPlan}
        onEmergencyStop={handleEmergencyStop}
        onSpeakText={(txt) => void speakGlobalReply(txt)}
        onAnalyzeScreen={handleAnalyzeScreen}
        onQuickChat={(p) => {
          setMobileAssistantOpen(true);
          void handleSendMessage(p);
        }}
        onClose={() => setCommandCenterOpen(false)}
      />

      {/* Proactive System Alert Banner */}
      {proactiveAlerts.length > 0 && powerState === 'online' && (
        <div className="fixed bottom-4 left-4 z-40 max-w-sm w-[calc(100%-2rem)] rounded-xl border border-amber-500/40 bg-[#0A101F]/95 backdrop-blur-md px-3.5 py-2.5 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-amber-300">{proactiveAlerts[0].title}</div>
                <div className="text-[11px] text-slate-300">{proactiveAlerts[0].detail}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissProactiveAlert(proactiveAlerts[0].id)}
              className="text-slate-400 hover:text-white shrink-0"
              aria-label="Dismiss alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Emergency Stop Feedback Toast */}
      {emergencyToast && (
        <div className="fixed top-16 right-4 z-50 rounded-xl border border-rose-500/50 bg-rose-950/95 px-4 py-2.5 text-xs font-semibold text-rose-100 shadow-2xl flex items-center gap-2">
          <OctagonX className="w-4 h-4 text-rose-400" />
          <span>{emergencyToast}</span>
        </div>
      )}
    </div>
  );
}
