'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { supabase } from '@/services/supabase/supabase';
import {
  ClinchBadge,
  DomesticLeague,
  DomesticLeagueMatch,
  DomesticLeagueTeam,
  H2hTiebreakDetails,
  LeagueFormatType,
  LeagueTiebreaker,
  StandingZone,
  computeDomesticStandings,
  computeH2hTiebreakDetails,
  getDefaultActiveRound,
  parseFixtureDownloadFile,
} from '../../business/domesticLeagues';

export interface InternationalTeamOption {
  id: number;
  current_name: string;
  country_name: string;
}

interface LeaguesClientProps {
  initialLeagues: DomesticLeague[];
  initialTeams: DomesticLeagueTeam[];
  initialMatches: DomesticLeagueMatch[];
  internationalTeams: InternationalTeamOption[];
  initialError?: string | null;
}

const ZONE_STYLE: Record<StandingZone, string> = {
  ucl: 'bg-cyan-500/25 text-cyan-300 border-cyan-500/40',
  ucl_qual: 'bg-blue-500/25 text-blue-300 border-blue-500/40',
  uel: 'bg-purple-500/25 text-purple-300 border-purple-500/40',
  uel_qual: 'bg-violet-500/25 text-violet-300 border-violet-500/40',
  uecl: 'bg-fuchsia-500/25 text-fuchsia-300 border-fuchsia-500/40',
  uecl_playoff: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/40',
  relegation_playoff: 'bg-orange-500/25 text-orange-300 border-orange-500/40',
  relegation: 'bg-rose-500/25 text-rose-300 border-rose-500/40',
  none: 'bg-slate-900/60 text-slate-400 border-slate-800',
};

