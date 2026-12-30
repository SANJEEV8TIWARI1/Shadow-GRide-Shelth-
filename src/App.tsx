import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CloudFog,
  Eye,
  EyeOff,
  Gamepad2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  Shield,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ArchitectureView } from './components/ArchitectureView';
import { PlayTestLogView } from './components/PlayTestLogView';
import { PrototypeView } from './components/PrototypeView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { TestSuiteView } from './components/TestSuiteView';
import { TouchControlsDeck } from './components/TouchControlsDeck';
import { soundFX } from './game/audio';
import {
  DIFFICULTY_PROFILES,
  getDifficultyProfile,
  nextChaosIntervalMs,
  triggerUnpredictableEvent,
} from './game/difficulty';
import { createGuardsForLevel, updateGuard } from './game/guard';
import { BeliefHeatmap } from './game/heatmap';
import {
  isValidPlayTestArray,
  isValidSectorBestMap,
  SectorBest,
  signData,
  verifySignedData,
} from './game/integrity';
import { LEVEL_CONFIGS, parseLevel } from './game/levels';
import { euclideanDist, hasLineOfSight, manhattanDist, sameCell } from './game/pathfinding';
import { gatherGuardObservation } from './game/perception';
import {
  createInitialPlayer,
  deploySmokeBomb,
  launchPlayerDecoy,
  updatePlayer,
} from './game/player';
import { RadioSystem } from './game/radio';
import { CELL_SIZE, renderShadowGrid } from './game/renderer';
import {
  CanvasParticle,
  Cell,
  ChaosEvent,
  ChaosEventType,
  DifficultyMode,
  FloatingCallout,
  GuardAIState,
  GuardMode,
  GuardShockwave,
  GuardState,
  IntelCore,
  LevelData,
  MovementMode,
  PlayerState,
  PlayTestRecord,
  RadioMessage,
  RoundOutcome,
  RoundRank,
  ScannerBeam,
  SmokeCloud,
  SoundEvent,
  ThrownDecoy,
} from './game/types';

type AppTab = 'simulation' | 'prototype' | 'tests' | 'log' | 'architecture';

interface HudSnapshot {
  elapsedSec: number;
  outcome: RoundOutcome;
  isPaused: boolean;
  playerCell: Cell;
  playerHidden: boolean;
  playerCrouched: boolean;
  playerMode: MovementMode;
  nearestHideCell: Cell | null;
  nearestHideDist: number | null;
  hideCellCount: number;
  decoysRemaining: number;
  smokesRemaining: number;
  intelCollected: number;
  intelTotal: number;
  wasSpotted: boolean;
  everAlerted: boolean;
  score: number;
  rank: RoundRank | null;
  guards: Array<{
    id: string;
    state: GuardAIState;
    suspicion: number;
    lastKnownCell: Cell | null;
    lastClueType: GuardState['lastClueType'];
    assignedTarget: Cell | null;
  }>;
  recentRadio: RadioMessage[];
  peakHeatmapCell: { cell: Cell; weight: number } | null;
  lastObservedCell: Cell | null;
  soundCount: number;
  radioCount: number;
  activeChaos: ChaosEvent | null;
  playStyleTitles: string[];
}

const STORAGE_KEY = 'shadowgrid_playtests_v1';
const BEST_STORAGE_KEY = 'shadowgrid_best_v1';

const STATE_TEXT_COLOR: Record<GuardAIState, string> = {
  PATROL: 'text-slate-400',
  SUSPICIOUS: 'text-amber-400',
  CHASE: 'text-rose-400',
  SEARCH: 'text-orange-400',
  RETURN: 'text-indigo-400',
};

function loadPlayTests(): { records: PlayTestRecord[]; tampered: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { records: [], tampered: false };
    const { value, tampered } = verifySignedData(raw, isValidPlayTestArray);
    if (tampered) {
      localStorage.removeItem(STORAGE_KEY);
      return { records: [], tampered: true };
    }
    return { records: value ?? [], tampered: false };
  } catch {
    return { records: [], tampered: false };
  }
}

function loadSectorBests(): { bests: Record<string, SectorBest>; tampered: boolean } {
  try {
    const raw = localStorage.getItem(BEST_STORAGE_KEY);
    if (!raw) return { bests: {}, tampered: false };
    const { value, tampered } = verifySignedData(raw, isValidSectorBestMap);
    if (tampered) {
      localStorage.removeItem(BEST_STORAGE_KEY);
      return { bests: {}, tampered: true };
    }
    return { bests: value ?? {}, tampered: false };
  } catch {
    return { bests: {}, tampered: false };
  }
}

function computeStealthScore(
  outcome: RoundOutcome,
  intelCollected: number,
  wasSpotted: boolean,
  everAlerted: boolean,
  elapsedSec: number
): { score: number; rank: RoundRank | null } {
  if (outcome !== 'ESCAPED') {
    return { score: intelCollected * 200, rank: outcome === 'CAUGHT' ? 'C' : null };
  }
  const base = 1000;
  const intelBonus = intelCollected * 350;
  const ghostBonus = !wasSpotted ? 500 : 0;
  const shadowBonus = !everAlerted ? 300 : 0;
  const timeBonus = Math.max(0, Math.round((65 - elapsedSec) * 12));
  const score = base + intelBonus + ghostBonus + shadowBonus + timeBonus;

  let rank: RoundRank = 'C';
  if (score >= 2350) rank = 'S';
  else if (score >= 1850) rank = 'A';
  else if (score >= 1400) rank = 'B';

  return { score, rank };
}

function computePlayStyleTitles(
  outcome: RoundOutcome,
  intelCollected: number,
  intelTotal: number,
  wasSpotted: boolean,
  everAlerted: boolean,
  elapsedSec: number,
  gadgetsUsed: number,
  usedHidePod: boolean
): string[] {
  const titles: string[] = [];
  if (outcome === 'ESCAPED') {
    if (!everAlerted) titles.push('Shadow Master');
    else if (!wasSpotted) titles.push('Ghost Runner');
    if (elapsedSec <= 24) titles.push('Speed Spark');
  }
  if (intelCollected >= intelTotal && intelTotal > 0) titles.push('Star Collector');
  if (gadgetsUsed >= 1) titles.push('Gadget Trickster');
  if (usedHidePod) titles.push('Hide Pro');
  return titles.slice(0, 4);
}

function getNearestHideCell(
  playerCell: Cell,
  hidingCells: Cell[]
): { cell: Cell | null; dist: number | null } {
  if (hidingCells.length === 0) return { cell: null, dist: null };
  let best: Cell = hidingCells[0];
  let bestDist = manhattanDist(playerCell, best);
  for (let i = 1; i < hidingCells.length; i++) {
    const d = manhattanDist(playerCell, hidingCells[i]);
    if (d < bestDist) {
      bestDist = d;
      best = hidingCells[i];
    }
  }
  return { cell: { ...best }, dist: bestDist };
}

function createIntelForLevel(level: LevelData): IntelCore[] {
  return level.intelCells.map((c, idx) => ({
    id: `intel-${level.id}-${idx}`,
    cell: { ...c },
    collected: false,
  }));
}

type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function getActiveFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function checkFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as WebkitDocument;
  const el = document.documentElement as WebkitElement;
  return Boolean(
    doc.fullscreenEnabled ||
      doc.webkitFullscreenEnabled ||
      typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function'
  );
}

function checkIsCompactLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > window.innerHeight && window.innerHeight <= 560;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window === 'undefined') return 'simulation';
    const hash = window.location.hash.replace('#', '');
    if (
      hash === 'prototype' ||
      hash === 'tests' ||
      hash === 'log' ||
      hash === 'architecture'
    ) {
      return hash;
    }
    return 'simulation';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const desired = activeTab === 'simulation' ? '' : `#${activeTab}`;
    if (window.location.hash !== desired) {
      window.history.replaceState(null, '', desired || window.location.pathname + window.location.search);
    }
  }, [activeTab]);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace('#', '');
      if (
        hash === 'prototype' ||
        hash === 'tests' ||
        hash === 'log' ||
        hash === 'architecture'
      ) {
        setActiveTab(hash);
      } else {
        setActiveTab('simulation');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [gamePhase, setGamePhase] = useState<'select' | 'playing'>('select');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fullscreenSupported, setFullscreenSupported] = useState<boolean>(() =>
    checkFullscreenSupported()
  );
  const [isCompactLandscape, setIsCompactLandscape] = useState<boolean>(() =>
    checkIsCompactLandscape()
  );
  const [levelIndex, setLevelIndex] = useState<number>(0);
  const [guardMode, setGuardMode] = useState<GuardMode>('smart');
  const [difficulty, setDifficulty] = useState<DifficultyMode>('medium');
  const [difficultyMenuOpen, setDifficultyMenuOpen] = useState<boolean>(false);
  const [showTouchDeck, setShowTouchDeck] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      (Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
        navigator.maxTouchPoints > 0 ||
        window.innerWidth < 768)
  );
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [showPatrolPaths, setShowPatrolPaths] = useState<boolean>(true);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [testerId, setTesterId] = useState<string>(() => {
    try {
      return typeof sessionStorage !== 'undefined'
        ? sessionStorage.getItem('shadowgrid_tester_id') ?? ''
        : '';
    } catch {
      return '';
    }
  });
  const testerIdRef = useRef<string>(testerId);
  testerIdRef.current = testerId;
  const [tamperBlocked, setTamperBlocked] = useState<boolean>(false);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number } | null>(null);
  const [playTestRecords, setPlayTestRecords] = useState<PlayTestRecord[]>(() => {
    const loaded = loadPlayTests();
    if (loaded.tampered) setTimeout(() => setTamperBlocked(true), 0);
    return loaded.records;
  });
  const [sectorBests, setSectorBests] = useState<Record<string, SectorBest>>(() => {
    const loaded = loadSectorBests();
    if (loaded.tampered) setTimeout(() => setTamperBlocked(true), 0);
    return loaded.bests;
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const touchVectorRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchSprintRef = useRef<boolean>(false);
  const hoverCellRef = useRef<Cell | null>(null);
  const difficultyMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!difficultyMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        difficultyMenuRef.current &&
        !difficultyMenuRef.current.contains(e.target as Node)
      ) {
        setDifficultyMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDifficultyMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [difficultyMenuOpen]);

  const simRef = useRef<{
    level: LevelData;
    player: PlayerState;
    guards: GuardState[];
    intelCores: IntelCore[];
    smokes: SmokeCloud[];
    thrownDecoys: ThrownDecoy[];
    heatmap: BeliefHeatmap;
    radio: RadioSystem;
    soundEvents: SoundEvent[];
    guardShockwaves: GuardShockwave[];
    guardStepAccum: Record<string, number>;
    canvasParticles: CanvasParticle[];
    floatingCallouts: FloatingCallout[];
    gadgetsUsedCount: number;
    usedHidePod: boolean;
    wasHiddenLastTick: boolean;
    elapsedSec: number;
    outcome: RoundOutcome;
    wasSpotted: boolean;
    everAlerted: boolean;
    lastObservedCell: Cell | null;
    soundCount: number;
    shakeAmount: number;
    prevGuardStates: Record<string, GuardAIState>;
    lastHudSync: number;
    nextChaosAt: number;
    activeChaosEvent: ChaosEvent | null;
    scannerBeams: ScannerBeam[];
    blackoutUntil: number;
    overclockUntil: number;
    recordedToLog: boolean;
    lastChaosType?: ChaosEventType;
  } | null>(null);

  if (!simRef.current) {
    const lvl = parseLevel(LEVEL_CONFIGS[0]);
    const guards = createGuardsForLevel(lvl, 'medium');
    const prevStates: Record<string, GuardAIState> = {};
    const stepAccum: Record<string, number> = {};
    guards.forEach((g) => {
      prevStates[g.id] = g.state;
      stepAccum[g.id] = 0.45;
    });
    simRef.current = {
      level: lvl,
      player: createInitialPlayer(lvl, 'medium'),
      guards,
      intelCores: createIntelForLevel(lvl),
      smokes: [],
      thrownDecoys: [],
      heatmap: new BeliefHeatmap(lvl.width, lvl.height),
      radio: new RadioSystem(),
      soundEvents: [],
      guardShockwaves: [],
      guardStepAccum: stepAccum,
      canvasParticles: [],
      floatingCallouts: [],
      gadgetsUsedCount: 0,
      usedHidePod: false,
      wasHiddenLastTick: false,
      elapsedSec: 0,
      outcome: 'PLAYING',
      wasSpotted: false,
      everAlerted: false,
      lastObservedCell: null,
      soundCount: 0,
      shakeAmount: 0,
      prevGuardStates: prevStates,
      lastHudSync: 0,
      nextChaosAt: Number.POSITIVE_INFINITY,
      activeChaosEvent: null,
      scannerBeams: [],
      blackoutUntil: 0,
      overclockUntil: 0,
      recordedToLog: false,
    };
  }

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const s = simRef.current!;
    const nearest = getNearestHideCell(s.player.currentCell, s.level.hidingCells);
    return {
      elapsedSec: 0,
      outcome: 'PLAYING',
      isPaused: false,
      playerCell: { ...s.player.currentCell },
      playerHidden: s.player.isHidden,
      playerCrouched: s.player.isCrouched,
      playerMode: s.player.movementMode,
      nearestHideCell: nearest.cell,
      nearestHideDist: nearest.dist,
      hideCellCount: s.level.hidingCells.length,
      decoysRemaining: s.player.decoysRemaining,
      smokesRemaining: s.player.smokesRemaining,
      intelCollected: 0,
      intelTotal: s.intelCores.length,
      wasSpotted: false,
      everAlerted: false,
      score: 0,
      rank: null,
      guards: s.guards.map((g) => ({
        id: g.id,
        state: g.state,
        suspicion: g.suspicion,
        lastKnownCell: g.lastKnownCell,
        lastClueType: g.lastClueType,
        assignedTarget: g.assignedSearchCells[0] ?? null,
      })),
      recentRadio: [],
      peakHeatmapCell: null,
      lastObservedCell: null,
      soundCount: 0,
      radioCount: 0,
      activeChaos: null,
      playStyleTitles: [],
    };
  });

  useEffect(() => {
    try {
      localStorage.removeItem('shadowgrid_owner_lock_v1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, signData(playTestRecords));
    } catch {
      // Ignore quota errors
    }
  }, [playTestRecords]);

  useEffect(() => {
    try {
      localStorage.setItem(BEST_STORAGE_KEY, signData(sectorBests));
    } catch {
      // Ignore quota errors
    }
  }, [sectorBests]);

  // Reject and revert any external localStorage edits/tampering immediately
  useEffect(() => {
    const onStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const check = verifySignedData(e.newValue, isValidPlayTestArray);
        if (check.tampered) {
          setTamperBlocked(true);
          try {
            localStorage.setItem(STORAGE_KEY, signData(playTestRecords));
          } catch {
            // Ignore quota errors
          }
        }
      } else if (e.key === BEST_STORAGE_KEY) {
        const check = verifySignedData(e.newValue, isValidSectorBestMap);
        if (check.tampered) {
          setTamperBlocked(true);
          try {
            localStorage.setItem(BEST_STORAGE_KEY, signData(sectorBests));
          } catch {
            // Ignore quota errors
          }
        }
      }
    };
    window.addEventListener('storage', onStorageChange);
    return () => window.removeEventListener('storage', onStorageChange);
  }, [playTestRecords, sectorBests]);

  useEffect(() => {
    setFullscreenSupported(checkFullscreenSupported());
    const syncFs = () => {
      setIsFullscreen(Boolean(getActiveFullscreenElement()));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  // Track portrait vs compact landscape mobile orientation seamlessly
  useEffect(() => {
    const syncOrientation = () => {
      setIsCompactLandscape(checkIsCompactLandscape());
    };
    syncOrientation();
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    window.visualViewport?.addEventListener('resize', syncOrientation);
    return () => {
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
      window.visualViewport?.removeEventListener('resize', syncOrientation);
    };
  }, []);

  // Prevent scroll, rubber-band bounce, and pinch/double-tap zoom on iOS & Android during gameplay
  useEffect(() => {
    const isPlaying = activeTab === 'simulation' && gamePhase === 'playing';
    if (!isPlaying) return;

    document.documentElement.classList.add('game-lock-scroll');
    document.body.classList.add('game-lock-scroll');

    const preventGesture = (e: Event) => {
      e.preventDefault();
    };
    const preventMultiTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };
    const preventDoubleTapZoom = (() => {
      let lastTouchEnd = 0;
      return (e: TouchEvent) => {
        const now = Date.now();
        if (now - lastTouchEnd <= 280) {
          const target = e.target as HTMLElement | null;
          if (!target?.closest('button')) {
            e.preventDefault();
          }
        }
        lastTouchEnd = now;
      };
    })();
    const onVisibilityChange = () => {
      if (document.hidden) {
        keysRef.current.clear();
        touchVectorRef.current = { x: 0, y: 0 };
        touchSprintRef.current = false;
        if (simRef.current?.outcome === 'PLAYING') {
          setIsPaused(true);
        }
      }
    };

    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('touchmove', preventMultiTouchMove, { passive: false });
    document.addEventListener('touchend', preventDoubleTapZoom, { passive: false });
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.documentElement.classList.remove('game-lock-scroll');
      document.body.classList.remove('game-lock-scroll');
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('touchmove', preventMultiTouchMove);
      document.removeEventListener('touchend', preventDoubleTapZoom);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeTab, gamePhase]);

  useEffect(() => {
    if (activeTab !== 'simulation' || gamePhase !== 'playing') {
      setCanvasSize(null);
      return;
    }
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const pad = isCompactLandscape ? 8 : 14;
      const availW = Math.max(200, rect.width - pad);
      const availH = Math.max(134, rect.height - pad);
      const aspect = 24 / 16;
      let width = availW;
      let height = width / aspect;
      if (height > availH) {
        height = availH;
        width = height * aspect;
      }
      setCanvasSize({
        width: Math.floor(width),
        height: Math.floor(height),
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
    };
  }, [activeTab, gamePhase, showTouchDeck, isCompactLandscape]);

  useEffect(() => {
    if (activeTab !== 'simulation' || gamePhase !== 'playing' || isPaused) {
      keysRef.current.clear();
      touchVectorRef.current = { x: 0, y: 0 };
      touchSprintRef.current = false;
    }
  }, [activeTab, gamePhase, isPaused]);

  const syncHudNow = useCallback(
    (pausedOverride?: boolean) => {
      const s = simRef.current;
      if (!s) return;
      const nowMs = performance.now();
      const intelCollected = s.intelCores.filter((c) => c.collected).length;
      const { score, rank } = computeStealthScore(
        s.outcome,
        intelCollected,
        s.wasSpotted,
        s.everAlerted,
        s.elapsedSec
      );

      const nearest = getNearestHideCell(s.player.currentCell, s.level.hidingCells);

      setHud({
        elapsedSec: s.elapsedSec,
        outcome: s.outcome,
        isPaused: pausedOverride ?? isPaused,
        playerCell: { ...s.player.currentCell },
        playerHidden: s.player.isHidden,
        playerCrouched: s.player.isCrouched,
        playerMode: s.player.movementMode,
        nearestHideCell: nearest.cell,
        nearestHideDist: nearest.dist,
        hideCellCount: s.level.hidingCells.length,
        decoysRemaining: s.player.decoysRemaining,
        smokesRemaining: s.player.smokesRemaining,
        intelCollected,
        intelTotal: s.intelCores.length,
        wasSpotted: s.wasSpotted,
        everAlerted: s.everAlerted,
        score,
        rank,
        guards: s.guards.map((g) => ({
          id: g.id,
          state: g.state,
          suspicion: Math.round(g.suspicion),
          lastKnownCell: g.lastKnownCell ? { ...g.lastKnownCell } : null,
          lastClueType: g.lastClueType,
          assignedTarget: g.assignedSearchCells[0] ? { ...g.assignedSearchCells[0] } : null,
        })),
        recentRadio: s.radio.getRecentMessages(nowMs).slice(-5).reverse(),
        peakHeatmapCell: s.heatmap.getHighestSuspicionCell(),
        lastObservedCell: s.lastObservedCell ? { ...s.lastObservedCell } : null,
        soundCount: s.soundCount,
        radioCount: s.radio.totalBroadcasts,
        activeChaos:
          s.activeChaosEvent && nowMs < s.activeChaosEvent.expiresAt
            ? s.activeChaosEvent
            : null,
        playStyleTitles: computePlayStyleTitles(
          s.outcome,
          intelCollected,
          s.intelCores.length,
          s.wasSpotted,
          s.everAlerted,
          s.elapsedSec,
          s.gadgetsUsedCount,
          s.usedHidePod
        ),
      });
    },
    [isPaused]
  );

  const resetRound = useCallback(
    (newLevelIdx?: number, newDifficulty?: DifficultyMode) => {
      const idx = newLevelIdx ?? levelIndex;
      const effDiff = newDifficulty ?? difficulty;
      const lvl = parseLevel(LEVEL_CONFIGS[idx]);
      const guards = createGuardsForLevel(lvl, effDiff);
      const prevStates: Record<string, GuardAIState> = {};
      const stepAccum: Record<string, number> = {};
      guards.forEach((g) => {
        prevStates[g.id] = g.state;
        stepAccum[g.id] = 0.45;
      });
      const nowMs = performance.now();
      simRef.current = {
        level: lvl,
        player: createInitialPlayer(lvl, effDiff),
        guards,
        intelCores: createIntelForLevel(lvl),
        smokes: [],
        thrownDecoys: [],
        heatmap: new BeliefHeatmap(lvl.width, lvl.height),
        radio: new RadioSystem(),
        soundEvents: [],
        guardShockwaves: [],
        guardStepAccum: stepAccum,
        canvasParticles: [],
        floatingCallouts: [],
        gadgetsUsedCount: 0,
        usedHidePod: false,
        wasHiddenLastTick: false,
        elapsedSec: 0,
        outcome: 'PLAYING',
        wasSpotted: false,
        everAlerted: false,
        lastObservedCell: null,
        soundCount: 0,
        shakeAmount: 0,
        prevGuardStates: prevStates,
        lastHudSync: 0,
        nextChaosAt: nowMs + nextChaosIntervalMs(effDiff),
        activeChaosEvent: null,
        scannerBeams: [],
        blackoutUntil: 0,
        overclockUntil: 0,
        recordedToLog: false,
      };
      hoverCellRef.current = null;
      keysRef.current.clear();
      touchVectorRef.current = { x: 0, y: 0 };
      setIsPaused(false);
      syncHudNow(false);
    },
    [difficulty, levelIndex, syncHudNow]
  );

  const handleSelectLevel = (idx: number) => {
    setLevelIndex(idx);
    resetRound(idx, difficulty);
  };

  const handleToggleMode = (mode: GuardMode) => {
    setGuardMode(mode);
    resetRound(levelIndex, difficulty);
  };

  const handleSelectDifficulty = (diff: DifficultyMode) => {
    setDifficulty(diff);
    resetRound(levelIndex, diff);
  };

  const requestCrossBrowserFullscreen = () => {
    try {
      const el = document.documentElement as WebkitElement;
      if (typeof el.requestFullscreen === 'function') {
        Promise.resolve(el.requestFullscreen()).catch(() => {});
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
      }
    } catch {
      // Ignore fullscreen denial inside sandboxed iframes or unsupported browsers
    }
  };

  const exitCrossBrowserFullscreen = () => {
    try {
      const doc = document as WebkitDocument;
      if (typeof doc.exitFullscreen === 'function') {
        Promise.resolve(doc.exitFullscreen()).catch(() => {});
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      }
    } catch {
      // Ignore fullscreen exit errors
    }
  };

  const handleStartGame = () => {
    soundFX.unlock();
    setDifficultyMenuOpen(false);
    resetRound(levelIndex, difficulty);
    setGamePhase('playing');
    if (fullscreenSupported && !getActiveFullscreenElement()) {
      requestCrossBrowserFullscreen();
    }
  };

  const handleExitToModes = () => {
    keysRef.current.clear();
    touchVectorRef.current = { x: 0, y: 0 };
    touchSprintRef.current = false;
    setIsPaused(false);
    setGamePhase('select');
    if (getActiveFullscreenElement()) {
      exitCrossBrowserFullscreen();
    }
  };

  const handleToggleFullscreen = () => {
    if (getActiveFullscreenElement()) {
      exitCrossBrowserFullscreen();
    } else {
      requestCrossBrowserFullscreen();
    }
  };

  const handleThrowDecoy = useCallback(
    (targetCell: Cell | null) => {
      const s = simRef.current;
      if (!s || s.outcome !== 'PLAYING' || isPaused) return;
      const nowMs = performance.now();
      const proj = launchPlayerDecoy(
        s.player,
        targetCell ?? hoverCellRef.current,
        s.level,
        nowMs
      );
      if (proj) {
        s.thrownDecoys.push(proj);
        s.gadgetsUsedCount += 1;
        soundFX.decoyThrow();
        syncHudNow();
      }
    },
    [isPaused, syncHudNow]
  );

  const handleDeploySmoke = useCallback(() => {
    const s = simRef.current;
    if (!s || s.outcome !== 'PLAYING' || isPaused) return;
    const nowMs = performance.now();
    const smoke = deploySmokeBomb(s.player, nowMs);
    if (smoke) {
      s.smokes.push(smoke);
      s.gadgetsUsedCount += 1;
      s.floatingCallouts.push({
        id: `fc-smoke-${nowMs}`,
        x: s.player.posX,
        y: s.player.posY,
        text: 'SMOKE',
        color: '#D4D7DC',
        createdAt: nowMs,
        durationMs: 700,
      });
      soundFX.smoke();
      syncHudNow();
    }
  }, [isPaused, syncHudNow]);

  const handleToggleHide = useCallback(() => {
    const s = simRef.current;
    if (!s || s.outcome !== 'PLAYING' || isPaused) return;
    s.player.isCrouched = !s.player.isCrouched;
    syncHudNow();
  }, [isPaused, syncHudNow]);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const key = e.key.toLowerCase();
      const isPlayingScreen = activeTab === 'simulation' && gamePhase === 'playing';
      if (
        isPlayingScreen &&
        ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)
      ) {
        e.preventDefault();
      }

      if (!isPlayingScreen) return;
      keysRef.current.add(key);

      if (key === 'h') {
        setShowHeatmap((prev) => !prev);
      } else if (key === 'p') {
        setIsPaused((prev) => !prev);
      } else if (key === 'r') {
        resetRound();
      } else if (key === 'e') {
        handleThrowDecoy(null);
      } else if (key === 'f') {
        handleDeploySmoke();
      } else if (key === 'c') {
        handleToggleHide();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [activeTab, gamePhase, handleDeploySmoke, handleThrowDecoy, handleToggleHide, resetRound]);

  // Main 60fps simulation & Canvas render loop
  useEffect(() => {
    if (activeTab !== 'simulation' || gamePhase !== 'playing') return;
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
      lastTime = nowMs;

      const s = simRef.current;
      if (s) {
        s.shakeAmount = Math.max(0, s.shakeAmount - 16 * dtSec);

        if (s.outcome === 'PLAYING' && !isPaused) {
          s.elapsedSec += dtSec;

          // 1. Read player input (Keyboard + Touch Stick + On-Screen Buttons)
          const keys = keysRef.current;
          let dx = touchVectorRef.current.x;
          let dy = touchVectorRef.current.y;
          if (keys.has('w') || keys.has('arrowup')) dy -= 1;
          if (keys.has('s') || keys.has('arrowdown')) dy += 1;
          if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
          if (keys.has('d') || keys.has('arrowright')) dx += 1;

          const isMoving = Math.hypot(dx, dy) > 0.01;
          const moveMode: MovementMode =
            isMoving && (keys.has(' ') || touchSprintRef.current)
              ? 'sprint'
              : keys.has('shift') || s.player.isCrouched
              ? 'sneak'
              : 'walk';

          updatePlayer(s.player, { x: dx, y: dy }, moveMode, s.level, dtSec, nowMs, (ev) => {
            s.soundEvents.push(ev);
            s.soundCount += 1;
            soundFX.footstep(ev.type === 'sprint');
          });

          // Prune expired particles and callouts
          s.canvasParticles = s.canvasParticles.filter(
            (pt) => nowMs - pt.createdAt < pt.lifeMs
          );
          s.floatingCallouts = s.floatingCallouts.filter(
            (fc) => nowMs - fc.createdAt < fc.durationMs
          );

          // Check Hide alcove safe entry callout
          if (s.player.isHidden) {
            s.usedHidePod = true;
            if (!s.wasHiddenLastTick && s.guards.some((g) => g.state === 'CHASE' || g.state === 'SUSPICIOUS' || g.state === 'SEARCH')) {
              s.floatingCallouts.push({
                id: `fc-safe-${nowMs}`,
                x: s.player.posX,
                y: s.player.posY,
                text: 'CONCEALED',
                color: '#A7CBD8',
                createdAt: nowMs,
                durationMs: 800,
              });
            }
          }
          s.wasHiddenLastTick = s.player.isHidden;

          // 2. Collect Encrypted Intel Hardware Cases
          for (const core of s.intelCores) {
            if (!core.collected && sameCell(s.player.currentCell, core.cell)) {
              core.collected = true;
              const count = s.intelCores.filter((c) => c.collected).length;
              soundFX.intelPickup(count);

              const cx = core.cell.x + 0.5;
              const cy = core.cell.y + 0.5;
              const burstColors = ['#D4B16A', '#9FB4BF', '#C9C4B8', '#8AA896'];
              for (let i = 0; i < 10; i++) {
                const ang = (Math.PI * 2 * i) / 10 + Math.random() * 0.35;
                const spd = 1.0 + Math.random() * 1.6;
                s.canvasParticles.push({
                  x: cx,
                  y: cy,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  color: burstColors[i % burstColors.length],
                  size: 1.8 + Math.random() * 1.1,
                  createdAt: nowMs,
                  lifeMs: 420 + Math.random() * 180,
                });
              }
              s.floatingCallouts.push({
                id: `fc-intel-${nowMs}-${core.id}`,
                x: cx,
                y: cy,
                text: 'INTEL +350',
                color: '#E6C87A',
                createdAt: nowMs,
                durationMs: 850,
              });

              // Bonus: every 2nd intel case restores +1 decoy up to 3
              if (count % 2 === 0 && s.player.decoysRemaining < 3) {
                s.player.decoysRemaining += 1;
              }
              syncHudNow();
            }
          }

          // 3. Resolve flying decoy projectiles & active smoke clouds
          for (const proj of s.thrownDecoys) {
            if (!proj.landed && nowMs - proj.createdAt >= proj.flightMs) {
              proj.landed = true;
              s.soundEvents.push({
                id: `decoy-${nowMs}-${proj.id}`,
                sourceCell: { ...proj.targetCell },
                type: 'decoy',
                radius: 7.2,
                createdAt: nowMs,
                durationMs: 1350,
              });
              s.soundCount += 1;
              s.floatingCallouts.push({
                id: `fc-decoy-${nowMs}-${proj.id}`,
                x: proj.targetCell.x + 0.5,
                y: proj.targetCell.y + 0.5,
                text: 'DECOY',
                color: '#A7CBD8',
                createdAt: nowMs,
                durationMs: 700,
              });
              soundFX.decoy();
            }
          }
          s.thrownDecoys = s.thrownDecoys.filter((p) => !p.landed);
          s.smokes = s.smokes.filter((sm) => nowMs - sm.createdAt <= sm.durationMs);
          s.soundEvents = s.soundEvents.filter((ev) => nowMs - ev.createdAt <= ev.durationMs + 450);

          // 3b. Unpredictable Chaos Director (Hard & Dangerous modes — Anti-Cheating compliant)
          if (difficulty === 'hard' || difficulty === 'dangerous') {
            if (nowMs >= s.nextChaosAt) {
              const chaos = triggerUnpredictableEvent(
                difficulty,
                s.guards,
                s.level,
                s.heatmap,
                nowMs,
                s.lastChaosType
              );
              s.activeChaosEvent = chaos.event;
              s.lastChaosType = chaos.event.type;
              if (chaos.soundEvent) {
                s.soundEvents.push(chaos.soundEvent);
                s.soundCount += 1;
              }
              if (chaos.scannerBeam) {
                s.scannerBeams.push(chaos.scannerBeam);
              }
              if (chaos.blackoutUntil) {
                s.blackoutUntil = Math.max(s.blackoutUntil, chaos.blackoutUntil);
              }
              if (chaos.overclockUntil) {
                s.overclockUntil = Math.max(s.overclockUntil, chaos.overclockUntil);
              }
              soundFX.chaosAlert(
                chaos.event.type === 'SCANNER_SWEEP' || chaos.event.type === 'OVERCLOCK_SURGE'
              );
              s.nextChaosAt = nowMs + nextChaosIntervalMs(difficulty);
              syncHudNow();
            }

            s.scannerBeams = s.scannerBeams.filter((b) => nowMs < b.expiresAt);
            for (const beam of s.scannerBeams) {
              if (!beam.triggered && nowMs >= beam.warnUntil && !s.player.isHidden) {
                const hit =
                  (beam.axis === 'row' && s.player.currentCell.y === beam.index) ||
                  (beam.axis === 'col' && s.player.currentCell.x === beam.index);
                if (hit) {
                  beam.triggered = true;
                  s.soundEvents.push({
                    id: `laser-trip-${nowMs}`,
                    sourceCell: { ...s.player.currentCell },
                    type: 'decoy',
                    radius: 10.5,
                    createdAt: nowMs,
                    durationMs: 1500,
                  });
                  s.soundCount += 1;
                  s.shakeAmount = 3.2;
                  soundFX.alertChase();
                  s.activeChaosEvent = {
                    id: `chaos-trip-${nowMs}`,
                    type: 'SCANNER_SWEEP',
                    label: 'Laser Sweep Tripped',
                    detail: `Security beam triggered alarm at (${s.player.currentCell.x}, ${s.player.currentCell.y})!`,
                    cell: { ...s.player.currentCell },
                    createdAt: nowMs,
                    expiresAt: nowMs + 2500,
                  };
                  syncHudNow();
                }
              }
            }
          }

          const blackoutActive = nowMs < s.blackoutUntil;
          const overclockActive = nowMs < s.overclockUntil;
          const baseVis = getDifficultyProfile(difficulty).visionRange;
          for (const g of s.guards) {
            g.visionRange = blackoutActive ? Math.max(3.6, baseVis - 1.3) : baseVis;
          }

          // 4. Gather strictly sanitized observations per guard (Anti-Cheating Boundary)
          const allGuardCells = s.guards.map((g) => g.currentCell);
          const observations = s.guards.map((g) => {
            const inbox =
              guardMode === 'smart' ? s.radio.getInboxForGuard(g.id, nowMs) : [];
            return gatherGuardObservation(
              g,
              s.player,
              s.soundEvents,
              inbox,
              s.level,
              nowMs,
              s.smokes
            );
          });

          for (const obs of observations) {
            if (obs.visibleTarget) {
              s.lastObservedCell = { ...obs.visibleTarget.cell };
            }
          }

          // 5. Step BeliefHeatmap & assign distinct search regions in Smart mode
          const allVisibleCells = observations.flatMap((o) => o.visibleCells);
          const anySearching = s.guards.some(
            (g) => g.state === 'SEARCH' || g.state === 'SUSPICIOUS'
          );
          if (guardMode === 'smart') {
            s.heatmap.step(dtSec, allVisibleCells, anySearching, s.level, nowMs);
            s.heatmap.assignSearchCells(s.guards, s.level);
          }

          // 6. Update each guard's 5-state FSM + search footstep audio & shockwave rings
          s.guardShockwaves = s.guardShockwaves.filter(
            (sw) => nowMs - sw.createdAt <= sw.durationMs
          );
          const prevRadioCount = s.radio.totalBroadcasts;
          s.guards.forEach((g, idx) => {
            updateGuard(
              g,
              observations[idx],
              allGuardCells,
              guardMode,
              s.heatmap,
              s.radio,
              s.level,
              dtSec,
              nowMs,
              difficulty,
              overclockActive ? 1.24 : blackoutActive ? 1.12 : 1
            );

            // Consume physical footstep event emitted by guard FSM (Section 5.5 safe: dx/dy computed here)
            const step = g.pendingFootstep;
            if (step) {
              const dx = step.x - s.player.posX;
              const dy = step.y - s.player.posY;
              const occluded = !hasLineOfSight(
                s.player.currentCell,
                g.currentCell,
                s.level.walls,
                s.level.width,
                s.level.height
              );

              soundFX.guardFootstep3D(dx, dy, {
                mode: step.mode,
                intensity: step.intensity,
                foot: step.foot,
                occluded,
              });

              if (g.state === 'SEARCH') {
                s.guardShockwaves.push({
                  id: `gsw-${g.id}-${nowMs}-${Math.random().toString(36).slice(2, 5)}`,
                  x: step.x,
                  y: step.y,
                  guardId: g.id,
                  createdAt: nowMs,
                  durationMs: 640,
                  maxRadius: 1.25,
                });
                if (s.guardShockwaves.length > 48) {
                  s.guardShockwaves.splice(0, s.guardShockwaves.length - 48);
                }
              }
            }

            if (g.state === 'CHASE') s.wasSpotted = true;
            if (g.state === 'CHASE' || g.state === 'SUSPICIOUS' || g.state === 'SEARCH') {
              s.everAlerted = true;
            }

            const prevState = s.prevGuardStates[g.id];
            if (prevState !== g.state) {
              if (g.state === 'CHASE') {
                soundFX.alertChase();
                s.shakeAmount = 3.5;
              } else if (g.state === 'SUSPICIOUS' && prevState === 'PATROL') {
                soundFX.suspicious();
              }
              s.prevGuardStates[g.id] = g.state;
            }
          });

          if (s.radio.totalBroadcasts > prevRadioCount) {
            soundFX.radioChirp();
          }

          // 7. Check Win (Exit) or Loss (Caught)
          const reachedExit = s.level.exits.some((ex) => sameCell(s.player.currentCell, ex));
          if (reachedExit) {
            s.outcome = 'ESCAPED';
            soundFX.escaped();

            const winColors = ['#10B981', '#38BDF8', '#FEF08A', '#A7F3D0'];
            for (let i = 0; i < 24; i++) {
              const ang = (Math.PI * 2 * i) / 24 + Math.random() * 0.25;
              const spd = 1.6 + Math.random() * 2.8;
              s.canvasParticles.push({
                x: s.player.posX,
                y: s.player.posY,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                color: winColors[i % winColors.length],
                size: 2.8 + Math.random() * 1.6,
                createdAt: nowMs,
                lifeMs: 750 + Math.random() * 250,
              });
            }

            const intelCollected = s.intelCores.filter((c) => c.collected).length;
            const { score, rank } = computeStealthScore(
              'ESCAPED',
              intelCollected,
              s.wasSpotted,
              s.everAlerted,
              s.elapsedSec
            );
            if (rank) {
              const lvlId = s.level.id;
              setSectorBests((prev) => {
                const existing = prev[lvlId];
                if (!existing || score > existing.score) {
                  return {
                    ...prev,
                    [lvlId]: { score, rank, timeSec: Number(s.elapsedSec.toFixed(1)) },
                  };
                }
                return prev;
              });
            }
            if (!s.recordedToLog) {
              s.recordedToLog = true;
              const peak = s.heatmap.getHighestSuspicionCell();
              const record: PlayTestRecord = {
                id: `pt-${Date.now()}`,
                date: new Date().toLocaleDateString(),
                testerName: testerIdRef.current.trim().slice(0, 24) || 'Player',
                levelId: s.level.id,
                levelName: s.level.name,
                mode: guardMode,
                difficulty,
                result: 'ESCAPED',
                durationSec: Number(Math.max(0.2, s.elapsedSec).toFixed(1)),
                score,
                rank: rank ?? undefined,
                soundEventsCount: s.soundCount,
                radioAlertsCount: s.radio.totalBroadcasts,
                lastObservedCell: s.lastObservedCell ? { ...s.lastObservedCell } : null,
                highestSuspicionCell: peak ? { ...peak.cell } : null,
                actualEndCell: { ...s.player.currentCell },
              };
              setPlayTestRecords((prev) => [record, ...prev]);
            }
            syncHudNow();
          } else {
            const caught =
              !s.player.isHidden &&
              s.guards.some((g, idx) => {
                const dist = euclideanDist(g.posX, g.posY, s.player.posX, s.player.posY);
                const seesPlayer = observations[idx].visibleTarget !== null;
                return (g.state === 'CHASE' && dist < 0.62) || (seesPlayer && dist < 0.52);
              });
            if (caught) {
              s.outcome = 'CAUGHT';
              s.shakeAmount = 5.5;
              soundFX.caught();
              if (!s.recordedToLog) {
                s.recordedToLog = true;
                const peak = s.heatmap.getHighestSuspicionCell();
                const record: PlayTestRecord = {
                  id: `pt-${Date.now()}`,
                  date: new Date().toLocaleDateString(),
                  testerName: testerIdRef.current.trim().slice(0, 24) || 'Player',
                  levelId: s.level.id,
                  levelName: s.level.name,
                  mode: guardMode,
                  difficulty,
                  result: 'CAUGHT',
                  durationSec: Number(Math.max(0.2, s.elapsedSec).toFixed(1)),
                  score: 0,
                  soundEventsCount: s.soundCount,
                  radioAlertsCount: s.radio.totalBroadcasts,
                  lastObservedCell: s.lastObservedCell ? { ...s.lastObservedCell } : null,
                  highestSuspicionCell: peak ? { ...peak.cell } : null,
                  actualEndCell: { ...s.player.currentCell },
                };
                setPlayTestRecords((prev) => [record, ...prev]);
              }
              syncHudNow();
            }
          }
        }

        // 8. Render Canvas
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx) {
          renderShadowGrid(ctx, {
            level: s.level,
            player: s.player,
            guards: s.guards,
            intelCores: s.intelCores,
            smokes: s.smokes,
            thrownDecoys: s.thrownDecoys,
            heatmap: s.heatmap,
            showHeatmap,
            showPatrolPaths,
            soundEvents: s.soundEvents,
            radioPulses: s.radio.getActiveVisualPulses(nowMs),
            hoverCell: hoverCellRef.current,
            showDecoyPreview: s.outcome === 'PLAYING' && !isPaused,
            mode: guardMode,
            shakeAmount: s.shakeAmount,
            nowMs,
            blackoutActive: nowMs < s.blackoutUntil,
            overclockActive: nowMs < s.overclockUntil,
            scannerBeams: s.scannerBeams,
            guardShockwaves: s.guardShockwaves,
            canvasParticles: s.canvasParticles,
            floatingCallouts: s.floatingCallouts,
          });
        }

        // 9. Throttled HUD sync
        if (nowMs - s.lastHudSync > 80) {
          s.lastHudSync = nowMs;
          syncHudNow();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    activeTab,
    difficulty,
    gamePhase,
    guardMode,
    isPaused,
    showHeatmap,
    showPatrolPaths,
    syncHudNow,
  ]);

  const getCellFromClientXY = (clientX: number, clientY: number): Cell | null => {
    const canvas = canvasRef.current;
    const s = simRef.current;
    if (!canvas || !s) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scaleX = (s.level.width * CELL_SIZE) / rect.width;
    const scaleY = (s.level.height * CELL_SIZE) / rect.height;
    const gx = Math.floor(((clientX - rect.left) * scaleX) / CELL_SIZE);
    const gy = Math.floor(((clientY - rect.top) * scaleY) / CELL_SIZE);
    if (gx >= 0 && gy >= 0 && gx < s.level.width && gy < s.level.height) {
      return { x: gx, y: gy };
    }
    return null;
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    hoverCellRef.current = getCellFromClientXY(e.clientX, e.clientY);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Only handle primary button or touch/pen taps
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    soundFX.unlock();
    const cell = getCellFromClientXY(e.clientX, e.clientY) ?? hoverCellRef.current;
    if (cell) {
      hoverCellRef.current = cell;
      handleThrowDecoy(cell);
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    soundFX.muted = next;
    setIsMuted(next);
  };

  const currentBest = sectorBests[LEVEL_CONFIGS[levelIndex].id];

  return (
    <div className="min-h-screen facility-surface text-[#EAE6DF] flex flex-col">
      {/* Minimal header shown only when directly opening a private hash view */}
      {activeTab !== 'simulation' && (
        <header className="border-b border-[#2A2E33] bg-[#17191C]">
          <div className="mx-auto max-w-[1400px] px-3 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between gap-3">
            <a
              href="#simulation"
              onClick={(e) => {
                e.preventDefault();
                setGamePhase('select');
                setActiveTab('simulation');
              }}
              className="font-display text-lg font-bold tracking-wide text-[#EAE6DF] whitespace-nowrap shrink-0"
            >
              ShadowGrid
            </a>

            <button
              type="button"
              onClick={() => {
                setGamePhase('select');
                setActiveTab('simulation');
              }}
              className="inline-flex items-center gap-1.5 rounded bg-[#4A7C5E] px-3 sm:px-4 py-2 text-xs font-semibold text-[#F4F2EE] hover:bg-[#578F6D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Game
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* Pre-Play Mode Selection Screen */}
        {activeTab === 'simulation' && gamePhase === 'select' && (
          <div className="flex-1 overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-6 facility-surface">
            <div className="relative w-full max-w-[490px] rounded-lg border border-[#30353C] bg-[#16191D]/92 backdrop-blur-md p-6 sm:p-8 shadow-2xl space-y-4 sm:space-y-5 my-auto">
              <div className="absolute top-3 right-3">
                <PWAInstallButton />
              </div>

              <div className="text-center space-y-1 pt-1">
                <h1 className="font-display text-3xl sm:text-[38px] font-bold tracking-[0.06em] text-[#F2EEE8] leading-tight uppercase">
                  ShadowGrid
                </h1>
                <p className="text-sm sm:text-[15px] text-[#C8C4BC] tracking-wide">
                  Stealth Guard Search AI
                </p>
              </div>

              {/* 1. Sector Selection */}
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                {LEVEL_CONFIGS.map((cfg, idx) => (
                  <button
                    key={cfg.id}
                    type="button"
                    onClick={() => handleSelectLevel(idx)}
                    className={`rounded-md border px-3 py-3 text-center transition-colors cursor-pointer ${
                      levelIndex === idx
                        ? 'border-[#7FB08E] bg-[#2C3A32] text-[#F4F1EA] shadow-sm'
                        : 'border-[#2D3238] bg-[#1B1F24] text-[#C8C4BC] hover:text-[#F0ECE4] hover:border-[#3E454D]'
                    }`}
                  >
                    <div className="font-display text-xs sm:text-[13px] font-bold tracking-wide">
                      Sector 0{idx + 1}
                    </div>
                    <div className="text-[11px] text-[#A8A59E] truncate mt-0.5">
                      {cfg.name.replace(/^Sector \d+:\s*/, '')}
                    </div>
                  </button>
                ))}
              </div>

              {/* 2. Guard AI Mode */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleToggleMode('smart')}
                  className={`rounded-md border px-3.5 py-3 text-center transition-colors cursor-pointer ${
                    guardMode === 'smart'
                      ? 'border-[#79A6B5] bg-[#202B30] text-[#F4F1EA] shadow-sm'
                      : 'border-[#2D3238] bg-[#1B1F24] text-[#C8C4BC] hover:text-[#F0ECE4] hover:border-[#3E454D]'
                  }`}
                >
                  <div className="font-display text-xs sm:text-[13px] font-bold tracking-wide text-[#E6EEF2]">
                    Smart Guards
                  </div>
                  <div className="text-[11px] text-[#9FB0B8] mt-0.5">
                    (Radio alerts &amp; room sweeps)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleMode('simple')}
                  className={`rounded-md border px-3.5 py-3 text-center transition-colors cursor-pointer ${
                    guardMode === 'simple'
                      ? 'border-[#C9A45A] bg-[#2B251B] text-[#F4F1EA] shadow-sm'
                      : 'border-[#2D3238] bg-[#1B1F24] text-[#C8C4BC] hover:text-[#F0ECE4] hover:border-[#3E454D]'
                  }`}
                >
                  <div className="font-display text-xs sm:text-[13px] font-bold tracking-wide text-[#EAE2CF]">
                    Simple Guards
                  </div>
                  <div className="text-[11px] text-[#B8A887] mt-0.5">
                    (Solo patrols)
                  </div>
                </button>
              </div>

              {/* 3. Single-Button Multi-Option Difficulty Selector */}
              <div className="relative" ref={difficultyMenuRef}>
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={difficultyMenuOpen}
                  onClick={() => setDifficultyMenuOpen((open) => !open)}
                  className="w-full flex items-center justify-between gap-3 rounded-md border border-[#30363E] bg-[#1B1F24] px-4 py-2.5 text-left text-[#EAE6DF] hover:border-[#434B55] transition-colors cursor-pointer"
                >
                  <span className="text-sm font-medium">
                    <span className="text-[#9B9992] mr-1.5">Difficulty:</span>
                    <span
                      className={
                        difficulty === 'dangerous'
                          ? 'text-[#DE7166]'
                          : difficulty === 'hard'
                          ? 'text-[#DE9A5D]'
                          : difficulty === 'medium'
                          ? 'text-[#EAE6DF]'
                          : 'text-[#8EC0D1]'
                      }
                    >
                      {DIFFICULTY_PROFILES[difficulty].label}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#9B9992] shrink-0 transition-transform ${
                      difficultyMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {difficultyMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Select Difficulty Mode"
                    className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-md border border-[#343940] bg-[#15171A] p-1.5 shadow-2xl space-y-1"
                  >
                    {(
                      [
                        ['easy', 'text-[#8EC0D1]'],
                        ['medium', 'text-[#8BC49E]'],
                        ['hard', 'text-[#DE9A5D]'],
                        ['dangerous', 'text-[#DE7166]'],
                      ] as const
                    ).map(([diffKey, accentClass]) => {
                      const prof = DIFFICULTY_PROFILES[diffKey];
                      const selected = difficulty === diffKey;
                      return (
                        <button
                          key={diffKey}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            handleSelectDifficulty(diffKey);
                            setDifficultyMenuOpen(false);
                          }}
                          className={`w-full text-left rounded px-3.5 py-2.5 sm:py-2 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            selected
                              ? 'bg-[#24282E] text-[#F0ECE4]'
                              : 'text-[#C4C1BA] hover:bg-[#1E2126]'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className={`text-xs font-semibold ${accentClass}`}>
                              {prof.label}
                            </div>
                            <div className="text-[11px] text-[#8E8C86] leading-snug">
                              {prof.shortDesc}
                            </div>
                          </div>
                          {selected && (
                            <Check className={`w-4 h-4 shrink-0 mt-0.5 ${accentClass}`} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Controls Preference (iOS-style pill toggle switch) */}
              <button
                type="button"
                role="switch"
                aria-checked={showTouchDeck}
                onClick={() => setShowTouchDeck((v) => !v)}
                className="w-full flex items-center justify-between gap-3 rounded-md border border-[#30363E] bg-[#1B1F24] px-4 py-2.5 text-left hover:border-[#434B55] transition-colors cursor-pointer"
              >
                <span className="text-sm font-medium text-[#D8D4CC]">
                  On-Screen Touch &amp; Buttons:{' '}
                  <span className="font-semibold text-[#F0ECE4]">
                    {showTouchDeck ? 'On' : 'Off'}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-10 shrink-0 rounded-full border transition-colors ${
                    showTouchDeck
                      ? 'border-[#7FB08E] bg-[#4A7C5E]'
                      : 'border-[#3A4047] bg-[#252A30]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-[#EAE6DF] shadow transform transition-transform mt-[1px] ${
                      showTouchDeck ? 'translate-x-[20px]' : 'translate-x-[1px]'
                    }`}
                  />
                </span>
              </button>

              {/* Start Full-Screen Gameplay */}
              <button
                type="button"
                onClick={handleStartGame}
                className="font-display w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#4A7C5E] px-5 py-3 text-sm font-bold tracking-wide text-[#F4F2EE] hover:bg-[#578F6D] transition-colors cursor-pointer shadow-lg"
              >
                <Play className="w-4 h-4" />
                Enter Sector
              </button>

              {currentBest && (
                <div className="text-center font-mono text-[11px] text-[#8E8C86]">
                  Best on Sector 0{levelIndex + 1}: Rank {currentBest.rank} · {currentBest.score} pts
                </div>
              )}
            </div>
          </div>
        )}

        {/* Distraction-Free Full-Screen Gameplay */}
        {activeTab === 'simulation' && gamePhase === 'playing' && (
          <div className="fixed inset-0 z-30 h-dvh w-screen overflow-hidden bg-[#0F1113] flex flex-col select-none touch-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
            {/* Minimal In-Game HUD & Easy-Tap Options Bar (Zero Horizontal Scroll on Mobile) */}
            <div
              className={`shrink-0 bg-[#15171A]/95 border-b border-[#262A2F] px-2.5 sm:px-3 ${
                isCompactLandscape ? 'py-1 flex flex-row items-center justify-between gap-2' : 'py-1.5 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 md:gap-2'
              } text-xs`}
            >
              {/* Row 1: Live Status + Quick Mobile Pause */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] sm:text-xs">
                  <span className="font-display font-bold tracking-wide text-[#EAE6DF]">
                    Sector 0{levelIndex + 1}
                  </span>
                  <span className="font-mono text-[#8BC49E] font-semibold tabular-nums">
                    {hud.elapsedSec.toFixed(1)}s
                  </span>
                  <span className="font-mono text-[#C9A45A] tabular-nums">
                    Intel {hud.intelCollected}/{hud.intelTotal}
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      difficulty === 'dangerous'
                        ? 'text-[#D6786E]'
                        : difficulty === 'hard'
                        ? 'text-[#D4A16A]'
                        : difficulty === 'medium'
                        ? 'text-[#8BC49E]'
                        : 'text-[#9FB4BF]'
                    }`}
                  >
                    {DIFFICULTY_PROFILES[difficulty].label}
                  </span>
                  {(hud.playerHidden || hud.playerCrouched) && (
                    <span className="font-mono font-semibold text-[#9FB4BF]">
                      {hud.playerHidden ? 'HIDDEN' : 'CROUCH'}
                    </span>
                  )}
                </div>

                {/* Mobile quick Pause on Row 1 (portrait only) so Row 2 buttons stay large & uncrowded */}
                {!isCompactLandscape && (
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.unlock();
                      setIsPaused((p) => !p);
                    }}
                    className="md:hidden inline-flex items-center gap-1 rounded border border-[#2F343A] bg-[#121417] px-3 min-h-[40px] text-[11px] font-medium text-[#DEDAD2] active:bg-[#23272C] shrink-0 cursor-pointer touch-manipulation"
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {isPaused ? 'Resume' : 'Pause'}
                  </button>
                )}
              </div>

              {/* Row 2 (Mobile Portrait) / Right Side (Desktop & Landscape): Finger-Friendly Action Options */}
              <div
                className={
                  isCompactLandscape
                    ? 'flex items-center gap-1.5 shrink-0'
                    : `grid gap-1.5 md:flex md:items-center md:gap-1.5 ${
                        showTouchDeck
                          ? fullscreenSupported
                            ? 'grid-cols-5'
                            : 'grid-cols-4'
                          : fullscreenSupported
                          ? 'grid-cols-4'
                          : 'grid-cols-3'
                      }`
                }
              >
                {!showTouchDeck && (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleHide}
                      disabled={hud.outcome !== 'PLAYING'}
                      className={`min-h-[40px] md:min-h-0 inline-flex items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap touch-manipulation ${
                        hud.playerHidden || hud.playerCrouched
                          ? 'border-[#6A8899] bg-[#1F2A30] text-[#D0E0E8]'
                          : 'border-[#2F343A] bg-[#121417] text-[#C8C4BC] hover:bg-[#1E2126]'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5 shrink-0" />
                      <span>{hud.playerHidden ? 'Hidden' : hud.playerCrouched ? 'Crouch' : 'Hide'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleThrowDecoy(null)}
                      disabled={hud.decoysRemaining <= 0 || hud.outcome !== 'PLAYING'}
                      className="min-h-[40px] md:min-h-0 inline-flex items-center justify-center gap-1 rounded border border-[#6E5C3A] bg-[#241F16] px-2 py-1 text-[11px] font-medium text-[#DCC492] hover:bg-[#2F281C] disabled:opacity-40 cursor-pointer whitespace-nowrap touch-manipulation"
                    >
                      <Radio className="w-3.5 h-3.5 shrink-0" />
                      <span>Decoy ({hud.decoysRemaining})</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeploySmoke}
                      disabled={hud.smokesRemaining <= 0 || hud.outcome !== 'PLAYING'}
                      className="min-h-[40px] md:min-h-0 inline-flex items-center justify-center gap-1 rounded border border-[#3B4046] bg-[#191C1F] px-2 py-1 text-[11px] font-medium text-[#CFCBC2] hover:bg-[#24282D] disabled:opacity-40 cursor-pointer whitespace-nowrap touch-manipulation"
                    >
                      <CloudFog className="w-3.5 h-3.5 shrink-0" />
                      <span>Smoke ({hud.smokesRemaining})</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowHeatmap((v) => !v)}
                  title="Toggle Heatmap (H)"
                  className={`${
                    isCompactLandscape ? 'min-h-[34px] px-2.5' : 'min-h-[40px] md:min-h-0 px-2.5 py-1'
                  } inline-flex items-center justify-center gap-1 rounded border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap touch-manipulation ${
                    showHeatmap
                      ? 'border-[#E5B15B] bg-[#D99B3D] text-[#131517] shadow-sm'
                      : 'border-[#2F343A] bg-[#121417] text-[#C8C4BC] hover:text-[#EAE6DF]'
                  }`}
                >
                  {showHeatmap ? <Eye className="w-3.5 h-3.5 shrink-0" /> : <EyeOff className="w-3.5 h-3.5 shrink-0" />}
                  <span>Heat</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowTouchDeck((v) => !v)}
                  title="Toggle Touch & On-Screen Buttons"
                  className={`${
                    isCompactLandscape ? 'min-h-[34px] px-2' : 'min-h-[40px] md:min-h-0 px-2 py-1'
                  } inline-flex items-center justify-center gap-1 rounded border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap touch-manipulation ${
                    showTouchDeck
                      ? 'border-[#5F8F72] bg-[#1D2821] text-[#CDE0D3]'
                      : 'border-[#2F343A] bg-[#121417] text-[#C8C4BC] hover:text-[#EAE6DF]'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Pad</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                  className={`${
                    isCompactLandscape ? 'min-h-[34px] px-2' : 'min-h-[40px] md:min-h-0 px-2 py-1'
                  } inline-flex items-center justify-center gap-1 rounded border border-[#2F343A] bg-[#121417] text-[11px] font-medium text-[#C8C4BC] hover:text-[#EAE6DF] cursor-pointer whitespace-nowrap touch-manipulation`}
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5 shrink-0" /> : <Volume2 className="w-3.5 h-3.5 shrink-0" />}
                  <span className={isCompactLandscape ? 'hidden' : 'md:hidden'}>
                    {isMuted ? 'Muted' : 'Sound'}
                  </span>
                </button>

                {fullscreenSupported && (
                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                    title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                    className={`${
                      isCompactLandscape ? 'min-h-[34px] px-2' : 'min-h-[40px] md:min-h-0 px-2 py-1'
                    } inline-flex items-center justify-center gap-1 rounded border border-[#2F343A] bg-[#121417] text-[11px] font-medium text-[#C8C4BC] hover:text-[#EAE6DF] cursor-pointer whitespace-nowrap touch-manipulation`}
                  >
                    {isFullscreen ? (
                      <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className={isCompactLandscape ? 'hidden' : 'md:hidden'}>
                      {isFullscreen ? 'Exit' : 'Full'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsPaused((p) => !p)}
                  className={`${
                    isCompactLandscape ? 'inline-flex min-h-[34px] px-2' : 'hidden md:inline-flex px-2 py-1'
                  } items-center gap-1 rounded border border-[#2F343A] bg-[#121417] text-[11px] font-medium text-[#DEDAD2] hover:bg-[#1E2126] cursor-pointer whitespace-nowrap touch-manipulation`}
                >
                  {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  {isPaused ? 'Resume' : 'Pause'}
                </button>

                <button
                  type="button"
                  onClick={handleExitToModes}
                  className={`${
                    isCompactLandscape ? 'min-h-[34px] px-2' : 'min-h-[40px] md:min-h-0 px-2 py-1'
                  } inline-flex items-center justify-center gap-1 rounded border border-[#2F343A] bg-[#121417] text-[11px] font-medium text-[#C8C4BC] hover:text-[#EAE6DF] hover:bg-[#1E2126] cursor-pointer whitespace-nowrap touch-manipulation`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>Modes</span>
                </button>
              </div>
            </div>

            {/* Responsive Arena: Flanked by thumb rails in compact landscape mobile, stacked in portrait/desktop */}
            <div
              className={`flex-1 min-h-0 flex ${
                isCompactLandscape && showTouchDeck
                  ? 'flex-row items-center gap-1.5 p-1.5 bg-[#0B0C0E]'
                  : 'flex-col'
              }`}
            >
              {isCompactLandscape && showTouchDeck && (
                <TouchControlsDeck
                  slot="left"
                  disabled={hud.outcome !== 'PLAYING'}
                  isPaused={isPaused}
                  playerHidden={hud.playerHidden}
                  playerCrouched={hud.playerCrouched}
                  decoysRemaining={hud.decoysRemaining}
                  smokesRemaining={hud.smokesRemaining}
                  showHeatmap={showHeatmap}
                  onMoveVector={(x, y) => {
                    touchVectorRef.current = { x, y };
                  }}
                  onKeyHold={(k, pressed) => {
                    if (pressed) keysRef.current.add(k);
                    else keysRef.current.delete(k);
                  }}
                  onSprintHold={(pressed) => {
                    touchSprintRef.current = pressed;
                  }}
                  onToggleHide={handleToggleHide}
                  onThrowDecoy={() => handleThrowDecoy(null)}
                  onDeploySmoke={handleDeploySmoke}
                  onToggleHeatmap={() => setShowHeatmap((v) => !v)}
                  onTogglePause={() => setIsPaused((p) => !p)}
                  onUnlockAudio={() => soundFX.unlock()}
                />
              )}

              {/* Full-Viewport Game Arena */}
              <div
                ref={stageRef}
                className={`relative flex-1 min-h-0 min-w-0 h-full flex items-center justify-center bg-[#0B0C0E] overflow-hidden touch-none ${
                  isCompactLandscape ? 'p-1' : 'p-2'
                }`}
              >
                <canvas
                  ref={canvasRef}
                  width={24 * CELL_SIZE}
                  height={16 * CELL_SIZE}
                  style={
                    canvasSize
                      ? { width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }
                      : undefined
                  }
                  onMouseMove={handleCanvasMouseMove}
                  onMouseLeave={() => {
                    hoverCellRef.current = null;
                  }}
                  onPointerUp={handleCanvasPointerUp}
                  onContextMenu={(e) => e.preventDefault()}
                  className="block max-w-full max-h-full aspect-[3/2] rounded-sm border border-[#2A2E33] cursor-crosshair select-none touch-none shadow-2xl"
                />

                {/* Live Unpredictable Chaos Event Notice */}
                {hud.outcome === 'PLAYING' && hud.activeChaos && (
                  <div className="pointer-events-none absolute top-3 left-3 max-w-xs sm:max-w-md rounded border border-[#8E4740] bg-[#161313]/92 px-2.5 py-1 text-[11px] sm:text-xs shadow-lg">
                    <span className="font-mono font-semibold text-[#D6786E] mr-2">
                      {hud.activeChaos.label}
                    </span>
                    <span className="text-[#E0DCD3]">{hud.activeChaos.detail}</span>
                  </div>
                )}

                {/* Pause Overlay */}
                {isPaused && hud.outcome === 'PLAYING' && (
                  <div className="absolute inset-0 bg-[#0B0C0E]/82 flex items-center justify-center p-4 overflow-y-auto">
                    <div className="rounded border border-[#32363C] bg-[#191C1F] p-5 sm:p-6 text-center space-y-4 max-w-sm w-full max-h-full overflow-y-auto shadow-2xl">
                      <h2 className="font-display text-xl font-bold tracking-wide text-[#EAE6DF]">Paused</h2>
                      <p className="text-xs text-[#9B9992] leading-relaxed">
                        Touch Stick / D-Pad or WASD move · Tap map for decoy · Shift sneak · Space sprint · C hide · F smoke
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setIsPaused(false)}
                          className="min-h-[42px] rounded bg-[#4A7C5E] px-5 py-2 text-xs font-semibold text-[#F4F2EE] hover:bg-[#578F6D] transition-colors cursor-pointer touch-manipulation"
                        >
                          Resume
                        </button>
                        <button
                          type="button"
                          onClick={() => resetRound()}
                          className="min-h-[42px] rounded border border-[#32363C] bg-[#141618] px-4 py-2 text-xs font-medium text-[#DEDAD2] hover:bg-[#23272C] transition-colors cursor-pointer touch-manipulation"
                        >
                          Restart
                        </button>
                        <button
                          type="button"
                          onClick={handleExitToModes}
                          className="min-h-[42px] rounded border border-[#32363C] bg-[#141618] px-4 py-2 text-xs font-medium text-[#B8B4AC] hover:bg-[#23272C] transition-colors cursor-pointer touch-manipulation"
                        >
                          Change Mode
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* End-of-Round Summary Overlay */}
                {hud.outcome !== 'PLAYING' && (
                  <div className="absolute inset-0 bg-[#0B0C0E]/74 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
                    <div className="rounded-lg border border-[#383E46] bg-[#191C1F]/95 p-5 sm:p-6 space-y-4 sm:space-y-5 max-w-md w-full max-h-full overflow-y-auto shadow-2xl">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div
                            className={`font-mono text-xs font-semibold uppercase ${
                              hud.outcome === 'ESCAPED' ? 'text-[#8BC49E]' : 'text-[#D6786E]'
                            }`}
                          >
                            {hud.outcome === 'ESCAPED' ? 'Extraction Complete' : 'Detected by Guard'}
                          </div>
                          <h2 className="font-display text-2xl font-bold tracking-wide text-[#EAE6DF]">
                            {hud.outcome === 'ESCAPED' ? 'Sector Cleared' : 'Compromised'}
                          </h2>
                          <p className="text-xs text-[#9B9992]">
                            {LEVEL_CONFIGS[levelIndex].name} ·{' '}
                            {guardMode === 'smart' ? 'Smart Guards' : 'Simple Guards'} ·{' '}
                            {DIFFICULTY_PROFILES[difficulty].label} ·{' '}
                            <span className="font-mono text-[#DEDAD2] tabular-nums">
                              {hud.elapsedSec.toFixed(1)}s
                            </span>
                          </p>
                        </div>

                        {hud.rank && (
                          <div className="text-right shrink-0">
                            <div className="text-[11px] text-[#8E8C86]">Rank</div>
                            <div
                              className={`font-display text-3xl font-bold leading-none ${
                                hud.rank === 'S'
                                  ? 'text-[#D4B16A]'
                                  : hud.rank === 'A'
                                  ? 'text-[#8BC49E]'
                                  : hud.rank === 'B'
                                  ? 'text-[#9FB4BF]'
                                  : 'text-[#8E8C86]'
                              }`}
                            >
                              {hud.rank}
                            </div>
                          </div>
                        )}
                      </div>

                      <dl className="grid grid-cols-2 gap-3 border-t border-b border-[#2A2E33] py-3 text-xs">
                        <div>
                          <dt className="text-[#8E8C86]">Stealth Score</dt>
                          <dd className="font-mono text-[#8BC49E] font-semibold mt-0.5 tabular-nums">
                            {hud.score} pts
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#8E8C86]">Clear Time</dt>
                          <dd className="font-mono text-[#EAE6DF] mt-0.5 tabular-nums">
                            {hud.elapsedSec.toFixed(1)}s
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#8E8C86]">Intel Cases</dt>
                          <dd className="font-mono text-[#C9A45A] mt-0.5 tabular-nums">
                            {hud.intelCollected} / {hud.intelTotal}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#8E8C86]">Detection</dt>
                          <dd
                            className={`font-mono font-medium mt-0.5 ${
                              !hud.wasSpotted ? 'text-[#8BC49E]' : 'text-[#D6786E]'
                            }`}
                          >
                            {!hud.wasSpotted ? 'Undetected' : 'Spotted'}
                          </dd>
                        </div>
                      </dl>

                      {hud.playStyleTitles.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {hud.playStyleTitles.map((title) => (
                            <span
                              key={title}
                              className="rounded border border-[#3E5847] bg-[#1E2621] px-2 py-0.5 font-mono text-[11px] text-[#B8D4C2]"
                            >
                              {title}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => resetRound()}
                          className="min-h-[44px] flex-1 rounded bg-[#4A7C5E] px-4 py-2 text-sm font-semibold text-[#F4F2EE] hover:bg-[#578F6D] transition-colors cursor-pointer touch-manipulation"
                        >
                          Play Again
                        </button>
                        {levelIndex < LEVEL_CONFIGS.length - 1 && hud.outcome === 'ESCAPED' && (
                          <button
                            type="button"
                            onClick={() => handleSelectLevel(levelIndex + 1)}
                            className="min-h-[44px] rounded border border-[#32363C] bg-[#141618] px-4 py-2 text-sm font-medium text-[#DEDAD2] hover:bg-[#23272C] transition-colors cursor-pointer touch-manipulation"
                          >
                            Next Sector
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleExitToModes}
                          className="min-h-[44px] rounded border border-[#32363C] bg-[#141618] px-4 py-2 text-sm font-medium text-[#B8B4AC] hover:bg-[#23272C] transition-colors cursor-pointer touch-manipulation"
                        >
                          Change Mode
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {isCompactLandscape && showTouchDeck && (
                <TouchControlsDeck
                  slot="right"
                  disabled={hud.outcome !== 'PLAYING'}
                  isPaused={isPaused}
                  playerHidden={hud.playerHidden}
                  playerCrouched={hud.playerCrouched}
                  decoysRemaining={hud.decoysRemaining}
                  smokesRemaining={hud.smokesRemaining}
                  showHeatmap={showHeatmap}
                  onMoveVector={(x, y) => {
                    touchVectorRef.current = { x, y };
                  }}
                  onKeyHold={(k, pressed) => {
                    if (pressed) keysRef.current.add(k);
                    else keysRef.current.delete(k);
                  }}
                  onSprintHold={(pressed) => {
                    touchSprintRef.current = pressed;
                  }}
                  onToggleHide={handleToggleHide}
                  onThrowDecoy={() => handleThrowDecoy(null)}
                  onDeploySmoke={handleDeploySmoke}
                  onToggleHeatmap={() => setShowHeatmap((v) => !v)}
                  onTogglePause={() => setIsPaused((p) => !p)}
                  onUnlockAudio={() => soundFX.unlock()}
                />
              )}

              {/* Portrait / Standard Bottom Touch Deck */}
              {!isCompactLandscape && showTouchDeck && (
                <div className="shrink-0 px-2 sm:px-3 pb-2 bg-[#0F1113]">
                  <TouchControlsDeck
                    slot="full"
                    disabled={hud.outcome !== 'PLAYING'}
                    isPaused={isPaused}
                    playerHidden={hud.playerHidden}
                    playerCrouched={hud.playerCrouched}
                    decoysRemaining={hud.decoysRemaining}
                    smokesRemaining={hud.smokesRemaining}
                    showHeatmap={showHeatmap}
                    onMoveVector={(x, y) => {
                      touchVectorRef.current = { x, y };
                    }}
                    onKeyHold={(k, pressed) => {
                      if (pressed) keysRef.current.add(k);
                      else keysRef.current.delete(k);
                    }}
                    onSprintHold={(pressed) => {
                      touchSprintRef.current = pressed;
                    }}
                    onToggleHide={handleToggleHide}
                    onThrowDecoy={() => handleThrowDecoy(null)}
                    onDeploySmoke={handleDeploySmoke}
                    onToggleHeatmap={() => setShowHeatmap((v) => !v)}
                    onTogglePause={() => setIsPaused((p) => !p)}
                    onUnlockAudio={() => soundFX.unlock()}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'prototype' && <PrototypeView />}
        {activeTab === 'tests' && <TestSuiteView />}
        {activeTab === 'log' && (
          <PlayTestLogView
            records={playTestRecords}
            tamperBlocked={tamperBlocked}
          />
        )}
        {activeTab === 'architecture' && <ArchitectureView />}
      </main>
      <OfflineIndicator />
    </div>
  );
}
