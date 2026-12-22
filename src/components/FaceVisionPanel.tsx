import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  Loader2,
  Plus,
  ScanFace,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { extractFaceDescriptorFromSource, findBestFaceMatch } from '../lib/faceBiometrics';
import type { LanguageCode, PersonRole, RecognizedPerson } from '../types/maya';

export interface FaceScanDraft {
  name?: string;
  role?: PersonRole;
  relationship?: string;
  notes?: string;
  canCommand?: boolean;
  autoIdentify?: boolean;
  nonce: number;
}

interface FaceVisionPanelProps {
  open: boolean;
  onClose: () => void;
  lang: LanguageCode;
  people: RecognizedPerson[];
  activePerson: { person: RecognizedPerson; confidencePct: number } | null;
  onActivePersonChange: (match: { person: RecognizedPerson; confidencePct: number } | null) => void;
  onSavePerson: (
    person: Omit<RecognizedPerson, 'id' | 'createdAtMs' | 'updatedAtMs'>
  ) => Promise<RecognizedPerson>;
  onUpdatePerson: (personId: string, patch: Partial<RecognizedPerson>) => Promise<void>;
  onDeletePerson: (personId: string) => Promise<void>;
  onSpeakText: (text: string) => Promise<void>;
  aiEngineConfig: Record<string, unknown>;
  scanRequestDraft?: FaceScanDraft | null;
}

