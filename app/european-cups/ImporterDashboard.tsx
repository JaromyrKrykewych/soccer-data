'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState, useTransition } from 'react';
import {
  PhaseStandingRow,
  buildCompetitionPhases,
  getCompetitionMeta,
  parseSeasonStartYear,
} from '../../business/importerPhases';
import LeagueStageView from './LeagueStageView';

export interface DBTeam {
  id: number;
  current_name: string;
  country: string;
  api_sports_id: number | null;
  aliases: string[];
}

export interface EnrichedSheetRow {
  year: string;
  competition: string;
  instance: string;
  teamA: string;
  countryA: string;
  teamB: string;
  countryB: string;
  firstLeg: string;
  secondLeg: string;
  agg: string;
  teamA_db: DBTeam | null;
  teamB_db: DBTeam | null;
  leg1_imported: boolean;
  leg2_imported: boolean;
  is_single_leg: boolean;
  titles_imported?: boolean;
  leg1_from_db?: boolean;
}

export interface DBCountry {
  id: number;
  name: string;
  iso_code: string | null;
}

interface ImporterDashboardProps {
  initialRows: EnrichedSheetRow[];
  initialDbTeams: DBTeam[];
  initialDbCountries: DBCountry[];
  selectedSeason: string;
  matchesTableExists: boolean;
  titlesTableExists?: boolean;
}