const CLINCH_BADGE_STYLE: Record<ClinchBadge['tone'], string> = {
  gold: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  ucl: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  europe: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  championship: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  relegation_group: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  relegated: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

const CLINCH_ROW_TINT: Record<ClinchBadge['tone'], string> = {
  gold: 'bg-amber-500/5',
  ucl: 'bg-cyan-500/5',
  europe: 'bg-purple-500/5',
  championship: 'bg-blue-500/5',
  relegation_group: 'bg-orange-500/5',
  relegated: 'bg-rose-500/8',
};

function sortLeaguesByPriority(list: DomesticLeague[]): DomesticLeague[] {
  return list.slice().sort((a, b) => {
    const orderA = a.display_order ?? 999;
    const orderB = b.display_order ?? 999;
    if (orderA !== orderB) return orderA - orderB;
    return a.country.localeCompare(b.country) || a.name.localeCompare(b.name);
  });
}

function formatMatchDate(iso: string | null): string {
  if (!iso) return 'Sin fecha';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sin fecha';
  return d.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function LeaguesClient({
  initialLeagues,
  initialTeams,
  initialMatches,
  internationalTeams,
  initialError,
}: LeaguesClientProps) {
  const [leagues, setLeagues] = useState<DomesticLeague[]>(initialLeagues);
  const [selectedLeagueId, setSelectedLeagueId] = useState<number | null>(
    initialLeagues[0]?.id ?? null
  );
  const [teams, setTeams] = useState<DomesticLeagueTeam[]>(initialTeams);
  const [matches, setMatches] = useState<DomesticLeagueMatch[]>(initialMatches);
  const [currentRound, setCurrentRound] = useState<number>(() =>
    getDefaultActiveRound(initialMatches)
  );

  const [isLoadingLeague, setIsLoadingLeague] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [savingMatchIds, setSavingMatchIds] = useState<Record<number, boolean>>({});
  const [scoreDrafts, setScoreDrafts] = useState<Record<number, { home: string; away: string }>>({});
  // Matches toggled as "En vivo" (local-only until confirmed to Supabase)
  const [liveMatches, setLiveMatches] = useState<
    Record<number, { home: string; away: string }>
  >({});

  // View mode: 'single' (1 league + slider) or 'all' (all leagues stacked by priority)
  const [viewMode, setViewMode] = useState<'single' | 'all'>('single');
  const [isLoadingAll, setIsLoadingAll] = useState(false);
  const [allLeaguesCache, setAllLeaguesCache] = useState<
    Record<number, { teams: DomesticLeagueTeam[]; matches: DomesticLeagueMatch[] }>
  >({});
  const [allViewRounds, setAllViewRounds] = useState<Record<number, number>>({});

  // Create / Edit League modal
  const [leagueModalMode, setLeagueModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingLeagueTarget, setEditingLeagueTarget] = useState<DomesticLeague | null>(null);
  const [newName, setNewName] = useState('');
  const [newCountry, setNewCountry] = useState('');
  const [newSeason, setNewSeason] = useState('2026-27');
  const [newDisplayOrder, setNewDisplayOrder] = useState('99');
  const [newUcl, setNewUcl] = useState('4');
  const [newUclQual, setNewUclQual] = useState('0');
  const [newUel, setNewUel] = useState('1');
  const [newUelQual, setNewUelQual] = useState('0');
  const [newUecl, setNewUecl] = useState('0');
  const [newUeclPlayoff, setNewUeclPlayoff] = useState('0');
  const [newRelPlayoff, setNewRelPlayoff] = useState('0');
  const [newRel, setNewRel] = useState('3');
  const [newTiebreaker, setNewTiebreaker] = useState<LeagueTiebreaker>('goal_diff');
  const [newFormatType, setNewFormatType] = useState<LeagueFormatType>('standard');
  const [isSavingLeague, setIsSavingLeague] = useState(false);

  // Edit & Sync Clubs modal
  const [showEditClubsModal, setShowEditClubsModal] = useState(false);
  const [clubDrafts, setClubDrafts] = useState<
    Record<number, { name: string; pointsAdjustment: string }>
  >({});
  const [activeClubDropdownId, setActiveClubDropdownId] = useState<number | null>(null);
  const [isSavingClubs, setIsSavingClubs] = useState(false);

  // Manual Builder (Option B): Add Clubs modal + Add Match / Extra Rounds
  const [showAddClubsModal, setShowAddClubsModal] = useState(false);
  const [bulkClubsText, setBulkClubsText] = useState('');
  const [isAddingClubs, setIsAddingClubs] = useState(false);
  const [manualMaxRound, setManualMaxRound] = useState(1);
  const [manualHomeId, setManualHomeId] = useState<string>('');
  const [manualAwayId, setManualAwayId] = useState<string>('');
  const [manualHomeGoals, setManualHomeGoals] = useState('');
  const [manualAwayGoals, setManualAwayGoals] = useState('');
  const [isAddingMatch, setIsAddingMatch] = useState(false);

  // H2H Tiebreak details modal
  const [h2hModalDetails, setH2hModalDetails] = useState<H2hTiebreakDetails | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const internationalNameSet = useMemo(
    () => new Set(internationalTeams.map((t) => t.current_name.toLowerCase())),
    [internationalTeams]
  );

  const selectedLeague = useMemo(
    () => leagues.find((l) => l.id === selectedLeagueId) ?? null,
    [leagues, selectedLeagueId]
  );

  const teamsMap = useMemo(
    () => new Map<number, DomesticLeagueTeam>(teams.map((t) => [t.id, t])),
    [teams]
  );

  const highestMatchRound = useMemo(
    () => matches.reduce((max, m) => Math.max(max, m.round), 0),
    [matches]
  );

  // Rounds available in the selected league (supports manually created rounds via "+ Nueva Jornada")
  const availableRounds = useMemo(() => {
    const top = Math.max(1, highestMatchRound, manualMaxRound, currentRound);
    return Array.from({ length: top }, (_, i) => i + 1);
  }, [highestMatchRound, manualMaxRound, currentRound]);

  const minRound = availableRounds[0] ?? 1;
  const maxRound = availableRounds[availableRounds.length - 1] ?? 1;

  // Merge saved DB matches with any local "En vivo" scores for live standings calculation
  const effectiveMatches = useMemo(() => {
    const liveIds = Object.keys(liveMatches);
    if (liveIds.length === 0) return matches;

    return matches.map((m) => {
      const live = liveMatches[m.id];
      if (!live) return m;
      const h = live.home !== '' ? Number(live.home) : null;
      const a = live.away !== '' ? Number(live.away) : null;
      return {
        ...m,
        home_goals: h !== null && a !== null ? h : null,
        away_goals: h !== null && a !== null ? a : null,
      };
    });
  }, [matches, liveMatches]);

  // Standings calculated live up to the currently viewed round (`round <= currentRound`),
  // including any active "En vivo" matches locally without touching Supabase
  const standings = useMemo(() => {
    if (!selectedLeague) return [];
    const matchesUpToRound = effectiveMatches.filter((m) => m.round <= currentRound);
    return computeDomesticStandings(selectedLeague, teams, matchesUpToRound, effectiveMatches);
  }, [selectedLeague, teams, effectiveMatches, currentRound]);

  const liveCountInRound = useMemo(
    () => matches.filter((m) => m.round === currentRound && liveMatches[m.id]).length,
    [matches, currentRound, liveMatches]
  );

  const defaultActiveRound = useMemo(() => getDefaultActiveRound(matches), [matches]);

  // Matches for the currently selected round in the slider
  const roundMatches = useMemo(() => {
    return matches
      .filter((m) => m.round === currentRound)
      .sort((a, b) => {
        const da = a.match_date ? new Date(a.match_date).getTime() : 0;
        const db = b.match_date ? new Date(b.match_date).getTime() : 0;
        if (da !== db) return da - db;
        return a.id - b.id;
      });
  }, [matches, currentRound]);

  // Stats for selected league
  const playedTotal = useMemo(
    () => matches.filter((m) => m.home_goals !== null && m.away_goals !== null).length,
    [matches]
  );

  // Load a single league from Supabase (~30 KB)
  const handleSelectLeague = async (leagueId: number) => {
    setSelectedLeagueId(leagueId);
    setScoreDrafts({});
    setLiveMatches({});
    setIsLoadingLeague(true);
    try {
      const [teamsRes, matchesRes] = await Promise.all([
        supabase
          .from('domestic_league_teams')
          .select('*')
          .eq('league_id', leagueId)
          .order('name', { ascending: true }),
        supabase
          .from('domestic_league_matches')
          .select('*')
          .eq('league_id', leagueId)
          .order('round', { ascending: true })
          .order('match_date', { ascending: true })
          .order('id', { ascending: true }),
      ]);

      if (teamsRes.error) throw teamsRes.error;
      if (matchesRes.error) throw matchesRes.error;

      const loadedTeams = (teamsRes.data || []) as DomesticLeagueTeam[];
      const loadedMatches = (matchesRes.data || []) as DomesticLeagueMatch[];

      setTeams(loadedTeams);
      setMatches(loadedMatches);
      const defRound = getDefaultActiveRound(loadedMatches);
      setCurrentRound(defRound);
      setManualMaxRound(
        Math.max(1, loadedMatches.reduce((max, m) => Math.max(max, m.round), 1))
      );
      setManualHomeId('');
      setManualAwayId('');
    } catch (err) {
      console.error('Error cargando liga:', err);
      alert('No se pudieron cargar los datos de la liga desde Supabase.');
    } finally {
      setIsLoadingLeague(false);
    }
  };

  // Fetch all leagues' teams & matches (paginated to bypass Supabase 1000-row limit)
  const loadAllLeaguesData = async () => {
    setIsLoadingAll(true);
    try {
      const { data: allTeamsData, error: teamsErr } = await supabase
        .from('domestic_league_teams')
        .select('*')
        .order('name', { ascending: true });
      if (teamsErr) throw teamsErr;

      let allMatchesData: DomesticLeagueMatch[] = [];
      let from = 0;
      const chunkSize = 1000;
      while (true) {
        const { data: chunk, error: chunkErr } = await supabase
          .from('domestic_league_matches')
          .select('*')
          .order('id', { ascending: true })
          .range(from, from + chunkSize - 1);
        if (chunkErr) throw chunkErr;
        if (!chunk || chunk.length === 0) break;
        allMatchesData = allMatchesData.concat(chunk as DomesticLeagueMatch[]);
        if (chunk.length < chunkSize) break;
        from += chunkSize;
      }

      const nextCache: Record<
        number,
        { teams: DomesticLeagueTeam[]; matches: DomesticLeagueMatch[] }
      > = {};
      for (const l of leagues) {
        nextCache[l.id] = { teams: [], matches: [] };
      }
      for (const t of (allTeamsData || []) as DomesticLeagueTeam[]) {
        if (!nextCache[t.league_id]) nextCache[t.league_id] = { teams: [], matches: [] };
        nextCache[t.league_id].teams.push(t);
      }
      for (const m of allMatchesData) {
        if (!nextCache[m.league_id]) nextCache[m.league_id] = { teams: [], matches: [] };
        nextCache[m.league_id].matches.push(m);
      }

      const nextRounds: Record<number, number> = {};
      for (const l of leagues) {
        nextRounds[l.id] = getDefaultActiveRound(nextCache[l.id]?.matches ?? []);
      }

      setAllLeaguesCache(nextCache);
      setAllViewRounds(nextRounds);
    } catch (err) {
      console.error('Error cargando todas las ligas:', err);
      alert('No se pudieron cargar todas las ligas desde Supabase.');
    } finally {
      setIsLoadingAll(false);
    }
  };

  const handleSwitchToAllView = () => {
    setViewMode('all');
    loadAllLeaguesData();
  };

  const openCreateLeagueModal = () => {
    setEditingLeagueTarget(null);
    setNewName('');
    setNewCountry('');
    setNewSeason('2026-27');
    setNewDisplayOrder(String(leagues.length + 1));
    setNewUcl('4');
    setNewUclQual('0');
    setNewUel('1');
    setNewUelQual('0');
    setNewUecl('1');
    setNewUeclPlayoff('0');
    setNewRelPlayoff('0');
    setNewRel('3');
    setNewTiebreaker('goal_diff');
    setNewFormatType('standard');
    setLeagueModalMode('create');
  };

  const openEditLeagueModal = (leagueOverride?: DomesticLeague) => {
    const target = leagueOverride ?? selectedLeague;
    if (!target) return;
    setEditingLeagueTarget(target);
    setNewName(target.name);
    setNewCountry(target.country);
    setNewSeason(target.season);
    setNewDisplayOrder(String(target.display_order ?? 99));
    setNewUcl(String(target.ucl_spots ?? 0));
    setNewUclQual(String(target.ucl_qual_spots ?? 0));
    setNewUel(String(target.uel_spots ?? 0));
    setNewUelQual(String(target.uel_qual_spots ?? 0));
    setNewUecl(String(target.uecl_spots ?? 0));
    setNewUeclPlayoff(String(target.uecl_playoff_spots ?? 0));
    setNewRelPlayoff(String(target.relegation_playoff_spots ?? 0));
    setNewRel(String(target.relegation_spots ?? 0));
    setNewTiebreaker(target.tiebreaker ?? 'goal_diff');
    setNewFormatType(target.format_type ?? 'standard');
    setLeagueModalMode('edit');
  };

  // Create or Update league in Supabase
  const handleSubmitLeagueModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingLeague) return;
    if (!newName.trim() || !newCountry.trim()) {
      alert('Completá el nombre de la liga y el país.');
      return;
    }

    const payload = {
      name: newName.trim(),
      country: newCountry.trim(),
      season: newSeason.trim() || '2026-27',
      display_order: Math.max(0, Number(newDisplayOrder) || 99),
      format_type: newFormatType,
      ucl_spots: Math.max(0, Number(newUcl) || 0),
      ucl_qual_spots: Math.max(0, Number(newUclQual) || 0),
      uel_spots: Math.max(0, Number(newUel) || 0),
      uel_qual_spots: Math.max(0, Number(newUelQual) || 0),
      uecl_spots: Math.max(0, Number(newUecl) || 0),
      uecl_playoff_spots: Math.max(0, Number(newUeclPlayoff) || 0),
      relegation_playoff_spots: Math.max(0, Number(newRelPlayoff) || 0),
      relegation_spots: Math.max(0, Number(newRel) || 0),
      tiebreaker: newTiebreaker,
    };

    setIsSavingLeague(true);
    try {
      if (leagueModalMode === 'edit' && editingLeagueTarget) {
        const { data, error } = await supabase
          .from('domestic_leagues')
          .update(payload)
          .eq('id', editingLeagueTarget.id)
          .select()
          .single();

        if (error || !data) throw error || new Error('No se pudo actualizar la liga.');
        const updated = data as DomesticLeague;
        setLeagues((prev) =>
          sortLeaguesByPriority(prev.map((l) => (l.id === updated.id ? updated : l)))
        );
        setLeagueModalMode(null);
      } else {
        const { data, error } = await supabase
          .from('domestic_leagues')
          .insert(payload)
          .select()
          .single();

        if (error || !data) throw error || new Error('No se pudo crear la liga.');
        const created = data as DomesticLeague;
        setLeagues((prev) => sortLeaguesByPriority([...prev, created]));
        setSelectedLeagueId(created.id);
        setTeams([]);
        setMatches([]);
        setCurrentRound(1);
        setManualMaxRound(1);
        setScoreDrafts({});
        setLiveMatches({});
        setManualHomeId('');
        setManualAwayId('');
        setViewMode('single');
        setLeagueModalMode(null);
      }
    } catch (err: any) {
      console.error('Error guardando liga:', err);
      alert(`Error guardando liga: ${err?.message || 'desconocido'}`);
    } finally {
      setIsSavingLeague(false);
    }
  };

  // Import fixturedownload.com CSV or JSON directly to Supabase for the selected league
  const handleImportFixtureFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedLeague) return;

    if (matches.length > 0) {
      const ok = confirm(
        `Esta liga ya tiene ${matches.length} partidos cargados en Supabase. ¿Querés reemplazar todo el fixture con "${file.name}"?`
      );
      if (!ok) return;
    }

    setIsImporting(true);
    try {
      const text = await file.text();
      const parsed = parseFixtureDownloadFile(text);

      // 1. If replacing, clear previous matches & teams for this league
      if (matches.length > 0 || teams.length > 0) {
        const { error: delMatchErr } = await supabase
          .from('domestic_league_matches')
          .delete()
          .eq('league_id', selectedLeague.id);
        if (delMatchErr) throw delMatchErr;

        const { error: delTeamErr } = await supabase
          .from('domestic_league_teams')
          .delete()
          .eq('league_id', selectedLeague.id);
        if (delTeamErr) throw delTeamErr;
      }

      // 2. Insert teams in one batch
      const { data: insertedTeams, error: teamsErr } = await supabase
        .from('domestic_league_teams')
        .insert(
          parsed.teamNames.map((name) => ({
            league_id: selectedLeague.id,
            name,
            points_adjustment: 0,
          }))
        )
        .select();

      if (teamsErr || !insertedTeams) throw teamsErr;

      const typedTeams = insertedTeams as DomesticLeagueTeam[];
      const teamIdByName = new Map<string, number>(typedTeams.map((t) => [t.name, t.id]));

      // 3. Insert matches in one batch
      const matchRows = parsed.matches
        .map((m) => {
          const homeId = teamIdByName.get(m.homeTeam);
          const awayId = teamIdByName.get(m.awayTeam);
          if (!homeId || !awayId) return null;
          return {
            league_id: selectedLeague.id,
            round: m.round,
            match_date: m.matchDateIso,
            home_team_id: homeId,
            away_team_id: awayId,
            home_goals: m.homeGoals,
            away_goals: m.awayGoals,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      const { data: insertedMatches, error: matchesErr } = await supabase
        .from('domestic_league_matches')
        .insert(matchRows)
        .select();

      if (matchesErr || !insertedMatches) throw matchesErr;

      const typedMatches = (insertedMatches as DomesticLeagueMatch[]).sort(
        (a, b) => a.round - b.round || a.id - b.id
      );

      setTeams(typedTeams);
      setMatches(typedMatches);
      setScoreDrafts({});
      setCurrentRound(getDefaultActiveRound(typedMatches));
      setManualMaxRound(
        Math.max(1, typedMatches.reduce((max, m) => Math.max(max, m.round), 1))
      );

      const withResults = typedMatches.filter(
        (m) => m.home_goals !== null && m.away_goals !== null
      ).length;
      alert(
        `¡Fixture subido a Supabase!\n${typedTeams.length} clubes y ${typedMatches.length} partidos importados (${withResults} ya con resultado).`
      );
    } catch (err) {
      console.error('Error importando fixture:', err);
      const msg = err instanceof Error ? err.message : 'Error al importar el fixture.';
      alert(msg);
    } finally {
      setIsImporting(false);
    }
  };

  // Persist a single match score change to Supabase (~200 bytes)
  const saveMatchScore = async (
    matchId: number,
    homeGoals: number | null,
    awayGoals: number | null,
    leagueId?: number
  ) => {
    // Optimistic update in both single view and all-leagues cache so standings recalculate immediately
    setMatches((prev) =>
      prev.map((m) =>
        m.id === matchId ? { ...m, home_goals: homeGoals, away_goals: awayGoals } : m
      )
    );
    if (leagueId !== undefined) {
      setAllLeaguesCache((prev) => {
        const entry = prev[leagueId];
        if (!entry) return prev;
        return {
          ...prev,
          [leagueId]: {
            ...entry,
            matches: entry.matches.map((m) =>
              m.id === matchId ? { ...m, home_goals: homeGoals, away_goals: awayGoals } : m
            ),
          },
        };
      });
    }
    setSavingMatchIds((prev) => ({ ...prev, [matchId]: true }));

    const { error } = await supabase
      .from('domestic_league_matches')
      .update({ home_goals: homeGoals, away_goals: awayGoals })
      .eq('id', matchId);

    setSavingMatchIds((prev) => {
      const next = { ...prev };
      delete next[matchId];
      return next;
    });

    if (error) {
      console.error('Error guardando marcador:', error);
      alert('No se pudo guardar el resultado en Supabase.');
    }
  };

  const handleScoreInputChange = (
    match: DomesticLeagueMatch,
    side: 'home' | 'away',
    raw: string
  ) => {
    // Only allow empty or non-negative integers up to 2 digits
    if (raw !== '' && !/^\d{1,2}$/.test(raw)) return;

    // If match is in "En vivo" mode, update local live state ONLY (no Supabase write yet)
    if (liveMatches[match.id]) {
      setLiveMatches((prev) => ({
        ...prev,
        [match.id]: { ...prev[match.id], [side]: raw },
      }));
      return;
    }

    const currentDraft = scoreDrafts[match.id] ?? {
      home: match.home_goals !== null ? String(match.home_goals) : '',
      away: match.away_goals !== null ? String(match.away_goals) : '',
    };
    const nextDraft = { ...currentDraft, [side]: raw };
    setScoreDrafts((prev) => ({ ...prev, [match.id]: nextDraft }));

    // Save automatically when both scores are filled or both cleared
    if (nextDraft.home !== '' && nextDraft.away !== '') {
      saveMatchScore(match.id, Number(nextDraft.home), Number(nextDraft.away), match.league_id);
    } else if (nextDraft.home === '' && nextDraft.away === '') {
      if (match.home_goals !== null || match.away_goals !== null) {
        saveMatchScore(match.id, null, null, match.league_id);
      }
    }
  };

  // Toggle "En vivo" local simulation mode for a match
  const handleToggleLive = (match: DomesticLeagueMatch) => {
    if (liveMatches[match.id]) {
      // Cancel live mode and revert to persisted DB values
      setLiveMatches((prev) => {
        const next = { ...prev };
        delete next[match.id];
        return next;
      });
    } else {
      // Enter live mode initialized with current score (or 0 - 0 if pending)
      setLiveMatches((prev) => ({
        ...prev,
        [match.id]: {
          home: match.home_goals !== null ? String(match.home_goals) : '0',
          away: match.away_goals !== null ? String(match.away_goals) : '0',
        },
      }));
    }
  };

  // Confirm a "En vivo" match score and persist it to Supabase
  const handleConfirmLiveMatch = (match: DomesticLeagueMatch) => {
    const live = liveMatches[match.id];
    if (!live) return;
    if (live.home === '' || live.away === '') {
      alert('Completá ambos goles antes de confirmar el resultado final.');
      return;
    }
    const homeNum = Number(live.home);
    const awayNum = Number(live.away);

    setLiveMatches((prev) => {
      const next = { ...prev };
      delete next[match.id];
      return next;
    });
    setScoreDrafts((prev) => ({
      ...prev,
      [match.id]: { home: String(homeNum), away: String(awayNum) },
    }));
    saveMatchScore(match.id, homeNum, awayNum, match.league_id);
  };

  const handleClearMatchScore = (match: DomesticLeagueMatch) => {
    setScoreDrafts((prev) => {
      const next = { ...prev };
      delete next[match.id];
      return next;
    });
    saveMatchScore(match.id, null, null, match.league_id);
  };

  // Manual Builder: Bulk add clubs (1 per line) to the selected league in Supabase
  const handleAddBulkClubs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLeague || isAddingClubs) return;

    const existingLower = new Set(teams.map((t) => t.name.toLowerCase()));
    const newNames: string[] = [];
    const seen = new Set<string>();

    for (const rawLine of bulkClubsText.split(/\r?\n/)) {
      const cleaned = rawLine.trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      if (existingLower.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      newNames.push(cleaned);
    }

    if (newNames.length === 0) {
      alert('Ingresá al menos un club nuevo (1 por línea).');
      return;
    }

    setIsAddingClubs(true);
    try {
      const { data, error } = await supabase
        .from('domestic_league_teams')
        .insert(
          newNames.map((name) => ({
            league_id: selectedLeague.id,
            name,
            points_adjustment: 0,
          }))
        )
        .select();

      if (error || !data) throw error || new Error('Error agregando clubes.');

      const inserted = data as DomesticLeagueTeam[];
      setTeams((prev) => [...prev, ...inserted].sort((a, b) => a.name.localeCompare(b.name)));
      setBulkClubsText('');
      setShowAddClubsModal(false);
    } catch (err: any) {
      console.error('Error agregando clubes:', err);
      alert(`No se pudieron agregar los clubes: ${err?.message || 'desconocido'}`);
    } finally {
      setIsAddingClubs(false);
    }
  };

  // Manual Builder: Add a single match to the current round in Supabase
  const handleAddManualMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLeague || isAddingMatch) return;

    const homeId = Number(manualHomeId);
    const awayId = Number(manualAwayId);
    if (!homeId || !awayId) {
      alert('Elegí tanto el equipo Local como el Visitante.');
      return;
    }
    if (homeId === awayId) {
      alert('El equipo Local y el Visitante no pueden ser el mismo.');
      return;
    }

    const hasHome = manualHomeGoals.trim() !== '';
    const hasAway = manualAwayGoals.trim() !== '';
    if (hasHome !== hasAway) {
      alert('Completá ambos goles o dejá ambos vacíos para partido pendiente.');
      return;
    }

    const homeGoals = hasHome ? Number(manualHomeGoals) : null;
    const awayGoals = hasAway ? Number(manualAwayGoals) : null;

    setIsAddingMatch(true);
    try {
      const { data, error } = await supabase
        .from('domestic_league_matches')
        .insert({
          league_id: selectedLeague.id,
          round: currentRound,
          match_date: null,
          home_team_id: homeId,
          away_team_id: awayId,
          home_goals: homeGoals,
          away_goals: awayGoals,
        })
        .select()
        .single();

      if (error || !data) throw error || new Error('Error agregando partido.');

      const created = data as DomesticLeagueMatch;
      setMatches((prev) => [...prev, created]);
      setAllLeaguesCache((prev) => {
        const entry = prev[selectedLeague.id];
        if (!entry) return prev;
        return {
          ...prev,
          [selectedLeague.id]: {
            ...entry,
            matches: [...entry.matches, created],
          },
        };
      });
      setManualHomeId('');
      setManualAwayId('');
      setManualHomeGoals('');
      setManualAwayGoals('');
    } catch (err: any) {
      console.error('Error agregando partido manual:', err);
      alert(`No se pudo agregar el partido: ${err?.message || 'desconocido'}`);
    } finally {
      setIsAddingMatch(false);
    }
  };

  // Manual Builder: Delete a match from Supabase
  const handleDeleteManualMatch = async (match: DomesticLeagueMatch) => {
    const homeName = teamsMap.get(match.home_team_id)?.name || 'Local';
    const awayName = teamsMap.get(match.away_team_id)?.name || 'Visitante';
    if (!confirm(`¿Eliminar el partido "${homeName} vs ${awayName}" de la Jornada ${match.round}?`)) {
      return;
    }

    const { error } = await supabase
      .from('domestic_league_matches')
      .delete()
      .eq('id', match.id);

    if (error) {
      console.error('Error eliminando partido:', error);
      alert('No se pudo eliminar el partido en Supabase.');
      return;
    }

    setMatches((prev) => prev.filter((m) => m.id !== match.id));
    setAllLeaguesCache((prev) => {
      const entry = prev[match.league_id];
      if (!entry) return prev;
      return {
        ...prev,
        [match.league_id]: {
          ...entry,
          matches: entry.matches.filter((m) => m.id !== match.id),
        },
      };
    });
  };

  const handleCreateNextRound = () => {
    const nextR = maxRound + 1;
    setManualMaxRound(nextR);
    setCurrentRound(nextR);
  };

  const handleTrimEmptyLastRound = () => {
    const minAllowed = Math.max(1, highestMatchRound);
    if (maxRound <= minAllowed) return;
    const nextMax = maxRound - 1;
    setManualMaxRound(nextMax);
    if (currentRound > nextMax) {
      setCurrentRound(nextMax);
    }
  };

  // Open Edit & Sync Clubs modal
  const openEditClubsModal = () => {
    const drafts: Record<number, { name: string; pointsAdjustment: string }> = {};
    for (const t of teams) {
      drafts[t.id] = {
        name: t.name,
        pointsAdjustment: String(t.points_adjustment ?? 0),
      };
    }
    setClubDrafts(drafts);
    setActiveClubDropdownId(null);
    setShowEditClubsModal(true);
  };

  // Save edited club names and point adjustments to Supabase
  const handleSaveClubs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingClubs) return;

    const updates: { id: number; name: string; points_adjustment: number }[] = [];
    const seenNames = new Set<string>();

    for (const t of teams) {
      const draft = clubDrafts[t.id];
      if (!draft) continue;
      const trimmedName = draft.name.trim();
      if (!trimmedName) {
        alert('Ningún club puede quedar con el nombre vacío.');
        return;
      }
      const lower = trimmedName.toLowerCase();
      if (seenNames.has(lower)) {
        alert(`Hay dos clubes con el mismo nombre: "${trimmedName}".`);
        return;
      }
      seenNames.add(lower);

      const parsedAdj = draft.pointsAdjustment.trim() === '' ? 0 : Number(draft.pointsAdjustment);
      if (!Number.isFinite(parsedAdj) || !Number.isInteger(parsedAdj)) {
        alert(`El ajuste de puntos de "${trimmedName}" debe ser un número entero (ej: 0, -4).`);
        return;
      }

      if (trimmedName !== t.name || parsedAdj !== (t.points_adjustment ?? 0)) {
        updates.push({ id: t.id, name: trimmedName, points_adjustment: parsedAdj });
      }
    }

    if (updates.length === 0) {
      setShowEditClubsModal(false);
      return;
    }

    setIsSavingClubs(true);
    try {
      for (const u of updates) {
        const { error } = await supabase
          .from('domestic_league_teams')
          .update({ name: u.name, points_adjustment: u.points_adjustment })
          .eq('id', u.id);
        if (error) throw error;
      }

      const updateMap = new Map(updates.map((u) => [u.id, u]));
      setTeams((prev) =>
        prev
          .map((t) => {
            const u = updateMap.get(t.id);
            return u ? { ...t, name: u.name, points_adjustment: u.points_adjustment } : t;
          })
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setShowEditClubsModal(false);
    } catch (err) {
      console.error('Error actualizando clubes:', err);
      alert('No se pudieron guardar los cambios de los clubes en Supabase.');
    } finally {
      setIsSavingClubs(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans pb-24 selection:bg-cyan-500 selection:text-slate-950">
      {/* Background glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-linear-to-b from-cyan-500/10 via-indigo-500/5 to-transparent blur-3xl pointer-events-none -z-10" />

      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md sticky top-0 z-40 px-6 md:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">🏆</span>
              <h1 className="text-2xl font-bold tracking-tight text-cyan-400">
                Ligas Europeas <span className="text-white">En Vivo</span>
              </h1>
            </div>
            <p className="text-slate-400 text-sm">
              Tablas de posiciones automáticas conectadas a Supabase con slider de jornadas.
            </p>
          </div>
          <Link
            href="/"
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2 rounded-lg transition font-medium text-sm flex items-center gap-1.5"
          >
            🏠 Menú Principal
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 md:px-8 mt-6">
        {initialError && (
          <div className="mb-4 bg-rose-950/60 border border-rose-500/40 text-rose-200 rounded-xl p-4 text-xs">
            <strong className="font-bold block mb-1">Error leyendo Supabase:</strong>
            <span className="font-mono">{initialError}</span>
          </div>
        )}

        {/* Top Controls Bar */}
        <section className="bg-slate-950 border border-slate-800 rounded-xl p-4 mb-6 shadow-xl flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* View Mode Switcher */}
            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'single'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                📋 Individual
              </button>
              <button
                type="button"
                onClick={handleSwitchToAllView}
                disabled={leagues.length === 0}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                  viewMode === 'all'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                📚 Todas ({leagues.length})
              </button>
            </div>

            {viewMode === 'single' && (
              <>
                <div>
                  <select
                    value={selectedLeagueId ?? ''}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      if (id) handleSelectLeague(id);
                    }}
                    disabled={leagues.length === 0 || isLoadingLeague}
                    className="bg-slate-900 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm font-semibold min-w-56 focus:outline-none focus:border-cyan-500/50"
                  >
                    {leagues.length === 0 ? (
                      <option value="">Sin ligas creadas</option>
                    ) : (
                      leagues.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.display_order !== undefined ? `#${l.display_order} ` : ''}
                          {l.country} — {l.name} ({l.season})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {selectedLeague && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg text-slate-300">
                      {teams.length} clubes
                    </span>
                    <span className="text-xs font-mono bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg text-cyan-300">
                      {playedTotal}/{matches.length} PJ
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'single' ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json,.txt"
                  className="hidden"
                  onChange={handleImportFixtureFile}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!selectedLeague || isImporting}
                  className={`text-xs px-3.5 py-2 rounded-lg transition font-semibold border flex items-center gap-1.5 ${
                    !selectedLeague || isImporting
                      ? 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed'
                      : 'bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-300 border-cyan-500/40 cursor-pointer'
                  }`}
                  title="Subir archivo CSV, JSON (fixturedownload.com) o TXT (openfootball) a Supabase"
                >
                  {isImporting ? '⏳ Subiendo a Supabase...' : '📥 Importar Fixture (CSV / JSON / TXT)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddClubsModal(true)}
                  disabled={!selectedLeague}
                  className={`text-xs px-3.5 py-2 rounded-lg transition font-semibold border ${
                    !selectedLeague
                      ? 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed'
                      : 'bg-teal-600/20 hover:bg-teal-600/35 text-teal-300 border-teal-500/40 cursor-pointer'
                  }`}
                  title="Cargar clubes manualmente (1 por línea) cuando no tengas archivo de fixture"
                >
                  + Clubes
                </button>
                <button
                  type="button"
                  onClick={openEditClubsModal}
                  disabled={!selectedLeague || teams.length === 0}
                  className={`text-xs px-3.5 py-2 rounded-lg transition font-semibold border ${
                    !selectedLeague || teams.length === 0
                      ? 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed'
                      : 'bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 border-indigo-500/40 cursor-pointer'
                  }`}
                  title="Renombrar clubes para sincronizarlos con tu base de datos internacional y ajustar puntos"
                >
                  ✎ Editar Clubes
                </button>
                <button
                  type="button"
                  onClick={() => openEditLeagueModal()}
                  disabled={!selectedLeague}
                  className={`text-xs px-3.5 py-2 rounded-lg transition font-semibold border ${
                    !selectedLeague
                      ? 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 cursor-pointer'
                  }`}
                  title="Editar orden, desempate, zonas de clasificación o descenso de esta liga"
                >
                  ⚙ Zonas / Liga
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={loadAllLeaguesData}
                disabled={isLoadingAll}
                className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3.5 py-2 rounded-lg transition font-semibold cursor-pointer"
              >
                {isLoadingAll ? '⏳ Actualizando...' : '🔄 Actualizar Todas'}
              </button>
            )}
            <button
              type="button"
              onClick={openCreateLeagueModal}
              className="text-xs bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 px-3.5 py-2 rounded-lg transition font-semibold cursor-pointer"
            >
              + Nueva Liga
            </button>
          </div>
        </section>

        {/* ALL LEAGUES STACKED VIEW */}
        {viewMode === 'all' ? (
          isLoadingAll ? (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-sm">
              Cargando todas las ligas desde Supabase...
            </div>
          ) : leagues.length === 0 ? (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-sm">
              No hay ligas creadas todavía.
            </div>
          ) : (
            <div className="space-y-10">
              {leagues.map((league) => {
                const cached = allLeaguesCache[league.id];
                const lTeams = cached?.teams ?? [];
                const lRawMatches = cached?.matches ?? [];
                const lTeamsMap = new Map<number, DomesticLeagueTeam>(lTeams.map((t) => [t.id, t]));

                const lRounds = Array.from(new Set(lRawMatches.map((m) => m.round))).sort(
                  (a, b) => a - b
                );
                const lMinRound = lRounds[0] ?? 1;
                const lMaxRound = lRounds[lRounds.length - 1] ?? 1;
                const lDefaultRound = getDefaultActiveRound(lRawMatches);
                const lRound = allViewRounds[league.id] ?? lDefaultRound;

                const lEffectiveMatches = lRawMatches.map((m) => {
                  const live = liveMatches[m.id];
                  if (!live) return m;
                  const h = live.home !== '' ? Number(live.home) : null;
                  const a = live.away !== '' ? Number(live.away) : null;
                  return {
                    ...m,
                    home_goals: h !== null && a !== null ? h : null,
                    away_goals: h !== null && a !== null ? a : null,
                  };
                });

                const lStandings = computeDomesticStandings(
                  league,
                  lTeams,
                  lEffectiveMatches.filter((m) => m.round <= lRound),
                  lEffectiveMatches
                );

                const lRoundMatches = lRawMatches
                  .filter((m) => m.round === lRound)
                  .sort((a, b) => {
                    const da = a.match_date ? new Date(a.match_date).getTime() : 0;
                    const db = b.match_date ? new Date(b.match_date).getTime() : 0;
                    if (da !== db) return da - db;
                    return a.id - b.id;
                  });

                const lPlayed = lRawMatches.filter(
                  (m) => m.home_goals !== null && m.away_goals !== null
                ).length;
                const lLiveCount = lRoundMatches.filter((m) => liveMatches[m.id]).length;

                const setLeagueRound = (nextR: number) =>
                  setAllViewRounds((prev) => ({ ...prev, [league.id]: nextR }));

                return (
                  <div
                    key={league.id}
                    className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 shadow-2xl"
                  >
                    {/* League Header */}
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-4 mb-5 border-b border-slate-800">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 font-bold">
                            #{league.display_order ?? '—'}
                          </span>
                          <h2 className="text-xl font-bold text-white">
                            {league.country} — {league.name}{' '}
                            <span className="text-slate-500 font-normal text-sm">{league.season}</span>
                          </h2>
                          {lLiveCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
                              🔴 {lLiveCount} en vivo
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Hasta <span className="text-cyan-400 font-semibold">Jornada {lRound}</span> • {lTeams.length} clubes • {lPlayed}/{lRawMatches.length} PJ •{' '}
                          {league.tiebreaker === 'h2h' ? 'Pts > H2H > Dif. > GF' : 'Pts > Dif. > GF'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {lRound !== lDefaultRound && lRounds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setLeagueRound(lDefaultRound)}
                            className="text-xs bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/30 px-2.5 py-1.5 rounded-lg transition cursor-pointer font-medium"
                          >
                            ↺ J{lDefaultRound}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditLeagueModal(league)}
                          className="text-xs bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-3 py-1.5 rounded-lg transition cursor-pointer font-medium"
                        >
                          ⚙ Orden / Zonas
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setViewMode('single');
                            handleSelectLeague(league.id);
                          }}
                          className="text-xs bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-300 border border-cyan-500/40 px-3 py-1.5 rounded-lg transition cursor-pointer font-semibold"
                        >
                          Vista individual →
                        </button>
                      </div>
                    </div>

                    {lStandings.length === 0 ? (
                      <div className="text-center py-6 text-slate-500 text-xs italic bg-slate-900/30 rounded-lg border border-dashed border-slate-800">
                        Sin fixture cargado aún. Hacé clic en &quot;Vista individual →&quot; para importar el CSV/TXT.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                        {/* LEFT: Standings Table */}
                        <div className="xl:col-span-7">
                          <div className="overflow-x-auto rounded-lg border border-slate-800">
                            <table className="w-full text-left border-collapse text-xs sm:text-sm">
                              <thead>
                                <tr className="bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                                  <th className="p-2.5 text-center w-10">P°</th>
                                  <th className="p-2.5 text-center w-12">Δ</th>
                                  <th className="p-2.5">Club</th>
                                  <th className="p-2.5 text-center w-10">G</th>
                                  <th className="p-2.5 text-center w-10">W</th>
                                  <th className="p-2.5 text-center w-10">D</th>
                                  <th className="p-2.5 text-center w-10">L</th>
                                  <th className="p-2.5 text-center w-11">GF</th>
                                  <th className="p-2.5 text-center w-11">GA</th>
                                  <th className="p-2.5 text-center w-12">Dif.</th>
                                  <th className="p-2.5 text-center w-12">Pts</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/50">
                                {lStandings.map((row) => (
                                  <tr
                                    key={row.teamId}
                                    className={`hover:bg-slate-900/40 transition-colors ${
                                      row.clinchBadge ? CLINCH_ROW_TINT[row.clinchBadge.tone] : ''
                                    }`}
                                  >
                                    <td className="p-2 text-center">
                                      <span
                                        className={`inline-flex items-center justify-center w-7 h-6 rounded border font-mono text-xs font-bold ${ZONE_STYLE[row.zone]}`}
                                      >
                                        {row.pos}
                                      </span>
                                    </td>
                                    <td className="p-2 text-center font-mono text-[11px]">
                                      {row.posDelta !== null && row.posDelta > 0 ? (
                                        <span className="text-emerald-400 font-bold">▲{row.posDelta}</span>
                                      ) : row.posDelta !== null && row.posDelta < 0 ? (
                                        <span className="text-rose-400 font-bold">▼{Math.abs(row.posDelta)}</span>
                                      ) : (
                                        <span className="text-slate-600">—</span>
                                      )}
                                    </td>
                                    <td className="p-2 font-semibold text-slate-100">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span>{row.name}</span>
                                        {row.pointsAdjustment !== 0 && (
                                          <span className="text-[10px] font-mono text-amber-400">
                                            ({row.pointsAdjustment > 0 ? `+${row.pointsAdjustment}` : row.pointsAdjustment})
                                          </span>
                                        )}
                                        {row.clinchBadge && (
                                          <span
                                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${CLINCH_BADGE_STYLE[row.clinchBadge.tone]}`}
                                            title="Clasificación / posición matemáticamente asegurada"
                                          >
                                            {row.clinchBadge.label}
                                          </span>
                                        )}
                                        {row.hasH2hTiebreak && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setH2hModalDetails(
                                                computeH2hTiebreakDetails(
                                                  league.name,
                                                  lStandings,
                                                  lEffectiveMatches.filter((m) => m.round <= lRound),
                                                  lEffectiveMatches,
                                                  row.pts
                                                )
                                              )
                                            }
                                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/35 cursor-pointer whitespace-nowrap transition"
                                            title="Ver mini-tabla y partidos del desempate H2H"
                                          >
                                            H2H
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                    <td className="p-2 text-center font-mono font-bold text-slate-200">{row.g}</td>
                                    <td className="p-2 text-center font-mono text-slate-300">{row.w}</td>
                                    <td className="p-2 text-center font-mono text-slate-400">{row.d}</td>
                                    <td className="p-2 text-center font-mono text-slate-400">{row.l}</td>
                                    <td className="p-2 text-center font-mono text-slate-300">{row.gf}</td>
                                    <td className="p-2 text-center font-mono text-slate-300">{row.ga}</td>
                                    <td
                                      className={`p-2 text-center font-mono font-semibold ${
                                        row.dif > 0
                                          ? 'text-emerald-400'
                                          : row.dif < 0
                                            ? 'text-rose-400'
                                            : 'text-slate-400'
                                      }`}
                                    >
                                      {row.dif > 0 ? `+${row.dif}` : row.dif}
                                    </td>
                                    <td className="p-2 text-center font-mono font-extrabold text-white text-sm">
                                      {row.pts}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* RIGHT: Matchday Slider + Quick Score & Live Editor */}
                        <div className="xl:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-4">
                          <div className="pb-3 mb-3 border-b border-slate-800">
                            <div className="flex justify-between items-center gap-2 mb-2.5">
                              <button
                                type="button"
                                disabled={lRound <= lMinRound}
                                onClick={() => setLeagueRound(Math.max(lMinRound, lRound - 1))}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-xs font-bold text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                              >
                                ←
                              </button>
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={lRound}
                                  onChange={(e) => setLeagueRound(Number(e.target.value))}
                                  className="bg-slate-900 border border-slate-700 text-cyan-300 font-bold text-xs rounded-lg px-2.5 py-1 focus:outline-none"
                                >
                                  {lRounds.map((r) => (
                                    <option key={r} value={r}>
                                      Jornada {r}
                                    </option>
                                  ))}
                                </select>
                                <span className="text-[11px] font-mono text-slate-500">/ {lMaxRound}</span>
                              </div>
                              <button
                                type="button"
                                disabled={lRound >= lMaxRound}
                                onClick={() => setLeagueRound(Math.min(lMaxRound, lRound + 1))}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-xs font-bold text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                              >
                                →
                              </button>
                            </div>
                            <input
                              type="range"
                              min={lMinRound}
                              max={lMaxRound}
                              value={lRound}
                              onChange={(e) => setLeagueRound(Number(e.target.value))}
                              className="w-full accent-cyan-400 cursor-pointer"
                            />
                          </div>

                          <div className="space-y-2">
                            {lRoundMatches.map((m) => {
                              const homeName = lTeamsMap.get(m.home_team_id)?.name || `#${m.home_team_id}`;
                              const awayName = lTeamsMap.get(m.away_team_id)?.name || `#${m.away_team_id}`;
                              const live = liveMatches[m.id];
                              const isLive = !!live;
                              const draft = scoreDrafts[m.id];
                              const homeVal = isLive
                                ? live.home
                                : draft
                                  ? draft.home
                                  : m.home_goals !== null
                                    ? String(m.home_goals)
                                    : '';
                              const awayVal = isLive
                                ? live.away
                                : draft
                                  ? draft.away
                                  : m.away_goals !== null
                                    ? String(m.away_goals)
                                    : '';
                              const isPlayed = m.home_goals !== null && m.away_goals !== null;
                              const isSaving = !!savingMatchIds[m.id];
                              const dispHomeNum = homeVal !== '' ? Number(homeVal) : null;
                              const dispAwayNum = awayVal !== '' ? Number(awayVal) : null;
                              const hasDispScore = dispHomeNum !== null && dispAwayNum !== null;

                              return (
                                <div
                                  key={m.id}
                                  className={`rounded-xl border px-3 py-2 transition-colors ${
                                    isLive
                                      ? 'bg-rose-950/20 border-rose-500/50'
                                      : isPlayed
                                        ? 'bg-slate-900/60 border-slate-800'
                                        : 'bg-slate-900/25 border-slate-800/70'
                                  }`}
                                >
                                  <div className="flex justify-between items-center text-[10px] text-slate-500 mb-1 gap-2">
                                    <span className="font-mono">{formatMatchDate(m.match_date)}</span>
                                    <div className="flex items-center gap-1.5">
                                      {isLive ? (
                                        <>
                                          <span className="text-rose-400 font-bold animate-pulse">● EN VIVO</span>
                                          <button
                                            type="button"
                                            onClick={() => handleConfirmLiveMatch(m)}
                                            className="px-1.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 font-semibold cursor-pointer"
                                          >
                                            ✓ Confirmar
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleToggleLive(m)}
                                            className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700 cursor-pointer"
                                          >
                                            ✕
                                          </button>
                                        </>
                                      ) : isSaving ? (
                                        <span className="text-cyan-400">Guardando...</span>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => handleToggleLive(m)}
                                            className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 hover:border-rose-500/30 transition cursor-pointer"
                                          >
                                            🔴 En vivo
                                          </button>
                                          {isPlayed ? (
                                            <>
                                              <span className="text-emerald-400">✓</span>
                                              <button
                                                type="button"
                                                onClick={() => handleClearMatchScore(m)}
                                                className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                                title="Borrar marcador"
                                              >
                                                ✕
                                              </button>
                                            </>
                                          ) : (
                                            <span>Pendiente</span>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                    <span
                                      className={`text-right text-xs truncate ${
                                        hasDispScore && dispHomeNum! > dispAwayNum!
                                          ? 'font-bold text-white'
                                          : 'text-slate-300'
                                      }`}
                                      title={homeName}
                                    >
                                      {homeName}
                                    </span>

                                    <div className="flex items-center gap-1">
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={2}
                                        value={homeVal}
                                        onChange={(e) => handleScoreInputChange(m, 'home', e.target.value)}
                                        placeholder="-"
                                        className={`w-8 h-7 text-center font-mono font-bold text-xs bg-slate-950 border rounded-md text-white focus:outline-none ${
                                          isLive
                                            ? 'border-rose-500/60 focus:border-rose-400'
                                            : 'border-slate-700 focus:border-cyan-400'
                                        }`}
                                      />
                                      <span className="text-slate-600 font-bold text-xs">-</span>
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={2}
                                        value={awayVal}
                                        onChange={(e) => handleScoreInputChange(m, 'away', e.target.value)}
                                        placeholder="-"
                                        className={`w-8 h-7 text-center font-mono font-bold text-xs bg-slate-950 border rounded-md text-white focus:outline-none ${
                                          isLive
                                            ? 'border-rose-500/60 focus:border-rose-400'
                                            : 'border-slate-700 focus:border-cyan-400'
                                        }`}
                                      />
                                    </div>

                                    <span
                                      className={`text-left text-xs truncate ${
                                        hasDispScore && dispAwayNum! > dispHomeNum!
                                          ? 'font-bold text-white'
                                          : 'text-slate-300'
                                      }`}
                                      title={awayName}
                                    >
                                      {awayName}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : /* Main Content: Standings (Left) + Matchday Slider (Right) */
        isLoadingLeague ? (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-sm">
            Cargando datos de la liga...
          </div>
        ) : !selectedLeague ? (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-sm">
            No hay ligas creadas todavía. Usá &quot;+ Nueva Liga&quot; para comenzar.
          </div>
        ) : teams.length === 0 && matches.length === 0 ? (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-12 text-center shadow-xl">
            <span className="text-4xl block mb-3">📅</span>
            <h2 className="text-lg font-bold text-white mb-1">
              {selectedLeague.name} ({selectedLeague.season}) sin fixture ni clubes
            </h2>
            <p className="text-slate-400 text-sm max-w-lg mx-auto mb-5">
              Podés subir un archivo (<span className="font-mono text-slate-300">CSV / JSON / TXT</span>) o cargar los clubes manualmente para ir armando las jornadas semana a semana.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
                className="bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
              >
                {isImporting ? '⏳ Subiendo...' : '📥 Subir Fixture CSV / JSON / TXT'}
              </button>
              <button
                type="button"
                onClick={() => setShowAddClubsModal(true)}
                className="bg-teal-600/20 hover:bg-teal-600/35 text-teal-300 border border-teal-500/40 text-sm font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
              >
                + Cargar Clubes Manualmente
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT: Standings Table */}
            <section className="xl:col-span-7 bg-slate-950 border border-slate-800 rounded-xl p-5 shadow-xl">
              <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-800 gap-2 flex-wrap">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    {selectedLeague.name}{' '}
                    <span className="text-slate-500 font-normal text-sm">{selectedLeague.season}</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Mostrando tabla hasta <span className="text-cyan-400 font-semibold">Jornada {currentRound}</span> •{' '}
                    {selectedLeague.tiebreaker === 'h2h' ? 'Pts > H2H > Dif. > GF' : 'Pts > Dif. > GF'}
                    {liveCountInRound > 0 && (
                      <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
                        🔴 {liveCountInRound} en vivo (sin guardar)
                      </span>
                    )}
                  </p>
                </div>
                {currentRound !== defaultActiveRound && (
                  <button
                    type="button"
                    onClick={() => setCurrentRound(defaultActiveRound)}
                    className="text-xs bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/30 px-2.5 py-1 rounded-lg transition cursor-pointer font-medium"
                  >
                    ↺ Volver a Jornada {defaultActiveRound}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                      <th className="p-2.5 text-center w-10">P°</th>
                      <th className="p-2.5 text-center w-12" title="Cambio respecto a la jornada anterior">
                        Δ
                      </th>
                      <th className="p-2.5">Club</th>
                      <th className="p-2.5 text-center w-10">G</th>
                      <th className="p-2.5 text-center w-10">W</th>
                      <th className="p-2.5 text-center w-10">D</th>
                      <th className="p-2.5 text-center w-10">L</th>
                      <th className="p-2.5 text-center w-11">GF</th>
                      <th className="p-2.5 text-center w-11">GA</th>
                      <th className="p-2.5 text-center w-12">Dif.</th>
                      <th className="p-2.5 text-center w-12">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {standings.map((row) => (
                      <tr
                        key={row.teamId}
                        className={`hover:bg-slate-900/40 transition-colors ${
                          row.clinchBadge ? CLINCH_ROW_TINT[row.clinchBadge.tone] : ''
                        }`}
                      >
                        <td className="p-2 text-center">
                          <span
                            className={`inline-flex items-center justify-center w-7 h-6 rounded border font-mono text-xs font-bold ${ZONE_STYLE[row.zone]}`}
                          >
                            {row.pos}
                          </span>
                        </td>
                        <td className="p-2 text-center font-mono text-[11px]">
                          {row.posDelta !== null && row.posDelta > 0 ? (
                            <span
                              className="text-emerald-400 font-bold whitespace-nowrap"
                              title={`Subió ${row.posDelta} ${row.posDelta === 1 ? 'puesto' : 'puestos'}`}
                            >
                              ▲{row.posDelta}
                            </span>
                          ) : row.posDelta !== null && row.posDelta < 0 ? (
                            <span
                              className="text-rose-400 font-bold whitespace-nowrap"
                              title={`Bajó ${Math.abs(row.posDelta)} ${Math.abs(row.posDelta) === 1 ? 'puesto' : 'puestos'}`}
                            >
                              ▼{Math.abs(row.posDelta)}
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="p-2 font-semibold text-slate-100">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{row.name}</span>
                            {row.pointsAdjustment !== 0 && (
                              <span className="text-[10px] font-mono text-amber-400">
                                ({row.pointsAdjustment > 0 ? `+${row.pointsAdjustment}` : row.pointsAdjustment})
                              </span>
                            )}
                            {row.clinchBadge && (
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${CLINCH_BADGE_STYLE[row.clinchBadge.tone]}`}
                                title="Clasificación / posición matemáticamente asegurada"
                              >
                                {row.clinchBadge.label}
                              </span>
                            )}
                            {row.hasH2hTiebreak && (
                              <button
                                type="button"
                                onClick={() =>
                                  setH2hModalDetails(
                                    computeH2hTiebreakDetails(
                                      selectedLeague.name,
                                      standings,
                                      effectiveMatches.filter((m) => m.round <= currentRound),
                                      effectiveMatches,
                                      row.pts
                                    )
                                  )
                                }
                                className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/35 cursor-pointer whitespace-nowrap transition"
                                title="Ver mini-tabla y partidos del desempate H2H"
                              >
                                H2H
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-2 text-center font-mono font-bold text-slate-200">{row.g}</td>
                        <td className="p-2 text-center font-mono text-slate-300">{row.w}</td>
                        <td className="p-2 text-center font-mono text-slate-400">{row.d}</td>
                        <td className="p-2 text-center font-mono text-slate-400">{row.l}</td>
                        <td className="p-2 text-center font-mono text-slate-300">{row.gf}</td>
                        <td className="p-2 text-center font-mono text-slate-300">{row.ga}</td>
                        <td
                          className={`p-2 text-center font-mono font-semibold ${
                            row.dif > 0
                              ? 'text-emerald-400'
                              : row.dif < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {row.dif > 0 ? `+${row.dif}` : row.dif}
                        </td>
                        <td className="p-2 text-center font-mono font-extrabold text-white text-sm">
                          {row.pts}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Zones legend */}
              <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-slate-400">
                {selectedLeague.format_type === 'split' ? (
                  <>
                    {(selectedLeague.ucl_qual_spots ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-blue-500/40 border border-blue-500/60" />
                        Grupo Campeonato ({selectedLeague.ucl_qual_spots})
                      </span>
                    )}
                    {(selectedLeague.uecl_playoff_spots ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-emerald-500/40 border border-emerald-500/60" />
                        Grupo Medio / Play-off ({selectedLeague.uecl_playoff_spots})
                      </span>
                    )}
                    {(selectedLeague.relegation_playoff_spots ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-orange-500/40 border border-orange-500/60" />
                        Grupo Descenso ({selectedLeague.relegation_playoff_spots})
                      </span>
                    )}
                    {selectedLeague.relegation_spots > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-rose-500/40 border border-rose-500/60" />
                        Descenso Directo ({selectedLeague.relegation_spots})
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    {selectedLeague.ucl_spots > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-cyan-500/40 border border-cyan-500/60" />
                        UCL Fase Liga ({selectedLeague.ucl_spots})
                      </span>
                    )}
                    {(selectedLeague.ucl_qual_spots ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-blue-500/40 border border-blue-500/60" />
                        UCL Previas ({selectedLeague.ucl_qual_spots})
                      </span>
                    )}
                    {selectedLeague.uel_spots > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-purple-500/40 border border-purple-500/60" />
                        UEL Fase Liga ({selectedLeague.uel_spots})
                      </span>
                    )}
                    {(selectedLeague.uel_qual_spots ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-violet-500/40 border border-violet-500/60" />
                        UEL Previas ({selectedLeague.uel_qual_spots})
                      </span>
                    )}
                    {selectedLeague.uecl_spots > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-fuchsia-500/40 border border-fuchsia-500/60" />
                        Conference League ({selectedLeague.uecl_spots})
                      </span>
                    )}
                    {(selectedLeague.uecl_playoff_spots ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-emerald-500/40 border border-emerald-500/60" />
                        Play-off UECL ({selectedLeague.uecl_playoff_spots})
                      </span>
                    )}
                    {(selectedLeague.relegation_playoff_spots ?? 0) > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-orange-500/40 border border-orange-500/60" />
                        Play-off Descenso ({selectedLeague.relegation_playoff_spots})
                      </span>
                    )}
                    {selectedLeague.relegation_spots > 0 && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded bg-rose-500/40 border border-rose-500/60" />
                        Descenso ({selectedLeague.relegation_spots})
                      </span>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* RIGHT: Matchday Slider & Live Score Editor */}
            <section className="xl:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-5 shadow-xl xl:sticky xl:top-24">
              {/* Round Slider Controls */}
              <div className="pb-4 mb-4 border-b border-slate-800">
                <div className="flex justify-between items-center gap-2 mb-3">
                  <button
                    type="button"
                    disabled={currentRound <= minRound}
                    onClick={() => setCurrentRound((r) => Math.max(minRound, r - 1))}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-xs font-bold text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                  >
                    ← Anterior
                  </button>

                  <div className="flex items-center gap-2">
                    <select
                      value={currentRound}
                      onChange={(e) => setCurrentRound(Number(e.target.value))}
                      className="bg-slate-900 border border-slate-700 text-cyan-300 font-bold text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:border-cyan-500/50"
                    >
                      {availableRounds.map((r) => (
                        <option key={r} value={r}>
                          Jornada {r}
                        </option>
                      ))}
                    </select>
                    <span className="text-xs font-mono text-slate-500">/ {maxRound}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentRound >= maxRound}
                      onClick={() => setCurrentRound((r) => Math.min(maxRound, r + 1))}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-xs font-bold text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Siguiente →
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateNextRound}
                      className="px-2.5 py-1.5 rounded-lg bg-teal-600/20 hover:bg-teal-600/35 text-teal-300 border border-teal-500/40 text-xs font-bold cursor-pointer"
                      title={`Crear y pasar a Jornada ${maxRound + 1}`}
                    >
                      + J{maxRound + 1}
                    </button>
                    {maxRound > Math.max(1, highestMatchRound) && (
                      <button
                        type="button"
                        onClick={handleTrimEmptyLastRound}
                        className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 hover:border-rose-500/30 text-xs font-bold cursor-pointer"
                        title={`Quitar jornada vacía ${maxRound}`}
                      >
                        −
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="range"
                  min={minRound}
                  max={maxRound}
                  value={currentRound}
                  onChange={(e) => setCurrentRound(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              {/* Matchday Matches List */}
              <div className="space-y-2.5">
                {roundMatches.map((m) => {
                  const homeName = teamsMap.get(m.home_team_id)?.name || `#${m.home_team_id}`;
                  const awayName = teamsMap.get(m.away_team_id)?.name || `#${m.away_team_id}`;
                  const live = liveMatches[m.id];
                  const isLive = !!live;
                  const draft = scoreDrafts[m.id];
                  const homeVal = isLive
                    ? live.home
                    : draft
                      ? draft.home
                      : m.home_goals !== null
                        ? String(m.home_goals)
                        : '';
                  const awayVal = isLive
                    ? live.away
                    : draft
                      ? draft.away
                      : m.away_goals !== null
                        ? String(m.away_goals)
                        : '';
                  const isPlayed = m.home_goals !== null && m.away_goals !== null;
                  const isSaving = !!savingMatchIds[m.id];
                  const dispHomeNum = homeVal !== '' ? Number(homeVal) : null;
                  const dispAwayNum = awayVal !== '' ? Number(awayVal) : null;
                  const hasDispScore = dispHomeNum !== null && dispAwayNum !== null;

                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border px-3 py-2.5 transition-colors ${
                        isLive
                          ? 'bg-rose-950/20 border-rose-500/50 shadow-[0_0_15px_rgba(244,63,94,0.1)]'
                          : isPlayed
                            ? 'bg-slate-900/60 border-slate-800'
                            : 'bg-slate-900/25 border-slate-800/70'
                      }`}
                    >
                      <div className="flex justify-between items-center text-[10px] text-slate-500 mb-1.5 gap-2">
                        <span className="font-mono">{formatMatchDate(m.match_date)}</span>
                        <div className="flex items-center gap-1.5">
                          {isLive ? (
                            <>
                              <span className="text-rose-400 font-bold animate-pulse">● EN VIVO</span>
                              <button
                                type="button"
                                onClick={() => handleConfirmLiveMatch(m)}
                                className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 font-semibold cursor-pointer"
                                title="Confirmar y guardar resultado final en Supabase"
                              >
                                ✓ Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleLive(m)}
                                className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700 cursor-pointer"
                                title="Cancelar modo en vivo sin guardar"
                              >
                                ✕
                              </button>
                            </>
                          ) : isSaving ? (
                            <span className="text-cyan-400">Guardando...</span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleLive(m)}
                                className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 hover:border-rose-500/30 transition cursor-pointer"
                                title="Activar modo En vivo (actualiza la tabla localmente sin guardar en Supabase hasta confirmar)"
                              >
                                🔴 En vivo
                              </button>
                              {isPlayed ? (
                                <>
                                  <span className="text-emerald-400">✓</span>
                                  <button
                                    type="button"
                                    onClick={() => handleClearMatchScore(m)}
                                    className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                    title="Borrar marcador"
                                  >
                                    ✕
                                  </button>
                                </>
                              ) : (
                                <span>Pendiente</span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteManualMatch(m)}
                                className="text-slate-600 hover:text-rose-400 cursor-pointer ml-0.5"
                                title="Eliminar partido de esta jornada"
                              >
                                🗑
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <span
                          className={`text-right text-xs sm:text-sm truncate ${
                            hasDispScore && dispHomeNum! > dispAwayNum!
                              ? 'font-bold text-white'
                              : 'text-slate-300'
                          }`}
                          title={homeName}
                        >
                          {homeName}
                        </span>

                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            value={homeVal}
                            onChange={(e) => handleScoreInputChange(m, 'home', e.target.value)}
                            placeholder="-"
                            className={`w-9 h-8 text-center font-mono font-bold text-sm bg-slate-950 border rounded-lg text-white focus:outline-none ${
                              isLive
                                ? 'border-rose-500/60 focus:border-rose-400'
                                : 'border-slate-700 focus:border-cyan-400'
                            }`}
                          />
                          <span className="text-slate-600 font-bold text-xs">-</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            value={awayVal}
                            onChange={(e) => handleScoreInputChange(m, 'away', e.target.value)}
                            placeholder="-"
                            className={`w-9 h-8 text-center font-mono font-bold text-sm bg-slate-950 border rounded-lg text-white focus:outline-none ${
                              isLive
                                ? 'border-rose-500/60 focus:border-rose-400'
                                : 'border-slate-700 focus:border-cyan-400'
                            }`}
                          />
                        </div>

                        <span
                          className={`text-left text-xs sm:text-sm truncate ${
                            hasDispScore && dispAwayNum! > dispHomeNum!
                              ? 'font-bold text-white'
                              : 'text-slate-300'
                          }`}
                          title={awayName}
                        >
                          {awayName}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {roundMatches.length === 0 && (
                  <div className="text-center py-4 text-slate-500 text-xs italic bg-slate-900/20 rounded-lg border border-dashed border-slate-800">
                    Todavía no hay partidos en la Jornada {currentRound}. Agregalos abajo.
                  </div>
                )}
              </div>

              {/* Manual Match Builder (Option B) */}
              {teams.length >= 2 && (() => {
                const usedInThisRound = new Set<number>();
                roundMatches.forEach((rm) => {
                  usedInThisRound.add(rm.home_team_id);
                  usedInThisRound.add(rm.away_team_id);
                });

                return (
                  <form
                    onSubmit={handleAddManualMatch}
                    className="mt-4 pt-4 border-t border-slate-800 space-y-2.5"
                  >
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                        + Agregar partido a Jornada {currentRound}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {teams.length - usedInThisRound.size} clubes libres en esta fecha
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={manualHomeId}
                        onChange={(e) => setManualHomeId(e.target.value)}
                        className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-teal-500/50"
                      >
                        <option value="">Elegir Local...</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                            {usedInThisRound.has(t.id) ? ' (ya jugó)' : ''}
                          </option>
                        ))}
                      </select>

                      <select
                        value={manualAwayId}
                        onChange={(e) => setManualAwayId(e.target.value)}
                        className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-teal-500/50"
                      >
                        <option value="">Elegir Visitante...</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                            {usedInThisRound.has(t.id) ? ' (ya jugó)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500 uppercase">Marcador (opc.):</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={2}
                          value={manualHomeGoals}
                          onChange={(e) => {
                            if (e.target.value === '' || /^\d{1,2}$/.test(e.target.value)) {
                              setManualHomeGoals(e.target.value);
                            }
                          }}
                          placeholder="-"
                          className="w-8 h-7 text-center font-mono text-xs bg-slate-900 border border-slate-700 rounded text-white focus:outline-none focus:border-teal-400"
                        />
                        <span className="text-slate-600 text-xs font-bold">-</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={2}
                          value={manualAwayGoals}
                          onChange={(e) => {
                            if (e.target.value === '' || /^\d{1,2}$/.test(e.target.value)) {
                              setManualAwayGoals(e.target.value);
                            }
                          }}
                          placeholder="-"
                          className="w-8 h-7 text-center font-mono text-xs bg-slate-900 border border-slate-700 rounded text-white focus:outline-none focus:border-teal-400"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isAddingMatch || !manualHomeId || !manualAwayId}
                        className="text-xs bg-teal-600 hover:bg-teal-500 disabled:opacity-40 text-white font-bold px-3.5 py-1.5 rounded-lg transition cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isAddingMatch ? 'Guardando...' : '+ Agregar'}
                      </button>
                    </div>
                  </form>
                );
              })()}
            </section>
          </div>
        )}
      </main>

      {/* Modal: Desempate por Enfrentamientos Directos (H2H) */}
      {h2hModalDetails && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setH2hModalDetails(null)}
        >
          <div
            className="bg-slate-950 border border-indigo-500/40 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start gap-3 p-5 pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  Desempate H2H • {h2hModalDetails.tiedPoints} pts
                </span>
                <h3 className="text-lg font-bold text-white mt-1.5">
                  {h2hModalDetails.leagueName} — Mini-tabla entre empatados
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setH2hModalDetails(null)}
                className="text-slate-500 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-5 flex-1">
              {/* Mini-table */}
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                      <th className="p-2 text-center w-8">#</th>
                      <th className="p-2">Club</th>
                      <th className="p-2 text-center w-9">PJ</th>
                      <th className="p-2 text-center w-9">W</th>
                      <th className="p-2 text-center w-9">D</th>
                      <th className="p-2 text-center w-9">L</th>
                      <th className="p-2 text-center w-9">GF</th>
                      <th className="p-2 text-center w-9">GA</th>
                      <th className="p-2 text-center w-10">Dif</th>
                      <th className="p-2 text-center w-10">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {h2hModalDetails.miniTable.map((row, idx) => (
                      <tr key={row.teamId} className="hover:bg-slate-900/40">
                        <td className="p-2 text-center font-mono text-indigo-300 font-bold">
                          {idx + 1}
                        </td>
                        <td className="p-2 font-semibold text-white">{row.name}</td>
                        <td className="p-2 text-center font-mono text-slate-300">{row.g}</td>
                        <td className="p-2 text-center font-mono text-slate-300">{row.w}</td>
                        <td className="p-2 text-center font-mono text-slate-400">{row.d}</td>
                        <td className="p-2 text-center font-mono text-slate-400">{row.l}</td>
                        <td className="p-2 text-center font-mono text-slate-300">{row.gf}</td>
                        <td className="p-2 text-center font-mono text-slate-300">{row.ga}</td>
                        <td
                          className={`p-2 text-center font-mono font-semibold ${
                            row.dif > 0
                              ? 'text-emerald-400'
                              : row.dif < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {row.dif > 0 ? `+${row.dif}` : row.dif}
                        </td>
                        <td className="p-2 text-center font-mono font-extrabold text-indigo-300">
                          {row.pts}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Played matches between tied teams */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Partidos disputados entre sí ({h2hModalDetails.playedMatches.length})
                </h4>
                <div className="space-y-1.5">
                  {h2hModalDetails.playedMatches.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs"
                    >
                      <span className="text-[10px] font-mono text-slate-500 w-8">J{m.round}</span>
                      <span
                        className={`flex-1 text-right truncate ${
                          m.homeGoals! > m.awayGoals! ? 'font-bold text-white' : 'text-slate-300'
                        }`}
                      >
                        {m.homeName}
                      </span>
                      <span className="font-mono font-bold text-white bg-slate-950 border border-slate-700 px-2.5 py-0.5 rounded">
                        {m.homeGoals} - {m.awayGoals}
                      </span>
                      <span
                        className={`flex-1 text-left truncate ${
                          m.awayGoals! > m.homeGoals! ? 'font-bold text-white' : 'text-slate-300'
                        }`}
                      >
                        {m.awayName}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pending matches between tied teams */}
              {h2hModalDetails.pendingMatches.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Cruces pendientes entre sí ({h2hModalDetails.pendingMatches.length})
                  </h4>
                  <div className="space-y-1">
                    {h2hModalDetails.pendingMatches.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 bg-slate-900/25 border border-slate-800/60 border-dashed rounded-lg px-3 py-1.5 text-[11px] text-slate-400"
                      >
                        <span className="text-[10px] font-mono text-slate-500 w-8">J{m.round}</span>
                        <span className="flex-1 text-right truncate">{m.homeName}</span>
                        <span className="font-mono text-slate-600 px-2">vs</span>
                        <span className="flex-1 text-left truncate">{m.awayName}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cargar Clubes Manualmente (1 por línea) */}
      {showAddClubsModal && selectedLeague && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAddClubsModal(false)}
        >
          <div
            className="bg-slate-950 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-white">
                  Cargar Clubes — {selectedLeague.name}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pegá o escribí un club por línea. Los duplicados se ignoran automáticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddClubsModal(false)}
                className="text-slate-500 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddBulkClubs} className="space-y-4">
              <textarea
                rows={12}
                autoFocus
                value={bulkClubsText}
                onChange={(e) => setBulkClubsText(e.target.value)}
                placeholder={'Legia Warszawa\nLech Poznań\nRaków Częstochowa\nJagiellonia Białystok\n...'}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-teal-500/50 font-sans"
              />

              <div className="flex justify-between items-center pt-2 border-t border-slate-800">
                <span className="text-xs text-slate-500">
                  {bulkClubsText.split(/\r?\n/).filter((l) => l.trim() !== '').length} líneas ingresadas
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddClubsModal(false)}
                    className="text-xs bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-4 py-2 rounded-lg cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isAddingClubs}
                    className="text-xs bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg cursor-pointer"
                  >
                    {isAddingClubs ? 'Guardando...' : 'Guardar Clubes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar y Sincronizar Clubes */}
      {showEditClubsModal && selectedLeague && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowEditClubsModal(false)}
        >
          <div
            className="bg-slate-950 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start gap-3 p-5 pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-white">
                  Editar y Sincronizar Clubes — {selectedLeague.name}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Renombrá los clubes para que coincidan con tu catálogo internacional (se actualiza en toda la tabla y todas las jornadas).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditClubsModal(false)}
                className="text-slate-500 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveClubs} className="flex flex-col flex-1 min-h-0">
              <div className="overflow-y-auto p-5 space-y-2.5 flex-1">
                {teams.map((t) => {
                  const draft = clubDrafts[t.id] ?? {
                    name: t.name,
                    pointsAdjustment: String(t.points_adjustment ?? 0),
                  };
                  const isSynced = internationalNameSet.has(draft.name.trim().toLowerCase());
                  const query = draft.name.toLowerCase().trim();
                  const suggestions =
                    activeClubDropdownId === t.id && query.length > 0
                      ? internationalTeams
                          .filter((it) => it.current_name.toLowerCase().includes(query))
                          .slice(0, 7)
                      : [];

                  return (
                    <div
                      key={t.id}
                      className="grid grid-cols-[1fr_auto_auto] items-center gap-2.5 bg-slate-900/50 border border-slate-800 rounded-xl p-2.5"
                    >
                      <div className="relative">
                        <input
                          type="text"
                          value={draft.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setClubDrafts((prev) => ({
                              ...prev,
                              [t.id]: { ...draft, name: val },
                            }));
                            setActiveClubDropdownId(t.id);
                          }}
                          onBlur={() => setTimeout(() => setActiveClubDropdownId((cur) => (cur === t.id ? null : cur)), 150)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setActiveClubDropdownId(null);
                            }
                          }}
                          placeholder="Nombre del club..."
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500/50"
                        />

                        {suggestions.length > 0 && (
                          <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl overflow-hidden z-30 max-h-44 overflow-y-auto divide-y divide-slate-800">
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setActiveClubDropdownId(null);
                              }}
                              className="w-full text-left px-3 py-1.5 text-[11px] text-indigo-300 bg-slate-950/70 hover:bg-slate-800 flex justify-between items-center cursor-pointer"
                            >
                              <span>Dejar &quot;{draft.name.trim()}&quot;</span>
                              <span className="text-[10px] text-slate-500">Cerrar ✕</span>
                            </button>
                            {suggestions.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setClubDrafts((prev) => ({
                                    ...prev,
                                    [t.id]: { ...draft, name: s.current_name },
                                  }));
                                  setActiveClubDropdownId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-200 hover:bg-indigo-500/20 hover:text-white flex justify-between items-center cursor-pointer"
                              >
                                <span className="font-semibold">{s.current_name}</span>
                                {s.country_name && (
                                  <span className="text-[10px] text-slate-500">{s.country_name}</span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1" title="Ajuste / quita de puntos (ej: -4)">
                        <span className="text-[10px] text-slate-500 uppercase">Pts:</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={draft.pointsAdjustment}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val !== '' && !/^-?\d{0,2}$/.test(val)) return;
                            setClubDrafts((prev) => ({
                              ...prev,
                              [t.id]: { ...draft, pointsAdjustment: val },
                            }));
                          }}
                          className="w-12 text-center font-mono text-xs bg-slate-950 border border-slate-800 rounded-lg py-1.5 text-amber-300 focus:outline-none focus:border-amber-500/50"
                        />
                      </div>

                      <span
                        className={`text-[10px] font-semibold px-2 py-1 rounded border whitespace-nowrap ${
                          isSynced
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                        }`}
                        title={
                          isSynced
                            ? 'Coincide exactamente con un club en tu tabla internacional teams'
                            : 'No coincide exactamente con un nombre en tu tabla internacional teams'
                        }
                      >
                        {isSynced ? '✓ En BD' : 'Sin vincular'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-between items-center p-4 border-t border-slate-800 bg-slate-950/90 rounded-b-2xl">
                <span className="text-xs text-slate-400">
                  Sincronizados:{' '}
                  <strong className="text-emerald-400 font-mono">
                    {
                      teams.filter((t) =>
                        internationalNameSet.has((clubDrafts[t.id]?.name ?? t.name).trim().toLowerCase())
                      ).length
                    }
                    /{teams.length}
                  </strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEditClubsModal(false)}
                    className="text-xs bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-4 py-2 rounded-lg cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingClubs}
                    className="text-xs bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg cursor-pointer"
                  >
                    {isSavingClubs ? 'Guardando...' : 'Guardar Cambios'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nueva / Editar Liga */}
      {leagueModalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLeagueModalMode(null)}
        >
          <div
            className="bg-slate-950 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-3 mb-4 border-b border-slate-800">
              <h3 className="text-lg font-bold text-white">
                {leagueModalMode === 'edit' ? 'Editar Liga y Zonas' : 'Nueva Liga Doméstica'}
              </h3>
              <button
                type="button"
                onClick={() => setLeagueModalMode(null)}
                className="text-slate-500 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitLeagueModal} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase block mb-1">
                  Nombre de la Liga
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej: Bundesliga, La Liga, Serie A..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase block mb-1">
                    País
                  </label>
                  <input
                    type="text"
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    placeholder="Ej: Germany"
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase block mb-1">
                    Temporada
                  </label>
                  <input
                    type="text"
                    value={newSeason}
                    onChange={(e) => setNewSeason(e.target.value)}
                    placeholder="2026-27"
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-cyan-400 uppercase block mb-1">
                    Orden / Prior.
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newDisplayOrder}
                    onChange={(e) => setNewDisplayOrder(e.target.value)}
                    placeholder="1"
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm font-mono text-center text-white focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
              </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-400 uppercase block mb-1">
                      Formato de Liga
                    </label>
                    <select
                      value={newFormatType}
                      onChange={(e) => {
                        const fmt = e.target.value as LeagueFormatType;
                        setNewFormatType(fmt);
                        if (fmt === 'split' && leagueModalMode === 'create') {
                          setNewUcl('0');
                          setNewUclQual('6');
                          setNewUel('0');
                          setNewUelQual('0');
                          setNewUecl('0');
                          setNewUeclPlayoff('4');
                          setNewRelPlayoff('6');
                          setNewRel('0');
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/50"
                    >
                      <option value="standard">Estándar (Copas + Descenso)</option>
                      <option value="split">Fase Regular con Grupos (ej. Czechia)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-400 uppercase block mb-1">
                      Criterio de Desempate
                    </label>
                    <select
                      value={newTiebreaker}
                      onChange={(e) => setNewTiebreaker(e.target.value as LeagueTiebreaker)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/50"
                    >
                      <option value="goal_diff">Dif. de gol (Pts &gt; Dif. &gt; GF)</option>
                      <option value="h2h">H2H (Pts &gt; H2H &gt; Dif. &gt; GF)</option>
                    </select>
                  </div>
                </div>

                {newFormatType === 'split' ? (
                  <div>
                    <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
                      Grupos tras Fase Regular
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-blue-400 uppercase block mb-1 text-center">
                          Gr. Camp.
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={newUclQual}
                          onChange={(e) => setNewUclQual(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-emerald-400 uppercase block mb-1 text-center">
                          Gr. Medio
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={newUeclPlayoff}
                          onChange={(e) => setNewUeclPlayoff(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-orange-400 uppercase block mb-1 text-center">
                          Gr. Desc.
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={newRelPlayoff}
                          onChange={(e) => setNewRelPlayoff(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-rose-400 uppercase block mb-1 text-center">
                          Desc. Dir.
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={newRel}
                          onChange={(e) => setNewRel(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
                        Copas Europeas (Fase Liga / Previas)
                      </label>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        <div>
                          <label className="text-[10px] font-semibold text-cyan-400 uppercase block mb-1 text-center">
                            UCL
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newUcl}
                            onChange={(e) => setNewUcl(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-blue-400 uppercase block mb-1 text-center">
                            UCL Prev
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newUclQual}
                            onChange={(e) => setNewUclQual(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-purple-400 uppercase block mb-1 text-center">
                            UEL
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newUel}
                            onChange={(e) => setNewUel(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-violet-400 uppercase block mb-1 text-center">
                            UEL Prev
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newUelQual}
                            onChange={(e) => setNewUelQual(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-fuchsia-400 uppercase block mb-1 text-center">
                            UECL
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newUecl}
                            onChange={(e) => setNewUecl(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-emerald-400 uppercase block mb-1 text-center">
                            PO UECL
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newUeclPlayoff}
                            onChange={(e) => setNewUeclPlayoff(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
                        Zona de Descenso
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] font-semibold text-orange-400 uppercase block mb-1">
                            Play-off Descenso
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newRelPlayoff}
                            onChange={(e) => setNewRelPlayoff(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-rose-400 uppercase block mb-1">
                            Descenso Directo
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={newRel}
                            onChange={(e) => setNewRel(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-sm font-mono text-center text-white"
                          />
                        </div>
                      </div>
                    </div>
                  </>
                )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setLeagueModalMode(null)}
                  className="text-xs bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-4 py-2 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingLeague}
                  className="text-xs bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg cursor-pointer"
                >
                  {isSavingLeague
                    ? 'Guardando...'
                    : leagueModalMode === 'edit'
                      ? 'Guardar Cambios'
                      : 'Crear Liga'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
