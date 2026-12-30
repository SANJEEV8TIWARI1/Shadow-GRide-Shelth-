import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const ArchitectureView: React.FC = () => {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 space-y-10">
      <div className="space-y-1.5 border-b border-[#2A2E33] pb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#EAE6DF]">
          How the Guard AI Thinks & Anti-Cheating Proof
        </h1>
        <p className="text-sm text-[#9B9992]">
          Simple explanation for students, exact code boundary proving guards never cheat, and viva reference
        </p>
      </div>

      {/* Plain-English Explanation for School Students */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
          1. Explained Simply (Like Hide-and-Seek)
        </h2>
        <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-5 space-y-3 text-sm text-[#D6D2CA] leading-relaxed">
          <p>
            Imagine <strong className="text-[#EAE6DF]">4 friends playing hide-and-seek</strong> in a building with flashlights and walkie-talkies. None of them have X-ray vision, and none of them peek at where you actually are.
          </p>
          <ol className="list-decimal list-inside space-y-2 text-[#C8C4BC]">
            <li>
              <strong className="text-[#EAE6DF]">Look with flashlights:</strong> Each guard can only see inside their cone of light. If a solid wall or hiding bay is in the way, the light stops there.
            </li>
            <li>
              <strong className="text-[#EAE6DF]">Listen for noises:</strong> If you sprint or throw a decoy nearby, the closest guards hear the sound and walk over to check where it came from.
            </li>
            <li>
              <strong className="text-[#EAE6DF]">Share clues on walkie-talkie:</strong> In <span className="text-[#9FC5D1] font-medium">Smart mode</span>, a guard who spots or hears you radios the spot to the other guards. In <span className="text-[#DEC087] font-medium">Simple mode</span>, guards stay quiet and give up once they lose sight.
            </li>
            <li>
              <strong className="text-[#EAE6DF]">Color a guessing map (Press H):</strong> After losing sight, the guards paint the floor like a guessing map. The spot they last saw you is brightest (most likely), and reachable hallway tiles around it fade as they get farther away.
            </li>
            <li>
              <strong className="text-[#EAE6DF]">Split up and check first:</strong> Instead of all 4 guards walking to the exact same tile, they divide the brightest spots on the map and search them one by one using the shortest open path.
            </li>
          </ol>
          <p className="text-xs text-[#9B9992] pt-1">
            Tip: Throw a decoy into the opposite corner to pull their guessing map away from your real hiding bay!
          </p>
        </div>
      </section>

      {/* Anti-Cheating Proof */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
            2. Proof That Guards Never Cheat
          </h2>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#8BC49E]">
            <ShieldCheck className="w-4 h-4" />
            Enforced by TypeScript & Object.freeze()
          </span>
        </div>

        <p className="text-sm text-[#C8C4BC] leading-relaxed max-w-3xl">
          The guard brain (<code className="font-mono text-[#9FC5D1]">src/game/guard.ts</code>) has{' '}
          <strong className="text-[#EAE6DF]">zero imports or references to PlayerState</strong>. Only the perception filter (<code className="font-mono text-[#8BC49E]">src/game/perception.ts</code>) checks if the player happens to stand inside a guard&apos;s unblocked vision cone or sound radius, then hands over a frozen, read-only observation packet.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-1.5">
            <div className="font-mono text-xs text-[#8BC49E]">Step 01 · Player & Sound</div>
            <div className="font-display text-sm font-bold text-[#EAE6DF]">player.ts</div>
            <p className="text-xs text-[#9B9992] leading-relaxed">
              Tracks player position and hiding bay status, emitting discrete sound events (footstep, sprint, decoy) with strict hearing radii.
            </p>
          </div>
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-1.5">
            <div className="font-mono text-xs text-[#D4B16A]">Step 02 · Perception Filter</div>
            <div className="font-display text-sm font-bold text-[#EAE6DF]">perception.ts</div>
            <p className="text-xs text-[#9B9992] leading-relaxed">
              Checks cone angle, hiding concealment, Bresenham LOS wall blocking, and hearing range—then returns <code className="font-mono text-[#EAE6DF]">Object.freeze(obs)</code>.
            </p>
          </div>
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-1.5">
            <div className="font-mono text-xs text-[#9FC5D1]">Step 03 · Belief & FSM</div>
            <div className="font-display text-sm font-bold text-[#EAE6DF]">guard.ts · heatmap.ts · radio.ts</div>
            <p className="text-xs text-[#9B9992] leading-relaxed">
              Reads only observed cells and radio clues to drive state changes, BFS suspicion spreading, and cooperative search assignments.
            </p>
          </div>
        </div>

        {/* Exact Code Guarantee Box */}
        <div className="rounded border border-[#2A2E33] bg-[#111315] p-4 overflow-x-auto">
          <div className="font-mono text-[11px] text-[#8E8C86] mb-2">
            src/game/guard.ts — exact function boundary (no PlayerState parameter)
          </div>
          <pre className="font-mono text-xs text-[#D6D2CA] leading-relaxed whitespace-pre">
{`export function updateGuard(
  guard: GuardState,
  observations: GuardObservation, // ONLY visibleTarget, soundClue, radioClues
  allGuardCells: Cell[],
  mode: GuardMode,                // 'smart' | 'simple'
  heatmap: BeliefHeatmap,
  radio: RadioSystem,
  level: LevelData,
  dtSec: number,
  nowMs: number,
  difficulty: DifficultyMode
): void`}
          </pre>
        </div>
      </section>

      {/* Guard State Machine */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
          3. Five-State Guard Machine
        </h2>
        <div className="overflow-x-auto rounded border border-[#2A2E33] bg-[#191C1F]">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#2A2E33] text-xs font-medium text-[#8E8C86]">
                <th className="py-3 px-4 w-36">State</th>
                <th className="py-3 px-4">Behavior</th>
                <th className="py-3 px-4">Transitions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#25292E] text-[#C8C4BC]">
              <tr>
                <td className="py-3 px-4 font-mono text-xs font-semibold text-[#D6D2CA]">PATROL</td>
                <td className="py-3 px-4">Follows configured loop waypoints via A* pathfinding.</td>
                <td className="py-3 px-4">Sighting → CHASE · Sound / Radio → SUSPICIOUS</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-mono text-xs font-semibold text-[#D4B16A]">SUSPICIOUS</td>
                <td className="py-3 px-4">Moves to sound or radio clue cell and scans the area.</td>
                <td className="py-3 px-4">Sighting → CHASE · Smart timeout → SEARCH · Simple → RETURN</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-mono text-xs font-semibold text-[#D6786E]">CHASE</td>
                <td className="py-3 px-4">Pursues observed cell at high speed; broadcasts radio alerts in Smart mode.</td>
                <td className="py-3 px-4">Lost sight (Smart) → SEARCH · Lost sight (Simple) → RETURN</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-mono text-xs font-semibold text-[#D4A16A]">SEARCH</td>
                <td className="py-3 px-4">Inspects highest-suspicion BFS cells divided across guards.</td>
                <td className="py-3 px-4">New clue updates belief · Timeout / cleared → RETURN</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-mono text-xs font-semibold text-[#9FB4BF]">RETURN</td>
                <td className="py-3 px-4">Navigates back to active patrol waypoint using A*.</td>
                <td className="py-3 px-4">Arrived at patrol waypoint → PATROL</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Viva Q&A Summary */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
          4. Key Viva Questions & Project Scope
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#EAE6DF]">
              Why combine BFS and A* on the grid?
            </h3>
            <p className="text-xs text-[#9B9992] leading-relaxed">
              BFS expands outward evenly from the last known cell to score reachable hiding spots; A* finds the shortest obstacle-free path for a guard to walk to its assigned cell.
            </p>
          </div>
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#EAE6DF]">
              How do you test Smart vs Simple fairly?
            </h3>
            <p className="text-xs text-[#9B9992] leading-relaxed">
              Both modes share identical map layouts, vision cones, hearing ranges, and movement speeds—only radio sharing, BFS heatmap search, and coordinated sweeps differ.
            </p>
          </div>
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#EAE6DF]">
              What happens if the player hides where the heatmap is low?
            </h3>
            <p className="text-xs text-[#9B9992] leading-relaxed">
              Guards inspect higher-suspicion tiles first and can search the wrong wing until a fresh footstep, decoy, or visual sweep updates their belief map.
            </p>
          </div>
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#EAE6DF]">
              How do you publish play-test data to Google Sheets?
            </h3>
            <p className="text-xs text-[#9B9992] leading-relaxed">
              Set each classmate&apos;s Tester ID on the mode screen before their 5 Smart + 5 Simple rounds, then open Play-Test Log and click Export CSV to import directly into Google Sheets.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
