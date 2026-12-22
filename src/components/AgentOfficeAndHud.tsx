import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  HardDrive,
  Maximize2,
  MessageSquare,
  Plus,
  Users,
} from 'lucide-react';
import { PERSONAS, SPECIALIST_AGENTS } from '../config/personas';
import { TOOL_CATEGORIES_25, TOTAL_TOOL_COUNT } from '../config/toolCatalog';
import type {
  AgentTaskItem,
  AgentTraceStep,
  LanguageCode,
  PersonaId,
  WorkspaceSection,
} from '../types/maya';
import { PersonaAvatar } from './PersonaAvatar';

interface AgentOfficeAndHudProps {
  mode: 'office' | 'hud' | 'list';
  lang: LanguageCode;
  personaId: PersonaId;
  userName?: string;
  tasks: AgentTaskItem[];
  traces: AgentTraceStep[];
  memoriesCount: number;
  filesCount: number;
  sitesCount: number;
  enabledToolCategories?: Record<string, boolean>;
  onToggleToolCategory?: (categoryId: string) => void;
  onNavigate: (section: WorkspaceSection) => void;
  onQuickPrompt: (prompt: string) => void;
}

export const AgentOfficeAndHud: React.FC<AgentOfficeAndHudProps> = ({
  mode,
  lang,
  personaId,
  userName = 'Commander',
  tasks,
  traces,
  memoriesCount,
  filesCount,
  sitesCount,
  enabledToolCategories,
  onToggleToolCategory,
  onNavigate,
  onQuickPrompt,
}) => {
  const officeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredStation, setHoveredStation] = useState<string | null>(null);
  const [roomZoom, setRoomZoom] = useState<number>(100);
  const [expanded, setExpanded] = useState(false);

  const persona = PERSONAS[personaId] ?? PERSONAS.maya;
  const accentHex = persona.accentHex || '#0EA5E9';

  const latestStatusLine = useMemo(() => {
    if (traces[0]) return `${traces[0].agent.toUpperCase()}: ${traces[0].action}`;
    const hr = new Date().getHours();
    const greeting = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    return lang === 'bn'
      ? `সুপ্রভাত ${userName}! অফিস শান্ত ও প্রস্তুত আছে।`
      : `${greeting} ${userName}! The office is quiet.`;
  }, [traces, lang, userName]);

  // 2.5D Isometric/Perspective Cyber Office Canvas (matching ref_maya_os_8.webp)
  useEffect(() => {
    if (mode !== 'office') return;
    const canvas = officeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const worldMapDots: Array<[number, number]> = [
      [0.12, 0.25], [0.16, 0.22], [0.2, 0.28], [0.18, 0.36], [0.22, 0.44], [0.25, 0.56], [0.28, 0.68], [0.24, 0.76],
      [0.44, 0.22], [0.48, 0.26], [0.52, 0.24], [0.46, 0.38], [0.5, 0.45], [0.54, 0.52], [0.51, 0.65], [0.49, 0.74],
      [0.6, 0.22], [0.66, 0.26], [0.72, 0.24], [0.78, 0.28], [0.84, 0.34], [0.68, 0.38], [0.74, 0.44], [0.8, 0.48], [0.82, 0.68], [0.86, 0.72],
    ];

    const meetingCrew = [
      { rx: 0.24, ry: 0.47, shirt: '#3B82F6', hair: '#1E293B', phase: 0.2, name: 'Rohan' },
      { rx: 0.38, ry: 0.45, shirt: '#10B981', hair: '#78350F', phase: 1.1, name: 'Aria' },
      { rx: 0.54, ry: 0.45, shirt: '#F59E0B', hair: '#0F172A', phase: 2.0, name: 'Dev' },
      { rx: 0.72, ry: 0.47, shirt: '#8B5CF6', hair: '#451A03', phase: 2.8, name: 'Nila' },
      { rx: 0.21, ry: 0.64, shirt: '#F97316', hair: '#0F172A', phase: 0.9, name: 'Kabir' },
      { rx: 0.39, ry: 0.66, shirt: '#EC4899', hair: '#1E293B', phase: 1.7, name: 'Mira' },
      { rx: 0.58, ry: 0.66, shirt: '#06B6D4', hair: '#3F2712', phase: 2.4, name: 'Siam' },
      { rx: 0.76, ry: 0.63, shirt: '#E11D48', hair: '#0F172A', phase: 3.1, name: 'Zoya' },
    ];

    const speechOptions = [
      { who: 'Rohan', text: 'Jaldi aaya kar office.' },
      { who: 'Aria', text: 'Neural graph synced!' },
      { who: 'Dev', text: 'Build ready to deploy.' },
      { who: 'Nila', text: 'Market telemetry nominal.' },
    ];

    const ambientMotes = Array.from({ length: 24 }, (_, idx) => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.0012 + Math.random() * 0.0018,
      size: 1 + (idx % 3) * 0.7,
    }));

    let raf = 0;
    let t = 0;

    const drawPlant = (x: number, y: number, scale: number, sway: number) => {
      // Pot
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.moveTo(x - 10 * scale, y);
      ctx.lineTo(x + 10 * scale, y);
      ctx.lineTo(x + 7 * scale, y + 14 * scale);
      ctx.lineTo(x - 7 * scale, y + 14 * scale);
      ctx.closePath();
      ctx.fill();

      // Leaves
      const leafAngles = [-0.7, -0.35, 0, 0.35, 0.7];
      leafAngles.forEach((ang, idx) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang + sway * 0.06);
        ctx.fillStyle = idx % 2 === 0 ? '#16A34A' : '#22C55E';
        ctx.beginPath();
        ctx.ellipse(0, -14 * scale, 4.2 * scale, 13 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    };

    const drawChibi = (
      x: number,
      y: number,
      shirtColor: string,
      hairColor: string,
      bobPhase: number,
      options?: {
        hasHalo?: boolean;
        label?: string;
        speechWho?: string;
        speechText?: string;
        walking?: boolean;
      }
    ) => {
      const bob = Math.sin(t * 3.1 + bobPhase) * 2.1;
      const stride = options?.walking ? Math.sin(t * 6.5 + bobPhase) * 3 : 0;
      const blink = Math.sin(t * 1.3 + bobPhase * 3.7) > 0.96;
      const cy = y + bob;

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(x, y + 18, 12, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Animated feet when walking
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x - 6 + stride * 0.6, cy + 12, 4.5, 5);
      ctx.fillRect(x + 1.5 - stride * 0.6, cy + 12, 4.5, 5);

      // Torso
      ctx.fillStyle = shirtColor;
      ctx.beginPath();
      ctx.roundRect(x - 8.5, cy - 2, 17, 15, 5.5);
      ctx.fill();

      // Little waving/typing arms
      const armWave = Math.sin(t * 3.6 + bobPhase) * 2.5;
      ctx.fillStyle = '#FDE6C4';
      ctx.beginPath();
      ctx.arc(x - 10, cy + 5 + armWave * 0.4, 2.4, 0, Math.PI * 2);
      ctx.arc(x + 10, cy + 5 - armWave * 0.4, 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Head
      ctx.fillStyle = '#FDE6C4';
      ctx.beginPath();
      ctx.arc(x, cy - 11.5, 10.5, 0, Math.PI * 2);
      ctx.fill();

      // Hair
      ctx.fillStyle = hairColor;
      ctx.beginPath();
      ctx.arc(x, cy - 14.5, 10.7, Math.PI, Math.PI * 2);
      ctx.fill();

      // Eyes with natural blink
      ctx.fillStyle = '#0F172A';
      if (blink) {
        ctx.fillRect(x - 5, cy - 11, 3, 1.2);
        ctx.fillRect(x + 2, cy - 11, 3, 1.2);
      } else {
        ctx.beginPath();
        ctx.arc(x - 3.3, cy - 11, 1.45, 0, Math.PI * 2);
        ctx.arc(x + 3.3, cy - 11, 1.45, 0, Math.PI * 2);
        ctx.fill();
      }

      if (options?.hasHalo) {
        ctx.save();
        ctx.strokeStyle = '#38BDF8';
        ctx.shadowColor = '#38BDF8';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(x, cy - 26 + Math.sin(t * 2.2) * 1.4, 13, 3.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (options?.label) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 8.5px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(options.label, x, cy + 27);
      }

      if (options?.speechText) {
        ctx.font = '600 9px "DM Sans", sans-serif';
        const tw = Math.max(96, ctx.measureText(options.speechText).width + 16);
        const bx = x - tw / 2;
        const by = cy - 54;
        ctx.fillStyle = 'rgba(10, 18, 36, 0.94)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 28, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38BDF8';
        ctx.font = '700 8.5px "DM Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(options.speechWho || 'Agent', bx + 7, by + 11);
        ctx.fillStyle = '#F1F5F9';
        ctx.font = '500 9px "DM Sans", sans-serif';
        ctx.fillText(options.speechText, bx + 7, by + 22);
      }
    };

    const draw = () => {
      const w = (canvas.width = canvas.clientWidth || 880);
      const h = (canvas.height = canvas.clientHeight || 400);
      t += 0.025;

      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#070E20');
      bg.addColorStop(0.5, '#09142C');
      bg.addColorStop(1, '#040711');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const scaleFactor = roomZoom / 100;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(scaleFactor, scaleFactor);
      ctx.translate(-w / 2, -h / 2);

      const horizonY = h * 0.51;

      // Back Wall + Subtle Architectural Pillars
      ctx.fillStyle = '#0B1630';
      ctx.fillRect(0, 0, w, horizonY);

      // Perspective Glowing Cyan Floor Grid
      ctx.strokeStyle = `${accentHex}2C`;
      ctx.lineWidth = 1;
      for (let i = -9; i <= 9; i++) {
        const topX = w / 2 + i * (w * 0.062);
        const botX = w / 2 + i * (w * 0.145);
        ctx.beginPath();
        ctx.moveTo(topX, horizonY);
        ctx.lineTo(botX, h);
        ctx.stroke();
      }
      for (let r = 0; r < 9; r++) {
        const ry = horizonY + Math.pow(r / 8, 1.35) * (h - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(w, ry);
        ctx.stroke();
      }

      // Meeting room wall chart behind glass
      ctx.fillStyle = 'rgba(6, 13, 28, 0.9)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.fillRect(w * 0.07, h * 0.08, w * 0.16, h * 0.21);
      ctx.strokeRect(w * 0.07, h * 0.08, w * 0.16, h * 0.21);
      for (let b = 0; b < 5; b++) {
        const bh = 14 + Math.abs(Math.sin(t + b * 0.7)) * (h * 0.12);
        ctx.fillStyle = '#2563EB';
        ctx.fillRect(w * 0.085 + b * (w * 0.028), h * 0.27 - bh, w * 0.018, bh);
      }

      // Neon Wall Logo: ZARA
      ctx.save();
      ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#E0F2FE';
      ctx.shadowColor = accentHex;
      ctx.shadowBlur = 18;
      ctx.textAlign = 'left';
      ctx.fillText(persona.name.toUpperCase(), w * 0.27, h * 0.14);
      ctx.restore();

      // Blinking Server / Filing Tower below neon logo
      ctx.fillStyle = '#0F1A33';
      ctx.fillRect(w * 0.285, h * 0.27, w * 0.036, h * 0.22);
      for (let led = 0; led < 4; led++) {
        ctx.fillStyle = Math.sin(t * 4 + led * 1.3) > 0 ? '#38BDF8' : '#1E3A5F';
        ctx.fillRect(w * 0.295, h * 0.295 + led * 14, 12, 3);
      }

      // Center Back Wall Display: Dot-Matrix World Map
      const mapX = w * 0.355;
      const mapY = h * 0.07;
      const mapW = w * 0.18;
      const mapH = h * 0.29;
      ctx.fillStyle = 'rgba(5, 11, 24, 0.9)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(mapX, mapY, mapW, mapH, 6);
      ctx.fill();
      ctx.stroke();

      worldMapDots.forEach(([dx, dy], idx) => {
        const pulse = idx % 3 === 0 ? 1 + Math.sin(t * 2.6 + idx) * 0.55 : 1;
        ctx.fillStyle = idx % 5 === 0 ? '#F8FAFC' : accentHex;
        ctx.beginPath();
        ctx.arc(mapX + dx * mapW, mapY + dy * mapH, 1.7 * pulse, 0, Math.PI * 2);
        ctx.fill();
      });

      // Analytics Bar Screen next to Map
      const barScreenX = w * 0.55;
      const barScreenW = w * 0.125;
      ctx.fillStyle = 'rgba(5, 11, 24, 0.9)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
      ctx.beginPath();
      ctx.roundRect(barScreenX, mapY + 8, barScreenW, mapH - 12, 5);
      ctx.fill();
      ctx.stroke();
      for (let b = 0; b < 8; b++) {
        const bh = 12 + Math.abs(Math.sin(t * 1.6 + b * 0.7)) * (mapH - 36);
        ctx.fillStyle = b % 2 === 0 ? '#38BDF8' : '#2563EB';
        ctx.fillRect(barScreenX + 8 + b * ((barScreenW - 16) / 8), mapY + mapH - 10 - bh, 5.5, bh);
      }

      // Colorful Bookshelf on Right Wall
      const shelfX = w * 0.69;
      const shelfY = h * 0.06;
      const shelfW = w * 0.095;
      const shelfH = h * 0.4;
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      ctx.fillRect(shelfX, shelfY, shelfW, shelfH);
      ctx.strokeRect(shelfX, shelfY, shelfW, shelfH);
      const bookColors = ['#F43F5E', '#38BDF8', '#F59E0B', '#10B981', '#8B5CF6', '#EC4899'];
      for (let row = 0; row < 4; row++) {
        const ry = shelfY + 6 + row * (shelfH / 4);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(shelfX + 3, ry + 19, shelfW - 6, 3);
        for (let bk = 0; bk < 8; bk++) {
          ctx.fillStyle = bookColors[(row + bk) % bookColors.length];
          ctx.fillRect(shelfX + 6 + bk * ((shelfW - 14) / 8), ry + 3, 5, 15);
        }
      }

      // "IDEAS BUILD AUTOMATE TOGETHER" Wall Plaque + Floor Reflection
      const plaqueX = w * 0.805;
      const plaqueY = h * 0.08;
      const plaqueW = w * 0.16;
      const plaqueH = h * 0.25;
      ctx.fillStyle = 'rgba(7, 13, 29, 0.92)';
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.6)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(plaqueX, plaqueY, plaqueW, plaqueH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ['IDEAS', 'BUILD', 'AUTOMATE', 'TOGETHER'].forEach((word, wi) => {
        ctx.fillText(word, plaqueX + plaqueW / 2, plaqueY + 20 + wi * 16);
      });

      // Left Glass Meeting Room Enclosure
      const meetX = w * 0.025;
      const meetY = h * 0.13;
      const meetW = w * 0.235;
      const meetH = h * 0.59;
      ctx.fillStyle = 'rgba(14, 165, 233, 0.07)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(meetX, meetY, meetW, meetH, 8);
      ctx.fill();
      ctx.stroke();

      // Animated Diagonal Glass Reflection Streak
      const streakX = meetX + ((t * 28) % (meetW + 60)) - 30;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(meetX, meetY, meetW, meetH, 8);
      ctx.clip();
      ctx.fillStyle = 'rgba(186, 230, 253, 0.05)';
      ctx.beginPath();
      ctx.moveTo(streakX, meetY);
      ctx.lineTo(streakX + 26, meetY);
      ctx.lineTo(streakX - 30, meetY + meetH);
      ctx.lineTo(streakX - 56, meetY + meetH);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Meeting Room Pill Badge
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.beginPath();
      ctx.roundRect(meetX + meetW - 84, meetY + 8, 76, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.font = '600 9px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Meeting Room', meetX + meetW - 46, meetY + 20);

      // Long Conference Table inside Meeting Room
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.beginPath();
      ctx.roundRect(meetX + meetW * 0.16, meetY + meetH * 0.54, meetW * 0.68, meetH * 0.14, 6);
      ctx.fill();
      ctx.stroke();

      const bubbleIdx = Math.floor(t / 3.8) % speechOptions.length;
      const activeSpeech = speechOptions[bubbleIdx];
      meetingCrew.forEach((member) => {
        const showBubble = member.name === activeSpeech.who;
        drawChibi(
          meetX + meetW * member.rx,
          meetY + meetH * member.ry,
          member.shirt,
          member.hair,
          member.phase,
          showBubble
            ? { speechWho: activeSpeech.who, speechText: activeSpeech.text }
            : undefined
        );
      });

      // Center Circular Raised Executive Dais + Curved Desk
      const deskX = w * 0.49;
      const deskY = horizonY + 12;
      ctx.save();
      ctx.strokeStyle = accentHex;
      ctx.shadowColor = accentHex;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(deskX, deskY + 22, 92, 24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = 'rgba(14, 165, 233, 0.08)';
      ctx.beginPath();
      ctx.ellipse(deskX, deskY + 22, 88, 21, 0, 0, Math.PI * 2);
      ctx.fill();

      // Floating cyan energy motes around Zara
      ambientMotes.forEach((m) => {
        m.y -= m.speed;
        if (m.y < 0) m.y = 1;
        const mx = deskX - 110 + m.x * 220;
        const my = deskY - 40 + m.y * 80;
        ctx.fillStyle = `rgba(56, 189, 248, ${0.25 + (1 - m.y) * 0.45})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.size, 0, Math.PI * 2);
        ctx.fill();
      });

      // Executive Curved Desk
      ctx.fillStyle = '#0F1A33';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.beginPath();
      ctx.roundRect(deskX - 60, deskY - 4, 120, 22, 7);
      ctx.fill();
      ctx.stroke();

      // Dual Glow Laptop on Zara's Desk
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(deskX - 14, deskY - 13, 28, 10);

      const activeAgentsCount = tasks.filter((tk) => tk.status === 'in_progress' || tk.status === 'queued').length;
      drawChibi(deskX, deskY - 14, '#0EA5E9', '#0F172A', 0, {
        hasHalo: true,
        label: `${persona.name} (${activeAgentsCount} active)`,
      });

      // Patrolling Chibi Walking Across Office Floor
      const roamX = w * 0.63 + Math.sin(t * 0.55) * (w * 0.08);
      const roamY = horizonY + 48 + Math.cos(t * 0.55) * 8;
      drawChibi(roamX, roamY, '#34D399', '#78350F', 1.9, {
        walking: true,
        label: 'Comms',
      });

      // Lush Swaying Office Plants on Left & Right
      const plantSway = Math.sin(t * 1.6);
      drawPlant(w * 0.075, h * 0.77, 1.15, plantSway);
      drawPlant(w * 0.92, h * 0.54, 1.0, -plantSway);

      // Foreground 5 Workstation Desks
      for (let d = 0; d < 5; d++) {
        const dx = w * (0.2 + d * 0.165);
        const dy = h * 0.82;
        const ag = SPECIALIST_AGENTS[(d + 1) % SPECIALIST_AGENTS.length];
        const isWorking = tasks.some(
          (tk) => tk.assignedAgent === ag.id && (tk.status === 'in_progress' || tk.status === 'queued')
        );

        ctx.fillStyle = '#0B1325';
        ctx.strokeStyle = isWorking ? accentHex : 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = isWorking ? 1.8 : 1;
        ctx.beginPath();
        ctx.roundRect(dx - 45, dy, 90, 22, 5);
        ctx.fill();
        ctx.stroke();

        // Monitors with subtle screen flicker
        ctx.fillStyle = isWorking ? '#38BDF8' : '#1E3A5F';
        ctx.fillRect(dx - 24, dy - 16, 22, 13);
        ctx.fillRect(dx + 2, dy - 16, 22, 13);

        ctx.fillStyle = isWorking ? '#38BDF8' : '#64748B';
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(ag.name.replace(' Agent', ''), dx, dy + 35);
      }

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [mode, accentHex, persona.name, tasks, roomZoom]);

  // Jarvis HUD Mode
  useEffect(() => {
    if (mode !== 'hud') return;
    const canvas = hudCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let angle = 0;
    const draw = () => {
      const w = (canvas.width = canvas.clientWidth || 560);
      const h = (canvas.height = canvas.clientHeight || 300);
      ctx.clearRect(0, 0, w, h);
      angle += 0.012;

      const cx = w / 2;
      const cy = h / 2;
      const hudColor = personaId === 'jarvis' ? '#F59E0B' : accentHex;

      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 145);
      grad.addColorStop(0, `${hudColor}44`);
      grad.addColorStop(0.6, `${hudColor}12`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 145, 0, Math.PI * 2);
      ctx.fill();

      const rings = [
        { r: 118, dash: [22, 10], speed: 0.7, w: 1.5, a: 0.45 },
        { r: 96, dash: [34, 14, 6, 14], speed: -1.1, w: 2.5, a: 0.8 },
        { r: 74, dash: [8, 6], speed: 1.5, w: 1.5, a: 0.55 },
      ];
      rings.forEach((ring) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle * ring.speed);
        ctx.setLineDash(ring.dash);
        ctx.strokeStyle = hudColor;
        ctx.globalAlpha = ring.a;
        ctx.lineWidth = ring.w;
        ctx.beginPath();
        ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      ctx.strokeStyle = hudColor;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1;
      for (let m = 0; m < 6; m++) {
        const tilt = ((m / 6) * Math.PI + angle) % Math.PI;
        const rx = Math.abs(Math.cos(tilt)) * 52;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(2, rx), 52, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let lat = -2; lat <= 2; lat++) {
        const yOff = lat * 18;
        const rx = Math.sqrt(Math.max(0, 52 * 52 - yOff * yOff));
        ctx.beginPath();
        ctx.ellipse(cx, cy + yOff, rx, rx * 0.25, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const barCount = 12;
      for (let i = 0; i < barCount; i++) {
        const val = 18 + Math.abs(Math.sin(angle * 2.5 + i * 0.65)) * 52;
        const y = cy - (barCount * 10) / 2 + i * 10;
        ctx.fillStyle = `${hudColor}AA`;
        ctx.fillRect(24, y, val, 4.5);
        ctx.fillRect(w - 24 - val, y, val, 4.5);
      }

      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [mode, accentHex, personaId]);

  const handleOfficeCanvasClick = (ev: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const xPct = (ev.clientX - rect.left) / rect.width;
    const yPct = (ev.clientY - rect.top) / rect.height;

    if (xPct < 0.28) {
      onQuickPrompt(
        lang === 'bn'
          ? 'সব স্পেশালিস্ট এজেন্টকে নিয়ে একটি টিম প্ল্যান তৈরি করো।'
          : 'Convene the agent team in the Meeting Room and prepare a plan for my next goal.'
      );
    } else if (yPct > 0.72) {
      const idx = Math.min(4, Math.max(0, Math.floor((xPct - 0.12) / 0.165)));
      const ag = SPECIALIST_AGENTS[(idx + 1) % SPECIALIST_AGENTS.length];
      onQuickPrompt(
        lang === 'bn'
          ? `${ag.nameBn} ব্যবহার করে একটি নতুন কাজ শুরু করো।`
          : `Assign the ${ag.name} to help me analyze and execute a task.`
      );
    } else {
      onNavigate('agents');
    }
  };

  if (mode === 'hud') {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 rounded-2xl border border-sky-500/25 bg-[#050811] text-slate-100 p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-sky-400">LINK SECURE · TLS 1.3</span>
            <span className="text-amber-400 font-semibold">ADVANCED NEURAL PROCESSING SYSTEM</span>
            <span className="text-emerald-400">SYS 100%</span>
          </div>

          <canvas ref={hudCanvasRef} className="w-full h-[270px] block" />

          <div className="grid grid-cols-4 gap-3 pt-3 border-t border-white/10">
            <div>
              <div className="text-[11px] text-slate-400">Persona</div>
              <div className="text-sm font-bold text-white">{persona.name}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Memories</div>
              <div className="text-base font-bold font-mono tabular-nums text-sky-400">
                {memoriesCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Files</div>
              <div className="text-base font-bold font-mono tabular-nums text-white">
                {filesCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Sites</div>
              <div className="text-base font-bold font-mono tabular-nums text-white">
                {sitesCount}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-3">
          <h3 className="text-sm font-semibold">Quick Neural Modules</h3>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'memory', label: '3D Synapses' },
                { id: 'sites', label: 'Sites Studio' },
                { id: 'studio', label: 'Creator & Studio' },
                { id: 'business', label: 'Business Hub' },
                { id: 'connectivity', label: 'Telegram & QR' },
                { id: 'files', label: 'Excel & Files' },
                { id: 'plugins', label: 'Self-Write Skills' },
                { id: 'automation', label: 'Macros & Auto' },
              ] as Array<{ id: WorkspaceSection; label: string }>
            ).map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate(mod.id)}
                className="p-3 rounded-xl border border-black/10 dark:border-sky-500/20 bg-black/[0.02] dark:bg-[#050811] hover:border-sky-400 text-left text-xs font-medium transition-colors"
              >
                {mod.label}
              </button>
            ))}
          </div>
        </div>

        {/* 765 Tools · 25 Categories Live HUD Toggle Matrix */}
        <div className="xl:col-span-3 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                {lang === 'bn'
                  ? `${TOTAL_TOOL_COUNT}+ টুলস · ২৫টি ক্যাটাগরি (HUD কন্ট্রোল)`
                  : `${TOTAL_TOOL_COUNT} Tools · 25 Categories (Toggle Directly in HUD)`}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'যেকোনো ক্যাটাগরিতে ক্লিক করে অন/অফ করুন — অ্যাসিস্ট্যান্টরা সাথে সাথে তা অনুসরণ করবে।'
                  : 'Click any category below to enable or pause those capabilities for Zara, Jarvis, Friday, Venom & Ultron.'}
              </p>
            </div>
            <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30">
              {TOOL_CATEGORIES_25.filter((c) => enabledToolCategories?.[c.id] ?? c.defaultEnabled).length}/25 Active Categories
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            {TOOL_CATEGORIES_25.map((cat) => {
              const active = enabledToolCategories?.[cat.id] ?? cat.defaultEnabled;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onToggleToolCategory?.(cat.id)}
                  title={cat.examples.join(' · ')}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-sky-500/40 bg-sky-500/10 text-slate-900 dark:text-white'
                      : 'border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#050811] text-slate-400 opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                    <span className="truncate">{lang === 'bn' ? cat.nameBn : cat.name}</span>
                    <span className={`w-2 h-2 rounded-full shrink-0 ${active ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                  </div>
                  <div className="text-[10px] font-mono text-sky-400 mt-0.5">
                    {cat.toolCount} tools
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'list') {
    return (
      <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] overflow-hidden">
        <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
          <h3 className="text-sm font-semibold">
            {lang === 'bn' ? 'এজেন্ট জব কিউ' : 'Live Agent Job Queue'}
          </h3>
          <span className="text-xs font-mono tabular-nums text-sky-400">
            {tasks.length} total
          </span>
        </div>
        {tasks.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No tasks queued yet — ask Zara for something big and it lands here.
          </div>
        ) : (
          <div className="divide-y divide-black/10 dark:divide-white/10">
            {tasks.slice(0, 12).map((tk) => (
              <div key={tk.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{tk.title}</div>
                  <div className="text-slate-500 dark:text-slate-400 capitalize">
                    {tk.assignedAgent} agent · {new Date(tk.createdAtMs).toLocaleTimeString()}
                  </div>
                </div>
                <span className="font-mono shrink-0 text-sky-400">{tk.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Office View (Official Zara OS v8.0.0 Top Strip + Cyber Office Canvas)
  return (
    <div className="space-y-4">
      {/* Top Active Agent Card + Dashed + Add Agent Card (matches ref_maya_os_8.webp) */}
      <div className="flex flex-wrap items-stretch gap-3">
        <div
          onClick={() => onNavigate('agents')}
          className="cursor-pointer min-w-[235px] max-w-xs rounded-2xl border border-sky-500/35 bg-[#0A101F] p-3.5 space-y-2.5 shadow-lg shadow-sky-500/5 hover:border-sky-400 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <PersonaAvatar personaId={personaId} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{persona.name}</span>
              </div>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <span>Head Manager</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                <span className="text-emerald-400">Online</span>
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-[#050811] border border-sky-500/20 px-3 py-2 text-xs text-slate-200 leading-relaxed">
            {latestStatusLine}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('agents')}
          className="w-28 rounded-2xl border border-dashed border-sky-500/35 bg-[#0A101F]/60 hover:bg-[#0A101F] hover:border-sky-400 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-slate-300 transition-colors p-3"
        >
          <Plus className="w-5 h-5 text-sky-400" />
          <span>Add Agent</span>
        </button>
      </div>

      {/* ZARA OFFICE Main Animated Stage */}
      <div
        className={`rounded-2xl border border-sky-500/25 bg-[#050811] overflow-hidden shadow-2xl ${
          expanded ? 'fixed inset-4 z-50 flex flex-col' : ''
        }`}
      >
        <div className="px-4 py-2.5 border-b border-sky-500/15 bg-[#080E1E] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
            <span className="text-xs font-bold tracking-wider uppercase text-white">
              {persona.name} OFFICE
            </span>
            <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
              {hoveredStation || (lang === 'bn' ? 'যেকোনো ডেস্কে ক্লিক করে টাস্ক দিন' : 'Click Meeting Room or any Desk')}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="text-[11px] text-slate-400 hidden md:inline">{persona.name} is free</span>
            <button
              type="button"
              onClick={() =>
                onQuickPrompt(
                  lang === 'bn'
                    ? 'আজকের মিটিং রুমের এজেন্ডা এবং কাজের টপিক তৈরি করো।'
                    : 'Set an active team topic in the Meeting Room for my workspace.'
                )
              }
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-[#050811] text-[11px] text-slate-300 hover:border-sky-400"
            >
              <MessageSquare className="w-3 h-3 text-sky-400" />
              Topic
            </button>
            <span className="text-[11px] text-slate-400 hidden lg:inline-flex items-center gap-1">
              <HardDrive className="w-3 h-3 text-sky-400" />
              {memoriesCount}m · {filesCount}f
            </span>
            <div className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <input
                type="range"
                min={80}
                max={120}
                value={roomZoom}
                onChange={(e) => setRoomZoom(Number(e.target.value))}
                className="w-16 accent-sky-400"
                aria-label="Office zoom"
              />
              <span className="font-mono text-[11px] text-slate-400 tabular-nums w-8">
                {roomZoom}%
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="p-1.5 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300"
              aria-label="Toggle fullscreen office"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className={`relative w-full ${expanded ? 'flex-1' : 'h-[360px] md:h-[400px]'}`}>
          <canvas
            ref={officeCanvasRef}
            onClick={handleOfficeCanvasClick}
            onMouseMove={(ev) => {
              const rect = ev.currentTarget.getBoundingClientRect();
              const xPct = (ev.clientX - rect.left) / rect.width;
              const yPct = (ev.clientY - rect.top) / rect.height;
              if (xPct < 0.28) setHoveredStation('Meeting Room · Click to convene team');
              else if (yPct > 0.72) setHoveredStation('Specialist Workstations · Click to delegate');
              else setHoveredStation(`${persona.name} Command Desk · Click to inspect roster`);
            }}
            onMouseLeave={() => setHoveredStation(null)}
            className="w-full h-full block cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};