export default function ImporterDashboard({
  initialRows,
  initialDbTeams,
  initialDbCountries,
  selectedSeason,
  matchesTableExists,
  titlesTableExists = true,
}: ImporterDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Estados de Modales
  const [isRegistering, setIsRegistering] = useState<boolean>(false);
  const [registerForm, setRegisterForm] = useState({
    name: '',
    country: '',
    country_iso_code: '',
    api_sports_id: '',
  });
  const [isCountrySelected, setIsCountrySelected] = useState<boolean>(false);
  const [showCountryDropdown, setShowCountryDropdown] = useState<boolean>(false);

  // Filtrar países en base a lo que escribe el usuario
  const matchedCountries = useMemo(() => {
    const val = registerForm.country;
    if (!val || val.trim() === '') return [];
    return (initialDbCountries || []).filter(c =>
      c.name.toLowerCase().includes(val.toLowerCase()) ||
      (c.iso_code && c.iso_code.toLowerCase().includes(val.toLowerCase()))
    );
  }, [registerForm.country, initialDbCountries]);

  const handleCountryChange = (val: string) => {
    setRegisterForm(prev => ({ ...prev, country: val }));
    setIsCountrySelected(false);
  };

  const handleSelectCountry = (c: DBCountry) => {
    setRegisterForm(prev => ({
      ...prev,
      country: c.name,
      country_iso_code: c.iso_code || '',
    }));
    setIsCountrySelected(true);
    setShowCountryDropdown(false);
  };

  const [isMapping, setIsMapping] = useState<boolean>(false);
  const [mappingForm, setMappingForm] = useState({
    teamId: '',
    alias: '',
    countryIso: '',
  });
  const [mappingSearch, setMappingSearch] = useState<string>('');
  const [importFilter, setImportFilter] = useState<'ALL' | 'IMPORTED' | 'PENDING'>('ALL');
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [collapsedPhases, setCollapsedPhases] = useState<Record<string, boolean>>({});

  const seasonYearStart = useMemo(() => parseSeasonStartYear(selectedSeason), [selectedSeason]);

  // Distinct competitions present in this season's sheet
  const competitionsList = useMemo(() => {
    const seen = new Set<string>();
    const list: { code: string; total: number; imported: number }[] = [];
    for (const row of initialRows) {
      const code = row.competition.toUpperCase().trim() || 'OTRA';
      if (!seen.has(code)) {
        seen.add(code);
        list.push({ code, total: 0, imported: 0 });
      }
      const entry = list.find((c) => c.code === code)!;
      entry.total++;
      if (row.leg1_imported && row.leg2_imported) entry.imported++;
    }
    return list;
  }, [initialRows]);

  // Keep selectedComp valid when changing season
  useEffect(() => {
    if (competitionsList.length === 0) {
      setSelectedComp('');
      return;
    }
    if (!competitionsList.some((c) => c.code === selectedComp)) {
      setSelectedComp(competitionsList[0].code);
    }
    setCollapsedPhases({});
  }, [competitionsList, selectedComp]);

  const activeCompCode = selectedComp || competitionsList[0]?.code || '';

  // All rows of the active competition (used to compute full accurate group/league standings)
  const activeCompRows = useMemo(() => {
    if (!activeCompCode) return [];
    return initialRows.filter(
      (r) => (r.competition.toUpperCase().trim() || 'OTRA') === activeCompCode
    );
  }, [initialRows, activeCompCode]);

  const phasesForActiveComp = useMemo(
    () => buildCompetitionPhases(activeCompRows, seasonYearStart),
    [activeCompRows, seasonYearStart]
  );

  const rowMatchesImportFilter = (row: EnrichedSheetRow) => {
    const isImported = row.leg1_imported && row.leg2_imported;
    if (importFilter === 'IMPORTED') return isImported;
    if (importFilter === 'PENDING') return !isImported;
    return true;
  };

  const togglePhaseCollapse = (phaseKey: string) => {
    setCollapsedPhases((prev) => ({ ...prev, [phaseKey]: !prev[phaseKey] }));
  };

  const handleSeasonChange = (newSeason: string) => {
    startTransition(() => {
      router.push(`/european-cups?sheet=${newSeason}`);
    });
  };

  const handleRegisterTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/importer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register-team',
          name: registerForm.name,
          country: registerForm.country,
          country_iso_code: registerForm.country_iso_code || null,
          api_sports_id: registerForm.api_sports_id || null,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIsRegistering(false);
        setRegisterForm({ name: '', country: '', country_iso_code: '', api_sports_id: '' });
        setIsCountrySelected(false);
        router.refresh();
      } else {
        alert('Error: ' + data.error);
      }
    } catch (err) {
      alert('Error registrando equipo');
    }
  };

  const handleMapAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mappingForm.teamId) {
      alert('Por favor selecciona un club existente');
      return;
    }
    try {
      const res = await fetch('/api/importer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'map-alias',
          team_id: Number(mappingForm.teamId),
          alias: mappingForm.alias,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIsMapping(false);
        setMappingForm({ teamId: '', alias: '', countryIso: '' });
        setMappingSearch('');
        router.refresh();
      } else {
        alert('Error: ' + data.error);
      }
    } catch (err) {
      alert('Error en el mapeo');
    }
  };

  const handleImportMatches = async (row: EnrichedSheetRow) => {
    if (!row.teamA_db || !row.teamB_db) {
      alert('Ambos equipos deben estar registrados en la base de datos para poder importar los partidos.');
      return;
    }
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
          firstLeg: row.firstLeg,
          secondLeg: row.secondLeg,
          agg: row.agg || null,
        }),
      });
      const data = await res.json();
      if (data.success) {
        router.refresh();
      } else {
        alert('Error importando: ' + data.error);
      }
    } catch (err) {
      alert('Error importando partidos');
    }
  };

  const handleImportTitles = async (row: EnrichedSheetRow) => {
    if (!row.teamA_db || !row.teamB_db) {
      alert('Ambos equipos deben estar registrados en la base de datos para poder guardar los títulos.');
      return;
    }
    try {
      const res = await fetch('/api/importer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import-titles',
          year: row.year,
          competition: row.competition,
          teamA_id: row.teamA_db.id,
          teamB_id: row.teamB_db.id,
          firstLeg: row.firstLeg,
          secondLeg: row.secondLeg || null,
          agg: row.agg || null,
        }),
      });
      const data = await res.json();
      if (data.success) {
        router.refresh();
      } else {
        alert('Error importando títulos: ' + data.error);
      }
    } catch (err) {
      alert('Error importando títulos');
    }
  };

  // Contadores rápidos
  const importedCount = initialRows.filter(r => r.leg1_imported && r.leg2_imported).length;
  const pendingTeamsCount = initialRows.filter(r => !r.teamA_db || !r.teamB_db).length;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans pb-16">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md sticky top-0 z-10 px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-emerald-400">Importador de Google Sheets</h1>
            <p className="text-slate-400 text-sm">Gestiona y limpia el historial de tus torneos antes de guardarlos.</p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="flex items-center gap-2">
              <label className="text-slate-400 text-xs font-semibold uppercase tracking-wider">Temporada:</label>
              <select
                value={selectedSeason}
                onChange={(e) => handleSeasonChange(e.target.value)}
                disabled={isPending}
                className="bg-slate-900 border border-slate-800 text-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none cursor-pointer disabled:opacity-50"
              >
                {Array.from({ length: 72 }, (_, i) => {
                  const year = 1955 + i;
                  const endYear = String(year + 1).slice(-2);
                  const seasonVal = `${year}-${endYear}`;
                  return (
                    <option key={i} value={seasonVal}>
                      {seasonVal}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-slate-400 text-xs font-semibold uppercase tracking-wider">Ver:</label>
              <select
                value={importFilter}
                onChange={(e) => setImportFilter(e.target.value as any)}
                className="bg-slate-900 border border-slate-800 text-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none cursor-pointer"
              >
                <option value="ALL">Todos ({initialRows.length})</option>
                <option value="IMPORTED">Importados ({initialRows.filter(r => r.leg1_imported && r.leg2_imported).length})</option>
                <option value="PENDING">Pendientes ({initialRows.filter(r => !(r.leg1_imported && r.leg2_imported)).length})</option>
              </select>
            </div>

            <div className="flex gap-2">
              <Link
                href="/"
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2 rounded-lg transition flex items-center gap-1.5 text-sm cursor-pointer font-medium"
              >
                🏠 Menú Principal
              </Link>
              <button
                onClick={() => {
                  setRegisterForm({ name: '', country: '', country_iso_code: '', api_sports_id: '' });
                  setIsCountrySelected(false);
                  setShowCountryDropdown(false);
                  setIsRegistering(true);
                }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium px-4 py-2 rounded-lg transition cursor-pointer"
              >
                + Registrar Club
              </button>
              <button
                onClick={() => router.refresh()}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2 rounded-lg transition cursor-pointer"
              >
                🔄 Actualizar
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-8 mt-8">
        {/* Banner de Carga en Transición */}
        {isPending && (
          <div className="bg-emerald-950/40 border border-emerald-800 text-emerald-300 p-3 rounded-lg mb-8 text-sm flex items-center gap-2">
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-emerald-400"></div>
            Cargando temporada {selectedSeason} desde Google Sheets...
          </div>
        )}

        {/* Banner de Supabase SQL Warning */}
        {!matchesTableExists && (
          <div className="bg-amber-950/40 border border-amber-800 text-amber-300 p-4 rounded-lg mb-8 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <strong className="text-amber-400">Nota de base de datos:</strong> Solo se han detectado las tablas de países y clubes en Supabase. Puedes vincular y registrar clubes, pero el guardado de partidos estará deshabilitado hasta que ejecutes el resto del script SQL (tablas 5 a 9).
            </div>
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                alert("Por favor abre el archivo README.md en tu editor, copia el script SQL de las tablas 5 a 9 y ejecútalo en el SQL Editor de tu dashboard de Supabase.");
              }}
              className="text-amber-400 hover:text-amber-300 underline font-semibold whitespace-nowrap cursor-pointer"
            >
              Ver instrucciones
            </a>
          </div>
        )}

        {/* Banner de Supabase Titles SQL Warning */}
        {matchesTableExists && !titlesTableExists && (
          <div className="bg-amber-950/40 border border-amber-800 text-amber-300 p-4 rounded-lg mb-8 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <strong className="text-amber-400">Nota de base de datos de títulos:</strong> La tabla `Titles` no se detecta en Supabase. El guardado de títulos de campeones y subcampeones estará deshabilitado hasta que ejecutes el script SQL para la tabla 9 en tu dashboard de Supabase.
            </div>
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                alert("Por favor abre el archivo README.md en tu editor, copia el script SQL de la tabla 9 (Titles) y ejecútalo en el SQL Editor de tu dashboard de Supabase.");
              }}
              className="text-amber-400 hover:text-amber-300 underline font-semibold whitespace-nowrap cursor-pointer"
            >
              Ver instrucciones
            </a>
          </div>
        )}

        {/* Estadísticas */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-8">
          <div className="bg-slate-950 p-6 rounded-xl border border-slate-800">
            <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider">Partidos de la planilla</p>
            <p className="text-3xl font-bold mt-1 text-slate-200">{initialRows.length * 2} <span className="text-sm font-medium text-slate-500">({initialRows.length} eliminatorias)</span></p>
          </div>
          <div className="bg-slate-950 p-6 rounded-xl border border-slate-800">
            <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider">Eliminatorias Sincronizadas</p>
            <p className="text-3xl font-bold mt-1 text-emerald-400">{importedCount} <span className="text-sm font-medium text-slate-500">/ {initialRows.length}</span></p>
          </div>
          <div className="bg-slate-950 p-6 rounded-xl border border-slate-800">
            <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider">Eliminatorias Pendientes de Mapeo</p>
            <p className="text-3xl font-bold mt-1 text-amber-500">{pendingTeamsCount} <span className="text-sm font-medium text-slate-500">sin club en BD</span></p>
          </div>
        </div>

        {initialRows.length === 0 ? (
          <div className="bg-slate-950 rounded-xl border border-slate-800 py-16 text-center text-slate-400">
            No hay partidos registrados en la hoja de la temporada <strong className="text-slate-200">{selectedSeason}</strong>.
            <br />
            (Asegúrate de tener la pestaña creada en tu planilla de Google Sheets).
          </div>
        ) : (
          <div className="space-y-6">
            {/* Pestañas por Competición */}
            <div className="flex flex-wrap items-center gap-2 bg-slate-950 p-3 rounded-xl border border-slate-800">
              {competitionsList.map((comp) => {
                const meta = getCompetitionMeta(comp.code, seasonYearStart);
                const isActive = comp.code === activeCompCode;
                const allDone = comp.total > 0 && comp.imported === comp.total;
                return (
                  <button
                    key={comp.code}
                    type="button"
                    onClick={() => setSelectedComp(comp.code)}
                    className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition border cursor-pointer flex items-center gap-2 ${
                      isActive
                        ? meta.activeTabClass
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>{meta.name}</span>
                    <span
                      className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${
                        allDone
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-950/70 text-slate-400'
                      }`}
                    >
                      {comp.imported}/{comp.total}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Accesos rápidos a las fases de la competición activa */}
            {phasesForActiveComp.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
                  Fases:
                </span>
                {phasesForActiveComp.map((phase) => {
                  const importedInPhase = phase.rows.filter(
                    (r) => r.leg1_imported && r.leg2_imported
                  ).length;
                  return (
                    <a
                      key={phase.instance}
                      href={`#phase-${activeCompCode}-${phase.instance}`}
                      className="px-2.5 py-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 font-mono text-[11px] transition"
                    >
                      {phase.instance}{' '}
                      <span className="text-slate-500">
                        ({importedInPhase}/{phase.rows.length})
                      </span>
                    </a>
                  );
                })}
              </div>
            )}

            {/* Secciones divididas por Fase */}
            <div className="space-y-8">
              {phasesForActiveComp.map((phase) => {
                const phaseKey = `${activeCompCode}_${phase.instance}`;
                const isCollapsed = !!collapsedPhases[phaseKey];
                const importedInPhase = phase.rows.filter(
                  (r) => r.leg1_imported && r.leg2_imported
                ).length;

                const renderMatchRowsTable = (rowsToShow: EnrichedSheetRow[]) => {
                  const visible = rowsToShow.filter(rowMatchesImportFilter);
                  if (visible.length === 0) {
                    return (
                      <div className="py-6 text-center text-xs text-slate-500 italic">
                        No hay partidos que coincidan con el filtro ({importFilter}) en esta sección.
                      </div>
                    );
                  }

                  return (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-900/80 border-b border-slate-800 text-slate-400 text-[11px] uppercase font-semibold">
                            <th className="py-3 px-4 text-right">Equipo A (Local Ida)</th>
                            <th className="py-3 px-3 text-center w-20">Ida</th>
                            <th className="py-3 px-3 text-center w-20">Vuelta</th>
                            <th className="py-3 px-4">Equipo B (Local Vuelta)</th>
                            <th className="py-3 px-4 text-center w-36">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/50 text-sm">
                          {visible.map((row, idx) => {
                            const mappedA = !!row.teamA_db;
                            const mappedB = !!row.teamB_db;
                            const isImported = row.leg1_imported && row.leg2_imported;
                            const yearStartStr = row.year.includes('/')
                              ? row.year.split('/')[0]
                              : row.year.split('-')[0];
                            const yStart = parseInt(yearStartStr, 10);
                            const isPenalty = yStart >= 1970;
                            const hasExtra = row.agg && row.agg.trim() !== '';

                            return (
                              <React.Fragment key={`${row.teamA}-${row.teamB}-${idx}`}>
                                <tr className="hover:bg-slate-900/50 transition">
                                  <td className="py-3 px-4 text-right">
                                    <div className="flex flex-col items-end gap-1">
                                      <div className="flex items-center justify-end gap-2">
                                        <span
                                          className="bg-slate-800/80 text-slate-400 text-[10px] px-1.5 py-0.5 rounded border border-slate-700/30"
                                          title="País en Google Sheet"
                                        >
                                          {row.countryA}
                                        </span>
                                        <span className="font-semibold text-slate-100">{row.teamA}</span>
                                      </div>
                                      <div>
                                        {mappedA ? (
                                          <span
                                            className="bg-emerald-950 text-emerald-400 text-[10px] px-1.5 py-0.5 rounded border border-emerald-800/50 inline-block"
                                            title={`ID: ${row.teamA_db!.id}`}
                                          >
                                            ✓ {row.teamA_db!.current_name}
                                          </span>
                                        ) : (
                                          <button
                                            onClick={() => {
                                              setMappingForm({
                                                teamId: '',
                                                alias: row.teamA,
                                                countryIso: row.countryA,
                                              });
                                              setIsMapping(true);
                                            }}
                                            className="bg-rose-950/80 text-rose-300 hover:bg-rose-900 border border-rose-800/50 text-[10px] px-1.5 py-0.5 rounded transition cursor-pointer"
                                          >
                                            Link Team
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-200 bg-slate-900/20">
                                    {row.firstLeg || '-'}
                                  </td>
                                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-200 bg-slate-900/20">
                                    {row.secondLeg || '-'}
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="flex flex-col items-start gap-1">
                                      <div className="flex items-center gap-2">
                                        <span className="font-semibold text-slate-100">{row.teamB}</span>
                                        <span
                                          className="bg-slate-800/80 text-slate-400 text-[10px] px-1.5 py-0.5 rounded border border-slate-700/30"
                                          title="País en Google Sheet"
                                        >
                                          {row.countryB}
                                        </span>
                                      </div>
                                      <div>
                                        {mappedB ? (
                                          <span
                                            className="bg-emerald-950 text-emerald-400 text-[10px] px-1.5 py-0.5 rounded border border-emerald-800/50 inline-block"
                                            title={`ID: ${row.teamB_db!.id}`}
                                          >
                                            ✓ {row.teamB_db!.current_name}
                                          </span>
                                        ) : (
                                          <button
                                            onClick={() => {
                                              setMappingForm({
                                                teamId: '',
                                                alias: row.teamB,
                                                countryIso: row.countryB,
                                              });
                                              setIsMapping(true);
                                            }}
                                            className="bg-rose-950/80 text-rose-300 hover:bg-rose-900 border border-rose-800/50 text-[10px] px-1.5 py-0.5 rounded transition cursor-pointer"
                                          >
                                            Link Team
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 text-center">
                                    <div className="flex flex-col gap-1.5 justify-center items-center">
                                      {isImported ? (
                                        <span className="bg-emerald-900/30 text-emerald-400 px-3 py-1 rounded-full text-xs font-semibold border border-emerald-800/30 w-full block text-center">
                                          Importado
                                        </span>
                                      ) : mappedA && mappedB && matchesTableExists ? (
                                        <button
                                          onClick={() => handleImportMatches(row)}
                                          className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer w-full text-center"
                                        >
                                          Guardar
                                        </button>
                                      ) : (
                                        <span className="text-slate-500 text-xs italic">Awaiting Link</span>
                                      )}

                                      {row.instance === 'F' && (
                                        <>
                                          {row.titles_imported ? (
                                            <span className="bg-amber-900/20 text-amber-400 px-3 py-1 rounded-full text-[11px] font-semibold border border-amber-800/30 w-full block text-center">
                                              🏆 Guardado
                                            </span>
                                          ) : mappedA && mappedB && titlesTableExists ? (
                                            <button
                                              onClick={() => handleImportTitles(row)}
                                              className="bg-amber-600 hover:bg-amber-500 text-white px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer w-full text-center"
                                            >
                                              🏆 Títulos
                                            </button>
                                          ) : (
                                            titlesTableExists && (
                                              <span className="text-slate-500 text-[10px] italic">
                                                Awaiting Titles
                                              </span>
                                            )
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                {hasExtra && (
                                  <tr className="bg-slate-950/30 border-b border-slate-900/30">
                                    <td colSpan={5} className="py-2 px-4">
                                      <div className="flex items-center gap-2.5 text-xs">
                                        <span
                                          className={`px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-semibold border ${
                                            isPenalty
                                              ? 'bg-amber-950/60 text-amber-400 border-amber-800/50'
                                              : 'bg-cyan-950/60 text-cyan-400 border-cyan-800/50'
                                          }`}
                                        >
                                          {isPenalty ? '🏆 Tanda de Penales' : '⚽ Partido de Desempate'}
                                        </span>
                                        <span className="text-slate-400">
                                          Resultado:{' '}
                                          <strong className="font-mono text-slate-200 text-sm ml-1">
                                            {row.agg}
                                          </strong>
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                };

                const renderStandingsTable = (
                  rows: PhaseStandingRow[],
                  mode: 'group' | 'league'
                ) => (
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                          <th className="p-2 text-center w-9">P°</th>
                          <th className="p-2">Club</th>
                          <th className="p-2 text-center w-9">PJ</th>
                          <th className="p-2 text-center w-9">W</th>
                          <th className="p-2 text-center w-9">D</th>
                          <th className="p-2 text-center w-9">L</th>
                          <th className="p-2 text-center w-9">GF</th>
                          <th className="p-2 text-center w-9">GA</th>
                          <th className="p-2 text-center w-11">Dif</th>
                          <th className="p-2 text-center w-11">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50">
                        {rows.map((st) => {
                          let badgeColor = 'bg-slate-900 text-slate-400 border-slate-800';
                          if (mode === 'league') {
                            if (st.pos <= 8) badgeColor = 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
                            else if (st.pos <= 24) badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
                            else badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
                          } else {
                            if (st.pos <= 2) badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                            else if (st.pos === 3 && rows.length >= 4) badgeColor = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                            else badgeColor = 'bg-slate-900 text-slate-500 border-slate-800';
                          }

                          return (
                            <tr key={st.teamName} className="hover:bg-slate-900/40">
                              <td className="p-1.5 text-center">
                                <span
                                  className={`inline-flex items-center justify-center w-6 h-5 rounded border font-mono text-[11px] font-bold ${badgeColor}`}
                                >
                                  {st.pos}
                                </span>
                              </td>
                              <td className="p-1.5 font-semibold text-slate-100">
                                {st.teamName}
                                {st.country && (
                                  <span className="ml-1.5 text-[10px] text-slate-500 font-normal">
                                    ({st.country})
                                  </span>
                                )}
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
                );

                return (
                  <section
                    key={phaseKey}
                    id={`phase-${activeCompCode}-${phase.instance}`}
                    className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden shadow-xl scroll-mt-24"
                  >
                    {/* Phase Header */}
                    <div className="flex flex-wrap justify-between items-center gap-3 px-5 py-4 bg-slate-900/70 border-b border-slate-800">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-emerald-300">
                          {phase.instance}
                        </span>
                        <h2 className="text-base sm:text-lg font-bold text-white">
                          {phase.displayLabel}
                        </h2>
                        {phase.kind === 'group' && phase.groups && (
                          <span className="text-xs text-slate-400">
                            ({phase.groups.length} {phase.groups.length === 1 ? 'grupo' : 'grupos'})
                          </span>
                        )}
                        {phase.kind === 'league' && phase.leagueStandings && (
                          <span className="text-xs text-slate-400">
                            ({phase.leagueStandings.length} clubes)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono text-slate-400">
                          Importados:{' '}
                          <strong
                            className={
                              importedInPhase === phase.rows.length
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }
                          >
                            {importedInPhase}/{phase.rows.length}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => togglePhaseCollapse(phaseKey)}
                          className="text-xs bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-700 px-2.5 py-1 rounded-lg cursor-pointer"
                        >
                          {isCollapsed ? '▼ Mostrar' : '▲ Ocultar'}
                        </button>
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className="p-5">
                        {phase.kind === 'group' && phase.groups ? (
                          <div className="space-y-6">
                            {phase.groups.map((grp) => (
                              <div
                                key={grp.label}
                                className="rounded-xl border border-slate-800 bg-slate-900/20 overflow-hidden"
                              >
                                <div className="px-4 py-2.5 bg-slate-900/60 border-b border-slate-800 flex justify-between items-center">
                                  <span className="text-sm font-bold text-emerald-300">
                                    {grp.label}
                                  </span>
                                  <span className="text-[11px] text-slate-500 font-mono">
                                    {grp.standings.length} equipos • {grp.rows.length} cruces
                                  </span>
                                </div>
                                <div className="p-4 space-y-4">
                                  {renderStandingsTable(grp.standings, 'group')}
                                  <div className="rounded-lg border border-slate-800 overflow-hidden">
                                    {renderMatchRowsTable(grp.rows)}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : phase.kind === 'league' ? (
                          <LeagueStageView
                            rows={phase.rows}
                            yearStart={seasonYearStart}
                            matchesTableExists={matchesTableExists}
                            onOpenLinkTeam={(alias, countryIso) => {
                              setMappingForm({ teamId: '', alias, countryIso });
                              setIsMapping(true);
                            }}
                            onOpenRegisterTeam={(name, countryIso) => {
                              setRegisterForm({
                                name,
                                country: '',
                                country_iso_code: countryIso,
                                api_sports_id: '',
                              });
                              setIsCountrySelected(false);
                              setIsRegistering(true);
                            }}
                            onMatchSaved={() => router.refresh()}
                          />
                        ) : (
                          <div className="rounded-lg border border-slate-800 overflow-hidden">
                            {renderMatchRowsTable(phase.rows)}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* MODAL REGISTRAR NUEVO EQUIPO */}
      {isRegistering && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex justify-center items-center p-4 z-50">
          <div className="bg-slate-950 rounded-xl border border-slate-800 p-6 w-full max-w-md animate-fadeIn">
            <h2 className="text-xl font-bold text-slate-100 mb-4">Registrar Nuevo Club</h2>
            <form onSubmit={handleRegisterTeam} className="space-y-4">
              <div>
                <label className="block text-slate-400 text-xs uppercase font-semibold mb-1">Nombre Oficial</label>
                <input
                  type="text"
                  required
                  value={registerForm.name}
                  onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-slate-100 focus:outline-none"
                  placeholder="Ej. FK Borac Banja Luka"
                />
              </div>
              <div className="relative">
                <label className="block text-slate-400 text-xs uppercase font-semibold mb-1">Nombre del País</label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={registerForm.country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    onFocus={() => setShowCountryDropdown(true)}
                    onBlur={() => {
                      setTimeout(() => setShowCountryDropdown(false), 200);
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-slate-100 focus:outline-none pr-8"
                    placeholder="Ej. Slovakia, Bosnia, Wales"
                  />
                  {isCountrySelected && (
                    <span className="absolute right-2.5 top-2.5 text-emerald-400 text-xs font-bold" title="País existente seleccionado">
                      ✓
                    </span>
                  )}
                </div>

                {/* Autocompletado de países */}
                {showCountryDropdown && matchedCountries.length > 0 && !isCountrySelected && (
                  <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-slate-950 border border-slate-800 rounded-lg z-50 shadow-2xl divide-y">
                    {matchedCountries.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={() => handleSelectCountry(c)}
                        className="w-full text-left px-3 py-2 text-slate-300 hover:bg-slate-900 hover:text-white transition flex justify-between items-center text-xs"
                      >
                        <span className="font-medium">{c.name}</span>
                        <span className="bg-slate-850 text-slate-400 px-1.5 py-0.5 rounded text-[10px] font-mono">{c.iso_code || '-'}</span>
                      </button>
                    ))}
                  </div>
                )}
                {isCountrySelected && (
                  <p className="text-[11px] text-emerald-400/90 mt-1">
                    ✓ Se vinculará al país existente en la base de datos.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-slate-400 text-xs uppercase font-semibold mb-1">Código ISO / Abrev. del País</label>
                <input
                  type="text"
                  required
                  value={registerForm.country_iso_code}
                  onChange={(e) => setRegisterForm({ ...registerForm, country_iso_code: e.target.value })}
                  disabled={isCountrySelected}
                  className={`w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-slate-100 focus:outline-none ${isCountrySelected ? 'opacity-50 text-slate-400 cursor-not-allowed' : ''
                    }`}
                  placeholder="Ej. Svk, Wal, MKD, Bos"
                />
              </div>
              <div>
                <label className="block text-slate-400 text-xs uppercase font-semibold mb-1">API-Sports ID (Opcional)</label>
                <input
                  type="number"
                  value={registerForm.api_sports_id}
                  onChange={(e) => setRegisterForm({ ...registerForm, api_sports_id: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-slate-100 focus:outline-none"
                  placeholder="Ej. 7248"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsRegistering(false)}
                  className="bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-medium px-4 py-2 rounded-lg transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium px-4 py-2 rounded-lg transition"
                >
                  Registrar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ASOCIAR ALIAS A CLUB EXISTENTE */}
      {isMapping && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex justify-center items-center p-4 z-50">
          <div className="bg-slate-950 rounded-xl border border-slate-800 p-6 w-full max-w-md animate-fadeIn">
            <h2 className="text-xl font-bold text-slate-100 mb-2">Vincular Club</h2>
            <p className="text-slate-400 text-xs mb-4">
              Vas a asociar el nombre de la planilla <strong className="text-amber-400">"{mappingForm.alias}"</strong> a un club registrado en tu base de datos.
            </p>
            <form onSubmit={handleMapAlias} className="space-y-4">
              <div>
                <label className="block text-slate-400 text-xs uppercase font-semibold mb-1">Buscar Club Existente</label>
                <input
                  type="text"
                  value={mappingSearch}
                  onChange={(e) => setMappingSearch(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-slate-100 mb-2 focus:outline-none"
                  placeholder="Escribe el nombre del club..."
                />

                <div className="max-h-40 overflow-y-auto border border-slate-800 rounded-lg bg-slate-900/50 divide-y">
                  {initialDbTeams
                    .filter((t) => t.current_name.toLowerCase().includes(mappingSearch.toLowerCase()))
                    .map((team) => (
                      <div
                        key={team.id}
                        onClick={() => setMappingForm({ ...mappingForm, teamId: String(team.id) })}
                        className={`p-2.5 cursor-pointer text-xs flex justify-between items-center transition ${mappingForm.teamId === String(team.id)
                          ? 'bg-emerald-950/80 text-emerald-400 font-semibold'
                          : 'hover:bg-slate-800/80 text-slate-300'
                          }`}
                      >
                        <span>{team.current_name} ({team.country})</span>
                        <span className="text-[10px] text-slate-500">ID: {team.id}</span>
                      </div>
                    ))}
                  {initialDbTeams.filter((t) => t.current_name.toLowerCase().includes(mappingSearch.toLowerCase())).length === 0 && (
                    <p className="p-3 text-xs text-slate-500 text-center">No se encontraron clubes. Registra uno primero.</p>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center pt-4 border-t border-slate-800/60">
                <button
                  type="button"
                  onClick={() => {
                    setIsMapping(false);
                    setRegisterForm({
                      name: mappingForm.alias,
                      country: '',
                      country_iso_code: mappingForm.countryIso,
                      api_sports_id: '',
                    });
                    setIsRegistering(true);
                  }}
                  className="text-emerald-400 hover:text-emerald-300 text-xs font-semibold underline cursor-pointer"
                >
                  Registrar como nuevo club
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMapping(false);
                      setMappingSearch('');
                    }}
                    className="bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-sm px-4 py-2 rounded-lg transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold px-4 py-2 rounded-lg transition cursor-pointer"
                  >
                    Vincular
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
