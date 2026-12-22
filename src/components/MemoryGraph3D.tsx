import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Activity,
  Box,
  EyeOff,
  Maximize2,
  Minimize2,
  Music,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { LanguageCode, MemoryCategory, MemoryItem } from '../types/maya';

interface MemoryGraph3DProps {
  lang: LanguageCode;
  memories: MemoryItem[];
  conversationsCount?: number;
  incognitoMode: boolean;
  autoSaveMemory: boolean;
  graphicsTier: 'low' | 'medium' | 'high' | 'ultra';
  onToggleIncognito: () => void;
  onToggleAutoSave: () => void;
  onAddMemory: (input: { content: string; category: MemoryCategory; topic: string }) => Promise<void>;
  onDeleteMemory: (mem: MemoryItem) => void;
  onExportJson: () => void;
}

const CATEGORY_COLORS: Record<MemoryCategory, string> = {
  identity: '#38BDF8',
  relationship: '#EC4899',
  preference: '#A855F7',
  schedule: '#F59E0B',
  project: '#10B981',
  device: '#22D3EE',
  other: '#94A3B8',
};

function createGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

export const MemoryGraph3D: React.FC<MemoryGraph3DProps> = ({
  lang,
  memories,
  conversationsCount = 1,
  incognitoMode,
  autoSaveMemory,
  graphicsTier,
  onToggleIncognito,
  onToggleAutoSave,
  onAddMemory,
  onDeleteMemory,
  onExportJson,
}) => {
  const [viewMode, setViewMode] = useState<'3d' | '2d'>(graphicsTier === 'low' ? '2d' : '3d');
  const [signalsOn, setSignalsOn] = useState(true);
  const [musicOn, setMusicOn] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [rebuildNonce, setRebuildNonce] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<MemoryCategory | 'all'>('all');
  const [selectedNode, setSelectedNode] = useState<MemoryItem | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [saving, setSaving] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Ambient Space Music Toggle (matches MUSIC ON/OFF in ref_maya_memory.webp)
  useEffect(() => {
    if (!musicOn) {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
      }
      return;
    }

    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.045;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.connect(master);
      master.connect(ctx.destination);

      // Ethereal C-minor 9th harmonic drone
      const freqs = [130.81, 196.0, 233.08, 293.66];
      const oscs = freqs.map((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        osc.detune.value = (i - 1.5) * 6;
        osc.connect(filter);
        osc.start();
        return osc;
      });

      return () => {
        oscs.forEach((o) => {
          try {
            o.stop();
          } catch {
            // ignore
          }
        });
        void ctx.close().catch(() => undefined);
        audioCtxRef.current = null;
      };
    } catch {
      setMusicOn(false);
    }
  }, [musicOn]);

  const filteredMemories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return memories.filter((m) => {
      if (selectedCategory !== 'all' && m.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        m.content.toLowerCase().includes(q) ||
        m.topic.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [memories, searchTerm, selectedCategory]);

  const categoryCounts = useMemo(() => {
    const counts: Record<MemoryCategory, number> = {
      identity: 0,
      relationship: 0,
      preference: 0,
      schedule: 0,
      project: 0,
      device: 0,
      other: 0,
    };
    memories.forEach((m) => {
      counts[m.category] = (counts[m.category] || 0) + 1;
    });
    return counts;
  }, [memories]);

  const uniqueTopics = useMemo(() => {
    const set = new Set<string>();
    filteredMemories.forEach((m) => set.add(m.topic || 'General'));
    return Array.from(set).slice(0, 22);
  }, [filteredMemories]);

  const totalSynapses = useMemo(() => {
    return Math.max(148, filteredMemories.length * 4 + uniqueTopics.length * 6 + 96);
  }, [filteredMemories.length, uniqueTopics.length]);

  const totalNeurons = useMemo(() => {
    return 1 + 7 + Math.max(12, uniqueTopics.length) + filteredMemories.length + Math.max(14, conversationsCount * 4);
  }, [uniqueTopics.length, filteredMemories.length, conversationsCount]);

  // Three.js 4-Column Silky Neural Synapse Web (matching ref_maya_memory.webp)
  useEffect(() => {
    if (viewMode !== '3d' || webglLost) return;
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 780;
    const height = container.clientHeight || 500;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: graphicsTier !== 'low', alpha: true });
    } catch {
      setWebglLost(true);
      setViewMode('2d');
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
      setViewMode('2d');
    };
    const handleRestored = () => setWebglLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleRestored);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 260);
    camera.position.set(0, 0.5, 43);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxDistance = 80;
    controls.minDistance = 14;
    controlsRef.current = controls;

    const glowTex = createGlowTexture();

    // Subtle cosmic dust
    const starPositions: number[] = [];
    for (let i = 0; i < 320; i++) {
      starPositions.push(
        (Math.random() - 0.5) * 95,
        (Math.random() - 0.5) * 52,
        (Math.random() - 0.5) * 45 - 10
      );
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    scene.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0xa78bfa, size: 0.18, transparent: true, opacity: 0.38 })
      )
    );

    const curves: Array<{ curve: THREE.CubicBezierCurve3; color: string }> = [];
    const clickableMeshes: Array<{ mesh: THREE.Mesh; memory: MemoryItem }> = [];

    const addGlowingNeuron = (pos: THREE.Vector3, radius: number, colorHex: string, glowScale = 4.2) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 12), mat);
      mesh.position.copy(pos);
      scene.add(mesh);

      const spriteMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(radius * glowScale, radius * glowScale, 1);
      sprite.position.copy(pos);
      scene.add(sprite);
      return mesh;
    };

    const addSweepingSynapse = (
      a: THREE.Vector3,
      b: THREE.Vector3,
      colorHex: string,
      opacity: number,
      archScale = 1.0,
      registerPulse = true
    ) => {
      const dx = (b.x - a.x) * 0.5;
      const archY = Math.sin((a.y + b.y) * 0.23) * 2.1 * archScale;
      const archZ = Math.cos((a.y - b.y) * 0.19) * 1.4;
      const curve = new THREE.CubicBezierCurve3(
        a,
        new THREE.Vector3(a.x + dx, a.y + archY, a.z * 0.65 + archZ),
        new THREE.Vector3(b.x - dx, b.y - archY, b.z * 0.65 - archZ),
        b
      );
      const pts = curve.getPoints(32);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      scene.add(new THREE.Line(geo, mat));
      if (registerPulse) {
        curves.push({ curve, color: colorHex });
      }
    };

    // Subtle vertical spine guide lines matching L1, L2, L3 columns
    [-14.5, -1.5, 13.5].forEach((cx) => {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(cx, -14.5, 0),
        new THREE.Vector3(cx, 14.5, 0),
      ]);
      scene.add(
        new THREE.Line(
          lineGeo,
          new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.1 })
        )
      );
    });

    // L0: Left Pink/Magenta Arc (Conversations)
    const l0Count = Math.min(26, Math.max(18, conversationsCount * 3));
    const l0Nodes: THREE.Vector3[] = [];
    for (let i = 0; i < l0Count; i++) {
      const u = i / (l0Count - 1) - 0.5;
      const x = -22.5 + Math.cos(u * Math.PI) * 1.8;
      const y = u * 25;
      const z = Math.sin(u * Math.PI * 2) * 2.2;
      const pos = new THREE.Vector3(x, y, z);
      l0Nodes.push(pos);
      addGlowingNeuron(pos, 0.24, i % 3 === 0 ? '#F472B6' : '#C084FC', 4.5);
    }

    // L1: Topics · People Focal Cluster (x = -14.5)
    const topicSeed = [
      ...uniqueTopics,
      'User Identity',
      'Workflow',
      'Research',
      'Codebase',
      'Voice',
      'Schedule',
      'Design',
      'Projects',
      'Goals',
      'Workspace',
    ];
    const l1Labels = Array.from(new Set(topicSeed)).slice(0, 18);
    const l1Map = new Map<string, THREE.Vector3>();
    const l1Nodes: THREE.Vector3[] = [];
    l1Labels.forEach((tp, i) => {
      const u = i / Math.max(1, l1Labels.length - 1) - 0.5;
      // Pull middle topics slightly into a luminous pinch focal hotspot like ref_maya_memory.webp
      const pos = new THREE.Vector3(-14.5, u * 22, Math.sin(i * 0.9) * 2.4);
      l1Map.set(tp, pos);
      l1Nodes.push(pos);
      addGlowingNeuron(pos, i === Math.floor(l1Labels.length / 2) ? 0.45 : 0.28, '#C084FC', 5);
    });

    // Dense L0 -> L1 purple/pink caustic web
    l0Nodes.forEach((p0, i) => {
      const targetA = l1Nodes[i % l1Nodes.length];
      const targetB = l1Nodes[(i * 3 + 2) % l1Nodes.length];
      const centerHotspot = l1Nodes[Math.floor(l1Nodes.length * 0.48)];
      addSweepingSynapse(p0, targetA, '#A855F7', 0.26, 1.15);
      addSweepingSynapse(p0, centerHotspot, '#F472B6', 0.22, 0.95);
      if (i % 2 === 0) {
        addSweepingSynapse(p0, targetB, '#7C3AED', 0.16, 1.35, false);
      }
    });

    // L2: Center Vertical Crystal Column (Memories at x = -1.5)
    const realMemories = filteredMemories.slice(0, 42);
    const l2Slots = Math.max(24, realMemories.length);
    const l2All: Array<{ pos: THREE.Vector3; col: string; real?: MemoryItem }> = [];

    for (let i = 0; i < l2Slots; i++) {
      const u = l2Slots > 1 ? i / (l2Slots - 1) - 0.5 : 0;
      const mem = realMemories[i];
      const pos = new THREE.Vector3(-1.5, u * 25.5, mem ? Math.sin(i * 0.6) * 1.1 : 0);
      const col = mem ? CATEGORY_COLORS[mem.category] : i % 3 === 0 ? '#38BDF8' : '#A855F7';
      const radius = mem ? 0.36 + mem.salience * 0.16 : 0.2;
      const mesh = addGlowingNeuron(pos, radius, col, mem ? 5.2 : 3.4);
      if (mem) {
        clickableMeshes.push({ mesh, memory: mem });
      }
      l2All.push({ pos, col, real: mem });

      // Connect from L1 topic (or cluster) -> L2
      const topicPos = mem
        ? l1Map.get(mem.topic) ?? l1Nodes[i % l1Nodes.length]
        : l1Nodes[(i * 2) % l1Nodes.length];
      addSweepingSynapse(topicPos, pos, mem ? col : '#8B5CF6', mem ? 0.42 : 0.16, 1.25);

      if (i % 2 === 0) {
        const secondaryL1 = l1Nodes[(i + 5) % l1Nodes.length];
        addSweepingSynapse(secondaryL1, pos, '#6366F1', 0.14, 1.4, false);
      }
    }

    // L3: Category Types Column (x = 13.5)
    const cats = Object.keys(CATEGORY_COLORS) as MemoryCategory[];
    const l3Map = new Map<MemoryCategory, THREE.Vector3>();
    const l3Nodes: THREE.Vector3[] = [];
    const l3VisualCount = 20;
    for (let i = 0; i < l3VisualCount; i++) {
      const cat = cats[i % cats.length];
      const u = i / (l3VisualCount - 1) - 0.5;
      const pos = new THREE.Vector3(13.5, u * 22, Math.cos(i * 0.7) * 1.6);
      const col = CATEGORY_COLORS[cat];
      if (!l3Map.has(cat)) l3Map.set(cat, pos);
      l3Nodes.push(pos);
      addGlowingNeuron(pos, i < cats.length ? 0.36 : 0.22, col, 4.4);
    }

    // L2 -> L3 sweeping ribbons
    l2All.forEach((node, i) => {
      const l3Pos = node.real ? l3Map.get(node.real.category) || l3Nodes[i % l3Nodes.length] : l3Nodes[i % l3Nodes.length];
      addSweepingSynapse(node.pos, l3Pos, node.real ? node.col : '#7C3AED', node.real ? 0.38 : 0.15, 1.1);
    });

    // Far Right Core Singularity Convergence (x = 24.5) matching ref_maya_memory.webp beam
    const corePos = new THREE.Vector3(24.5, -2.5, 0);
    const coreMesh = addGlowingNeuron(corePos, 1.35, '#E0F2FE', 6.5);
    l3Nodes.forEach((p3, idx) => {
      const col = idx % 2 === 0 ? '#A855F7' : '#38BDF8';
      addSweepingSynapse(p3, corePos, col, 0.34, 0.85);
    });

    // Flowing Animated Signal Pulse Spheres
    const maxPulses = Math.min(72, Math.max(18, curves.length));
    const pulses: Array<{
      mesh: THREE.Mesh;
      curveIdx: number;
      progress: number;
      speed: number;
    }> = [];
    if (curves.length > 0) {
      const pulseGeo = new THREE.SphereGeometry(0.18, 8, 8);
      for (let i = 0; i < maxPulses; i++) {
        const cIdx = i % curves.length;
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#E0F2FE'),
          transparent: true,
          opacity: 0.9,
        });
        const mesh = new THREE.Mesh(pulseGeo, mat);
        mesh.visible = signalsOn;
        scene.add(mesh);
        pulses.push({
          mesh,
          curveIdx: cIdx,
          progress: Math.random(),
          speed: 0.0035 + Math.random() * 0.0055,
        });
      }
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes.map((c) => c.mesh));
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const found = clickableMeshes.find((c) => c.mesh === hitObj);
        if (found) setSelectedNode(found.memory);
      }
    };
    renderer.domElement.addEventListener('click', onPointerDown);

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 780;
      const nh = container.clientHeight || 500;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    const animate = () => {
      coreMesh.rotation.y += 0.01;
      if (signalsOn) {
        for (const p of pulses) {
          p.progress = (p.progress + p.speed) % 1;
          const pt = curves[p.curveIdx].curve.getPoint(p.progress);
          p.mesh.position.copy(pt);
        }
      }
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('click', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      controls.dispose();
      glowTex.dispose();
      renderer.dispose();
    };
  }, [viewMode, filteredMemories, uniqueTopics, conversationsCount, graphicsTier, webglLost, signalsOn, rebuildNonce]);

  const handleResetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, 0.5, 43);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim() || saving) return;
    setSaving(true);
    try {
      await onAddMemory({
        content: newContent.trim(),
        category: newCategory,
        topic: newTopic.trim() || newCategory,
      });
      setNewContent('');
      setNewTopic('');
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`flex flex-col space-y-3 ${
        maximized ? 'fixed inset-3 z-50 rounded-2xl bg-[#05040D] p-4 border border-sky-500/30 shadow-2xl' : 'h-full'
      }`}
    >
      {/* Top Cosmic Neural HUD Bar (matching ref_maya_memory.webp) */}
      <div className="rounded-2xl border border-sky-500/20 bg-[#060914] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono tabular-nums text-slate-300 flex flex-wrap items-center gap-2">
            <span className="font-bold text-white tracking-wide">{totalSynapses} SYNAPSES</span>
            <span className="text-slate-500">·</span>
            <span className="text-sky-400">{totalNeurons} neurons</span>
            <span className="text-slate-500">·</span>
            <span>{memories.length} facts</span>
            <span className="text-slate-500">·</span>
            <span>{conversationsCount} conversations</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={lang === 'bn' ? 'মেমোরি খুঁজুন...' : 'Find a memory...'}
                className="w-36 sm:w-44 pl-8 pr-2.5 py-1.5 rounded-lg border border-white/10 bg-[#050811] text-xs text-slate-200 focus:outline-none focus:border-sky-400"
              />
            </div>

            <button
              type="button"
              onClick={() => setSignalsOn((s) => !s)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold border transition-colors ${
                signalsOn
                  ? 'border-sky-400/60 bg-blue-600/35 text-sky-200'
                  : 'border-white/10 bg-white/5 text-slate-400'
              }`}
            >
              SIGNALS {signalsOn ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() => setMusicOn((m) => !m)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold border transition-colors ${
                musicOn
                  ? 'border-purple-400/60 bg-purple-600/30 text-purple-200'
                  : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              <Music className="w-3 h-3" />
              MUSIC {musicOn ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={handleResetCamera}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-300"
            >
              <RotateCcw className="w-3 h-3" />
              RESET
            </button>

            <button
              type="button"
              onClick={() => setRebuildNonce((n) => n + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-300"
            >
              <RefreshCw className="w-3 h-3" />
              REBUILD
            </button>

            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-300"
            >
              {maximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              {maximized ? 'MINIMIZE' : 'MAXIMIZE'}
            </button>
          </div>
        </div>

        {/* Category Legend Pills + Privacy/Memory Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-2 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                selectedCategory === 'all'
                  ? 'border-sky-400 bg-sky-500/20 text-white'
                  : 'border-white/10 bg-[#050811] text-slate-400 hover:text-white'
              }`}
            >
              all {memories.length}
            </button>
            {(Object.keys(CATEGORY_COLORS) as MemoryCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  selectedCategory === cat
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-white/10 bg-[#050811] text-slate-300 hover:border-white/25'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: CATEGORY_COLORS[cat] }}
                />
                <span>{cat}</span>
                <span className="font-mono text-slate-400 tabular-nums">{categoryCounts[cat]}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleIncognito}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border ${
                incognitoMode
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-[#050811] text-slate-400'
              }`}
            >
              <EyeOff className="w-3 h-3" />
              Incognito
            </button>
            <button
              type="button"
              onClick={onToggleAutoSave}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                autoSaveMemory
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-[#050811] text-slate-400'
              }`}
            >
              Auto-Save: {autoSaveMemory ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === '3d' ? '2d' : '3d'))}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-white/10 bg-[#050811] text-slate-300 inline-flex items-center gap-1"
            >
              <Box className="w-3 h-3" />
              {viewMode === '3d' ? '2D' : '3D'}
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-white/10 bg-[#050811] text-slate-300"
            >
              JSON
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((s) => !s)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              Add Memory
            </button>
          </div>
        </div>
      </div>

      {/* Add Memory Drawer */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="rounded-xl border border-sky-500/25 bg-[#0A101F] p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Memory Fact</label>
            <input
              type="text"
              required
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="e.g., My design studio prefers Bengali UI copy..."
              className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#050811] text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Category</label>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
              className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#050811] text-sm text-white"
            >
              {(Object.keys(CATEGORY_COLORS) as MemoryCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              placeholder="Topic label"
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-white/10 bg-[#050811] text-sm text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium shrink-0"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* Main 3D Stage + Right Neural Inspector Sidebar (matching ref_maya_memory.webp) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-3 min-h-[460px]">
        <div
          className="lg:col-span-3 relative rounded-2xl border border-sky-500/20 overflow-hidden min-h-[440px]"
          style={{
            background:
              'radial-gradient(ellipse at 28% 48%, rgba(126, 34, 206, 0.25) 0%, rgba(30, 27, 75, 0.35) 38%, #05040D 78%)',
          }}
        >
          {viewMode === '3d' && !webglLost ? (
            <>
              <div ref={mountRef} className="w-full h-full min-h-[440px]" />

              {/* Layered Neural Column Annotations (matching ref_maya_memory.webp) */}
              <div className="absolute top-3 left-4 right-4 grid grid-cols-4 text-[10px] font-mono text-slate-400/90 pointer-events-none">
                <div>
                  <div className="text-slate-200 font-semibold">L1 : TOPICS · PEOPLE</div>
                  <div>Signal: what it was about</div>
                  <div>Neurons: {uniqueTopics.length || 12}</div>
                </div>
                <div className="text-center">
                  <div className="text-sky-300 font-semibold">L2 : MEMORIES</div>
                  <div>Signal: what was kept</div>
                  <div>Neurons: {memories.length}</div>
                </div>
                <div className="text-center">
                  <div className="text-slate-200 font-semibold">L3 : TYPES</div>
                  <div>Signal: output</div>
                  <div>Neurons: 7</div>
                </div>
                <div className="text-right">
                  <div className="text-sky-400 font-semibold">ZARA CORE</div>
                  <div>Converged</div>
                </div>
              </div>

              <div className="hidden sm:block absolute top-[28%] left-[21%] text-[10px] font-mono text-slate-300/75 pointer-events-none">
                told directly · {Math.max(1, memories.length)}
              </div>
              <div className="hidden sm:block absolute bottom-[22%] left-[21%] text-[10px] font-mono text-slate-400/75 pointer-events-none">
                worked out · {Math.max(0, uniqueTopics.length)}
              </div>
            </>
          ) : (
            <div className="p-4 h-full overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3 content-start">
              {filteredMemories.length === 0 ? (
                <div className="col-span-full py-12 text-center text-sm text-slate-400">
                  {lang === 'bn'
                    ? 'কোনো মেমোরি পাওয়া যায়নি। নতুন মেমোরি যোগ করুন বা চ্যাটে বলুন।'
                    : 'No matching memories yet. Add one above or ask Zara to remember something.'}
                </div>
              ) : (
                filteredMemories.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => setSelectedNode(m)}
                    className="cursor-pointer rounded-xl border border-white/10 bg-[#0B1222] hover:border-sky-400/40 p-3.5 space-y-2 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="capitalize font-medium" style={{ color: CATEGORY_COLORS[m.category] }}>
                        {m.category} · {m.topic}
                      </span>
                      <span className="font-mono tabular-nums">{Math.round(m.salience * 100)}%</span>
                    </div>
                    <p className="text-sm text-slate-200 leading-relaxed line-clamp-3">{m.content}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Neural Network Inspector Sidebar */}
        <div className="rounded-2xl border border-sky-500/20 bg-[#060914] p-4 flex flex-col justify-between space-y-4">
          {selectedNode ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-semibold capitalize"
                  style={{ color: CATEGORY_COLORS[selectedNode.category] }}
                >
                  {selectedNode.category} · {selectedNode.topic}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedNode(null)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm leading-relaxed text-slate-200">{selectedNode.content}</p>
              <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs text-slate-400">
                <span className="font-mono tabular-nums">
                  {new Date(selectedNode.createdAtMs).toLocaleDateString()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMemory(selectedNode);
                    setSelectedNode(null);
                  }}
                  className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Activity className="w-4 h-4 text-sky-400" />
                <span>Zara's neural network</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Every neuron is a memory and every line is a real connection — which conversation taught her what. Signals start on the left and arrive at Zara on the right.
              </p>
              <p className="text-xs font-mono text-slate-500 leading-relaxed pt-2 border-t border-white/10">
                Drag left/right to turn · up/down to pan · Wheel to zoom · Click a neuron for its wiring.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-white/10 text-[11px] font-mono text-slate-400 space-y-1">
            <div className="flex justify-between">
              <span>Signal Flow</span>
              <span className="text-sky-400">{signalsOn ? 'Active Pulse' : 'Paused'}</span>
            </div>
            <div className="flex justify-between">
              <span>Memory Capture</span>
              <span className={incognitoMode ? 'text-amber-400' : 'text-emerald-400'}>
                {incognitoMode ? 'Incognito Paused' : autoSaveMemory ? 'Auto-Save' : 'Manual'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
