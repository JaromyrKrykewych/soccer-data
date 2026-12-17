export interface SheetMatchLike {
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
}

export interface PhaseStandingRow {
  pos: number;
  teamName: string;
  country: string;
  g: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  dif: number;
  pts: number;
}

export type LeagueStageQualStatus = 'Q8' | 'Q24' | 'E' | null;

export interface LeagueStageStandingRow extends PhaseStandingRow {
  posDelta: number | null;
  isLive: boolean;
  qualStatus: LeagueStageQualStatus;
  canStillReachTop8: boolean;
}

export interface LeagueStageRound<T extends SheetMatchLike> {
  roundNumber: number;
  rows: T[];
}

export interface LiveScoreOverride {
  score: string;
  isLive: boolean;
}

export interface GroupCluster<T extends SheetMatchLike> {
  label: string; // "Grupo A", "Grupo B", ...
  rows: T[];
  standings: PhaseStandingRow[];
}

export interface PhaseSection<T extends SheetMatchLike> {
  instance: string;
  displayLabel: string;
  kind: 'knockout' | 'group' | 'league';
  rows: T[];
  groups?: GroupCluster<T>[];
  leagueStandings?: PhaseStandingRow[];
}

export interface CompetitionMeta {
  code: string;
  name: string;
  badgeClass: string;
  activeTabClass: string;
}

export function parseSeasonStartYear(seasonStr: string): number {
  const sep = seasonStr.includes('/') ? '/' : '-';
  const parsed = parseInt(seasonStr.split(sep)[0], 10);
  return Number.isFinite(parsed) ? parsed : 2026;
}

export function getCompetitionMeta(code: string, yearStart: number): CompetitionMeta {
  const c = code.toUpperCase().trim();
  if (c === 'CL') {
    return {
      code: c,
      name: yearStart <= 1991 ? 'Copa de Europa' : 'UEFA Champions League',
      badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
      activeTabClass: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
    };
  }
  if (c === 'EL') {
    return {
      code: c,
      name: yearStart <= 2008 ? 'Copa UEFA' : 'UEFA Europa League',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      activeTabClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
    };
  }
  if (c === 'CO' || c === 'ECL' || c === 'CONF') {
    return {
      code: c,
      name: 'UEFA Conference League',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      activeTabClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
    };
  }
  if (c === 'CW') {
    return {
      code: c,
      name: 'Recopa de Europa',
      badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
      activeTabClass: 'bg-purple-500/20 text-purple-300 border-purple-500/50',
    };
  }
  if (c === 'FC') {
    return {
      code: c,
      name: 'Copa de Ferias',
      badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
      activeTabClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/50',
    };
  }
  if (c === 'SC') {
    return {
      code: c,
      name: 'Supercopa de Europa',
      badgeClass: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
      activeTabClass: 'bg-pink-500/20 text-pink-300 border-pink-500/50',
    };
  }
  return {
    code: c,
    name: code,
    badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
    activeTabClass: 'bg-slate-700 text-white border-slate-500',
  };
}

export function getPhaseKind(instance: string): 'knockout' | 'group' | 'league' {
  const norm = instance.toUpperCase().trim();
  if (norm === 'LS' || norm === 'LP' || norm === 'FL' || norm === 'LEAGUE STAGE' || norm === 'LEAGUE PHASE') {
    return 'league';
  }
  if (
    norm === 'GS' ||
    norm === 'G1' ||
    norm === 'G2' ||
    /^GR\.?\s*[A-Z0-9]+$/.test(norm) ||
    /^GROUP\s*[A-Z0-9]+$/.test(norm) ||
    /^GRUPO\s*[A-Z0-9]+$/.test(norm)
  ) {
    return 'group';
  }
  return 'knockout';
}

