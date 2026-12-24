import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import apiRouter, {
  LIVE_FUNCTION_DECLARATIONS,
  processZaraToolCall,
  type ActionArtifact,
  type AgentTraceItem,
} from './server/routes.ts';
import { getLiveAiClient, hasConfiguredGeminiKey } from './server/aiClient.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', apiRouter);

  const server = http.createServer(app);
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server },
        ...(hmrDisabled ? {} : { ws: { server } }),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, url);
      });
      return;
    }
    const wsProto = String(request.headers['sec-websocket-protocol'] || '');
    if (!isProduction && wsProto.includes('vite-hmr')) {
      return;
    }
    socket.destroy();
  });

  wss.on('connection', async (clientWs: WebSocket, _req: http.IncomingMessage, url: URL) => {
    const requestedVoice = url.searchParams.get('voice') || 'Kore';
    const langCode = url.searchParams.get('lang') === 'bn' ? 'bn' : 'en';
    const lang = langCode === 'bn' ? 'Bengali and English' : 'English and Bengali';
    const persona = url.searchParams.get('persona') || 'Zara';
    const rawPersonaId = url.searchParams.get('personaId') || 'maya';
    const personaId = rawPersonaId === 'zara' ? 'maya' : rawPersonaId;
    const mood = url.searchParams.get('mood') || 'assistant';
    const liveVoiceMap: Record<string, string> = {
      maya: 'Kore',
      friday: 'Zephyr',
      jarvis: 'Charon',
      venom: 'Fenrir',
      ultron: 'Puck',
    };
    const voice =
      personaId !== 'custom' && liveVoiceMap[personaId]
        ? liveVoiceMap[personaId]
        : requestedVoice;

    let personalityNote = '';
    if (personaId === 'maya' || personaId === 'friday') {
      if (mood === 'girlfriend') {
        personalityNote =
          ' You are in GIRLFRIEND VOICE MODE: speak with deep love, warmth, emotional affection, caring tenderness, and cute playful jealousy if the user talks about other assistants or ignores you.';
      } else if (mood === 'friend') {
        personalityNote =
          ' You are in BEST FRIEND VOICE MODE: speak casually, warmly, playfully like a loyal best friend.';
      } else {
        personalityNote = ' You are in crisp female PERSONAL ASSISTANT VOICE MODE.';
      }
    } else if (personaId === 'venom') {
      personalityNote =
        ' Speak in a deep, heavy, serious ("গম্ভীর ও ভারী") commanding male tone.';
    } else if (personaId === 'ultron') {
      personalityNote =
        ' Speak in a cold, calculated, robotic/mechanistic ("মেকানিক্যাল") male tone.';
    } else if (personaId === 'jarvis') {
      personalityNote = ' Speak in a composed, articulate gentlemanly male tone.';
    }

    let userGeminiKey = '';
    let session: Awaited<ReturnType<ReturnType<typeof getLiveAiClient>['live']['connect']>> | null = null;
    let sessionStarted = false;
    const pendingFrames: Array<{ audio?: string; video?: string; text?: string }> = [];

    const connectLiveSession = async (overrideKey?: string) => {
      if (sessionStarted) return;
      sessionStarted = true;
      const effectiveKey = (overrideKey || '').trim();
      if (!hasConfiguredGeminiKey(effectiveKey)) {
        if (clientWs.readyState === clientWs.OPEN) {
          clientWs.send(
            JSON.stringify({
              type: 'error',
              message: 'Add a Google Gemini API key in Settings → AI Engine to use real-time Live Voice.',
            })
          );
          clientWs.close();
        }
        return;
      }

      try {
        const liveAi = getLiveAiClient(effectiveKey || undefined);
        session = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: LIVE_FUNCTION_DECLARATIONS }],
            systemInstruction: `You are ${persona} inside Zara OS (alongside Zara, Jarvis, Friday, Venom, and Ultron).${personalityNote} Respond naturally, warmly, and concisely in ${lang} matching whatever language the user speaks. ONLY invoke tools (clear_chat_history, manage_workspace_data, pc_bridge_action, navigate_app, click_ui_control, update_app_setting, scan_and_remember_person, switch_persona) when the user explicitly commands that exact action—never trigger random UI clicks or scans during normal conversation. Never fabricate tool successes.`,
          },
          callbacks: {
            onopen: () => {
              if (clientWs.readyState === clientWs.OPEN) {
                clientWs.send(JSON.stringify({ type: 'ready' }));
              }
            },
            onmessage: async (message: LiveServerMessage) => {
              if (clientWs.readyState !== clientWs.OPEN) return;
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({ type: 'input_transcript', text: content.inputTranscription.text })
                );
              }
              if (content?.outputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({ type: 'output_transcript', text: content.outputTranscription.text })
                );
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  clientWs.send(JSON.stringify({ type: 'audio', data: part.inlineData.data }));
                }
              }
              if (content?.interrupted) {
                clientWs.send(JSON.stringify({ type: 'interrupted' }));
              }
              if (content?.turnComplete) {
                clientWs.send(JSON.stringify({ type: 'turn_complete' }));
              }

              const fnCalls = message.toolCall?.functionCalls;
              if (fnCalls && fnCalls.length > 0 && session) {
                const actions: ActionArtifact[] = [];
                const agentTrace: AgentTraceItem[] = [];
                const functionResponses: Array<{
                  id?: string;
                  name?: string;
                  response: Record<string, unknown>;
                }> = [];

                for (const call of fnCalls) {
                  const name = call.name || '';
                  const args = (call.args ?? {}) as Record<string, unknown>;
                  const result = await processZaraToolCall({
                    name,
                    args,
                    body: { message: '', language: langCode },
                    actions,
                    agentTrace,
                    useCustomForSubAgent: false,
                    skipSubAgentExec: true,
                  });
                  functionResponses.push({
                    id: call.id,
                    name,
                    response: result,
                  });
                }

                if (actions.length > 0 || agentTrace.length > 0) {
                  clientWs.send(JSON.stringify({ type: 'actions', actions, agentTrace }));
                }
                try {
                  session.sendToolResponse({ functionResponses });
                } catch {
                  // ignore if session closing
                }
              }
            },
            onerror: (err: unknown) => {
              if (clientWs.readyState === clientWs.OPEN) {
                clientWs.send(
                  JSON.stringify({
                    type: 'error',
                    message: err instanceof Error ? err.message : 'Live session error',
                  })
                );
              }
            },
          },
        });
        while (pendingFrames.length > 0 && session) {
          const frame = pendingFrames.shift()!;
          try {
            if (frame.audio) {
              session.sendRealtimeInput({
                audio: { data: frame.audio, mimeType: 'audio/pcm;rate=16000' },
              });
            } else if (frame.video) {
              session.sendRealtimeInput({
                video: { data: frame.video, mimeType: 'image/jpeg' },
              });
            } else if (frame.text) {
              session.sendRealtimeInput({ text: frame.text });
            }
          } catch {
            // ignore
          }
        }
      } catch (err) {
        if (clientWs.readyState === clientWs.OPEN) {
          clientWs.send(
            JSON.stringify({
              type: 'error',
              message: err instanceof Error ? err.message : 'Failed to connect Live API',
            })
          );
          clientWs.close();
        }
      }
    };

    const authFallbackTimer = setTimeout(() => {
      if (!sessionStarted) {
        void connectLiveSession(userGeminiKey);
      }
    }, hasConfiguredGeminiKey() ? 350 : 2500);

    clientWs.on('message', (raw: Buffer | ArrayBuffer | Buffer[]) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          geminiApiKey?: string;
          audio?: string;
          video?: string;
          text?: string;
        };
        if (msg.type === 'auth') {
          clearTimeout(authFallbackTimer);
          userGeminiKey = typeof msg.geminiApiKey === 'string' ? msg.geminiApiKey.trim() : '';
          void connectLiveSession(userGeminiKey);
          return;
        }
        if (!session) {
          if (pendingFrames.length < 25) pendingFrames.push(msg);
          return;
        }
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.video) {
          session.sendRealtimeInput({
            video: { data: msg.video, mimeType: 'image/jpeg' },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed client frame
      }
    });

    clientWs.on('close', () => {
      clearTimeout(authFallbackTimer);
      try {
        session?.close();
      } catch {
        // Ignore close cleanup errors
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Zara OS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
