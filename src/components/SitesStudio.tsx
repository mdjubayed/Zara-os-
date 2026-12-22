import React, { useState } from 'react';
import { Code2, Download, Eye, Globe, Loader2, Sparkles, Trash2 } from 'lucide-react';
import type { GeneratedSiteItem, LanguageCode } from '../types/maya';

interface SitesStudioProps {
  lang: LanguageCode;
  answerLang?: LanguageCode;
  sites: GeneratedSiteItem[];
  aiEngineConfig?: Record<string, unknown>;
  onSaveSite: (input: {
    id?: string;
    title: string;
    prompt: string;
    htmlCode: string;
    language: LanguageCode;
  }) => Promise<GeneratedSiteItem>;
  onDeleteSite: (id: string) => Promise<void>;
}

export const SitesStudio: React.FC<SitesStudioProps> = ({
  lang,
  answerLang = 'bn',
  sites,
  aiEngineConfig,
  onSaveSite,
  onDeleteSite,
}) => {
  const [prompt, setPrompt] = useState('');
  const [activeSite, setActiveSite] = useState<GeneratedSiteItem | null>(sites[0] || null);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async (e: React.FormEvent, refineExisting = false) => {
    e.preventDefault();
    if (!prompt.trim() || generating) return;
    setGenerating(true);
    setError('');

    try {
      const res = await fetch('/api/ai/site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          existingHtml: refineExisting && activeSite ? activeSite.htmlCode : undefined,
          language: answerLang,
          ...(aiEngineConfig || {}),
        }),
      });
      const data = (await res.json()) as {
        title?: string;
        htmlCode?: string;
        error?: string;
      };
      if (!res.ok || !data.htmlCode) {
        setError(data.error || 'Failed to generate site.');
        return;
      }

      const saved = await onSaveSite({
        id: refineExisting && activeSite ? activeSite.id : undefined,
        title: data.title || 'Zara Site',
        prompt: prompt.trim(),
        htmlCode: data.htmlCode,
        language: answerLang,
      });
      setActiveSite(saved);
      setPrompt('');
    } catch {
      setError('Network error while building website.');
    } finally {
      setGenerating(false);
    }
  };

  const downloadHtml = () => {
    if (!activeSite) return;
    const blob = new Blob([activeSite.htmlCode], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSite.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 h-full flex flex-col">
      <div className="rounded-2xl border border-black/10 dark:border-sky-500/15 bg-white dark:bg-[#0A101F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Globe className="w-5 h-5 text-sky-400" />
              {lang === 'bn' ? 'জারা সাইটস স্টুডিও (ভয়েস/টেক্সট থেকে ওয়েবসাইট)' : 'Zara Sites Studio'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Describe any business landing page, shop, or portfolio and preview live HTML immediately.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => handleGenerate(e, false)} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'উদাহরণ: ঢাকার একটি মডার্ন ক্যাফের জন্য ওয়েবসাইট বানাও...'
                : 'Describe the website you want to build or refine...'
            }
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-black/10 dark:border-sky-500/20 bg-slate-50 dark:bg-[#050811] text-sm"
          />
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-50 shrink-0"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {lang === 'bn' ? 'নতুন ওয়েবসাইট' : 'Build New Site'}
          </button>
          {activeSite && (
            <button
              type="button"
              disabled={generating || !prompt.trim()}
              onClick={(e) => handleGenerate(e, true)}
              className="px-4 py-2.5 rounded-xl border border-sky-500/40 text-sky-400 hover:bg-sky-500/10 text-sm font-medium disabled:opacity-40 shrink-0"
            >
              Update Active
            </button>
          )}
        </form>

        {error && <div className="text-xs text-rose-400">{error}</div>}
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-4 min-h-[440px]">
        {/* Saved Sites Sidebar */}
        <div className="rounded-2xl border border-black/10 dark:border-sky-500/15 bg-white dark:bg-[#0A101F] p-3 space-y-2 overflow-y-auto">
          <div className="text-xs font-semibold text-slate-400 px-1">
            Saved Sites · {sites.length}
          </div>
          {sites.length === 0 ? (
            <p className="text-xs text-slate-500 p-2">No websites built yet.</p>
          ) : (
            sites.map((site) => (
              <div
                key={site.id}
                onClick={() => setActiveSite(site)}
                className={`cursor-pointer rounded-xl border p-3 flex items-center justify-between gap-2 transition-colors ${
                  activeSite?.id === site.id
                    ? 'border-sky-500 bg-sky-500/10'
                    : 'border-black/10 dark:border-white/10 hover:border-sky-500/30'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{site.title}</div>
                  <div className="text-[11px] text-slate-400 truncate">{site.prompt}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDeleteSite(site.id);
                    if (activeSite?.id === site.id) setActiveSite(null);
                  }}
                  className="p-1 text-slate-400 hover:text-rose-400 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Live Preview / Code Area */}
        <div className="lg:col-span-3 rounded-2xl border border-black/10 dark:border-sky-500/15 bg-white dark:bg-[#0A101F] flex flex-col overflow-hidden">
          {activeSite ? (
            <>
              <div className="px-4 py-2.5 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2">
                <div className="text-sm font-semibold truncate">{activeSite.title}</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium ${
                      viewMode === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('code')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium ${
                      viewMode === 'code' ? 'bg-blue-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    HTML
                  </button>
                  <button
                    type="button"
                    onClick={downloadHtml}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-black/10 dark:border-white/10 text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </button>
                </div>
              </div>

              {viewMode === 'preview' ? (
                <iframe
                  title={activeSite.title}
                  srcDoc={activeSite.htmlCode}
                  sandbox="allow-scripts"
                  className="w-full flex-1 min-h-[420px] bg-white"
                />
              ) : (
                <pre className="p-4 flex-1 overflow-auto text-xs font-mono text-slate-300 bg-[#090B0F]">
                  {activeSite.htmlCode}
                </pre>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-400">
              Enter a description above to build and preview your website.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
