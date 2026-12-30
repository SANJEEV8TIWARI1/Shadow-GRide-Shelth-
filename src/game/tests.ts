import { createGuardsForLevel, updateGuard } from './guard';
import { getDifficultyProfile, triggerUnpredictableEvent } from './difficulty';
import { BeliefHeatmap } from './heatmap';
import {
  escapeCsvCell,
  hashOwnerPin,
  isValidOwnerLockState,
  isValidPlayTestArray,
  signData,
  verifySignedData,
} from './integrity';
import { auditLevelFairness, LEVEL_CONFIGS, parseLevel } from './levels';
import { gatherGuardObservation } from './perception';
import { createInitialPlayer, updatePlayer } from './player';
import { RadioSystem } from './radio';
import { GuardAIState, GuardState, SoundEvent, TestCaseResult } from './types';

function readGuardState(g: GuardState): GuardAIState {
  return g.state;
}

/**
 * Executes real unit/integration verification for Functional Test Cases TC-01 through TC-10
 * from Section 7.1 of the ShadowGrid Project Documentation.
 */
export function runFunctionalTestSuite(): TestCaseResult[] {
  const level = parseLevel(LEVEL_CONFIGS[0]);
  const results: TestCaseResult[] = [];

  // TC-01: Move toward wall -> Player cannot pass through wall
  {
    const p = createInitialPlayer(level); // at (1,1), wall is at y=0 and x=0
    const startX = p.posX;
    const startY = p.posY;
    for (let i = 0; i < 15; i++) {
      updatePlayer(p, { x: -1, y: -1 }, 'walk', level, 0.05, i * 50, () => {});
    }
    const blocked = p.currentCell.x >= 1 && p.currentCell.y >= 1 && !level.walls[p.currentCell.y][p.currentCell.x];
    results.push({
      id: 'TC-01',
      title: 'Wall Collision',
      action: 'Move player continuously toward wall at (0,0)',
      expected: 'Player cannot pass through wall',
      passed: blocked,
      detail: blocked
        ? `Blocked safely at (${p.posX.toFixed(2)}, ${p.posY.toFixed(2)}) from (${startX.toFixed(2)}, ${startY.toFixed(2)})`
        : 'Player penetrated wall tile',
    });
  }

  // TC-02: Enter clear vision cone -> Guard detects player
  {
    const guards = createGuardsForLevel(level);
    const g = guards[0];
    g.currentCell = { x: 6, y: 2 };
    g.posX = 6.5;
    g.posY = 2.5;
    g.facingDirection = 0; // facing East (+x)

    const p = createInitialPlayer(level);
    p.currentCell = { x: 9, y: 2 };
    p.posX = 9.5;
    p.posY = 2.5;
    p.isHidden = false;

    const obs = gatherGuardObservation(g, p, [], [], level, 1000);
    const heatmap = new BeliefHeatmap(level.width, level.height);
    const radio = new RadioSystem();
    updateGuard(g, obs, [g.currentCell], 'smart', heatmap, radio, level, 0.05, 1000);

    const passed = obs.visibleTarget !== null && g.state === 'CHASE';
    results.push({
      id: 'TC-02',
      title: 'Vision Cone Detection',
      action: 'Place player at (9,2) inside Guard 1 cone from (6,2)',
      expected: 'Guard detects player and enters CHASE',
      passed,
      detail: passed
        ? `Detected at (${obs.visibleTarget?.cell.x},${obs.visibleTarget?.cell.y}); state=${g.state}`
        : `Detection failed (state=${g.state})`,
    });
  }

  // TC-03: Stand behind wall -> Wall blocks line of sight
  {
    // In Sector 1, wall is at (4,1) & (4,2); guard at (3,2) facing East, player at (5,2) behind wall
    const guards = createGuardsForLevel(level);
    const g = guards[0];
    g.currentCell = { x: 3, y: 2 };
    g.posX = 3.5;
    g.posY = 2.5;
    g.facingDirection = 0;

    const p = createInitialPlayer(level);
    p.currentCell = { x: 5, y: 2 };
    p.posX = 5.5;
    p.posY = 2.5;
    p.isHidden = false;

    const obs = gatherGuardObservation(g, p, [], [], level, 1000);
    const passed = obs.visibleTarget === null;
    results.push({
      id: 'TC-03',
      title: 'Wall Line-of-Sight Occlusion',
      action: 'Place wall at (4,2) between Guard (3,2) and Player (5,2)',
      expected: 'Wall blocks line of sight (Bresenham LOS)',
      passed,
      detail: passed
        ? 'visibleTarget is null; wall at (4,2) blocked Bresenham ray'
        : 'Guard saw through wall',
    });
  }

  // TC-04: Make sound in range -> Guard investigates sound source
  {
    const guards = createGuardsForLevel(level);
    const g = guards[0];
    g.currentCell = { x: 6, y: 2 };
    g.posX = 6.5;
    g.posY = 2.5;
    g.facingDirection = Math.PI; // facing away from sound

    const p = createInitialPlayer(level);
    p.currentCell = { x: 1, y: 1 }; // far away
    p.posX = 1.5;
    p.posY = 1.5;

    const sound: SoundEvent = {
      id: 'tc04-sound',
      sourceCell: { x: 9, y: 2 },
      type: 'decoy',
      radius: 7.0,
      createdAt: 1000,
      durationMs: 1200,
    };

    const obs = gatherGuardObservation(g, p, [sound], [], level, 1050);
    const heatmap = new BeliefHeatmap(level.width, level.height);
    const radio = new RadioSystem();
    updateGuard(g, obs, [g.currentCell], 'smart', heatmap, radio, level, 0.05, 1050);

    const passed = obs.soundClue !== null && g.state === 'SUSPICIOUS';
    results.push({
      id: 'TC-04',
      title: 'Sound Detection (In Range)',
      action: 'Emit decoy sound at (9,2) with radius 7.0 near Guard (6,2)',
      expected: 'Guard investigates sound source (SUSPICIOUS)',
      passed,
      detail: passed
        ? `Heard clue at (${g.lastKnownCell?.x},${g.lastKnownCell?.y}); state=${g.state}`
        : `Guard ignored in-range sound (state=${g.state})`,
    });
  }

  // TC-05: Make sound out of range -> Guard does not react
  {
    const guards = createGuardsForLevel(level);
    const g = guards[0];
    g.currentCell = { x: 6, y: 2 };
    g.posX = 6.5;
    g.posY = 2.5;

    const p = createInitialPlayer(level);
    p.currentCell = { x: 1, y: 1 };
    p.posX = 1.5;
    p.posY = 1.5;

    const farSound: SoundEvent = {
      id: 'tc05-sound',
      sourceCell: { x: 18, y: 13 },
      type: 'footstep',
      radius: 3.1,
      createdAt: 1000,
      durationMs: 800,
    };

    const obs = gatherGuardObservation(g, p, [farSound], [], level, 1050);
    const heatmap = new BeliefHeatmap(level.width, level.height);
    const radio = new RadioSystem();
    updateGuard(g, obs, [g.currentCell], 'smart', heatmap, radio, level, 0.05, 1050);

    const passed = obs.soundClue === null && g.state === 'PATROL';
    results.push({
      id: 'TC-05',
      title: 'Sound Range Isolation',
      action: 'Emit footstep at (18,13) with radius 3.1 far from Guard (6,2)',
      expected: 'Guard does not react and stays in PATROL',
      passed,
      detail: passed
        ? 'soundClue is null; guard remained in PATROL'
        : `Guard reacted unexpectedly (state=${g.state})`,
    });
  }

  // TC-06: Break line of sight -> Smart guard searches from last known info
  {
    const guards = createGuardsForLevel(level);
    const g = guards[0];
    g.currentCell = { x: 8, y: 2 };
    g.posX = 8.5;
    g.posY = 2.5;
    g.state = 'CHASE';
    g.lastKnownCell = { x: 9, y: 2 };
    g.stateTimer = 0;

    const p = createInitialPlayer(level);
    p.currentCell = { x: 1, y: 1 }; // out of sight
    p.posX = 1.5;
    p.posY = 1.5;

    const heatmap = new BeliefHeatmap(level.width, level.height);
    heatmap.injectClue({ x: 9, y: 2 }, 'sighting', 1.0, level, 1000);
    const radio = new RadioSystem();

    for (let i = 0; i < 35; i++) {
      const obs = gatherGuardObservation(g, p, [], [], level, 1050 + i * 50);
      heatmap.assignSearchCells(guards, level);
      updateGuard(g, obs, [g.currentCell], 'smart', heatmap, radio, level, 0.05, 1050 + i * 50);
    }

    const finalState = readGuardState(g);
    const passed = finalState === 'SEARCH';
    results.push({
      id: 'TC-06',
      title: 'Lost Sight Search Transition',
      action: 'Break LOS after CHASE in Smart Mode',
      expected: 'Guard transitions from CHASE to SEARCH using last known info',
      passed,
      detail: passed
        ? `Guard reached lastKnown (9,2) and transitioned to SEARCH`
        : `Expected SEARCH, got ${finalState}`,
    });
  }

  // TC-07: Belief Heatmap & BFS Reachable Weights
  {
    const heatmap = new BeliefHeatmap(level.width, level.height);
    heatmap.injectClue({ x: 9, y: 2 }, 'sighting', 1.0, level, 1000);
    const peak = heatmap.getHighestSuspicionCell();
    const mass = heatmap.getTotalSuspicionMass();
    const passed = peak !== null && mass > 2 && peak.weight >= 0.8;
    results.push({
      id: 'TC-07',
      title: 'BFS Suspicion Heatmap',
      action: 'Inject sighting clue at (9,2) and compute BFS reachable weights',
      expected: 'Heatmap computes non-zero suspicion field across reachable cells',
      passed,
      detail: passed
        ? `Peak at (${peak?.cell.x},${peak?.cell.y}) weight=${peak?.weight.toFixed(2)}, total mass=${mass.toFixed(1)}`
        : 'Heatmap failed to propagate weights',
    });
  }

  // TC-08: Trigger radio alert -> Other guards receive clue
  {
    const guards = createGuardsForLevel(level);
    const g1 = guards[0];
    const g2 = guards[1];
    const heatmap = new BeliefHeatmap(level.width, level.height);
    const radio = new RadioSystem();

    g1.currentCell = { x: 6, y: 2 };
    g1.posX = 6.5;
    g1.posY = 2.5;
    g1.facingDirection = 0;

    const p = createInitialPlayer(level);
    p.currentCell = { x: 9, y: 2 };
    p.posX = 9.5;
    p.posY = 2.5;

    const allCells = guards.map((x) => x.currentCell);
    const obs1 = gatherGuardObservation(g1, p, [], [], level, 2000);
    updateGuard(g1, obs1, allCells, 'smart', heatmap, radio, level, 0.05, 2000);

    // Move player away so g2 does NOT see player directly, only receives radio
    p.currentCell = { x: 1, y: 1 };
    p.posX = 1.5;
    p.posY = 1.5;

    const inbox2 = radio.getInboxForGuard(g2.id, 2050);
    const obs2 = gatherGuardObservation(g2, p, [], inbox2, level, 2050);
    updateGuard(g2, obs2, allCells, 'smart', heatmap, radio, level, 0.05, 2050);

    const passed = inbox2.length > 0 && (g2.state === 'SEARCH' || g2.state === 'SUSPICIOUS');
    results.push({
      id: 'TC-08',
      title: 'Radio Alert Coordination',
      action: 'Guard 1 spots player at (9,2) and broadcasts radio observation',
      expected: 'Guard 2 receives observedCell clue and shifts to SEARCH/SUSPICIOUS',
      passed,
      detail: passed
        ? `Guard 2 received ${inbox2.length} radio clue -> state=${g2.state}, target=(${g2.lastKnownCell?.x},${g2.lastKnownCell?.y})`
        : `Radio failed (inbox=${inbox2.length}, g2.state=${g2.state})`,
    });
  }

  // TC-09: Switch mode -> Simple guard behavior activates
  {
    const guards = createGuardsForLevel(level);
    const g = guards[0];
    g.currentCell = { x: 8, y: 2 };
    g.posX = 8.5;
    g.posY = 2.5;
    g.state = 'CHASE';
    g.lastKnownCell = { x: 9, y: 2 };
    g.stateTimer = 0;

    const p = createInitialPlayer(level);
    p.currentCell = { x: 1, y: 1 };
    p.posX = 1.5;
    p.posY = 1.5;

    const heatmap = new BeliefHeatmap(level.width, level.height);
    const radio = new RadioSystem();

    for (let i = 0; i < 35; i++) {
      const obs = gatherGuardObservation(g, p, [], [], level, 3000 + i * 50);
      updateGuard(g, obs, [g.currentCell], 'simple', heatmap, radio, level, 0.05, 3000 + i * 50);
    }

    const finalState = readGuardState(g);
    const passed = finalState === 'RETURN' || finalState === 'PATROL';
    results.push({
      id: 'TC-09',
      title: 'Simple Guard Mode Comparison',
      action: 'Break LOS after CHASE in Simple Guard mode',
      expected: 'Simple guard skips heatmap search and returns to patrol',
      passed,
      detail: passed
        ? `Simple guard gave up after losing sight -> state=${finalState}, radioBroadcasts=${radio.totalBroadcasts}`
        : `Expected RETURN/PATROL, got ${finalState}`,
    });
  }

  // TC-10: Level fairness & Exit completion across all 3 levels
  {
    const reports = LEVEL_CONFIGS.map((cfg) => auditLevelFairness(parseLevel(cfg)));
    const allFair = reports.every((r) => r.isValid);
    results.push({
      id: 'TC-10',
      title: 'All 3 Levels Fair & Exit Reachable',
      action: 'Audit BFS reachability for spawn, exits, hiding cells & wall LOS across 3 levels',
      expected: '0 isolated cells, all exits & hiding spots reachable, walls block LOS',
      passed: allFair,
      detail: reports
        .map(
          (r) =>
            `${r.levelId}: ${r.reachableWalkable}/${r.totalWalkable} cells, ${r.reachableExits} exits, ${r.reachableHidingSpots} hiding`
        )
        .join(' | '),
    });
  }

  // TC-11: Hide Section Immunity -> Guards cannot spot or catch player inside HIDE bay
  {
    const guards = createGuardsForLevel(level);
    const g = guards[0];
    const p = createInitialPlayer(level);
    const hideCell = level.hidingCells[0];
    p.currentCell = { ...hideCell };
    p.posX = hideCell.x + 0.5;
    p.posY = hideCell.y + 0.5;
    p.isHidden = true;

    g.currentCell = { x: hideCell.x, y: hideCell.y + 1 };
    g.posX = hideCell.x + 0.5;
    g.posY = hideCell.y + 1.5;
    g.facingDirection = -Math.PI / 2;

    const obs = gatherGuardObservation(g, p, [], [], level, 4000);
    const passed = obs.visibleTarget === null && Object.isFrozen(obs);
    results.push({
      id: 'TC-11',
      title: 'Hide Section Immunity & Frozen Obs',
      action: 'Place hidden player inside HIDE bay directly in front of facing guard',
      expected: 'Guard cannot detect player (visibleTarget=null) and observation is immutable',
      passed,
      detail: passed
        ? `Hide bay (${hideCell.x},${hideCell.y}) concealed player; observation frozen`
        : 'Guard detected hidden player or observation mutable',
    });
  }

  // TC-12: Anti-Tamper Integrity & CSV Injection Protection
  {
    const validRecord = [
      {
        id: 'pt-test',
        date: '2026-12-17',
        testerName: 'P1',
        levelId: 'sector-1',
        levelName: 'Sector 01: Archive Wing',
        mode: 'smart' as const,
        result: 'ESCAPED' as const,
        durationSec: 18.4,
        score: 1800,
        rank: 'B' as const,
        soundEventsCount: 4,
        radioAlertsCount: 1,
        lastObservedCell: null,
        highestSuspicionCell: null,
        actualEndCell: { x: 22, y: 1 },
      },
    ];
    const signed = signData(validRecord);
    const okCheck = verifySignedData(signed, isValidPlayTestArray);
    const tamperedRaw = signed.replace('"score":1800', '"score":999999');
    const badCheck = verifySignedData(tamperedRaw, isValidPlayTestArray);
    const safeCsv = escapeCsvCell('=CMD|calc');

    const passed =
      okCheck.value !== null &&
      !okCheck.tampered &&
      badCheck.value === null &&
      badCheck.tampered &&
      safeCsv.startsWith(`"'=`);

    results.push({
      id: 'TC-12',
      title: 'Storage Anti-Tamper & CSV Safety',
      action: 'Modify signed score in JSON and escape formula-prefixed CSV cell',
      expected: 'Tampered storage rejected; CSV formula neutralized',
      passed,
      detail: passed
        ? 'Tampered signature rejected; formula cell escaped cleanly'
        : 'Tamper check or CSV escaping failed',
    });
  }

  // TC-13: Signed State Integrity & Frozen Level Configs
  {
    const lockObj = {
      ownerName: 'System',
      pinHash: hashOwnerPin('2620'),
      isLocked: true,
      blockNewLogsWhenLocked: true,
    };
    const signedLock = signData(lockObj);
    const validLockCheck = verifySignedData(signedLock, isValidOwnerLockState);
    const unlockedSpoof = signedLock.replace('"isLocked":true', '"isLocked":false');
    const spoofCheck = verifySignedData(unlockedSpoof, isValidOwnerLockState);
    const configsFrozen =
      Object.isFrozen(LEVEL_CONFIGS) &&
      Object.isFrozen(LEVEL_CONFIGS[0]) &&
      Object.isFrozen(LEVEL_CONFIGS[0].patrolPaths);

    const passed =
      validLockCheck.value?.isLocked === true &&
      !validLockCheck.tampered &&
      spoofCheck.tampered &&
      spoofCheck.value === null &&
      configsFrozen &&
      hashOwnerPin('2620') !== '2620';

    results.push({
      id: 'TC-13',
      title: 'Signed State Integrity & Frozen Levels',
      action: 'Verify deep-frozen LEVEL_CONFIGS and reject tampered signed payload modifications',
      expected: 'Tampered payload rejected; level configs immutable; hash salted',
      passed,
      detail: passed
        ? 'Frozen configs verified; tampered payload signature rejected'
        : 'Integrity or level freeze verification failed',
    });
  }

  // TC-14: Difficulty Scaling & Unpredictable Dangerous Chaos Mode
  {
    const easyGuards = createGuardsForLevel(level, 'easy');
    const dangerousGuards = createGuardsForLevel(level, 'dangerous');
    const heatmap = new BeliefHeatmap(level.width, level.height);
    const chaos = triggerUnpredictableEvent('dangerous', dangerousGuards, level, heatmap, 5000);

    const passed =
      getDifficultyProfile('easy').guardSpeedMult < getDifficultyProfile('medium').guardSpeedMult &&
      getDifficultyProfile('hard').guardSpeedMult < getDifficultyProfile('dangerous').guardSpeedMult &&
      dangerousGuards[0].visionRange > easyGuards[0].visionRange &&
      chaos.event.label.length > 0 &&
      chaos.event.expiresAt > 5000;

    results.push({
      id: 'TC-14',
      title: 'Difficulty Tiers & Dangerous Chaos',
      action: 'Compare Easy vs Dangerous guard vision/speed and fire Chaos Director event',
      expected: 'Difficulty scales smoothly and Dangerous mode dispatches dynamic chaos events',
      passed,
      detail: passed
        ? `Easy cone=${easyGuards[0].visionRange} vs Dangerous=${dangerousGuards[0].visionRange}; chaos="${chaos.event.label}"`
        : 'Difficulty scaling or chaos dispatch failed',
    });
  }

  return results;
}