export function getPhaseDisplayLabel(instance: string): string {
  const norm = instance.toUpperCase().trim();
  if (norm === 'LS' || norm === 'LP') return `${instance} — Fase Liga`;
  if (norm === 'GS') return `${instance} — Fase de Grupos`;
  if (norm === 'G1') return `${instance} — 1.ª Fase de Grupos`;
  if (norm === 'G2') return `${instance} — 2.ª Fase de Grupos`;
  if (norm === 'PO') return `${instance} — Play-off`;
  if (norm === 'R32' || norm === '1/16') return `${instance} — Dieciseisavos`;
  if (norm === 'R16' || norm === '1/8') return `${instance} — Octavos de Final`;
  if (norm === 'QF' || norm === '1/4') return `${instance} — Cuartos de Final`;
  if (norm === 'SF' || norm === '1/2') return `${instance} — Semifinales`;
  if (norm === 'F') return `${instance} — Final`;
  return instance;
}

/**
 * Parses a score string like "2-1", "2 - 1", "3-0 (aet)" into numeric goals.
 */
export function parseScorePair(raw: string | null | undefined): { a: number; b: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return null;
  const m = trimmed.match(/^(\d+)\s*[-:]\s*(\d+)/);
  if (!m) return null;
  return { a: Number(m[1]), b: Number(m[2]) };
}

/**
 * Computes a standings table from sheet rows (`firstLeg` = A home vs B away;
 * `secondLeg` = B home vs A away if present).
 * Uses 2 pts/win for seasons before 1995-96 and 3 pts/win from 1995-96 onwards.
 */
function computeSheetStandings<T extends SheetMatchLike>(
  rows: T[],
  yearStart: number,
  useH2hTiebreak: boolean
): PhaseStandingRow[] {
  const winPts = yearStart < 1995 ? 2 : 3;

  interface Acc {
    teamName: string;
    country: string;
    g: number;
    w: number;
    d: number;
    l: number;
    gf: number;
    ga: number;
    pts: number;
  }

  const map = new Map<string, Acc>();
  const ensureTeam = (name?: string, country?: string) => {
    const key = (name || "").trim();
    if (!map.has(key)) {
      map.set(key, {
        teamName: key,
        country: (country || "").trim(),
        g: 0,
        w: 0,
        d: 0,
        l: 0,
        gf: 0,
        ga: 0,
        pts: 0,
      });
    }
    return map.get(key)!;
  };

  const singleMatches: { home: string; away: string; hg: number; ag: number }[] = [];

  for (const row of rows) {
    const tA = ensureTeam(row.teamA, row.countryA);
    const tB = ensureTeam(row.teamB, row.countryB);

    const leg1 = parseScorePair(row.firstLeg);
    if (leg1) {
      singleMatches.push({ home: tA.teamName, away: tB.teamName, hg: leg1.a, ag: leg1.b });
      tA.g++;
      tB.g++;
      tA.gf += leg1.a;
      tA.ga += leg1.b;
      tB.gf += leg1.b;
      tB.ga += leg1.a;
      if (leg1.a > leg1.b) {
        tA.w++;
        tA.pts += winPts;
        tB.l++;
      } else if (leg1.b > leg1.a) {
        tB.w++;
        tB.pts += winPts;
        tA.l++;
      } else {
        tA.d++;
        tB.d++;
        tA.pts += 1;
        tB.pts += 1;
      }
    }

    const leg2 = parseScorePair(row.secondLeg);
    if (leg2) {
      // Second leg is Team B at home vs Team A away, but score in sheet is stored as A - B
      // (leg2.a = Team A away goals, leg2.b = Team B home goals)
      singleMatches.push({ home: tB.teamName, away: tA.teamName, hg: leg2.b, ag: leg2.a });
      tA.g++;
      tB.g++;
      tA.gf += leg2.a;
      tA.ga += leg2.b;
      tB.gf += leg2.b;
      tB.ga += leg2.a;
      if (leg2.a > leg2.b) {
        tA.w++;
        tA.pts += winPts;
        tB.l++;
      } else if (leg2.b > leg2.a) {
        tB.w++;
        tB.pts += winPts;
        tA.l++;
      } else {
        tA.d++;
        tB.d++;
        tA.pts += 1;
        tB.pts += 1;
      }
    }
  }

  const base = Array.from(map.values()).map((r) => ({ ...r, dif: r.gf - r.ga }));

  const cmpOverall = (a: typeof base[number], b: typeof base[number]) => {
    if (b.dif !== a.dif) return b.dif - a.dif;
    if (b.gf !== a.gf) return b.gf - a.gf;
    if (b.w !== a.w) return b.w - a.w;
    return a.teamName.localeCompare(b.teamName);
  };

  base.sort((a, b) => (b.pts !== a.pts ? b.pts - a.pts : cmpOverall(a, b)));

  if (!useH2hTiebreak) {
    return base.map((r, idx) => ({ pos: idx + 1, ...r }));
  }

  // Apply H2H mini-table tiebreaker on groups tied on points
  const ordered: typeof base = [];
  let i = 0;
  while (i < base.length) {
    let j = i + 1;
    while (j < base.length && base[j].pts === base[i].pts) j++;
    const tied = base.slice(i, j);
    if (tied.length <= 1) {
      ordered.push(...tied);
    } else {
      const tiedSet = new Set(tied.map((t) => t.teamName));
      const h2h = new Map<string, { pts: number; gf: number; ga: number }>();
      tied.forEach((t) => h2h.set(t.teamName, { pts: 0, gf: 0, ga: 0 }));

      for (const m of singleMatches) {
        if (!tiedSet.has(m.home) || !tiedSet.has(m.away)) continue;
        const mh = h2h.get(m.home)!;
        const ma = h2h.get(m.away)!;
        mh.gf += m.hg;
        mh.ga += m.ag;
        ma.gf += m.ag;
        ma.ga += m.hg;
        if (m.hg > m.ag) mh.pts += winPts;
        else if (m.ag > m.hg) ma.pts += winPts;
        else {
          mh.pts += 1;
          ma.pts += 1;
        }
      }

      tied.sort((a, b) => {
        const ha = h2h.get(a.teamName)!;
        const hb = h2h.get(b.teamName)!;
        if (hb.pts !== ha.pts) return hb.pts - ha.pts;
        const dA = ha.gf - ha.ga;
        const dB = hb.gf - hb.ga;
        if (dB !== dA) return dB - dA;
        if (hb.gf !== ha.gf) return hb.gf - ha.gf;
        return cmpOverall(a, b);
      });
      ordered.push(...tied);
    }
    i = j;
  }

  return ordered.map((r, idx) => ({ pos: idx + 1, ...r }));
}

