'use client';

import React from 'react';
import type { LeagueStageStandingRow } from '../../business/importerPhases';

interface ProjectedKnockoutBracketProps {
  standings: LeagueStageStandingRow[];
  competitionCode: string;
  upToRound: number;
  hasLive: boolean;
}

interface R16SlotSpec {
  id: string;
  koUnseeded: [number, number];
  koSeeded: [number, number];
  lsSeeded: [number, number];
}

interface QfSpec {
  label: string;
  top: R16SlotSpec;
  bottom: R16SlotSpec;
}

const TOP_HALF_QFS: [QfSpec, QfSpec] = [
  {
    label: 'Cuartos de Final 1',
    top: {
      id: 'R16-1',
      koUnseeded: [17, 18],
      koSeeded: [15, 16],
      lsSeeded: [1, 2],
    },
    bottom: {
      id: 'R16-2',
      koUnseeded: [23, 24],
      koSeeded: [9, 10],
      lsSeeded: [8, 7],
    },
  },
  {
    label: 'Cuartos de Final 2',
    top: {
      id: 'R16-3',
      koUnseeded: [21, 22],
      koSeeded: [11, 12],
      lsSeeded: [5, 6],
    },
    bottom: {
      id: 'R16-4',
      koUnseeded: [19, 20],
      koSeeded: [13, 14],
      lsSeeded: [4, 3],
    },
  },
];

const BOTTOM_HALF_QFS: [QfSpec, QfSpec] = [
  {
    label: 'Cuartos de Final 3',
    top: {
      id: 'R16-5',
      koUnseeded: [20, 19],
      koSeeded: [14, 13],
      lsSeeded: [3, 4],
    },
    bottom: {
      id: 'R16-6',
      koUnseeded: [22, 21],
      koSeeded: [12, 11],
      lsSeeded: [6, 5],
    },
  },
  {
    label: 'Cuartos de Final 4',
    top: {
      id: 'R16-7',
      koUnseeded: [24, 23],
      koSeeded: [10, 9],
      lsSeeded: [7, 8],
    },
    bottom: {
      id: 'R16-8',
      koUnseeded: [18, 17],
      koSeeded: [16, 15],
      lsSeeded: [2, 1],
    },
  },
];

