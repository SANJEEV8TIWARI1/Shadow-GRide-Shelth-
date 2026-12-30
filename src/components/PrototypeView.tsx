import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  MousePointerClick,
  RotateCcw,
} from 'lucide-react';
import screenGameplay from '../assets/images/screen_gameplay_1798609292353.jpg';
import screenHeatmap from '../assets/images/screen_heatmap_alert_v2_1798609315500.jpg';
import screenLogs from '../assets/images/screen_logs_proof_v2_1798609315575.jpg';
import screenMobile from '../assets/images/screen_mobile_landscape_1798609293804.jpg';
import screenModeSelect from '../assets/images/screen_mode_select_1798609292784.jpg';
import screenSummary from '../assets/images/screen_round_summary_1798609295649.jpg';

type ScreenId = 'mode_select' | 'gameplay' | 'heatmap' | 'mobile' | 'summary' | 'logs';

interface Hotspot {
  label: string;
  target: ScreenId;
  left: string;
  top: string;
  width: string;
  height: string;
}

interface PrototypeScreen {
  id: ScreenId;
  step: string;
  title: string;
  caption: string;
  image: string;
  hotspots: Hotspot[];
}

const SCREENS: PrototypeScreen[] = [
  {
    id: 'mode_select',
    step: '01',
    title: 'Mode Select & Setup',
    caption:
      'Choose a sector (01–03), compare Smart vs Simple guards, set Difficulty, toggle touch controls, and enter an optional Tester ID (P1–P10).',
    image: screenModeSelect,
    hotspots: [
      {
        label: 'On-Screen Touch & Buttons → Mobile View',
        target: 'mobile',
        left: '31%',
        top: '61%',
        width: '38%',
        height: '7%',
      },
      {
        label: 'Enter Sector → Active Gameplay',
        target: 'gameplay',
        left: '31%',
        top: '75%',
        width: '38%',
        height: '8%',
      },
      {
        label: 'Play-Test Log → Evidence Dashboard',
        target: 'logs',
        left: '46.5%',
        top: '83%',
        width: '9%',
        height: '5%',
      },
    ],
  },
  {
    id: 'gameplay',
    step: '02',
    title: 'Active 2D Stealth Gameplay',
    caption:
      'Top-down concrete facility with 4 guards casting wall-blocked flashlight cones, live state tags, intel cases, cover bays, and extraction airlock.',
    image: screenGameplay,
    hotspots: [
      {
        label: 'EXIT Airlock → Round Summary',
        target: 'summary',
        left: '30%',
        top: '18%',
        width: '12%',
        height: '22%',
      },
      {
        label: 'Heat (Key H) → Suspicion Heatmap',
        target: 'heatmap',
        left: '58.5%',
        top: '1.5%',
        width: '7%',
        height: '7.5%',
      },
      {
        label: 'Pad → Mobile Landscape View',
        target: 'mobile',
        left: '65.5%',
        top: '1.5%',
        width: '6%',
        height: '7.5%',
      },
      {
        label: 'Modes → Mode Select',
        target: 'mode_select',
        left: '92%',
        top: '1.5%',
        width: '7%',
        height: '7.5%',
      },
    ],
  },
  {
    id: 'heatmap',
    step: '03',
    title: 'Suspicion Heatmap & Radio Alert',
    caption:
      'After breaking line of sight, BFS spreads probability from the last seen cell across reachable hallway tiles. Guards divide wings without cheating.',
    image: screenHeatmap,
    hotspots: [
      {
        label: 'Heat → Return to Gameplay',
        target: 'gameplay',
        left: '44%',
        top: '1%',
        width: '12%',
        height: '9%',
      },
      {
        label: 'Last Seen Marker → Heatmap Evidence',
        target: 'logs',
        left: '46%',
        top: '46%',
        width: '19%',
        height: '8%',
      },
      {
        label: 'ShadowGrid → Mode Select',
        target: 'mode_select',
        left: '1%',
        top: '1%',
        width: '18%',
        height: '9%',
      },
    ],
  },
  {
    id: 'mobile',
    step: '04',
    title: 'Mobile Landscape Controls',
    caption:
      'Thumb-friendly landscape layout: analog joystick on the left rail (with D-Pad switch) and 2×3 action buttons on the right rail to maximize map space.',
    image: screenMobile,
    hotspots: [
      {
        label: 'Heat Icon → Suspicion Heatmap',
        target: 'heatmap',
        left: '66%',
        top: '1%',
        width: '5.5%',
        height: '9%',
      },
      {
        label: 'Modes Icon → Mode Select',
        target: 'mode_select',
        left: '94%',
        top: '1%',
        width: '5.5%',
        height: '9%',
      },
      {
        label: 'Heat Button → Suspicion Heatmap',
        target: 'heatmap',
        left: '78.5%',
        top: '79%',
        width: '9.5%',
        height: '15%',
      },
      {
        label: 'Hide Button → Round Summary',
        target: 'summary',
        left: '88.5%',
        top: '40%',
        width: '9.5%',
        height: '16%',
      },
    ],
  },
  {
    id: 'summary',
    step: '05',
    title: 'End-of-Round Summary',
    caption:
      'Displays extraction outcome, rank (S–C), score, intel collected, last observed cell vs peak heatmap cell, and auto-recorded log confirmation.',
    image: screenSummary,
    hotspots: [
      {
        label: 'Play-Test Log Strip → Evidence Dashboard',
        target: 'logs',
        left: '29%',
        top: '70%',
        width: '42%',
        height: '6%',
      },
      {
        label: 'Play Again → Active Gameplay',
        target: 'gameplay',
        left: '29.5%',
        top: '77.5%',
        width: '13.5%',
        height: '7.5%',
      },
      {
        label: 'Next Sector → Active Gameplay',
        target: 'gameplay',
        left: '43.5%',
        top: '77.5%',
        width: '13.5%',
        height: '7.5%',
      },
      {
        label: 'Change Mode → Mode Select',
        target: 'mode_select',
        left: '57.5%',
        top: '77.5%',
        width: '13.5%',
        height: '7.5%',
      },
    ],
  },
  {
    id: 'logs',
    step: '06',
    title: 'Play-Test Log & Heatmap Evidence',
    caption:
      'Layout preview comparing Smart vs Simple stats, 3 Accurate + 1 Misdirected heatmap cases, and 10-classmate progress (sample numbers shown in mockup).',
    image: screenLogs,
    hotspots: [
      {
        label: 'Header → Back to Mode Select',
        target: 'mode_select',
        left: '4%',
        top: '6%',
        width: '26%',
        height: '10%',
      },
      {
        label: 'Heatmap Tuning Cases → Live Heatmap View',
        target: 'heatmap',
        left: '4%',
        top: '38%',
        width: '92%',
        height: '28%',
      },
    ],
  },
];

