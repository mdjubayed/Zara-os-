import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AgentSpecialty,
  AgentTaskItem,
  BusinessRecordItem,
  BusinessRecordType,
  ChatTurnMessage,
  ConversationSummary,
  GeneratedFileItem,
  GeneratedSiteItem,
  LanguageCode,
  MemoryCategory,
  MemoryItem,
  PersonaId,
  PersonRole,
  PluginSkillItem,
  RecognizedPerson,
  TaskStatus,
  UserProfile,
  UserSettings,
} from '../types/maya';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  graphicsTier: 'high',
  echoGuard: true,
  wakeWord: 'Hey Zara',
  voiceName: 'Kore',
  voiceMood: 'assistant',
  teamMode: true,
  incognitoMode: false,
  autoSaveMemory: true,
  performanceMode: 'full',
  themeMode: 'dark',
  customPersonaPrompt: '',
  elevenLabsApiKey: '',
  ollamaEndpoint: 'http://localhost:11434',
  ollamaModel: 'llama3',
  ollamaApiKey: '',
  omniRouteApiKey: '',
  omniRouteEndpoint: 'https://openrouter.ai/api/v1',
  omniRouteModel: 'deepseek/deepseek-chat',
  freeLlmApiKey: '',
  freeLlmEndpoint: 'https://api.groq.com/openai/v1',
  freeLlmModel: 'llama-3.3-70b-versatile',
  activeAiProvider: 'gemini',
  autoFailover: true,
  imageApiProvider: 'auto',
  imageApiEndpoint: '',
  imageApiKey: '',
  imageApiModel: '',
  videoApiProvider: 'auto',
  videoApiEndpoint: '',
  videoApiKey: '',
  videoApiModel: '',
};

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function clampStr(v: string | undefined, max: number): string {
  return (v ?? '').trim().slice(0, max);
}

