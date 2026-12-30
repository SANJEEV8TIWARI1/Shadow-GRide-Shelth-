import React, { useMemo } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { runHeatmapTuningScenarios } from '../game/heatmapEvidence';
import { escapeCsvCell } from '../game/integrity';
import { manhattanDist } from '../game/pathfinding';
import { PlayTestRecord } from '../game/types';

interface PlayTestLogViewProps {
  records: PlayTestRecord[];
  tamperBlocked?: boolean;
}

export const PlayTestLogView: React.FC<PlayTestLogViewProps> = ({
  records,
  tamperBlocked = false,
}) => {
  const heatmapCases = useMemo(() => runHeatmapTuningScenarios(), []);

  const stats = useMemo(() => {
    const smart = records.filter((r) => r.mode === 'smart');
    const simple = records.filter((r) => r.mode === 'simple');

    const smartCaught = smart.filter((r) => r.result === 'CAUGHT');
    const simpleCaught = simple.filter((r) => r.result === 'CAUGHT');

    const avg = (arr: PlayTestRecord[]) =>
      arr.length === 0
        ? null
        : arr.reduce((acc, r) => acc + r.durationSec, 0) / arr.length;

    // Group by tester for 10-classmate × (5 Smart + 5 Simple) progress tracking
    const byTester = new Map<
      string,
      { smart: PlayTestRecord[]; simple: PlayTestRecord[] }
    >();
    for (const r of records) {
      const key = r.testerName.trim() || 'Player';
      const entry = byTester.get(key) ?? { smart: [], simple: [] };
      if (r.mode === 'smart') entry.smart.push(r);
      else entry.simple.push(r);
      byTester.set(key, entry);
    }

    const testerRows = Array.from(byTester.entries()).map(([name, group]) => {
      const smartCaughtCount = group.smart.filter((r) => r.result === 'CAUGHT').length;
      const simpleCaughtCount = group.simple.filter((r) => r.result === 'CAUGHT').length;
      return {
        name,
        smartCount: group.smart.length,
        simpleCount: group.simple.length,
        smartCaughtCount,
        simpleCaughtCount,
        avgCatchSmart: avg(group.smart.filter((r) => r.result === 'CAUGHT')),
        avgCatchSimple: avg(group.simple.filter((r) => r.result === 'CAUGHT')),
      };
    });

    return {
      smartTotal: smart.length,
      smartCaught: smartCaught.length,
      smartAvgTime: avg(smart),
      smartAvgCatchTime: avg(smartCaught),
      simpleTotal: simple.length,
      simpleCaught: simpleCaught.length,
      simpleAvgTime: avg(simple),
      simpleAvgCatchTime: avg(simpleCaught),
      testerRows,
    };
  }, [records]);

  const handleExportCsv = () => {
    if (records.length === 0) return;
    const headers = [
      'Date',
      'Tester',
      'Level',
      'Mode',
      'Result',
      'DurationSec',
      'SoundEvents',
      'RadioAlerts',
      'LastObservedCell',
      'HighestSuspicionCell',
      'ActualEndCell',
    ];

    const rows = records.map((r) => [
      r.date,
      r.testerName,
      r.levelName,
      r.mode,
      r.result,
      r.durationSec.toFixed(1),
      String(r.soundEventsCount),
      String(r.radioAlertsCount),
      r.lastObservedCell ? `(${r.lastObservedCell.x},${r.lastObservedCell.y})` : 'None',
      r.highestSuspicionCell
        ? `(${r.highestSuspicionCell.x},${r.highestSuspicionCell.y})`
        : 'None',
      `(${r.actualEndCell.x},${r.actualEndCell.y})`,
    ]);

    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `shadowgrid-playtests-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#2A2E33] pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#EAE6DF]">
            Play-Test Log & Heatmap Evidence
          </h1>
          <p className="text-sm text-[#9B9992]">
            Auto-recorded rounds · 10-classmate experiment tracker · Export CSV directly for Google Sheets
          </p>
          {tamperBlocked && (
            <p className="inline-flex items-center gap-1.5 text-xs text-[#D4B16A]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Tampered or corrupted local storage entries were detected and automatically rejected.
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={records.length === 0}
            className="inline-flex items-center gap-2 rounded bg-[#4A7C5E] px-4 py-2 text-sm font-semibold text-[#F4F2EE] hover:bg-[#578F6D] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export CSV (Google Sheets)
          </button>
        </div>
      </div>

      {/* Mode Comparison Summary */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#EAE6DF]">Smart Guards Mode</h2>
            <span className="font-mono text-xs text-[#9FC5D1]">Radio + BFS Heatmap</span>
          </div>
          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-[#25292E]">
            <div>
              <div className="text-xs text-[#8E8C86]">Rounds</div>
              <div className="font-mono text-lg font-semibold text-[#EAE6DF] tabular-nums">
                {stats.smartTotal}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8E8C86]">Caught Rate</div>
              <div className="font-mono text-lg font-semibold text-[#EAE6DF] tabular-nums">
                {stats.smartTotal > 0
                  ? `${Math.round((stats.smartCaught / stats.smartTotal) * 100)}%`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8E8C86]">Avg Catch Time</div>
              <div className="font-mono text-lg font-semibold text-[#EAE6DF] tabular-nums">
                {stats.smartAvgCatchTime !== null ? `${stats.smartAvgCatchTime.toFixed(1)}s` : '—'}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#EAE6DF]">Simple Guards Mode</h2>
            <span className="font-mono text-xs text-[#DEC087]">Local Sight / Hearing Only</span>
          </div>
          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-[#25292E]">
            <div>
              <div className="text-xs text-[#8E8C86]">Rounds</div>
              <div className="font-mono text-lg font-semibold text-[#EAE6DF] tabular-nums">
                {stats.simpleTotal}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8E8C86]">Caught Rate</div>
              <div className="font-mono text-lg font-semibold text-[#EAE6DF] tabular-nums">
                {stats.simpleTotal > 0
                  ? `${Math.round((stats.simpleCaught / stats.simpleTotal) * 100)}%`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8E8C86]">Avg Catch Time</div>
              <div className="font-mono text-lg font-semibold text-[#EAE6DF] tabular-nums">
                {stats.simpleAvgCatchTime !== null ? `${stats.simpleAvgCatchTime.toFixed(1)}s` : '—'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Heatmap Tuning Evidence (3 Accurate + 1 Misdirected) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
              Heatmap Tuning Analysis (3 Accurate · 1 Misdirected)
            </h2>
            <p className="text-xs text-[#9B9992] mt-0.5">
              Deterministic live engine runs against the real BeliefHeatmap module (separate from classmate play-test logs)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {heatmapCases.map((hc) => (
            <div
              key={hc.id}
              className="rounded border border-[#2A2E33] bg-[#191C1F] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[11px] text-[#8E8C86]">
                    {hc.id} · {hc.levelName}
                  </div>
                  <h3 className="text-sm font-semibold text-[#EAE6DF] mt-0.5">{hc.title}</h3>
                </div>
                <span
                  className={`font-mono text-xs font-semibold shrink-0 ${
                    hc.verdict === 'Accurate' ? 'text-[#8BC49E]' : 'text-[#D4A16A]'
                  }`}
                >
                  {hc.verdict}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded border border-[#25292E] bg-[#141618] px-3 py-2 text-[11px] font-mono tabular-nums">
                <div>
                  <div className="text-[#8E8C86]">Peak Cell</div>
                  <div className="text-[#D4B16A]">
                    {hc.peakCell ? `(${hc.peakCell.x},${hc.peakCell.y})` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[#8E8C86]">Actual Hide</div>
                  <div className="text-[#EAE6DF]">
                    ({hc.actualHideCell.x},{hc.actualHideCell.y})
                  </div>
                </div>
                <div>
                  <div className="text-[#8E8C86]">Distance Err</div>
                  <div
                    className={
                      hc.manhattanError <= 3 ? 'text-[#8BC49E]' : 'text-[#D4A16A]'
                    }
                  >
                    {hc.manhattanError} cells
                  </div>
                </div>
              </div>

              <p className="text-xs text-[#9B9992] leading-relaxed">
                <strong className="text-[#C8C4BC] font-medium">{hc.cluesSummary}.</strong>{' '}
                {hc.whyExplanation}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 10-Classmate Experiment Progress Tracker */}
      {stats.testerRows.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
              Classmate Study Progress (Target: 10 Testers × 5 Smart / 5 Simple)
            </h2>
            <span className="font-mono text-xs text-[#9B9992] tabular-nums">
              {stats.testerRows.length} / 10 testers logged
            </span>
          </div>
          <div className="overflow-x-auto rounded border border-[#2A2E33] bg-[#191C1F]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#2A2E33] text-xs font-medium text-[#8E8C86]">
                  <th className="py-2.5 px-4">Tester ID</th>
                  <th className="py-2.5 px-4">Smart Rounds</th>
                  <th className="py-2.5 px-4">Smart Caught</th>
                  <th className="py-2.5 px-4">Simple Rounds</th>
                  <th className="py-2.5 px-4">Simple Caught</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#25292E] text-xs font-mono tabular-nums">
                {stats.testerRows.map((row) => (
                  <tr key={row.name} className="hover:bg-[#202428] transition-colors">
                    <td className="py-2.5 px-4 font-sans font-medium text-[#EAE6DF]">
                      {row.name}
                    </td>
                    <td
                      className={`py-2.5 px-4 ${
                        row.smartCount >= 5 ? 'text-[#8BC49E]' : 'text-[#C8C4BC]'
                      }`}
                    >
                      {row.smartCount} / 5
                    </td>
                    <td className="py-2.5 px-4 text-[#C8C4BC]">
                      {row.smartCaughtCount}
                      {row.avgCatchSmart !== null ? ` (${row.avgCatchSmart.toFixed(1)}s)` : ''}
                    </td>
                    <td
                      className={`py-2.5 px-4 ${
                        row.simpleCount >= 5 ? 'text-[#8BC49E]' : 'text-[#C8C4BC]'
                      }`}
                    >
                      {row.simpleCount} / 5
                    </td>
                    <td className="py-2.5 px-4 text-[#C8C4BC]">
                      {row.simpleCaughtCount}
                      {row.avgCatchSimple !== null ? ` (${row.avgCatchSimple.toFixed(1)}s)` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recorded Sessions Table */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
          Recorded Gameplay Rounds ({records.length})
        </h2>
        {records.length === 0 ? (
          <div className="rounded border border-[#2A2E33] bg-[#191C1F] p-10 text-center space-y-2">
            <p className="text-base font-medium text-[#EAE6DF]">No play-test rounds logged yet</p>
            <p className="text-sm text-[#9B9992]">
              Set a Tester ID (like P1–P10) on the mode screen before playing. Completed rounds are auto-saved here with signed integrity for Smart vs Simple comparison.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded border border-[#2A2E33] bg-[#191C1F]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#2A2E33] text-xs font-medium text-[#8E8C86]">
                  <th className="py-3 px-4">Tester</th>
                  <th className="py-3 px-4">Level</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Result</th>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Last Observed</th>
                  <th className="py-3 px-4">Peak Heatmap</th>
                  <th className="py-3 px-4">Actual Cell</th>
                  <th className="py-3 px-4">Prediction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#25292E]">
                {records.map((rec) => {
                  const dist = rec.highestSuspicionCell
                    ? manhattanDist(rec.highestSuspicionCell, rec.actualEndCell)
                    : null;
                  const predictionLabel =
                    dist === null ? 'No Clue' : dist <= 3 ? 'Accurate' : 'Misdirected';

                  return (
                    <tr key={rec.id} className="hover:bg-[#202428] transition-colors">
                      <td className="py-3 px-4 font-medium text-[#EAE6DF]">{rec.testerName}</td>
                      <td className="py-3 px-4 text-[#C8C4BC]">{rec.levelName}</td>
                      <td className="py-3 px-4 font-mono text-xs uppercase text-[#C8C4BC]">
                        {rec.mode}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-xs font-semibold ${
                          rec.result === 'ESCAPED' ? 'text-[#8BC49E]' : 'text-[#D6786E]'
                        }`}
                      >
                        {rec.result}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#DEDAD2] tabular-nums">
                        {rec.durationSec.toFixed(1)}s
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#8E8C86] tabular-nums">
                        {rec.lastObservedCell
                          ? `(${rec.lastObservedCell.x},${rec.lastObservedCell.y})`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#D4B16A] tabular-nums">
                        {rec.highestSuspicionCell
                          ? `(${rec.highestSuspicionCell.x},${rec.highestSuspicionCell.y})`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#DEDAD2] tabular-nums">
                        ({rec.actualEndCell.x},{rec.actualEndCell.y})
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-xs ${
                          predictionLabel === 'Accurate'
                            ? 'text-[#8BC49E]'
                            : predictionLabel === 'Misdirected'
                            ? 'text-[#D4A16A]'
                            : 'text-[#8E8C86]'
                        }`}
                      >
                        {predictionLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