/**
 * Splits a generic group stage (`GS`, `G1`, `G2`) into individual groups (Grupo A, Grupo B, ...)
 * by finding connected components of teams in the match graph, preserving sheet appearance order.
 */
function splitIntoGroupClusters<T extends SheetMatchLike>(
  rows: T[],
  yearStart: number
): GroupCluster<T>[] {
  const adj = new Map<string, Set<string>>();
  const appearanceOrder: string[] = [];
  const seen = new Set<string>();

  for (const r of rows) {
    const a = r.teamA.trim();
    const b = r.teamB.trim();
    if (!seen.has(a)) {
      seen.add(a);
      appearanceOrder.push(a);
    }
    if (!seen.has(b)) {
      seen.add(b);
      appearanceOrder.push(b);
    }
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  }

  const visited = new Set<string>();
  const teamToComp = new Map<string, number>();
  let compIdx = 0;

  for (const team of appearanceOrder) {
    if (visited.has(team)) continue;
    const queue = [team];
    visited.add(team);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      teamToComp.set(cur, compIdx);
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    compIdx++;
  }

  const compRows: T[][] = Array.from({ length: compIdx }, () => []);
  for (const r of rows) {
    const c = teamToComp.get(r.teamA.trim()) ?? 0;
    compRows[c].push(r);
  }

  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return compRows.map((cRows, idx) => {
    const label = idx < letters.length ? `Grupo ${letters[idx]}` : `Grupo ${idx + 1}`;
    return {
      label,
      rows: cRows,
      standings: computeSheetStandings(cRows, yearStart, true),
    };
  });
}

/**
 * Groups all rows of a single competition into ordered PhaseSections, computing
 * standings tables automatically for `GS`, `G1`, `G2` (per group) and `LS` (single league table).
 */
