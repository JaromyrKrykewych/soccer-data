'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  LiveScoreOverride,
  computeLeagueStageStandingsAtRound,
  getDefaultLeagueStageRound,
  parseScorePair,
  splitLeagueStageIntoRounds,
} from '../../business/importerPhases';
import type { EnrichedSheetRow } from './ImporterDashboard';
import ProjectedKnockoutBracket from './ProjectedKnockoutBracket';

interface LeagueStageViewProps {
  rows: EnrichedSheetRow[];
  yearStart: number;
  matchesTableExists: boolean;
  onOpenLinkTeam: (alias: string, countryIso: string) => void;
  onOpenRegisterTeam: (name: string, countryIso: string) => void;
  onMatchSaved: () => void;
}

function getRowKey(row: EnrichedSheetRow): string {
  return `${row.year}|${row.competition}|${row.instance}|${row.teamA}|${row.teamB}`;
}

export default function LeagueStageView({
  rows,
  yearStart,
  matchesTableExists,
  onOpenLinkTeam,
  onOpenRegisterTeam,
  onMatchSaved,
}: LeagueStageViewProps) {
  const rounds = useMemo(() => splitLeagueStageIntoRounds(rows), [rows]);

  // Local map of scores saved to Supabase during this session (instant UI update before/during router.refresh)
  const [savedOverrides, setSavedOverrides] = useState<Record<string, string>>({});
  const [savedFlagMap, setSavedFlagMap] = useState<Record<string, boolean>>({});

  // Local map of live/draft scores (key -> { score: "2-1", isLive: true })
  const [liveOverrides, setLiveOverrides] = useState<Record<string, LiveScoreOverride>>({});

  // Draft input values while user is typing (key -> { home: string, away: string })
  const [draftInputs, setDraftInputs] = useState<Record<string, { home: string; away: string }>>({});

  // Per-row saving spinner
  const [savingMap, setSavingMap] = useState<Record<string, boolean>>({});
  const [bulkSaving, setBulkSaving] = useState(false);

  const defaultRound = useMemo(
    () => getDefaultLeagueStageRound(rounds, savedOverrides, getRowKey),
    [rounds, savedOverrides]
  );

  const [selectedRound, setSelectedRound] = useState<number>(defaultRound);

  // Reset selected round when competition/season changes
  const phaseSignature = rows.length > 0 ? `${rows[0].year}-${rows[0].competition}-${rows.length}` : 'empty';
  useEffect(() => {
    setSelectedRound(getDefaultLeagueStageRound(rounds, {}, getRowKey));
    setLiveOverrides({});
    setDraftInputs({});
    setSavedOverrides({});
    setSavedFlagMap({});
  }, [phaseSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const clampedRound = Math.min(Math.max(1, selectedRound), Math.max(1, rounds.length));
  const activeRoundObj = rounds[clampedRound - 1];

  const competitionCode = rows[0]?.competition || '';

  const standings = useMemo(
    () =>
      computeLeagueStageStandingsAtRound(
        rounds,
        clampedRound,
        yearStart,
        getRowKey,
        liveOverrides,
        savedOverrides,
        competitionCode
      ),
    [rounds, clampedRound, yearStart, liveOverrides, savedOverrides, competitionCode]
  );

  const activeLiveCount = useMemo(
    () => Object.values(liveOverrides).filter((v) => v.isLive).length,
    [liveOverrides]
  );

  const getPersistedScore = (row: EnrichedSheetRow): string => {
    const key = getRowKey(row);
    return savedOverrides[key] !== undefined ? savedOverrides[key] : row.firstLeg;
  };

  const getInputGoals = (row: EnrichedSheetRow): { home: string; away: string } => {
    const key = getRowKey(row);
    if (draftInputs[key]) return draftInputs[key];
    if (liveOverrides[key]) {
      const parsed = parseScorePair(liveOverrides[key].score);
      if (parsed) return { home: String(parsed.a), away: String(parsed.b) };
    }
    const persisted = parseScorePair(getPersistedScore(row));
    if (persisted) return { home: String(persisted.a), away: String(persisted.b) };
    return { home: '', away: '' };
  };

  const handleGoalChange = (row: EnrichedSheetRow, side: 'home' | 'away', rawVal: string) => {
    const cleaned = rawVal.replace(/[^0-9]/g, '').slice(0, 2);
    const key = getRowKey(row);
    const current = getInputGoals(row);
    const next = { ...current, [side]: cleaned };
    setDraftInputs((prev) => ({ ...prev, [key]: next }));

    // If match is currently LIVE, update standings immediately on every keystroke
    if (liveOverrides[key]?.isLive) {
      const nextScore = next.home !== '' && next.away !== '' ? `${next.home}-${next.away}` : '';
      setLiveOverrides((prev) => ({
        ...prev,
        [key]: { score: nextScore, isLive: true },
      }));
    }
  };

  const handleToggleLive = (row: EnrichedSheetRow) => {
    const key = getRowKey(row);
    const existing = liveOverrides[key];
    if (existing?.isLive) {
      // Turn off live mode for this match (reverts table to persisted score)
      setLiveOverrides((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      return;
    }

    const current = getInputGoals(row);
    const home = current.home !== '' ? current.home : '0';
    const away = current.away !== '' ? current.away : '0';
    setDraftInputs((prev) => ({ ...prev, [key]: { home, away } }));
    setLiveOverrides((prev) => ({
      ...prev,
      [key]: { score: `${home}-${away}`, isLive: true },
    }));
  };

  const handleStartAllPendingLive = () => {
    if (!activeRoundObj) return;
    const nextDrafts = { ...draftInputs };
    const nextLive = { ...liveOverrides };
    for (const row of activeRoundObj.rows) {
      const key = getRowKey(row);
      const persisted = parseScorePair(getPersistedScore(row));
      if (!persisted && !nextLive[key]?.isLive) {
        const cur = getInputGoals(row);
        const home = cur.home !== '' ? cur.home : '0';
        const away = cur.away !== '' ? cur.away : '0';
        nextDrafts[key] = { home, away };
        nextLive[key] = { score: `${home}-${away}`, isLive: true };
      }
    }
    setDraftInputs(nextDrafts);
    setLiveOverrides(nextLive);
  };

  const handleClearAllLive = () => {
    setLiveOverrides({});
    setDraftInputs({});
  };

  const handleSaveRowToDb = async (row: EnrichedSheetRow) => {
    if (!row.teamA_db || !row.teamB_db) {
      alert('Ambos clubes deben estar vinculados o registrados en la base de datos antes de guardar.');
      return;
    }
    const key = getRowKey(row);
    const goals = getInputGoals(row);
    if (goals.home === '' || goals.away === '') {
      alert('Ingresá ambos marcadores antes de guardar.');
      return;
    }

    const scoreStr = `${goals.home}-${goals.away}`;
    setSavingMap((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await fetch('/api/importer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import-matches',
          year: row.year,
          competition: row.competition,
          instance: row.instance,
          teamA_id: row.teamA_db.id,
          teamB_id: row.teamB_db.id,
          firstLeg: scoreStr,
          secondLeg: '',
          agg: '',
          updateIfExists: true,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        alert('Error al guardar: ' + data.error);
        return;
      }

      setSavedOverrides((prev) => ({ ...prev, [key]: scoreStr }));
      setSavedFlagMap((prev) => ({ ...prev, [key]: true }));
      setLiveOverrides((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setDraftInputs((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      onMatchSaved();
    } catch {
      alert('Error de red al guardar el partido.');
    } finally {
      setSavingMap((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleConfirmAllLiveInRound = async () => {
    if (!activeRoundObj) return;
    const targets = activeRoundObj.rows.filter((row) => {
      const key = getRowKey(row);
      const goals = getInputGoals(row);
      return (
        liveOverrides[key]?.isLive &&
        row.teamA_db &&
        row.teamB_db &&
        goals.home !== '' &&
        goals.away !== ''
      );
    });
    if (targets.length === 0) return;
    setBulkSaving(true);
    try {
      for (const row of targets) {
        await handleSaveRowToDb(row);
      }
    } finally {
      setBulkSaving(false);
    }
  };

  const activeRoundPlayedCount = useMemo(() => {
    if (!activeRoundObj) return 0;
    return activeRoundObj.rows.filter((row) => {
      const key = getRowKey(row);
      const score = liveOverrides[key]?.score ?? getPersistedScore(row);
      return !!parseScorePair(score);
    }).length;
  }, [activeRoundObj, liveOverrides, savedOverrides]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeRoundPendingCount = (activeRoundObj?.rows.length || 0) - activeRoundPlayedCount;

  const activeRoundLiveReadyCount = useMemo(() => {
    if (!activeRoundObj) return 0;
    return activeRoundObj.rows.filter((row) => {
      const key = getRowKey(row);
      const goals = getInputGoals(row);
      return liveOverrides[key]?.isLive && row.teamA_db && row.teamB_db && goals.home !== '' && goals.away !== '';
    }).length;
  }, [activeRoundObj, liveOverrides, draftInputs]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      {/* Top Info & Live Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/50 border border-slate-800 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500/70 inline-block" />
            1°–8° Octavos Directo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/70 inline-block" />
            9°–24° Playoffs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500/70 inline-block" />
            25°–36° Eliminado
          </span>
          <span className="text-slate-700">|</span>
          <span className="inline-flex items-center gap-1">
            <span className="px-1 py-0 rounded text-[10px] font-mono font-bold bg-cyan-500/25 border border-cyan-400/50 text-cyan-200">
              Q
            </span>
            Clasificado
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="px-1 py-0 rounded text-[10px] font-mono font-bold bg-rose-500/25 border border-rose-400/50 text-rose-200">
              E
            </span>
            Eliminado
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeLiveCount > 0 && (
            <>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-rose-950/70 border border-rose-500/50 text-rose-300">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                {activeLiveCount} en vivo
              </span>
              {activeRoundLiveReadyCount > 0 && matchesTableExists && (
                <button
                  type="button"
                  disabled={bulkSaving}
                  onClick={handleConfirmAllLiveInRound}
                  className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer"
                >
                  {bulkSaving
                    ? 'Guardando...'
                    : `✓ Confirmar ${activeRoundLiveReadyCount} en vivo`}
                </button>
              )}
              <button
                type="button"
                onClick={handleClearAllLive}
                className="text-xs px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
              >
                Limpiar en vivo
              </button>
            </>
          )}
        </div>
      </div>

      {/* Two-column layout: Standings (left) + Matchday Fixture Slider (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Standings Table */}
        <div className="xl:col-span-7 xl:sticky xl:top-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Tabla de Posiciones — Hasta Jornada {clampedRound}
                {activeLiveCount > 0 && (
                  <span className="ml-2 text-rose-400 font-semibold normal-case">
                    (incluye en vivo)
                  </span>
                )}
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                {standings.length} clubes
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900/90 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <th className="p-2 text-center w-9">P°</th>
                    <th className="p-1.5 text-center w-9" title="Cambio respecto a la jornada anterior">
                      Δ
                    </th>
                    <th className="p-2">Club</th>
                    <th className="p-1.5 text-center w-8">PJ</th>
                    <th className="p-1.5 text-center w-8">G</th>
                    <th className="p-1.5 text-center w-8">E</th>
                    <th className="p-1.5 text-center w-8">P</th>
                    <th className="p-1.5 text-center w-8">GF</th>
                    <th className="p-1.5 text-center w-8">GC</th>
                    <th className="p-1.5 text-center w-10">Dif</th>
                    <th className="p-1.5 text-center w-10">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {standings.map((st) => {
                    let badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
                    let leftAccent = 'border-l-2 border-l-rose-500/60';
                    if (st.pos <= 8) {
                      badgeColor = 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
                      leftAccent = 'border-l-2 border-l-cyan-400';
                    } else if (st.pos <= 24) {
                      badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
                      leftAccent = 'border-l-2 border-l-amber-400';
                    }

                    const zoneDivider =
                      st.pos === 8 || st.pos === 24 ? 'border-b-2 border-b-slate-700' : '';

                    let rowBg = 'hover:bg-slate-900/40';
                    if (st.isLive) {
                      rowBg = 'bg-rose-950/30 hover:bg-rose-950/40';
                    } else if (st.qualStatus === 'Q8') {
                      rowBg = 'bg-cyan-950/35 hover:bg-cyan-950/50';
                    } else if (st.qualStatus === 'Q24') {
                      rowBg = 'bg-amber-950/25 hover:bg-amber-950/40';
                    } else if (st.qualStatus === 'E') {
                      rowBg = 'bg-rose-950/25 hover:bg-rose-950/40';
                    }

                    return (
                      <tr
                        key={st.teamName}
                        className={`${leftAccent} ${zoneDivider} ${rowBg} transition-colors`}
                      >
                        <td className="p-1.5 text-center">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-5 rounded border font-mono text-[11px] font-bold ${badgeColor}`}
                          >
                            {st.pos}
                          </span>
                        </td>
                        <td className="p-1 text-center font-mono text-[10px]">
                          {st.posDelta === null || st.posDelta === 0 ? (
                            <span className="text-slate-600">–</span>
                          ) : st.posDelta > 0 ? (
                            <span className="text-emerald-400 font-bold">▲{st.posDelta}</span>
                          ) : (
                            <span className="text-rose-400 font-bold">▼{Math.abs(st.posDelta)}</span>
                          )}
                        </td>
                        <td className="p-1.5 font-semibold text-slate-100 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            {st.isLive && (
                              <span
                                className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0"
                                title="Partido en vivo"
                              />
                            )}
                            <span>{st.teamName}</span>
                            {st.country && (
                              <span className="text-[10px] text-slate-500 font-normal">
                                ({st.country})
                              </span>
                            )}
                            {st.qualStatus === 'Q8' && (
                              <span
                                className="px-1.5 py-0 rounded text-[10px] font-mono font-extrabold bg-cyan-500/25 border border-cyan-400/60 text-cyan-200 leading-tight"
                                title="Clasificado matemáticamente a Octavos de Final (Top 8)"
                              >
                                Q
                              </span>
                            )}
                            {st.qualStatus === 'Q24' && (
                              <span
                                className="px-1.5 py-0 rounded text-[10px] font-mono font-extrabold bg-amber-500/25 border border-amber-400/60 text-amber-200 leading-tight"
                                title={
                                  st.canStillReachTop8
                                    ? 'Clasificado matemáticamente al menos a Playoffs (aún puede llegar a Top 8)'
                                    : 'Clasificado matemáticamente a Playoffs (9°–24°)'
                                }
                              >
                                Q
                              </span>
                            )}
                            {st.qualStatus === 'E' && (
                              <span
                                className="px-1.5 py-0 rounded text-[10px] font-mono font-extrabold bg-rose-500/25 border border-rose-400/60 text-rose-200 leading-tight"
                                title="Eliminado matemáticamente"
                              >
                                E
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="p-1.5 text-center font-mono text-slate-300">{st.g}</td>
                        <td className="p-1.5 text-center font-mono text-slate-300">{st.w}</td>
                        <td className="p-1.5 text-center font-mono text-slate-400">{st.d}</td>
                        <td className="p-1.5 text-center font-mono text-slate-400">{st.l}</td>
                        <td className="p-1.5 text-center font-mono text-slate-300">{st.gf}</td>
                        <td className="p-1.5 text-center font-mono text-slate-300">{st.ga}</td>
                        <td
                          className={`p-1.5 text-center font-mono font-semibold ${
                            st.dif > 0
                              ? 'text-emerald-400'
                              : st.dif < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {st.dif > 0 ? `+${st.dif}` : st.dif}
                        </td>
                        <td className="p-1.5 text-center font-mono font-extrabold text-white">
                          {st.pts}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Matchday Slider & Editable Fixture */}
        <div className="xl:col-span-5 space-y-3">
          {/* Matchday Slider Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={clampedRound <= 1}
                onClick={() => setSelectedRound((r) => Math.max(1, r - 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
              >
                ←
              </button>
              <div className="text-center">
                <div className="text-sm font-bold text-white">
                  Jornada {clampedRound}{' '}
                  <span className="text-slate-500 font-normal">de {rounds.length}</span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono">
                  {activeRoundPlayedCount}/{activeRoundObj?.rows.length || 0} con resultado
                </div>
              </div>
              <button
                type="button"
                disabled={clampedRound >= rounds.length}
                onClick={() => setSelectedRound((r) => Math.min(rounds.length, r + 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
              >
                →
              </button>
            </div>

            {rounds.length > 1 && (
              <input
                type="range"
                min={1}
                max={rounds.length}
                value={clampedRound}
                onChange={(e) => setSelectedRound(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
            )}

            <div className="flex flex-wrap gap-1.5">
              {rounds.map((r) => (
                <button
                  key={r.roundNumber}
                  type="button"
                  onClick={() => setSelectedRound(r.roundNumber)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                    r.roundNumber === clampedRound
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  J{r.roundNumber}
                </button>
              ))}
            </div>

            {activeRoundPendingCount > 0 && (
              <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {activeRoundPendingCount} partidos pendientes en J{clampedRound}
                </span>
                <button
                  type="button"
                  onClick={handleStartAllPendingLive}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200 cursor-pointer"
                >
                  🔴 Poner pendientes en vivo (0-0)
                </button>
              </div>
            )}
          </div>

          {/* Match List for Active Matchday */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 divide-y divide-slate-800/70 overflow-hidden">
            {(activeRoundObj?.rows || []).map((row) => {
              const key = getRowKey(row);
              const goals = getInputGoals(row);
              const isLive = !!liveOverrides[key]?.isLive;
              const persistedScore = getPersistedScore(row);
              const currentScoreStr =
                goals.home !== '' && goals.away !== '' ? `${goals.home}-${goals.away}` : '';
              const isImported = row.leg1_imported || !!savedFlagMap[key];
              const isDirty = currentScoreStr !== '' && currentScoreStr !== persistedScore;
              const isSaving = !!savingMap[key];
              const bothLinked = !!row.teamA_db && !!row.teamB_db;

              return (
                <div
                  key={key}
                  className={`px-3 py-2.5 transition-colors ${
                    isLive ? 'bg-rose-950/20' : 'hover:bg-slate-900/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    {/* Home team */}
                    <div className="flex-1 min-w-0 text-right">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {row.teamA}
                      </div>
                      <div className="flex items-center justify-end gap-1 mt-0.5">
                        {row.countryA && (
                          <span className="text-[10px] text-slate-500">{row.countryA}</span>
                        )}
                        {!row.teamA_db && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenLinkTeam(row.teamA, row.countryA)}
                              className="text-[10px] px-1.5 py-0 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 hover:bg-amber-900/60 cursor-pointer"
                            >
                              Vincular
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenRegisterTeam(row.teamA, row.countryA)}
                              className="text-[10px] px-1 py-0 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 hover:bg-emerald-900/60 cursor-pointer"
                            >
                              +
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Editable score inputs */}
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={goals.home}
                        onChange={(e) => handleGoalChange(row, 'home', e.target.value)}
                        placeholder="-"
                        aria-label={`Goles ${row.teamA}`}
                        className={`w-8 h-7 text-center font-mono text-xs font-bold rounded border focus:outline-none ${
                          isLive
                            ? 'bg-rose-950/60 border-rose-500/70 text-rose-200 focus:border-rose-400'
                            : 'bg-slate-900 border-slate-700 text-white focus:border-emerald-400'
                        }`}
                      />
                      <span className="text-slate-600 font-bold text-xs">-</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={goals.away}
                        onChange={(e) => handleGoalChange(row, 'away', e.target.value)}
                        placeholder="-"
                        aria-label={`Goles ${row.teamB}`}
                        className={`w-8 h-7 text-center font-mono text-xs font-bold rounded border focus:outline-none ${
                          isLive
                            ? 'bg-rose-950/60 border-rose-500/70 text-rose-200 focus:border-rose-400'
                            : 'bg-slate-900 border-slate-700 text-white focus:border-emerald-400'
                        }`}
                      />
                    </div>

                    {/* Away team */}
                    <div className="flex-1 min-w-0 text-left">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {row.teamB}
                      </div>
                      <div className="flex items-center justify-start gap-1 mt-0.5">
                        {row.countryB && (
                          <span className="text-[10px] text-slate-500">{row.countryB}</span>
                        )}
                        {!row.teamB_db && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenLinkTeam(row.teamB, row.countryB)}
                              className="text-[10px] px-1.5 py-0 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 hover:bg-amber-900/60 cursor-pointer"
                            >
                              Vincular
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenRegisterTeam(row.teamB, row.countryB)}
                              className="text-[10px] px-1 py-0 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 hover:bg-emerald-900/60 cursor-pointer"
                            >
                              +
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row action bar: En vivo toggle + Guardar en Supabase */}
                  <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-slate-800/50">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleLive(row)}
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                          isLive
                            ? 'bg-rose-600 border-rose-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-rose-300 hover:border-rose-500/50'
                        }`}
                      >
                        {isLive ? '● En vivo' : '○ En vivo'}
                      </button>

                      {row.leg1_from_db && !isLive && (
                        <span
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-950/50 border border-indigo-800/50 text-indigo-300"
                          title="Resultado cargado desde Supabase (el Sheet no tiene marcador)"
                        >
                          DB
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isImported && !isDirty && !isLive ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-950/50 border border-emerald-800/50 text-emerald-400">
                          ✓ Guardado
                        </span>
                      ) : currentScoreStr !== '' && matchesTableExists ? (
                        <button
                          type="button"
                          disabled={isSaving || !bothLinked}
                          onClick={() => handleSaveRowToDb(row)}
                          title={
                            !bothLinked
                              ? 'Vinculá ambos clubes antes de guardar en Supabase'
                              : isImported
                                ? 'Actualizar resultado en Supabase'
                                : 'Guardar resultado en Supabase'
                          }
                          className="text-[10px] font-semibold px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white cursor-pointer"
                        >
                          {isSaving
                            ? 'Guardando...'
                            : isImported
                              ? '↻ Actualizar DB'
                              : '💾 Guardar'}
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-600 font-mono">Pendiente</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Projected Knockout Bracket based on current standings */}
      <ProjectedKnockoutBracket
        standings={standings}
        competitionCode={competitionCode}
        upToRound={clampedRound}
        hasLive={activeLiveCount > 0}
      />
    </div>
  );
}
