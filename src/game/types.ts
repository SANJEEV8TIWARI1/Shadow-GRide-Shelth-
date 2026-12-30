export interface Cell {
  x: number;
  y: number;
}

export type MovementMode = 'sneak' | 'walk' | 'sprint';

export type GuardAIState = 'PATROL' | 'SUSPICIOUS' | 'CHASE' | 'SEARCH' | 'RETURN';

export type GuardMode = 'smart' | 'simple';

export type DifficultyMode = 'easy' | 'medium' | 'hard' | 'dangerous';

export type ChaosEventType =
  | 'PATROL_SCRAMBLE'
  | 'PHANTOM_ALARM'
  | 'BLACKOUT_SURGE'
  | 'SCANNER_SWEEP'
  | 'OVERCLOCK_SURGE';

export interface ChaosEvent {
  id: string;
  type: ChaosEventType;
  label: string;
  detail: string;
  cell: Cell | null;
  createdAt: number;
  expiresAt: number;
}

export interface ScannerBeam {
  id: string;
  axis: 'row' | 'col';
  index: number;
  warnUntil: number;
  expiresAt: number;
  triggered: boolean;
}

export type TileType = 'floor' | 'wall' | 'exit' | 'hiding' | 'spawn';

export interface FootstepParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  kind: 'print' | 'dust';
  mode: MovementMode;
  bornAt: number;
  lifeMs: number;
}

export interface PlayerState {
  currentCell: Cell;
  previousCell: Cell;
  posX: number;
  posY: number;
  facingAngle: number;
  movementMode: MovementMode;
  isHidden: boolean;
  isCrouched: boolean;
  decoysRemaining: number;
  smokesRemaining: number;
  stepSoundCooldown: number;
  stepSide: 1 | -1;
  trail: Array<{ x: number; y: number; bornAt: number }>;
  footstepParticles: FootstepParticle[];
}

export interface IntelCore {
  id: string;
  cell: Cell;
  collected: boolean;
}

export interface SmokeCloud {
  id: string;
  centerCell: Cell;
  radius: number;
  createdAt: number;
  durationMs: number;
}

export interface ThrownDecoy {
  id: string;
  startX: number;
  startY: number;
  targetCell: Cell;
  createdAt: number;
  flightMs: number;
  landed: boolean;
}

export type GuardFootstepMode = 'patrol' | 'return' | 'suspicious' | 'search' | 'chase';

export interface GuardFootstepEvent {
  guardId: string;
  x: number;
  y: number;
  mode: GuardFootstepMode;
  intensity: number; // 0.35 (calm patrol) to 1.0 (heavy chase stride)
  foot: 'left' | 'right';
}

export interface GuardState {
  id: string;
  label: string;
  currentCell: Cell;
  posX: number;
  posY: number;
  facingDirection: number; // radians
  patrolPath: Cell[];
  patrolIndex: number;
  state: GuardAIState;
  lastKnownCell: Cell | null;
  suspicion: number; // 0 to 100
  detectionProgress: number; // 0 to 1 buildup at outer vision range
  assignedSearchCells: Cell[];
  activePath: Cell[];
  stateTimer: number;
  visionRange: number;
  visionAngleDeg: number;
  hearingRange: number;
  inspectPauseTimer: number;
  regionBias: number; // Used to spread 4 guards across distinct search quadrants
  lastClueType: 'sighting' | 'sound' | 'radio' | null;
  alertPopAt: number; // Timestamp for floating ! / ? pop animation
  alertPopSymbol: '!' | '?' | null;
  strideAccum: number; // Physical distance accumulated since last boot step
  strideFoot: 'left' | 'right'; // Alternates boot timbre for organic pacing
  pendingFootstep: GuardFootstepEvent | null; // Emitted by FSM on step frame
}

export interface SoundEvent {
  id: string;
  sourceCell: Cell;
  type: 'footstep' | 'sprint' | 'decoy';
  radius: number;
  createdAt: number;
  durationMs: number;
}

export interface GuardShockwave {
  id: string;
  x: number;
  y: number;
  guardId: string;
  createdAt: number;
  durationMs: number;
  maxRadius: number;
}

export interface CanvasParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  createdAt: number;
  lifeMs: number;
}

export interface FloatingCallout {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  createdAt: number;
  durationMs: number;
}

export interface RadioMessage {
  id: string;
  senderId: string;
  observedCell: Cell;
  clueType: 'sighting' | 'sound';
  confidence: number;
  timestamp: number;
}

/**
 * Strictly sanitized observation packet passed to Guard AI.
 * Enforces Section 5.5 Anti-Cheating Rule: never exposes live PlayerState
 * or player.currentCell unless directly observed by vision in the current tick.
 */
export interface GuardObservation {
  guardId: string;
  visibleTarget: {
    cell: Cell;
    distance: number;
    timestamp: number;
  } | null;
  soundClue: {
    sourceCell: Cell;
    type: SoundEvent['type'];
    confidence: number;
    timestamp: number;
  } | null;
  radioClues: RadioMessage[];
  visibleCells: Cell[];
}

export interface LevelConfig {
  id: string;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  ascii: string[];
  patrolPaths: Cell[][];
  intelCells: Cell[];
}

export interface LevelData {
  id: string;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  grid: TileType[][];
  walls: boolean[][];
  spawn: Cell;
  exits: Cell[];
  hidingCells: Cell[];
  intelCells: Cell[];
  patrolPaths: Cell[][];
  guardStartCells: Cell[];
}

export interface LevelFairnessReport {
  levelId: string;
  isValid: boolean;
  totalWalkable: number;
  reachableWalkable: number;
  isolatedCells: number;
  reachableExits: number;
  totalExits: number;
  reachableHidingSpots: number;
  totalHidingSpots: number;
  wallsBlockSight: boolean;
}

export type RoundOutcome = 'PLAYING' | 'ESCAPED' | 'CAUGHT';

export type RoundRank = 'S' | 'A' | 'B' | 'C';

export interface PlayTestRecord {
  id: string;
  date: string;
  testerName: string;
  levelId: string;
  levelName: string;
  mode: GuardMode;
  difficulty?: DifficultyMode;
  result: 'ESCAPED' | 'CAUGHT';
  durationSec: number;
  score?: number;
  rank?: RoundRank;
  soundEventsCount: number;
  radioAlertsCount: number;
  lastObservedCell: Cell | null;
  highestSuspicionCell: Cell | null;
  actualEndCell: Cell;
}

export interface TestCaseResult {
  id: string;
  title: string;
  action: string;
  expected: string;
  passed: boolean | null;
  detail: string;
}
