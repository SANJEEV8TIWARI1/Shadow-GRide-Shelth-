import React, { useMemo, useState } from 'react';
import { CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';
import { auditLevelFairness, LEVEL_CONFIGS, parseLevel } from '../game/levels';
import { runFunctionalTestSuite } from '../game/tests';
import { TestCaseResult } from '../game/types';

export const TestSuiteView: React.FC = () => {
  const [results, setResults] = useState<TestCaseResult[]>(() => runFunctionalTestSuite());
  const [lastRunAt, setLastRunAt] = useState<string>(() => new Date().toLocaleTimeString());

  const fairnessReports = useMemo(
    () => LEVEL_CONFIGS.map((cfg) => ({ cfg, report: auditLevelFairness(parseLevel(cfg)) })),
    []
  );

  const passedCount = results.filter((r) => r.passed).length;

  const handleRunTests = () => {
    setResults(runFunctionalTestSuite());
    setLastRunAt(new Date().toLocaleTimeString());
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-10">
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#2A2E33] pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#EAE6DF]">
            Functional Verification & Level Fairness
          </h1>
          <p className="text-sm text-[#9B9992]">
            Live integration assertions against the grid, perception, radio, and search modules · Last verified {lastRunAt}
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span className="font-mono text-sm text-[#8BC49E] tabular-nums">
            {passedCount} / {results.length} Passed
          </span>
          <button
            type="button"
            onClick={handleRunTests}
            className="inline-flex items-center gap-2 rounded bg-[#4A7C5E] px-4 py-2 text-sm font-semibold text-[#F4F2EE] hover:bg-[#578F6D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            Run Test Suite
          </button>
        </div>
      </div>

      {/* TC-01 to TC-14 Table */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
          Functional Test Cases (TC-01 to TC-14)
        </h2>
        <div className="overflow-x-auto rounded border border-[#2A2E33] bg-[#191C1F]">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#2A2E33] text-xs font-medium text-[#8E8C86]">
                <th className="py-3 px-4 w-20">ID</th>
                <th className="py-3 px-4">Test Case</th>
                <th className="py-3 px-4">Action Verified</th>
                <th className="py-3 px-4">Observed Engine Output</th>
                <th className="py-3 px-4 w-28 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#25292E]">
              {results.map((tc) => (
                <tr key={tc.id} className="hover:bg-[#202428] transition-colors">
                  <td className="py-3 px-4 font-mono text-xs text-[#C8C4BC]">{tc.id}</td>
                  <td className="py-3 px-4 font-medium text-[#EAE6DF]">{tc.title}</td>
                  <td className="py-3 px-4 text-[#C8C4BC]">{tc.action}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#9B9992]">{tc.detail}</td>
                  <td className="py-3 px-4 text-right">
                    {tc.passed ? (
                      <span className="inline-flex items-center justify-end gap-1.5 font-mono text-xs font-medium text-[#8BC49E]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center justify-end gap-1.5 font-mono text-xs font-medium text-[#D6786E]">
                        <XCircle className="w-3.5 h-3.5" />
                        FAIL
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Level Fairness Audit */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
            Level Fairness & Reachability Audit
          </h2>
          <span className="text-xs text-[#9B9992]">
            BFS confirms spawn → every hiding spot → exit path · Wall LOS check
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {fairnessReports.map(({ cfg, report }) => (
            <div
              key={cfg.id}
              className="rounded border border-[#2A2E33] bg-[#191C1F] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#EAE6DF]">{cfg.name}</h3>
                  <p className="text-xs text-[#9B9992] mt-0.5">{cfg.subtitle}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-xs font-medium shrink-0 ${
                    report.isValid ? 'text-[#8BC49E]' : 'text-[#D6786E]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {report.isValid ? 'VERIFIED' : 'INVALID'}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 pt-2 border-t border-[#25292E] text-xs">
                <div>
                  <dt className="text-[#8E8C86]">Walkable Reach</dt>
                  <dd className="font-mono text-[#DEDAD2] tabular-nums mt-0.5">
                    {report.reachableWalkable} / {report.totalWalkable} cells
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8E8C86]">Isolated Cells</dt>
                  <dd className="font-mono text-[#DEDAD2] tabular-nums mt-0.5">
                    {report.isolatedCells}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8E8C86]">Exits Reachable</dt>
                  <dd className="font-mono text-[#DEDAD2] tabular-nums mt-0.5">
                    {report.reachableExits} / {report.totalExits}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8E8C86]">Hiding Alcoves (In &amp; Out)</dt>
                  <dd className="font-mono text-[#DEDAD2] tabular-nums mt-0.5">
                    {report.reachableHidingSpots} / {report.totalHidingSpots}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