export async function loadOrCreateUserProfile(params: {
  uid: string;
  displayName: string;
  email?: string | null;
  photoURL?: string | null;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: params.uid,
        displayName: String(data.displayName || params.displayName || 'User'),
        email: typeof data.email === 'string' ? data.email : undefined,
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
        language: data.language === 'en' ? 'en' : 'bn',
        activePersona: (data.activePersona as PersonaId) || 'maya',
        onboardingComplete: Boolean(data.onboardingComplete),
        settings: {
          ...DEFAULT_USER_SETTINGS,
          ...(typeof data.settings === 'object' && data.settings ? data.settings : {}),
        },
      };
    }

    const profile: UserProfile = {
      uid: params.uid,
      displayName: clampStr(params.displayName, 80) || 'Commander',
      email: params.email ? clampStr(params.email, 160) : undefined,
      photoURL: params.photoURL ? clampStr(params.photoURL, 512) : undefined,
      language: 'bn',
      activePersona: 'maya',
      onboardingComplete: false,
      settings: DEFAULT_USER_SETTINGS,
    };

    const payload: Record<string, unknown> = {
      uid: profile.uid,
      displayName: profile.displayName,
      language: profile.language,
      activePersona: profile.activePersona,
      onboardingComplete: profile.onboardingComplete,
      settings: profile.settings,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (profile.email) payload.email = profile.email;
    if (profile.photoURL) payload.photoURL = profile.photoURL;

    await setDoc(ref, payload);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function sanitizeSettings(raw: Partial<UserSettings> | undefined): UserSettings {
  const s = raw ?? {};
  const graphicsTier =
    s.graphicsTier === 'low' ||
    s.graphicsTier === 'medium' ||
    s.graphicsTier === 'high' ||
    s.graphicsTier === 'ultra'
      ? s.graphicsTier
      : DEFAULT_USER_SETTINGS.graphicsTier;
  return {
    graphicsTier,
    echoGuard: typeof s.echoGuard === 'boolean' ? s.echoGuard : DEFAULT_USER_SETTINGS.echoGuard,
    wakeWord: clampStr(s.wakeWord, 40) || 'Hey Zara',
    voiceName: clampStr(s.voiceName, 60) || 'Kore',
    voiceMood:
      s.voiceMood === 'girlfriend' || s.voiceMood === 'friend' ? s.voiceMood : 'assistant',
    teamMode: typeof s.teamMode === 'boolean' ? s.teamMode : DEFAULT_USER_SETTINGS.teamMode,
    incognitoMode: typeof s.incognitoMode === 'boolean' ? s.incognitoMode : DEFAULT_USER_SETTINGS.incognitoMode,
    autoSaveMemory: typeof s.autoSaveMemory === 'boolean' ? s.autoSaveMemory : DEFAULT_USER_SETTINGS.autoSaveMemory,
    performanceMode: s.performanceMode === 'lite' ? 'lite' : 'full',
    themeMode: s.themeMode === 'light' ? 'light' : 'dark',
    customPersonaPrompt: clampStr(s.customPersonaPrompt, 2000),
    elevenLabsApiKey: clampStr(s.elevenLabsApiKey, 200),
    ollamaEndpoint: s.ollamaEndpoint !== undefined ? clampStr(s.ollamaEndpoint, 200) : 'http://localhost:11434',
    ollamaModel: s.ollamaModel !== undefined ? clampStr(s.ollamaModel, 80) : 'llama3',
    ollamaApiKey: clampStr(s.ollamaApiKey, 200),
    omniRouteApiKey: clampStr(s.omniRouteApiKey, 200),
    omniRouteEndpoint: s.omniRouteEndpoint !== undefined ? clampStr(s.omniRouteEndpoint, 200) : 'https://openrouter.ai/api/v1',
    omniRouteModel: s.omniRouteModel !== undefined ? clampStr(s.omniRouteModel, 100) : 'deepseek/deepseek-chat',
    freeLlmApiKey: clampStr(s.freeLlmApiKey, 200),
    freeLlmEndpoint: s.freeLlmEndpoint !== undefined ? clampStr(s.freeLlmEndpoint, 200) : 'https://api.groq.com/openai/v1',
    freeLlmModel: s.freeLlmModel !== undefined ? clampStr(s.freeLlmModel, 100) : 'llama-3.3-70b-versatile',
    activeAiProvider:
      s.activeAiProvider === 'ollama' ||
      s.activeAiProvider === 'omniroute' ||
      s.activeAiProvider === 'freellm'
        ? s.activeAiProvider
        : 'gemini',
    autoFailover: s.autoFailover !== undefined ? Boolean(s.autoFailover) : true,
    imageApiProvider: clampStr(s.imageApiProvider, 40) || 'auto',
    imageApiEndpoint: clampStr(s.imageApiEndpoint, 200),
    imageApiKey: clampStr(s.imageApiKey, 200),
    imageApiModel: clampStr(s.imageApiModel, 100),
    videoApiProvider: clampStr(s.videoApiProvider, 40) || 'auto',
    videoApiEndpoint: clampStr(s.videoApiEndpoint, 200),
    videoApiKey: clampStr(s.videoApiKey, 200),
    videoApiModel: clampStr(s.videoApiModel, 100),
  };
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<{
    displayName: string;
    language: LanguageCode;
    activePersona: PersonaId;
    onboardingComplete: boolean;
    settings: UserSettings;
  }>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      clean.displayName = clampStr(updates.displayName, 80) || 'Commander';
    }
    if (updates.language !== undefined) clean.language = updates.language;
    if (updates.activePersona !== undefined) clean.activePersona = updates.activePersona;
    if (updates.onboardingComplete !== undefined) clean.onboardingComplete = updates.onboardingComplete;
    if (updates.settings !== undefined) {
      clean.settings = sanitizeSettings(updates.settings);
    }
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Memories
export async function fetchMemories(uid: string): Promise<MemoryItem[]> {
  const path = `users/${uid}/memories`;
  try {
    const q = query(
      collection(db, 'users', uid, 'memories'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        content: String(data.content || ''),
        category: (data.category as MemoryCategory) || 'other',
        topic: String(data.topic || 'General'),
        salience: typeof data.salience === 'number' ? data.salience : 0.8,
        sourceConversationId:
          typeof data.sourceConversationId === 'string' ? data.sourceConversationId : undefined,
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createMemory(
  uid: string,
  input: { content: string; category: MemoryCategory; topic: string; salience?: number }
): Promise<MemoryItem> {
  const id = makeId('mem');
  const path = `users/${uid}/memories/${id}`;
  const cleanContent = clampStr(input.content, 2000);
  const cleanTopic = clampStr(input.topic, 80) || 'General';
  try {
    await setDoc(doc(db, 'users', uid, 'memories', id), {
      ownerId: uid,
      content: cleanContent,
      category: input.category,
      topic: cleanTopic,
      salience: Math.max(0, Math.min(1, input.salience ?? 0.85)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id,
      content: cleanContent,
      category: input.category,
      topic: cleanTopic,
      salience: input.salience ?? 0.85,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeMemory(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/memories/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Tasks
export async function fetchTasks(uid: string): Promise<AgentTaskItem[]> {
  const path = `users/${uid}/tasks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'tasks'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'Task'),
        prompt: String(data.prompt || ''),
        assignedAgent: (data.assignedAgent as AgentSpecialty) || 'maya',
        status: (data.status as TaskStatus) || 'queued',
        resultSummary: typeof data.resultSummary === 'string' ? data.resultSummary : undefined,
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTask(
  uid: string,
  input: {
    title: string;
    prompt: string;
    assignedAgent: AgentSpecialty;
    status: TaskStatus;
    resultSummary?: string;
  }
): Promise<AgentTaskItem> {
  const id = makeId('task');
  const path = `users/${uid}/tasks/${id}`;
  const cleanTitle = clampStr(input.title, 140) || 'New Task';
  const cleanPrompt = clampStr(input.prompt, 4000) || cleanTitle;
  const cleanSummary = input.resultSummary ? clampStr(input.resultSummary, 8000) : undefined;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: cleanTitle,
      prompt: cleanPrompt,
      assignedAgent: input.assignedAgent,
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanSummary) payload.resultSummary = cleanSummary;
    await setDoc(doc(db, 'users', uid, 'tasks', id), payload);
    const now = Date.now();
    return {
      id,
      title: cleanTitle,
      prompt: cleanPrompt,
      assignedAgent: input.assignedAgent,
      status: input.status,
      resultSummary: cleanSummary,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTaskStatus(
  uid: string,
  id: string,
  status: TaskStatus,
  resultSummary?: string
): Promise<void> {
  const path = `users/${uid}/tasks/${id}`;
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (resultSummary !== undefined) {
      payload.resultSummary = clampStr(resultSummary, 8000);
    }
    await updateDoc(doc(db, 'users', uid, 'tasks', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeTask(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/tasks/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Files
export async function fetchFiles(uid: string): Promise<GeneratedFileItem[]> {
  const path = `users/${uid}/files`;
  try {
    const q = query(
      collection(db, 'users', uid, 'files'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || 'file.txt'),
        fileType: (data.fileType as GeneratedFileItem['fileType']) || 'csv',
        contentText: String(data.contentText || ''),
        sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : 0,
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createFileRecord(
  uid: string,
  input: Omit<GeneratedFileItem, 'id' | 'createdAtMs'>
): Promise<GeneratedFileItem> {
  const id = makeId('file');
  const path = `users/${uid}/files/${id}`;
  const cleanName = clampStr(input.name, 140) || 'report.csv';
  const cleanContent = clampStr(input.contentText, 100000) || '{}';
  try {
    await setDoc(doc(db, 'users', uid, 'files', id), {
      ownerId: uid,
      name: cleanName,
      fileType: input.fileType,
      contentText: cleanContent,
      sizeBytes: Math.max(0, Math.round(input.sizeBytes)),
      createdAt: serverTimestamp(),
    });
    return {
      id,
      name: cleanName,
      fileType: input.fileType,
      contentText: cleanContent,
      sizeBytes: Math.max(0, Math.round(input.sizeBytes)),
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeFileRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/files/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'files', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Sites
export async function fetchSites(uid: string): Promise<GeneratedSiteItem[]> {
  const path = `users/${uid}/sites`;
  try {
    const q = query(
      collection(db, 'users', uid, 'sites'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'Zara Site'),
        prompt: String(data.prompt || ''),
        htmlCode: String(data.htmlCode || ''),
        language: data.language === 'en' ? 'en' : 'bn',
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveSiteRecord(
  uid: string,
  input: { id?: string; title: string; prompt: string; htmlCode: string; language: LanguageCode }
): Promise<GeneratedSiteItem> {
  const id = input.id || makeId('site');
  const path = `users/${uid}/sites/${id}`;
  const cleanTitle = clampStr(input.title, 120) || 'Zara Site';
  const cleanPrompt = clampStr(input.prompt, 2000) || cleanTitle;
  const cleanHtml = clampStr(input.htmlCode, 120000) || '<html></html>';
  try {
    if (input.id) {
      await updateDoc(doc(db, 'users', uid, 'sites', id), {
        title: cleanTitle,
        prompt: cleanPrompt,
        htmlCode: cleanHtml,
        language: input.language,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'sites', id), {
        ownerId: uid,
        title: cleanTitle,
        prompt: cleanPrompt,
        htmlCode: cleanHtml,
        language: input.language,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const now = Date.now();
    return {
      id,
      title: cleanTitle,
      prompt: cleanPrompt,
      htmlCode: cleanHtml,
      language: input.language,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeSiteRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/sites/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'sites', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Business Hub Records
export async function fetchBusinessRecords(uid: string): Promise<BusinessRecordItem[]> {
  const path = `users/${uid}/businessRecords`;
  try {
    const q = query(
      collection(db, 'users', uid, 'businessRecords'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        recordType: (data.recordType as BusinessRecordType) || 'lead',
        name: String(data.name || ''),
        phone: typeof data.phone === 'string' ? data.phone : undefined,
        status: String(data.status || 'New'),
        amountTotal: typeof data.amountTotal === 'number' ? data.amountTotal : 0,
        amountPaid: typeof data.amountPaid === 'number' ? data.amountPaid : 0,
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        category: typeof data.category === 'string' ? data.category : undefined,
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createBusinessRecord(
  uid: string,
  input: Omit<BusinessRecordItem, 'id' | 'createdAtMs' | 'updatedAtMs'>
): Promise<BusinessRecordItem> {
  const id = makeId('biz');
  const path = `users/${uid}/businessRecords/${id}`;
  const cleanName = clampStr(input.name, 120) || 'Entry';
  const cleanStatus = clampStr(input.status, 40) || 'New';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    recordType: input.recordType,
    name: cleanName,
    status: cleanStatus,
    amountTotal: Math.max(0, Number(input.amountTotal || 0)),
    amountPaid: Math.max(0, Number(input.amountPaid || 0)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.phone) payload.phone = clampStr(input.phone, 40);
  if (input.notes) payload.notes = clampStr(input.notes, 2000);
  if (input.category) payload.category = clampStr(input.category, 80);

  try {
    await setDoc(doc(db, 'users', uid, 'businessRecords', id), payload);
    const now = Date.now();
    return {
      ...input,
      id,
      name: cleanName,
      status: cleanStatus,
      amountTotal: Math.max(0, Number(input.amountTotal || 0)),
      amountPaid: Math.max(0, Number(input.amountPaid || 0)),
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateBusinessRecord(
  uid: string,
  id: string,
  updates: Partial<Pick<BusinessRecordItem, 'name' | 'phone' | 'status' | 'amountTotal' | 'amountPaid' | 'notes' | 'category'>>
): Promise<void> {
  const path = `users/${uid}/businessRecords/${id}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) clean.name = clampStr(updates.name, 120);
    if (updates.phone !== undefined) clean.phone = clampStr(updates.phone, 40);
    if (updates.status !== undefined) clean.status = clampStr(updates.status, 40);
    if (updates.amountTotal !== undefined) clean.amountTotal = Math.max(0, Number(updates.amountTotal));
    if (updates.amountPaid !== undefined) clean.amountPaid = Math.max(0, Number(updates.amountPaid));
    if (updates.notes !== undefined) clean.notes = clampStr(updates.notes, 2000);
    if (updates.category !== undefined) clean.category = clampStr(updates.category, 80);
    await updateDoc(doc(db, 'users', uid, 'businessRecords', id), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeBusinessRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/businessRecords/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'businessRecords', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Plugins & Skills
export async function fetchPlugins(uid: string): Promise<PluginSkillItem[]> {
  const path = `users/${uid}/plugins`;
  try {
    const q = query(
      collection(db, 'users', uid, 'plugins'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || ''),
        description: String(data.description || ''),
        triggerPrompt: typeof data.triggerPrompt === 'string' ? data.triggerPrompt : undefined,
        category: (data.category as PluginSkillItem['category']) || 'custom',
        enabled: Boolean(data.enabled),
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPlugin(
  uid: string,
  input: Omit<PluginSkillItem, 'id' | 'createdAtMs' | 'updatedAtMs'>
): Promise<PluginSkillItem> {
  const id = makeId('plg');
  const path = `users/${uid}/plugins/${id}`;
  const cleanName = clampStr(input.name, 80) || 'Skill';
  const cleanDesc = clampStr(input.description, 400) || 'Custom capability';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: cleanName,
    description: cleanDesc,
    category: input.category,
    enabled: input.enabled,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.triggerPrompt) payload.triggerPrompt = clampStr(input.triggerPrompt, 1500);
  try {
    await setDoc(doc(db, 'users', uid, 'plugins', id), payload);
    const now = Date.now();
    return {
      ...input,
      id,
      name: cleanName,
      description: cleanDesc,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function togglePluginEnabled(uid: string, id: string, enabled: boolean): Promise<void> {
  const path = `users/${uid}/plugins/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'plugins', id), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removePlugin(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/plugins/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'plugins', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Conversations & Messages (Multi-thread sync)
export async function fetchConversations(uid: string): Promise<ConversationSummary[]> {
  const listPath = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'Session'),
        mode: data.mode === 'solo' ? 'solo' : 'team',
        language: data.language === 'en' ? 'en' : 'bn',
        lastMessagePreview:
          typeof data.lastMessagePreview === 'string' ? data.lastMessagePreview : undefined,
        messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, listPath);
  }
}

export async function createNewConversation(
  uid: string,
  title: string,
  language: LanguageCode,
  mode: 'solo' | 'team'
): Promise<ConversationSummary> {
  const convId = makeId('conv');
  const path = `users/${uid}/conversations/${convId}`;
  const cleanTitle = clampStr(title, 120) || (language === 'bn' ? 'নতুন চ্যাট' : 'New Session');
  try {
    await setDoc(doc(db, 'users', uid, 'conversations', convId), {
      ownerId: uid,
      title: cleanTitle,
      mode,
      language,
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: convId,
      title: cleanTitle,
      mode,
      language,
      messageCount: 0,
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function touchConversationSummary(
  uid: string,
  conversationId: string,
  lastMessagePreview: string,
  messageCount: number,
  titleIfFirst?: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    const payload: Record<string, unknown> = {
      lastMessagePreview: clampStr(lastMessagePreview, 240),
      messageCount: Math.max(0, Math.min(100000, Math.floor(messageCount))),
      updatedAt: serverTimestamp(),
    };
    if (titleIfFirst) {
      payload.title = clampStr(titleIfFirst, 120) || 'Session';
    }
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function ensureDefaultConversation(
  uid: string,
  language: LanguageCode,
  mode: 'solo' | 'team'
): Promise<string> {
  const listPath = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(1)
    );
    const snap = await getDocs(q);
    if (!snap.empty) return snap.docs[0].id;

    const created = await createNewConversation(
      uid,
      language === 'bn' ? 'প্রধান সেশন' : 'Primary Session',
      language,
      mode
    );
    return created.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, listPath);
  }
}

export async function fetchConversationMessages(
  uid: string,
  conversationId: string
): Promise<ChatTurnMessage[]> {
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        role: (data.role as ChatTurnMessage['role']) || 'user',
        agentName: typeof data.agentName === 'string' ? data.agentName : undefined,
        text: String(data.text || ''),
        toolSummary: typeof data.toolSummary === 'string' ? data.toolSummary : undefined,
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function appendChatMessage(
  uid: string,
  conversationId: string,
  msg: Omit<ChatTurnMessage, 'id' | 'createdAtMs'>
): Promise<void> {
  const msgId = makeId('msg');
  const path = `users/${uid}/conversations/${conversationId}/messages/${msgId}`;
  const cleanText = clampStr(msg.text, 16000) || '...';
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      role: msg.role,
      text: cleanText,
      createdAt: serverTimestamp(),
    };
    if (msg.agentName) payload.agentName = clampStr(msg.agentName, 40);
    if (msg.toolSummary) payload.toolSummary = clampStr(msg.toolSummary, 1000);
    await setDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', msgId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearConversationMessages(
  uid: string,
  conversationId: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs.map((d) =>
        deleteDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', d.id))
      )
    );
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), {
      lastMessagePreview: '',
      messageCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteConversationWithMessages(
  uid: string,
  conversationId: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs.map((d) =>
        deleteDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', d.id))
      )
    );
    await deleteDoc(doc(db, 'users', uid, 'conversations', conversationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Known People (Face & Voice Biometric Memory)
export async function fetchKnownPeople(uid: string): Promise<RecognizedPerson[]> {
  const path = `users/${uid}/knownPeople`;
  try {
    const q = query(
      collection(db, 'users', uid, 'knownPeople'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || 'Person'),
        role: (data.role as PersonRole) || 'guest',
        relationship: typeof data.relationship === 'string' ? data.relationship : undefined,
        notes: String(data.notes || ''),
        canCommand: Boolean(data.canCommand),
        faceDescriptor: Array.isArray(data.faceDescriptor)
          ? data.faceDescriptor.map(Number).slice(0, 128)
          : [],
        voiceSignature: Array.isArray(data.voiceSignature)
          ? data.voiceSignature.map(Number).slice(0, 32)
          : undefined,
        thumbnailDataUrl:
          typeof data.thumbnailDataUrl === 'string' ? data.thumbnailDataUrl : undefined,
        lastSeenAtMs: typeof data.lastSeenAtMs === 'number' ? data.lastSeenAtMs : undefined,
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createKnownPersonRecord(
  uid: string,
  input: Omit<RecognizedPerson, 'id' | 'createdAtMs' | 'updatedAtMs'>
): Promise<RecognizedPerson> {
  const id = makeId('person');
  const path = `users/${uid}/knownPeople/${id}`;
  const cleanName = clampStr(input.name, 80) || 'Person';
  const cleanNotes = clampStr(input.notes, 2000);
  const cleanDescriptor = (input.faceDescriptor || []).slice(0, 128).map((n) => Number(n) || 0);
  const safeDescriptor =
    cleanDescriptor.length >= 16 ? cleanDescriptor : new Array(64).fill(0.125);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: cleanName,
    role: input.role,
    notes: cleanNotes,
    canCommand: Boolean(input.canCommand),
    faceDescriptor: safeDescriptor,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.relationship) payload.relationship = clampStr(input.relationship, 80);
  if (input.voiceSignature && input.voiceSignature.length > 0) {
    payload.voiceSignature = input.voiceSignature.slice(0, 32).map((n) => Number(n) || 0);
  }
  if (input.thumbnailDataUrl && input.thumbnailDataUrl.length <= 40000) {
    payload.thumbnailDataUrl = input.thumbnailDataUrl;
  }
  if (typeof input.lastSeenAtMs === 'number') {
    payload.lastSeenAtMs = Math.round(input.lastSeenAtMs);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'knownPeople', id), payload);
    const now = Date.now();
    return {
      ...input,
      id,
      name: cleanName,
      notes: cleanNotes,
      faceDescriptor: safeDescriptor,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateKnownPersonRecord(
  uid: string,
  id: string,
  updates: Partial<
    Pick<
      RecognizedPerson,
      | 'name'
      | 'role'
      | 'relationship'
      | 'notes'
      | 'canCommand'
      | 'faceDescriptor'
      | 'voiceSignature'
      | 'thumbnailDataUrl'
      | 'lastSeenAtMs'
    >
  >
): Promise<void> {
  const path = `users/${uid}/knownPeople/${id}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) clean.name = clampStr(updates.name, 80) || 'Person';
    if (updates.role !== undefined) clean.role = updates.role;
    if (updates.relationship !== undefined) clean.relationship = clampStr(updates.relationship, 80);
    if (updates.notes !== undefined) clean.notes = clampStr(updates.notes, 2000);
    if (updates.canCommand !== undefined) clean.canCommand = Boolean(updates.canCommand);
    if (updates.faceDescriptor !== undefined && updates.faceDescriptor.length >= 16) {
      clean.faceDescriptor = updates.faceDescriptor.slice(0, 128).map((n) => Number(n) || 0);
    }
    if (updates.voiceSignature !== undefined) {
      clean.voiceSignature = updates.voiceSignature.slice(0, 32).map((n) => Number(n) || 0);
    }
    if (updates.thumbnailDataUrl !== undefined && updates.thumbnailDataUrl.length <= 40000) {
      clean.thumbnailDataUrl = updates.thumbnailDataUrl;
    }
    if (updates.lastSeenAtMs !== undefined) {
      clean.lastSeenAtMs = Math.round(updates.lastSeenAtMs);
    }
    await updateDoc(doc(db, 'users', uid, 'knownPeople', id), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeKnownPersonRecord(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/knownPeople/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'knownPeople', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