export function buildCompetitionPhases<T extends SheetMatchLike>(
  compRows: T[],
  yearStart: number
): PhaseSection<T>[] {
  const phaseOrder: string[] = [];
  const rowsByInstance = new Map<string, T[]>();

  for (const row of compRows) {
    const key = row.instance.trim() || 'Sin Fase';
    if (!rowsByInstance.has(key)) {
      rowsByInstance.set(key, []);
      phaseOrder.push(key);
    }
    rowsByInstance.get(key)!.push(row);
  }

  return phaseOrder.map((instance) => {
    const rows = rowsByInstance.get(instance)!;
    const kind = getPhaseKind(instance);
    const displayLabel = getPhaseDisplayLabel(instance);

    if (kind === 'group') {
      return {
        instance,
        displayLabel,
        kind,
        rows,
        groups: splitIntoGroupClusters(rows, yearStart),
      };
    }

    if (kind === 'league') {
      return {
        instance,
        displayLabel,
        kind,
        rows,
        leagueStandings: computeSheetStandings(rows, yearStart, false),
      };
    }

    return {
      instance,
      displayLabel,
      kind,
      rows,
    };
  });
}

/**
 * Splits League Stage (`LS`) rows into matchdays (`Jornada 1`, `Jornada 2`, ...).
 * Rows in the sheet are ordered by matchday, and each team plays at most once per matchday.
 */
export function splitLeagueStageIntoRounds<T extends SheetMatchLike>(
  rows: T[]
): LeagueStageRound<T>[] {
  if (rows.length === 0) return [];

  const uniqueTeams = new Set<string>();
  for (const r of rows) {
    if (r.teamA?.trim()) uniqueTeams.add(r.teamA.trim());
    if (r.teamB?.trim()) uniqueTeams.add(r.teamB.trim());
  }
  const maxMatchesPerRound = Math.max(1, Math.floor(uniqueTeams.size / 2));

  const rounds: LeagueStageRound<T>[] = [];
  let currentRows: T[] = [];
  let teamsInCurrent = new Set<string>();

  for (const r of rows) {
    const a = (r.teamA || '').trim();
    const b = (r.teamB || '').trim();
    if (
      currentRows.length > 0 &&
      (teamsInCurrent.has(a) || teamsInCurrent.has(b) || currentRows.length >= maxMatchesPerRound)
    ) {
      rounds.push({ roundNumber: rounds.length + 1, rows: currentRows });
      currentRows = [];
      teamsInCurrent = new Set<string>();
    }
    currentRows.push(r);
    if (a) teamsInCurrent.add(a);
    if (b) teamsInCurrent.add(b);
  }

  if (currentRows.length > 0) {
    rounds.push({ roundNumber: rounds.length + 1, rows: currentRows });
  }

  return rounds;
}

/**
 * Picks the best default matchday for League Stage (`LS`):
 * the first round that still has an unplayed match, or the last round if all are complete.
 */
export function getDefaultLeagueStageRound<T extends SheetMatchLike>(
  rounds: LeagueStageRound<T>[],
  savedOverrides?: Record<string, string>,
  getRowKey?: (row: T) => string
): number {
  if (rounds.length === 0) return 1;
  for (const r of rounds) {
    const hasUnplayed = r.rows.some((row) => {
      const key = getRowKey ? getRowKey(row) : '';
      const effectiveScore = (key && savedOverrides?.[key]) || row.firstLeg;
      return !parseScorePair(effectiveScore);
    });
    if (hasUnplayed) return r.roundNumber;
  }
  return rounds[rounds.length - 1].roundNumber;
}

/**
 * Computes League Stage (`LS`) standings up to `upToRound`, incorporating local live simulations
 * (`liveOverrides`) and newly saved scores (`savedOverrides`), plus `posDelta` vs `upToRound - 1`.
 */