export const FaceVisionPanel: React.FC<FaceVisionPanelProps> = ({
  open,
  onClose,
  lang,
  people,
  activePerson,
  onActivePersonChange,
  onSavePerson,
  onUpdatePerson,
  onDeletePerson,
  onSpeakText,
  aiEngineConfig,
  scanRequestDraft,
}) => {
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState('');
  const [autoWatch, setAutoWatch] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [detectedBox, setDetectedBox] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null
  );

  // New person enrollment draft
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<PersonRole>('friend');
  const [relationshipInput, setRelationshipInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [canCommandInput, setCanCommandInput] = useState(false);

  // Inline fact editor
  const [factDraftById, setFactDraftById] = useState<Record<string, string>>({});

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastGreetAtRef = useRef<Record<string, number>>({});
  const peopleRef = useRef<RecognizedPerson[]>(people);
  useEffect(() => {
    peopleRef.current = people;
  }, [people]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
    setDetectedBox(null);
  };

  const startCamera = async () => {
    if (streamRef.current) return true;
    setCamError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      streamRef.current = stream;
      setCamActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      }, 60);
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : lang === 'bn'
            ? 'ক্যামেরা চালু করা যায়নি।'
            : 'Camera access denied or unavailable.';
      setCamError(msg);
      return false;
    }
  };

  useEffect(() => {
    if (open) {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      if (!open) stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Apply prefilled scan drafts triggered by Zara voice/text command
  useEffect(() => {
    if (!scanRequestDraft) return;
    if (scanRequestDraft.name !== undefined) setNameInput(scanRequestDraft.name);
    if (scanRequestDraft.role) setRoleInput(scanRequestDraft.role);
    if (scanRequestDraft.relationship !== undefined) setRelationshipInput(scanRequestDraft.relationship);
    if (scanRequestDraft.notes !== undefined) setNotesInput(scanRequestDraft.notes);
    if (scanRequestDraft.canCommand !== undefined) setCanCommandInput(scanRequestDraft.canCommand);

    if (open) {
      void startCamera().then((ok) => {
        if (ok && scanRequestDraft.autoIdentify) {
          window.setTimeout(() => {
            void runIdentifyPass(true);
          }, 700);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanRequestDraft?.nonce]);

  const buildWelcomeLine = (person: RecognizedPerson): string => {
    if (person.role === 'commander') {
      return lang === 'bn'
        ? `স্বাগতম ${person.name}! আমি জারা, আপনার সব নির্দেশ পালনের জন্য প্রস্তুত।`
        : `Welcome back, ${person.name}! Systems are online and awaiting your command.`;
    }
    if (person.canCommand) {
      return lang === 'bn'
        ? `নমস্কার ${person.name}${person.relationship ? ` (${person.relationship})` : ''}! আপনাকে দেখে ভালো লাগলো। আপনি আমাকে কমান্ড দিতে পারেন।`
        : `Hello ${person.name}${person.relationship ? ` (${person.relationship})` : ''}! Great to see you—your command access is active.`;
    }
    return lang === 'bn'
      ? `স্বাগতম ${person.name}${person.relationship ? ` (${person.relationship})` : ''}! অনুমোদিত অতিথি হিসেবে আপনাকে অভ্যর্থনা জানাচ্ছি।`
      : `Welcome ${person.name}! Lovely to see you here today.`;
  };

  const runIdentifyPass = async (forceGreet = false) => {
    const vid = videoRef.current;
    if (!vid || vid.readyState < 2 || !camActive) return;
    const sample = await extractFaceDescriptorFromSource(vid);
    if (!sample || !sample.detected) {
      setDetectedBox(null);
      onActivePersonChange(null);
      if (forceGreet) {
        const msg =
          lang === 'bn'
            ? 'ক্যামেরার সামনে কোনো মুখ শনাক্ত হয়নি। দয়া করে আলোতে মুখ সামনে এনে আবার চেষ্টা করুন।'
            : 'No clear face detected in front of the camera yet. Center your face and try again.';
        setStatusMessage(msg);
      }
      return;
    }
    setDetectedBox(
      sample.faceBox
        ? { x: sample.faceBox.x, y: sample.faceBox.y, w: sample.faceBox.width, h: sample.faceBox.height }
        : null
    );

    const savedPeople = peopleRef.current;
    if (savedPeople.length === 0) {
      onActivePersonChange(null);
      return;
    }

    const match = findBestFaceMatch(sample.descriptor, savedPeople, 0.88);
    if (match) {
      const confidencePct = Math.max(60, Math.min(99, Math.round(match.confidence * 100)));
      onActivePersonChange({ person: match.person, confidencePct });
      const now = Date.now();
      const prevAt = lastGreetAtRef.current[match.person.id] || 0;
      if (forceGreet || now - prevAt > 60000) {
        lastGreetAtRef.current[match.person.id] = now;
        const greeting = buildWelcomeLine(match.person);
        setStatusMessage(greeting);
        void onUpdatePerson(match.person.id, { lastSeenAtMs: now });
        void onSpeakText(greeting);
      }
    } else {
      onActivePersonChange(null);
      if (forceGreet) {
        const msg =
          lang === 'bn'
            ? 'সামনের ব্যক্তিকে এখনও মেমোরিতে সংরক্ষণ করা হয়নি। নাম লিখে স্ক্যান করে সেভ করুন।'
            : 'This person is not in People Memory yet. Enter their name and click Scan & Remember.';
        setStatusMessage(msg);
        void onSpeakText(msg);
      }
    }
  };

  // Continuous auto-greet loop when camera + Auto-Watch are active
  useEffect(() => {
    if (!open || !camActive || !autoWatch) return;
    const timer = window.setInterval(() => {
      void runIdentifyPass(false);
    }, 2200);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, camActive, autoWatch, lang]);

  const handleScanAndRemember = async () => {
    if (scanning) return;
    const cleanName = nameInput.trim();
    if (!cleanName) {
      setCamError(lang === 'bn' ? 'দয়া করে ব্যক্তির নাম লিখুন।' : 'Please enter a name before scanning.');
      return;
    }
    const vid = videoRef.current;
    if (!vid || vid.readyState < 2) {
      const started = await startCamera();
      if (!started) return;
      setCamError(
        lang === 'bn'
          ? 'ক্যামেরা চালু হয়েছে — ২ সেকেন্ড পর আবার স্ক্যান চাপুন।'
          : 'Camera just started — click Scan & Remember again in a moment.'
      );
      return;
    }

    setScanning(true);
    setCamError('');
    try {
      const sample = await extractFaceDescriptorFromSource(vid);
      if (!sample) {
        throw new Error(lang === 'bn' ? 'ক্যামেরা ফ্রেম পড়া যায়নি।' : 'Could not sample face from camera.');
      }
      setDetectedBox(
        sample.faceBox
          ? { x: sample.faceBox.x, y: sample.faceBox.y, w: sample.faceBox.width, h: sample.faceBox.height }
          : null
      );

      let finalNotes = notesInput.trim();
      if (!finalNotes) {
        try {
          const descRes = await fetch('/api/ai/vision-describe-person', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: sample.frameBase64,
              language: lang,
              ...aiEngineConfig,
            }),
          });
          const descJson = (await descRes.json()) as { description?: string };
          if (descJson.description) {
            finalNotes = descJson.description;
          }
        } catch {
          // Optional AI vision description
        }
      }

      const saved = await onSavePerson({
        name: cleanName,
        role: roleInput,
        relationship: relationshipInput.trim() || undefined,
        notes: finalNotes || (lang === 'bn' ? 'ক্যামেরা থেকে স্ক্যান করা হয়েছে' : 'Scanned via live camera'),
        canCommand: roleInput === 'commander' ? true : canCommandInput,
        faceDescriptor: sample.descriptor,
        thumbnailDataUrl: sample.thumbnailDataUrl,
        lastSeenAtMs: Date.now(),
      });

      onActivePersonChange({ person: saved, confidencePct: 99 });
      lastGreetAtRef.current[saved.id] = Date.now();

      const confirmLine =
        lang === 'bn'
          ? `${saved.name}-এর চেহারা ও তথ্য মেমোরিতে সংরক্ষণ করা হয়েছে।`
          : `Scanned and remembered ${saved.name} into People Memory.`;
      setStatusMessage(confirmLine);
      void onSpeakText(confirmLine);

      setNameInput('');
      setRelationshipInput('');
      setNotesInput('');
      setCanCommandInput(false);
    } catch (err) {
      setCamError(err instanceof Error ? err.message : 'Face scan failed');
    } finally {
      setScanning(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl border border-sky-500/30 bg-[#070B16] text-slate-100 shadow-2xl p-5 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <ScanFace className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {lang === 'bn' ? 'ফেস রিকগনিশন, কমান্ডার ভিশন ও পিপল মেমোরি' : 'Face Vision, Auto-Greet & People Memory'}
              </h2>
              <p className="text-xs text-slate-400">
                {lang === 'bn'
                  ? 'ক্যামেরার সামনে থাকা মানুষকে চিনবে, অভিবাদন জানাবে এবং অনুমতি দিলে তার কমান্ডে কাজ করবে।'
                  : 'Recognizes Commander & remembered people on camera, welcomes them automatically, and enforces command permissions.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-white/10 bg-[#0A101F] cursor-pointer">
              <input
                type="checkbox"
                checked={autoWatch}
                onChange={(e) => setAutoWatch(e.target.checked)}
              />
              <span>{lang === 'bn' ? 'অটো-অভিবাদন' : 'Auto-Greet'}</span>
            </label>
            <button
              type="button"
              onClick={() => (camActive ? stopCamera() : void startCamera())}
              className="px-3 py-1.5 rounded-lg border border-white/15 bg-[#0A101F] hover:border-sky-400 text-xs font-medium inline-flex items-center gap-1.5"
            >
              {camActive ? <CameraOff className="w-3.5 h-3.5 text-rose-400" /> : <Camera className="w-3.5 h-3.5 text-emerald-400" />}
              {camActive ? 'Stop Cam' : 'Start Cam'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Face Vision"
              className="p-2 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Live Camera & Identification HUD */}
          <div className="lg:col-span-6 space-y-3">
            <div className="relative aspect-[4/3] rounded-2xl overflow-hidden border border-sky-500/25 bg-[#050811] flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${camActive ? 'opacity-100' : 'opacity-20'}`}
              />

              {/* Scanline Overlay */}
              {camActive && (
                <div
                  className="pointer-events-none absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-sky-400 to-transparent"
                  style={{ animation: 'zara-scanline 2.5s linear infinite' }}
                />
              )}

              {/* Face Bounding HUD Frame */}
              {camActive && detectedBox && (
                <div
                  className={`pointer-events-none absolute border-2 rounded-xl transition-all duration-200 ${
                    activePerson ? 'border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.5)]' : 'border-sky-400/75'
                  }`}
                  style={{
                    left: `${detectedBox.x * 100}%`,
                    top: `${detectedBox.y * 100}%`,
                    width: `${detectedBox.w * 100}%`,
                    height: `${detectedBox.h * 100}%`,
                  }}
                >
                  <div className="absolute -top-6 left-0 px-2 py-0.5 rounded bg-black/80 text-[11px] font-semibold whitespace-nowrap">
                    {activePerson
                      ? `${activePerson.person.name} · ${activePerson.confidencePct}%`
                      : lang === 'bn'
                        ? 'অপরিচিত মুখ'
                        : 'Unknown Face'}
                  </div>
                </div>
              )}

              {!camActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
                  <Camera className="w-9 h-9 text-sky-400/70" />
                  <span>{camError || (lang === 'bn' ? 'ক্যামেরা বন্ধ আছে' : 'Camera is paused')}</span>
                </div>
              )}
            </div>

            {/* Active Recognition Status Strip */}
            <div className="p-3.5 rounded-xl border border-white/10 bg-[#0A101F] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {activePerson ? (
                  <>
                    <UserCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {activePerson.person.name} · {activePerson.confidencePct}% Match
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        Role: {activePerson.person.role}
                        {activePerson.person.relationship ? ` (${activePerson.person.relationship})` : ''} ·{' '}
                        {activePerson.person.canCommand ? 'Can Command Zara ✓' : 'Greet Only'}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <Eye className="w-5 h-5 text-sky-400 shrink-0" />
                    <div className="text-xs text-slate-300">
                      {lang === 'bn'
                        ? `মোট সংরক্ষিত ব্যক্তি: ${people.length} জন`
                        : `${people.length} face profile(s) in People Memory`}
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                disabled={!camActive}
                onClick={() => void runIdentifyPass(true)}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'শনাক্ত ও অভিবাদন' : 'Identify & Greet'}
              </button>
            </div>

            {statusMessage && (
              <div className="p-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}
            {camError && (
              <div className="p-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs">
                {camError}
              </div>
            )}
          </div>

          {/* Right: Scan New Person & Saved Profiles */}
          <div className="lg:col-span-6 space-y-4">
            {/* Scan & Enroll New Person Form */}
            <div className="p-4 rounded-2xl border border-sky-500/20 bg-[#0A101F] space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-400 uppercase tracking-wide">
                <UserPlus className="w-4 h-4" />
                {lang === 'bn' ? 'সামনে থাকা ব্যক্তিকে স্ক্যান ও মনে রাখুন' : 'Scan Front Person & Save to Memory'}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={lang === 'bn' ? 'নাম লিখুন (যেমন: রাকিব / মা)' : 'Person Name (e.g. Alex, Mom)'}
                  className="px-3 py-2 rounded-xl border border-white/10 bg-[#050811] text-white"
                />
                <select
                  value={roleInput}
                  onChange={(e) => {
                    const r = e.target.value as PersonRole;
                    setRoleInput(r);
                    if (r === 'commander') setCanCommandInput(true);
                  }}
                  className="px-3 py-2 rounded-xl border border-white/10 bg-[#050811] text-white"
                >
                  <option value="commander">Commander (Owner)</option>
                  <option value="family">Family Member</option>
                  <option value="friend">Friend</option>
                  <option value="colleague">Colleague / Team</option>
                  <option value="guest">Guest / Visitor</option>
                </select>
                <input
                  type="text"
                  value={relationshipInput}
                  onChange={(e) => setRelationshipInput(e.target.value)}
                  placeholder={lang === 'bn' ? 'সম্পর্ক (ভাই, বন্ধু, বস...)' : 'Relationship (Brother, Partner...)'}
                  className="px-3 py-2 rounded-xl border border-white/10 bg-[#050811] text-white"
                />
                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder={lang === 'bn' ? 'তথ্য / নোট (খালি রাখলে AI লিখবে)' : 'Notes/info (blank = AI auto-note)'}
                  className="px-3 py-2 rounded-xl border border-white/10 bg-[#050811] text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={roleInput === 'commander' || canCommandInput}
                  disabled={roleInput === 'commander'}
                  onChange={(e) => setCanCommandInput(e.target.checked)}
                />
                <span>
                  {lang === 'bn'
                    ? 'এই ব্যক্তি জারাকে কমান্ড দিতে পারবে (তার কমান্ড অনুযায়ী কাজ করবে)'
                    : 'Allow this person to issue commands to Zara'}
                </span>
              </label>

              <button
                type="button"
                disabled={scanning}
                onClick={() => void handleScanAndRemember()}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanFace className="w-4 h-4" />}
                {scanning
                  ? (lang === 'bn' ? 'ফেস ও তথ্য সংরক্ষণ হচ্ছে...' : 'Scanning Face...')
                  : (lang === 'bn' ? 'ফেস স্ক্যান ও মনে রাখুন' : 'Scan Face & Remember')}
              </button>
            </div>

            {/* Remembered People List */}
            <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                {lang === 'bn' ? `সংরক্ষিত ব্যক্তিরা (${people.length})` : `Remembered People (${people.length})`}
              </div>

              {people.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-white/10 text-xs text-slate-400 text-center">
                  {lang === 'bn'
                    ? 'এখনও কোনো ফেস প্রোফাইল সেভ করা হয়নি। উপরে নাম দিয়ে কমান্ডার বা পরিচিতজন স্ক্যান করুন।'
                    : 'No faces saved yet. Enroll Commander or scan someone in front of the camera above.'}
                </div>
              ) : (
                people.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl border border-white/10 bg-[#0A101F] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {p.thumbnailDataUrl ? (
                          <img
                            src={p.thumbnailDataUrl}
                            alt={p.name}
                            className="w-10 h-10 rounded-full object-cover border border-sky-500/40 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 text-xs font-bold shrink-0">
                            {p.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                            <span>{p.name}</span>
                            <span className="text-[10px] font-medium text-sky-400 uppercase">
                              {p.role}
                            </span>
                            {p.voiceSignature && p.voiceSignature.length > 0 && (
                              <span className="text-[10px] text-emerald-400">· Voice ID</span>
                            )}
                          </div>
                          {p.relationship && (
                            <div className="text-[11px] text-slate-400">{p.relationship}</div>
                          )}
                          {p.notes && (
                            <div className="text-[11px] text-slate-300 mt-0.5 break-words">{p.notes}</div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void onUpdatePerson(p.id, { canCommand: !p.canCommand })}
                          title={p.canCommand ? 'Can command Zara' : 'Greeting only'}
                          className={`px-2 py-1 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 ${
                            p.canCommand
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                              : 'border-white/10 text-slate-400 hover:border-sky-500/40'
                          }`}
                        >
                          {p.canCommand ? <Shield className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                          {p.canCommand ? 'Cmd ON' : 'Greet Only'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeletePerson(p.id)}
                          aria-label={`Remove ${p.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Add Fact / Memory Info */}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={factDraftById[p.id] || ''}
                        onChange={(e) =>
                          setFactDraftById((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder={lang === 'bn' ? `${p.name} সম্পর্কে নতুন তথ্য যোগ করুন...` : `Add new info about ${p.name}...`}
                        className="flex-1 px-2.5 py-1 rounded-lg border border-white/10 bg-[#050811] text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const fact = (factDraftById[p.id] || '').trim();
                          if (!fact) return;
                          const mergedNotes = p.notes ? `${p.notes} | ${fact}` : fact;
                          void onUpdatePerson(p.id, { notes: mergedNotes });
                          setFactDraftById((prev) => ({ ...prev, [p.id]: '' }));
                        }}
                        className="px-2.5 py-1 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> Save Info
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