const PALETTE_TOKENS = [
  { name: 'Base Surface', hex: '#131517', note: 'Facility background' },
  { name: 'Panel / Card', hex: '#191C1F', note: 'Modals & evidence cards' },
  { name: 'Hairline Border', hex: '#2A2E33', note: '1px structural dividers' },
  { name: 'Primary Text', hex: '#EAE6DF', note: 'Off-white headings & data' },
  { name: 'Action Sage', hex: '#4A7C5E', note: 'Primary CTAs & pass states' },
  { name: 'Smart Slate', hex: '#6D9AA8', note: 'Radio alerts & sweeps' },
  { name: 'Intel Brass', hex: '#C9A45A', note: 'Intel cases & heatmap peak' },
  { name: 'Alert Terracotta', hex: '#B85A52', note: 'Chase & compromised states' },
];

export const PrototypeView: React.FC = () => {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [showHotspots, setShowHotspots] = useState<boolean>(true);
  const [lastNavLabel, setLastNavLabel] = useState<string | null>(null);

  const current = SCREENS[activeIndex];

  const jumpTo = (target: ScreenId, label?: string) => {
    const idx = SCREENS.findIndex((s) => s.id === target);
    if (idx >= 0) {
      setActiveIndex(idx);
      setLastNavLabel(label ?? null);
    }
  };

  const handlePrev = () => {
    setActiveIndex((i) => (i - 1 + SCREENS.length) % SCREENS.length);
    setLastNavLabel(null);
  };

  const handleNext = () => {
    setActiveIndex((i) => (i + 1) % SCREENS.length);
    setLastNavLabel(null);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + SCREENS.length) % SCREENS.length);
        setLastNavLabel(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % SCREENS.length);
        setLastNavLabel(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#2A2E33] pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#EAE6DF]">
            Interactive Design Prototype
          </h1>
          <p className="text-sm text-[#9B9992]">
            Clickable 6-screen flow showing every main step a user takes · Click highlighted areas or use ← / → keys
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/ShadowGrid_Prototype_Deck.pdf"
            download="ShadowGrid_Prototype_Deck.pdf"
            className="inline-flex items-center gap-1.5 rounded border border-[#6A9E7E] bg-[#4A7C5E] px-3 py-2 text-xs font-medium text-[#F4F2EE] hover:bg-[#568D6C] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </a>
          <button
            type="button"
            onClick={() => setShowHotspots((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
              showHotspots
                ? 'border-[#6A9E7E] bg-[#1E2A22] text-[#CDE0D3]'
                : 'border-[#32363C] bg-[#191C1F] text-[#C8C4BC] hover:bg-[#23272C]'
            }`}
          >
            {showHotspots ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {showHotspots ? 'Hotspots On' : 'Hotspots Off'}
          </button>
          <button
            type="button"
            onClick={() => jumpTo('mode_select', 'Restarted flow')}
            className="inline-flex items-center gap-1.5 rounded border border-[#32363C] bg-[#191C1F] px-3 py-2 text-xs font-medium text-[#C8C4BC] hover:bg-[#23272C] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restart
          </button>
        </div>
      </div>

      {/* Main Clickable Stage */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="font-mono font-semibold text-[#D4B16A]">
              Screen {current.step} / 0{SCREENS.length}
            </span>
            <span className="font-display text-sm sm:text-base font-bold text-[#EAE6DF]">
              {current.title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {lastNavLabel && (
              <span className="hidden md:inline font-mono text-[11px] text-[#8BC49E]">
                {lastNavLabel}
              </span>
            )}
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous screen"
              className="inline-flex items-center justify-center h-9 w-9 rounded border border-[#32363C] bg-[#191C1F] text-[#EAE6DF] hover:bg-[#23272C] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next screen"
              className="inline-flex items-center justify-center h-9 w-9 rounded border border-[#32363C] bg-[#191C1F] text-[#EAE6DF] hover:bg-[#23272C] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clickable 16:9 Screen Frame */}
        <div className="relative aspect-video w-full overflow-hidden rounded border border-[#2A2E33] bg-[#0B0C0E] shadow-2xl">
          <img
            src={current.image}
            alt={`${current.step} ${current.title}`}
            className="h-full w-full object-cover select-none"
            draggable={false}
          />
          {current.hotspots.map((hs) => (
            <button
              key={`${current.id}-${hs.label}`}
              type="button"
              onClick={() => jumpTo(hs.target, hs.label)}
              title={hs.label}
              aria-label={hs.label}
              style={{
                left: hs.left,
                top: hs.top,
                width: hs.width,
                height: hs.height,
              }}
              className={`absolute rounded cursor-pointer transition-all group ${
                showHotspots
                  ? 'border-2 border-[#8BC49E]/85 bg-[#4A7C5E]/15 hover:bg-[#4A7C5E]/30 hover:border-[#CDE0D3]'
                  : 'border border-transparent hover:border-[#8BC49E]/60 hover:bg-[#4A7C5E]/15'
              }`}
            >
              <span className="sr-only">{hs.label}</span>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[#131517]/95 border border-[#32363C] px-2 py-0.5 text-[10px] font-mono text-[#EAE6DF] shadow-lg z-10">
                {hs.label}
              </span>
            </button>
          ))}
        </div>

        {/* Caption & Quick Hotspot Buttons */}
        <div className="rounded border border-[#2A2E33] bg-[#191C1F] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[#C8C4BC] leading-relaxed max-w-2xl">
            {current.caption}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <MousePointerClick className="w-3.5 h-3.5 text-[#8BC49E] mr-0.5 hidden sm:block" />
            {current.hotspots.map((hs) => (
              <button
                key={`btn-${hs.label}`}
                type="button"
                onClick={() => jumpTo(hs.target, hs.label)}
                className="rounded border border-[#32363C] bg-[#141618] px-2.5 py-1 text-[11px] font-mono text-[#C8C4BC] hover:border-[#6A9E7E] hover:text-[#EAE6DF] transition-colors cursor-pointer"
              >
                {hs.label.split('→')[0].trim()}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Screen Strip Thumbnails */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#9B9992]">
          All Screens (Click to Jump)
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {SCREENS.map((scr, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={scr.id}
                type="button"
                onClick={() => {
                  setActiveIndex(idx);
                  setLastNavLabel(null);
                }}
                className={`text-left rounded border overflow-hidden transition-colors cursor-pointer ${
                  active
                    ? 'border-[#6A9E7E] bg-[#1D2721]'
                    : 'border-[#2A2E33] bg-[#191C1F] hover:border-[#3A4047]'
                }`}
              >
                <div className="aspect-video w-full bg-[#0B0C0E] overflow-hidden">
                  <img
                    src={scr.image}
                    alt={scr.title}
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                </div>
                <div className="px-2 py-1.5">
                  <div className="font-mono text-[10px] text-[#8E8C86]">{scr.step}</div>
                  <div className="text-[11px] font-medium text-[#EAE6DF] truncate">
                    {scr.title}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Design System Tokens */}
      <section className="space-y-4 border-t border-[#2A2E33] pt-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-[#EAE6DF]">
              Visual Design System
            </h2>
            <p className="text-xs text-[#9B9992] mt-0.5">
              Fonts: <span className="text-[#EAE6DF]">Chakra Petch</span> (display) ·{' '}
              <span className="text-[#EAE6DF]">Barlow</span> (UI body) ·{' '}
              <span className="text-[#EAE6DF]">IBM Plex Mono</span> (metrics & coordinates)
            </p>
          </div>
          <span className="text-[11px] text-[#8E8C86]">
            Screen 06 mockup shows sample layout numbers; live Play-Test Log records real rounds
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {PALETTE_TOKENS.map((tk) => (
            <div
              key={tk.hex}
              className="flex items-center gap-2.5 rounded border border-[#2A2E33] bg-[#191C1F] p-2.5"
            >
              <span
                className="h-7 w-7 rounded-sm border border-white/10 shrink-0"
                style={{ backgroundColor: tk.hex }}
              />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#EAE6DF] truncate">{tk.name}</div>
                <div className="font-mono text-[10px] text-[#8E8C86]">{tk.hex}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