export function computeLeagueStageStandingsAtRound<T extends SheetMatchLike>(
  rounds: LeagueStageRound<T>[],
  upToRound: number,
  yearStart: number,
  getRowKey: (row: T) => string,
  liveOverrides: Record<string, LiveScoreOverride> = {},
  savedOverrides: Record<string, string> = {},
  competitionCode?: string
): LeagueStageStandingRow[] {
  if (rounds.length === 0) return [];

  const allTeamsRows: SheetMatchLike[] = [];
  const prevRows: SheetMatchLike[] = [];
  const liveTeams = new Set<string>();

  for (const r of rounds) {
    for (const row of r.rows) {
      const key = getRowKey(row);
      const savedScore = savedOverrides[key];
      const liveEntry = liveOverrides[key];

      if (r.roundNumber <= upToRound) {
        const effectiveFirstLeg =
          liveEntry !== undefined
            ? liveEntry.score
            : savedScore !== undefined
            ? savedScore
            : row.firstLeg;

        if (liveEntry?.isLive && parseScorePair(liveEntry.score)) {
          liveTeams.add((row.teamA || '').trim());
          liveTeams.add((row.teamB || '').trim());
        }

        allTeamsRows.push({ ...row, firstLeg: effectiveFirstLeg });
      } else {
        // Keep team in table with 0-match placeholder if it hasn't played by upToRound
        allTeamsRows.push({ ...row, firstLeg: '', secondLeg: '' });
      }

      if (r.roundNumber < upToRound) {
        const prevScore = savedScore !== undefined ? savedScore : row.firstLeg;
        prevRows.push({ ...row, firstLeg: prevScore });
      } else if (upToRound > 1) {
        prevRows.push({ ...row, firstLeg: '', secondLeg: '' });
      }
    }
  }

  const currentStandings = computeSheetStandings(allTeamsRows, yearStart, false);

  let prevPosMap: Map<string, number> | null = null;
  if (upToRound > 1) {
    const prevStandings = computeSheetStandings(prevRows, yearStart, false);
    const anyPrevPlayed = prevStandings.some((s) => s.g > 0);
    if (anyPrevPlayed) {
      prevPosMap = new Map(prevStandings.map((s) => [s.teamName, s.pos]));
    }
  }

  // Determine total League Stage rounds (6 for Conference League, 8 for UCL/UEL, or rounds.length if larger)
  const comp = (competitionCode || rounds[0]?.rows[0]?.competition || '').toUpperCase().trim();
  const standardTotal = comp === 'CO' || comp === 'ECL' || comp === 'CONF' ? 6 : 8;
  const totalRounds = Math.max(rounds.length, standardTotal);
  const winPts = yearStart < 1995 ? 2 : 3;

  const teamBounds = currentStandings.map((s) => {
    const rem = Math.max(0, totalRounds - s.g);
    return {
      pos: s.pos,
      pts: s.pts,
      rem,
      maxPts: s.pts + rem * winPts,
    };
  });

  return currentStandings.map((row, idx) => {
    const prevPos = prevPosMap?.get(row.teamName);
    const me = teamBounds[idx];

    let canFinishAheadOfMe = 0;
    let guaranteedAheadOfMe = 0;

    for (let j = 0; j < teamBounds.length; j++) {
      if (j === idx) continue;
      const other = teamBounds[j];

      // Can `other` finish ahead of `me` even if `me` gets 0 more points?
      if (
        other.maxPts > me.pts ||
        (other.maxPts === me.pts && (other.rem > 0 || other.pos < me.pos))
      ) {
        canFinishAheadOfMe++;
      }

      // Is `other` guaranteed to finish ahead of `me` even if `me` wins all remaining matches?
      if (
        other.pts > me.maxPts ||
        (other.pts === me.maxPts && me.rem === 0 && other.pos < me.pos)
      ) {
        guaranteedAheadOfMe++;
      }
    }

    let qualStatus: LeagueStageQualStatus = null;
    if (currentStandings.length >= 25) {
      if (canFinishAheadOfMe <= 7) {
        qualStatus = 'Q8';
      } else if (canFinishAheadOfMe <= 23) {
        qualStatus = 'Q24';
      } else if (guaranteedAheadOfMe >= 24) {
        qualStatus = 'E';
      }
    }

    const canStillReachTop8 = guaranteedAheadOfMe <= 7;

    return {
      ...row,
      posDelta: prevPos !== undefined ? prevPos - row.pos : null,
      isLive: liveTeams.has(row.teamName),
      qualStatus,
      canStillReachTop8,
    };
  });
}