export default function ProjectedKnockoutBracket({
  standings,
  competitionCode,
  upToRound,
  hasLive,
}: ProjectedKnockoutBracketProps) {
  if (standings.length < 24) return null;

  const compPrefix = (competitionCode || 'UEFA').toUpperCase().trim();
  const byPos = (pos: number) => standings[pos - 1]?.teamName || `#${pos}`;

  const renderR16Card = (slot: R16SlotSpec) => {
    const [u1, u2] = slot.koUnseeded;
    const [s1, s2] = slot.koSeeded;
    const [l1, l2] = slot.lsSeeded;

    return (
      <div className="rounded-lg border border-slate-700/80 bg-slate-900/90 overflow-hidden shadow-md w-[275px] shrink-0">
        {/* KO Playoff line */}
        <div className="px-2.5 py-1.5 border-b border-slate-800 bg-amber-950/20">
          <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-amber-300/90 font-bold">
            <span>
              {compPrefix}-KO ({u1}/{u2} vs {s1}/{s2})
            </span>
            <span className="text-[9px] uppercase text-amber-400/70">Playoff</span>
          </div>
          <div className="text-[11px] text-slate-200 leading-snug mt-0.5 truncate" title={`${byPos(u1)} / ${byPos(u2)} vs ${byPos(s1)} / ${byPos(s2)}`}>
            <span className="text-slate-300">{byPos(u1)}</span>
            <span className="text-slate-500"> / </span>
            <span className="text-slate-300">{byPos(u2)}</span>
          </div>
          <div className="text-[11px] text-amber-200/90 leading-snug truncate" title={`${byPos(s1)} / ${byPos(s2)}`}>
            <span className="text-slate-500 text-[10px] mr-1">vs</span>
            <span>{byPos(s1)}</span>
            <span className="text-slate-500"> / </span>
            <span>{byPos(s2)}</span>
          </div>
        </div>

        {/* LS Direct Seeded line */}
        <div className="px-2.5 py-1.5 bg-cyan-950/20">
          <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-cyan-300 font-bold">
            <span>
              {compPrefix}-LS ({l1}/{l2})
            </span>
            <span className="text-[9px] uppercase text-cyan-400/70">Octavos</span>
          </div>
          <div className="text-[11px] font-semibold text-white leading-snug mt-0.5 truncate" title={`${byPos(l1)} / ${byPos(l2)}`}>
            <span>{byPos(l1)}</span>
            <span className="text-slate-500 font-normal"> / </span>
            <span>{byPos(l2)}</span>
          </div>
        </div>
      </div>
    );
  };

  const renderQfBranch = (qf: QfSpec) => (
    <div key={qf.label} className="flex items-center">
      {/* Two R16 cards stacked */}
      <div className="flex flex-col gap-3">
        {renderR16Card(qf.top)}
        {renderR16Card(qf.bottom)}
      </div>

      {/* Connector bracket from 2 R16s -> QF */}
      <div className="w-6 self-stretch flex flex-col justify-center relative shrink-0">
        <div className="h-[54%] border-y-2 border-r-2 border-slate-700 rounded-r-md" />
      </div>
      <div className="w-4 h-0.5 bg-slate-700 shrink-0" />

      {/* QF Node */}
      <div className="w-36 shrink-0 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-3 text-center shadow">
        <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
          {compPrefix}
        </div>
        <div className="text-xs font-bold text-slate-100 mt-0.5">{qf.label}</div>
      </div>
    </div>
  );

  const renderHalfBranch = (qfs: [QfSpec, QfSpec], semiLabel: string) => (
    <div className="flex items-center">
      <div className="flex flex-col gap-6">
        {renderQfBranch(qfs[0])}
        {renderQfBranch(qfs[1])}
      </div>

      {/* Connector bracket from 2 QFs -> SF */}
      <div className="w-6 self-stretch flex flex-col justify-center relative shrink-0">
        <div className="h-[54%] border-y-2 border-r-2 border-slate-700 rounded-r-md" />
      </div>
      <div className="w-4 h-0.5 bg-slate-700 shrink-0" />

      {/* SF Node */}
      <div className="w-36 shrink-0 rounded-lg border border-indigo-700/60 bg-indigo-950/30 px-3 py-3.5 text-center shadow">
        <div className="text-[10px] font-mono uppercase tracking-wider text-indigo-300/80">
          {compPrefix}
        </div>
        <div className="text-xs font-bold text-indigo-100 mt-0.5">{semiLabel}</div>
      </div>
    </div>
  );

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden mt-6">
      <div className="px-4 py-3 bg-slate-900/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <span>🏆 Cuadro Proyectado de Eliminatorias</span>
            {hasLive && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-950/70 border border-rose-500/40 text-rose-300">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                En vivo
              </span>
            )}
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Posibles cruces de Playoffs y Octavos según la tabla actual (hasta Jornada {upToRound}). Cada pareja de seeds se sortea en los lados opuestos del cuadro.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-mono">
          <span className="px-2 py-0.5 rounded bg-amber-950/50 border border-amber-700/50 text-amber-300">
            KO: 9°–24°
          </span>
          <span className="px-2 py-0.5 rounded bg-cyan-950/50 border border-cyan-700/50 text-cyan-300">
            LS: 1°–8°
          </span>
        </div>
      </div>

      <div className="p-5 overflow-x-auto">
        <div className="inline-flex items-center min-w-max">
          {/* Two Halves stacked */}
          <div className="flex flex-col gap-10">
            {renderHalfBranch(TOP_HALF_QFS, 'Semifinal 1')}
            {renderHalfBranch(BOTTOM_HALF_QFS, 'Semifinal 2')}
          </div>

          {/* Connector bracket from 2 SFs -> Final */}
          <div className="w-7 self-stretch flex flex-col justify-center relative shrink-0">
            <div className="h-[54%] border-y-2 border-r-2 border-slate-700 rounded-r-md" />
          </div>
          <div className="w-5 h-0.5 bg-slate-700 shrink-0" />

          {/* Final Node */}
          <div className="w-36 shrink-0 rounded-xl border border-amber-500/50 bg-linear-to-b from-amber-950/40 to-slate-900 px-4 py-4 text-center shadow-lg">
            <div className="text-lg mb-0.5">🏆</div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
              {compPrefix}
            </div>
            <div className="text-sm font-extrabold text-white mt-0.5">Final</div>
          </div>
        </div>
      </div>
    </div>
  );
}
