export type LeagueTiebreaker = 'goal_diff' | 'h2h';
export type LeagueFormatType = 'standard' | 'split';

export interface DomesticLeague {
  id: number;
  name: string;
  country: string;
  season: string;
  display_order?: number;
  format_type?: LeagueFormatType;
  ucl_spots: number;
  ucl_qual_spots?: number;
  uel_spots: number;
  uel_qual_spots?: number;
  uecl_spots: number;
  uecl_playoff_spots?: number;
  relegation_playoff_spots?: number;
  relegation_spots: number;
  tiebreaker?: LeagueTiebreaker;
}

export interface DomesticLeagueTeam {
  id: number;
  league_id: number;
  name: string;
  points_adjustment: number;
}

export interface DomesticLeagueMatch {
  id: number;
  league_id: number;
  round: number;
  match_date: string | null;
  home_team_id: number;
  away_team_id: number;
  home_goals: number | null;
  away_goals: number | null;
}

export type StandingZone =
  | 'ucl'
  | 'ucl_qual'
  | 'uel'
  | 'uel_qual'
  | 'uecl'
  | 'uecl_playoff'
  | 'relegation_playoff'
  | 'relegation'
  | 'none';

export interface ClinchBadge {
  label: string;
  tone: 'gold' | 'ucl' | 'europe' | 'championship' | 'relegation_group' | 'relegated';
}

export interface H2hTiebreakMiniRow {
  teamId: number;
  name: string;
  g: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  dif: number;
  pts: number;
}

export interface H2hTiebreakMatchInfo {
  id: number;
  round: number;
  homeName: string;
  awayName: string;
  homeGoals: number | null;
  awayGoals: number | null;
}

export interface H2hTiebreakDetails {
  leagueName: string;
  tiedPoints: number;
  miniTable: H2hTiebreakMiniRow[];
  playedMatches: H2hTiebreakMatchInfo[];
  pendingMatches: H2hTiebreakMatchInfo[];
}

export interface StandingRow {
  pos: number;
  posDelta: number | null; // positive = moved up, negative = moved down, 0 = unchanged, null = no previous round
  teamId: number;
  name: string;
  g: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  dif: number;
  pts: number;
  pointsAdjustment: number;
  zone: StandingZone;
  clinchBadge: ClinchBadge | null;
  hasH2hTiebreak: boolean;
}

export interface ParsedFixtureMatch {
  round: number;
  matchDateIso: string | null;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number | null;
  awayGoals: number | null;
}

export interface ParsedFixtureResult {
  teamNames: string[];
  matches: ParsedFixtureMatch[];
}

/**
 * Parses a single CSV line respecting quoted fields.
 */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Parses dates from fixturedownload.com CSV ("21/08/2026 16:00") or ISO strings.
 */
function parseFixtureDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Format: DD/MM/YYYY HH:mm (or DD/MM/YYYY)
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const year = Number(dmyMatch[3]);
    const hour = dmyMatch[4] ? Number(dmyMatch[4]) : 0;
    const minute = dmyMatch[5] ? Number(dmyMatch[5]) : 0;
    const date = new Date(year, month, day, hour, minute);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Parses result strings like "3 - 0" or "2-1".
 */
function parseResultString(raw: string | null | undefined): {
  homeGoals: number | null;
  awayGoals: number | null;
} {
  if (!raw) return { homeGoals: null, awayGoals: null };
  const match = raw.trim().match(/^(\d+)\s*[-:]\s*(\d+)$/);
  if (!match) return { homeGoals: null, awayGoals: null };
  return {
    homeGoals: Number(match[1]),
    awayGoals: Number(match[2]),
  };
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Detects whether a file is an openfootball-style .txt fixture
 * (e.g. `▪ 1. Round`, `▪ Regular Season - 1`, `Team A  v  Team B`, `Team A  3-1 (1-0)  Team B`).
 */
function isOpenFootballTxt(content: string): boolean {
  return (
    /(?:^|\n)\s*(?:[▪»*•-]\s*)?(?:\d+\.\s*Round|Matchday\s+\d+|Round\s+\d+|Jornada\s+\d+|Regular Season\s*-\s*\d+)/i.test(
      content
    ) && /\s+v\s+|\s+\d+-\d+\s+/.test(content)
  );
}

/**
 * Parses openfootball-style .txt fixture files (like `be1.txt` and `2026-27_cz1.txt`).
 * Supports round headers (`▪ 1. Round`, `▪ Regular Season - 1`, `Matchday 1`), optional dates/times,
 * `Home v Away` lines, `Home 3-1 (1-0) Away` score lines, and skips goalscorer lines.
 */
function parseOpenFootballTxt(content: string): ParsedFixtureResult {
  const lines = content.split(/\r?\n/);
  const matches: ParsedFixtureMatch[] = [];
  const teamSet = new Set<string>();

  // Infer starting year from title line if present (e.g. "2026/27")
  let currentYear = new Date().getFullYear();
  let lastMonth: number | null = null;
  let currentRound = 0;
  let currentDateParts: { year: number; month: number; day: number } | null = null;
  let inGoalscorersBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      inGoalscorersBlock = false;
      continue;
    }

    // Skip multi-line goalscorer blocks like "(Matej Pulkrab 20'; ...)"
    if (inGoalscorersBlock) {
      if (line.includes(')')) inGoalscorersBlock = false;
      continue;
    }
    if (line.startsWith('(')) {
      if (!line.includes(')')) inGoalscorersBlock = true;
      continue;
    }

    if (line.startsWith('=')) {
      const yrMatch = line.match(/\b(20\d{2})\s*[/-]\s*\d{2,4}\b/);
      if (yrMatch) currentYear = Number(yrMatch[1]);
      continue;
    }

    // Round header: "▪ 1. Round", "▪ Regular Season - 1", "Matchday 1", "Round 1"
    const roundMatch = line.match(
      /^(?:[▪»*•-]\s*)?(?:(\d+)\.\s*Round|Matchday\s+(\d+)|Round\s+(\d+)|Jornada\s+(\d+)|Regular Season\s*-\s*(\d+))/i
    );
    if (roundMatch) {
      currentRound = Number(
        roundMatch[1] || roundMatch[2] || roundMatch[3] || roundMatch[4] || roundMatch[5]
      );
      currentDateParts = null;
      continue;
    }

    // TBC date line
    if (/^TBC\b/i.test(line)) {
      currentDateParts = null;
      continue;
    }

    // Date line: "Fri Aug 7 2026", "Sat Aug 8", "Sun Jan 17"
    const dateMatch = line.match(
      /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)?\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:\s+(20\d{2}))?$/i
    );
    if (dateMatch) {
      const month = MONTH_MAP[dateMatch[1].slice(0, 3).toLowerCase()];
      const day = Number(dateMatch[2]);
      if (dateMatch[3]) {
        currentYear = Number(dateMatch[3]);
      } else if (lastMonth !== null && month < lastMonth && lastMonth >= 6 && month <= 5) {
        currentYear += 1;
      }
      lastMonth = month;
      currentDateParts = { year: currentYear, month, day };
      continue;
    }

    if (currentRound <= 0) continue;

    // Match line: optional leading time ("20:45" or "--:--")
    let body = line;
    let hour = 0;
    let minute = 0;
    const timeMatch = body.match(/^(\d{1,2}):(\d{2})\s+(.+)$/);
    if (timeMatch) {
      hour = Number(timeMatch[1]);
      minute = Number(timeMatch[2]);
      body = timeMatch[3].trim();
    } else if (/^--:--\s+/.test(body)) {
      body = body.replace(/^--:--\s+/, '').trim();
    }

    // Strip optional trailing footnote markers like "(*)" or trailing half-time score "(1-0)"
    body = body
      .replace(/\s*\(\*+\)\s*$/, '')
      .replace(/\s*\(\d+\s*-\s*\d+\)\s*$/, '')
      .trim();

    let homeTeam = '';
    let awayTeam = '';
    let homeGoals: number | null = null;
    let awayGoals: number | null = null;

    // Case 1: "Team A   v   Team B" (or "vs")
    const vMatch = body.match(/^(.+?)\s+v(?:s\.?)?\s+(.+)$/i);
    // Case 2: "Team A   3-1 (1-0)   Team B" or "Team A   3-1   Team B"
    const scoreMatch = !vMatch
      ? body.match(/^(.+?)\s+(\d+)\s*-\s*(\d+)(?:\s*\(\d+\s*-\s*\d+\))?\s+(.+)$/)
      : null;

    if (vMatch) {
      homeTeam = vMatch[1].trim();
      awayTeam = vMatch[2].trim();
    } else if (scoreMatch) {
      homeTeam = scoreMatch[1].trim();
      homeGoals = Number(scoreMatch[2]);
      awayGoals = Number(scoreMatch[3]);
      awayTeam = scoreMatch[4].trim();
    } else {
      continue;
    }

    if (!homeTeam || !awayTeam) continue;

    let matchDateIso: string | null = null;
    if (currentDateParts) {
      const d = new Date(
        currentDateParts.year,
        currentDateParts.month,
        currentDateParts.day,
        hour,
        minute
      );
      if (!Number.isNaN(d.getTime())) {
        matchDateIso = d.toISOString();
      }
    }

    teamSet.add(homeTeam);
    teamSet.add(awayTeam);
    matches.push({
      round: currentRound,
      matchDateIso,
      homeTeam,
      awayTeam,
      homeGoals,
      awayGoals,
    });
  }

  if (matches.length === 0) {
    throw new Error('No se encontraron partidos válidos en el archivo TXT.');
  }

  return {
    teamNames: Array.from(teamSet).sort((a, b) => a.localeCompare(b)),
    matches,
  };
}

/**
 * Parses a fixturedownload.com CSV/JSON or openfootball .txt file into normalized teams and matches.
 */
export function parseFixtureDownloadFile(content: string): ParsedFixtureResult {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error('El archivo está vacío.');
  }

  if (isOpenFootballTxt(trimmed)) {
    return parseOpenFootballTxt(trimmed);
  }

  const matches: ParsedFixtureMatch[] = [];
  const teamSet = new Set<string>();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const json = JSON.parse(trimmed);
    const items = Array.isArray(json) ? json : [];

    for (const item of items) {
      const round = Number(item.RoundNumber ?? item.round ?? 0);
      const homeTeam = String(item.HomeTeam ?? item.home_team ?? '').trim();
      const awayTeam = String(item.AwayTeam ?? item.away_team ?? '').trim();
      if (!round || !homeTeam || !awayTeam) continue;

      const homeScore =
        typeof item.HomeTeamScore === 'number'
          ? item.HomeTeamScore
          : typeof item.home_goals === 'number'
            ? item.home_goals
            : null;
      const awayScore =
        typeof item.AwayTeamScore === 'number'
          ? item.AwayTeamScore
          : typeof item.away_goals === 'number'
            ? item.away_goals
            : null;

      teamSet.add(homeTeam);
      teamSet.add(awayTeam);
      matches.push({
        round,
        matchDateIso: parseFixtureDate(item.DateUtc ?? item.Date ?? item.match_date),
        homeTeam,
        awayTeam,
        homeGoals: homeScore,
        awayGoals: awayScore,
      });
    }
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length < 2) {
      throw new Error('El CSV no contiene filas de partidos.');
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idxRound = headers.findIndex((h) => h.includes('round'));
    const idxDate = headers.findIndex((h) => h.includes('date'));
    const idxHome = headers.findIndex((h) => h.includes('home'));
    const idxAway = headers.findIndex((h) => h.includes('away'));
    const idxResult = headers.findIndex((h) => h.includes('result') || h.includes('score'));

    if (idxRound === -1 || idxHome === -1 || idxAway === -1) {
      throw new Error(
        'Encabezados CSV no reconocidos. Se esperan columnas como Round Number, Date, Home Team, Away Team, Result.'
      );
    }

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const round = Number(cols[idxRound]);
      const homeTeam = (cols[idxHome] || '').trim();
      const awayTeam = (cols[idxAway] || '').trim();
      if (!round || Number.isNaN(round) || !homeTeam || !awayTeam) continue;

      const { homeGoals, awayGoals } =
        idxResult !== -1 ? parseResultString(cols[idxResult]) : { homeGoals: null, awayGoals: null };

      teamSet.add(homeTeam);
      teamSet.add(awayTeam);
      matches.push({
        round,
        matchDateIso: idxDate !== -1 ? parseFixtureDate(cols[idxDate]) : null,
        homeTeam,
        awayTeam,
        homeGoals,
        awayGoals,
      });
    }
  }

  if (matches.length === 0) {
    throw new Error('No se encontraron partidos válidos en el archivo.');
  }

  return {
    teamNames: Array.from(teamSet).sort((a, b) => a.localeCompare(b)),
    matches,
  };
}

interface TeamAggRow {
  teamId: number;
  name: string;
  g: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  dif: number;
  pts: number;
  pointsAdjustment: number;
}

function compareOverallFallback(a: TeamAggRow, b: TeamAggRow): number {
  if (b.dif !== a.dif) return b.dif - a.dif;
  if (b.gf !== a.gf) return b.gf - a.gf;
  if (b.w !== a.w) return b.w - a.w;
  return a.name.localeCompare(b.name);
}

/**
 * Recursively breaks ties among `tiedGroup` using head-to-head mini-table
 * (H2H Pts > H2H Dif > H2H GF), falling back to overall Dif > GF > W > Name.
 */
function sortTiedGroupByH2h(
  tiedGroup: TeamAggRow[],
  playedMatches: DomesticLeagueMatch[]
): TeamAggRow[] {
  if (tiedGroup.length <= 1) return tiedGroup;

  const groupIds = new Set(tiedGroup.map((r) => r.teamId));
  const h2hStats = new Map<number, { pts: number; gf: number; ga: number }>();
  for (const r of tiedGroup) {
    h2hStats.set(r.teamId, { pts: 0, gf: 0, ga: 0 });
  }

  let hasAnyH2hMatch = false;
  for (const m of playedMatches) {
    if (!groupIds.has(m.home_team_id) || !groupIds.has(m.away_team_id)) continue;
    if (m.home_goals === null || m.away_goals === null) continue;
    hasAnyH2hMatch = true;

    const h = h2hStats.get(m.home_team_id)!;
    const a = h2hStats.get(m.away_team_id)!;
    h.gf += m.home_goals;
    h.ga += m.away_goals;
    a.gf += m.away_goals;
    a.ga += m.home_goals;

    if (m.home_goals > m.away_goals) {
      h.pts += 3;
    } else if (m.away_goals > m.home_goals) {
      a.pts += 3;
    } else {
      h.pts += 1;
      a.pts += 1;
    }
  }

  if (!hasAnyH2hMatch) {
    return tiedGroup.slice().sort(compareOverallFallback);
  }

  const getKey = (id: number) => {
    const s = h2hStats.get(id)!;
    return `${s.pts}|${s.gf - s.ga}|${s.gf}`;
  };

  const sorted = tiedGroup.slice().sort((a, b) => {
    const sa = h2hStats.get(a.teamId)!;
    const sb = h2hStats.get(b.teamId)!;
    if (sb.pts !== sa.pts) return sb.pts - sa.pts;
    const difA = sa.gf - sa.ga;
    const difB = sb.gf - sb.ga;
    if (difB !== difA) return difB - difA;
    if (sb.gf !== sa.gf) return sb.gf - sa.gf;
    return compareOverallFallback(a, b);
  });

  // Group any teams still tied on H2H mini-table
  const result: TeamAggRow[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    const k = getKey(sorted[i].teamId);
    while (j < sorted.length && getKey(sorted[j].teamId) === k) {
      j++;
    }
    const sub = sorted.slice(i, j);
    if (sub.length > 1 && sub.length < tiedGroup.length) {
      // Re-apply H2H on the smaller subgroup (official UEFA / La Liga / Serie A rule)
      result.push(...sortTiedGroupByH2h(sub, playedMatches));
    } else {
      result.push(...sub.sort(compareOverallFallback));
    }
    i = j;
  }

  return result;
}

function computeOrderedTeamRows(
  teams: DomesticLeagueTeam[],
  matches: DomesticLeagueMatch[],
  tiebreaker: LeagueTiebreaker = 'goal_diff'
): TeamAggRow[] {
  const map = new Map<
    number,
    {
      teamId: number;
      name: string;
      g: number;
      w: number;
      d: number;
      l: number;
      gf: number;
      ga: number;
      pointsAdjustment: number;
    }
  >();

  for (const t of teams) {
    map.set(t.id, {
      teamId: t.id,
      name: t.name,
      g: 0,
      w: 0,
      d: 0,
      l: 0,
      gf: 0,
      ga: 0,
      pointsAdjustment: t.points_adjustment || 0,
    });
  }

  const playedMatches: DomesticLeagueMatch[] = [];

  for (const m of matches) {
    if (m.home_goals === null || m.away_goals === null) continue;
    const home = map.get(m.home_team_id);
    const away = map.get(m.away_team_id);
    if (!home || !away) continue;

    playedMatches.push(m);
    home.g += 1;
    away.g += 1;
    home.gf += m.home_goals;
    home.ga += m.away_goals;
    away.gf += m.away_goals;
    away.ga += m.home_goals;

    if (m.home_goals > m.away_goals) {
      home.w += 1;
      away.l += 1;
    } else if (m.away_goals > m.home_goals) {
      away.w += 1;
      home.l += 1;
    } else {
      home.d += 1;
      away.d += 1;
    }
  }

  const baseRows: TeamAggRow[] = Array.from(map.values())
    .map((r) => ({
      ...r,
      dif: r.gf - r.ga,
      pts: r.w * 3 + r.d + r.pointsAdjustment,
    }))
    .sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      return compareOverallFallback(a, b);
    });

  if (tiebreaker !== 'h2h') {
    return baseRows;
  }

  // Apply H2H tiebreaking to each group of teams tied on `pts`
  const finalRows: TeamAggRow[] = [];
  let i = 0;
  while (i < baseRows.length) {
    let j = i + 1;
    while (j < baseRows.length && baseRows[j].pts === baseRows[i].pts) {
      j++;
    }
    const group = baseRows.slice(i, j);
    if (group.length > 1) {
      finalRows.push(...sortTiedGroupByH2h(group, playedMatches));
    } else {
      finalRows.push(group[0]);
    }
    i = j;
  }

  return finalRows;
}

/**
 * Computes the live standings table from teams + played matches,
 * supporting either Goal Difference (`Pts > Dif > GF`) or Head-to-Head (`Pts > H2H > Dif > GF`),
 * position movement (`posDelta`), and mathematical clinching badges (`clinchBadge`) using `allSeasonMatches`.
 */
export function computeDomesticStandings(
  league: DomesticLeague,
  teams: DomesticLeagueTeam[],
  matches: DomesticLeagueMatch[],
  allSeasonMatches?: DomesticLeagueMatch[]
): StandingRow[] {
  const tiebreaker: LeagueTiebreaker = league.tiebreaker ?? 'goal_diff';
  const rows = computeOrderedTeamRows(teams, matches, tiebreaker);

  // Determine the latest round that has at least 1 played match
  let latestPlayedRound: number | null = null;
  for (const m of matches) {
    if (m.home_goals !== null && m.away_goals !== null) {
      if (latestPlayedRound === null || m.round > latestPlayedRound) {
        latestPlayedRound = m.round;
      }
    }
  }

  // Compute previous positions using only rounds strictly before `latestPlayedRound`
  let prevPosMap: Map<number, number> | null = null;
  if (latestPlayedRound !== null) {
    const prevMatches = matches.filter(
      (m) => m.round < latestPlayedRound! && m.home_goals !== null && m.away_goals !== null
    );
    if (prevMatches.length > 0) {
      const prevRows = computeOrderedTeamRows(teams, prevMatches, tiebreaker);
      prevPosMap = new Map(prevRows.map((r, idx) => [r.teamId, idx + 1]));
    }
  }

  // Count total scheduled games per team across the full season to compute max possible points
  const seasonPool = allSeasonMatches ?? matches;
  const scheduledGames = new Map<number, number>();
  for (const m of seasonPool) {
    scheduledGames.set(m.home_team_id, (scheduledGames.get(m.home_team_id) ?? 0) + 1);
    scheduledGames.set(m.away_team_id, (scheduledGames.get(m.away_team_id) ?? 0) + 1);
  }

  const maxPtsByTeam = new Map<number, number>();
  const curPtsByTeam = new Map<number, number>();
  for (const r of rows) {
    const totalSched = scheduledGames.get(r.teamId) ?? r.g;
    const remaining = Math.max(0, totalSched - r.g);
    curPtsByTeam.set(r.teamId, r.pts);
    maxPtsByTeam.set(r.teamId, r.pts + remaining * 3);
  }

  const total = rows.length;
  const isSplit = league.format_type === 'split';
  const uclEnd = league.ucl_spots || 0;
  const uclQualEnd = uclEnd + (league.ucl_qual_spots || 0);
  const uelEnd = uclQualEnd + (league.uel_spots || 0);
  const uelQualEnd = uelEnd + (league.uel_qual_spots || 0);
  const ueclEnd = uelQualEnd + (league.uecl_spots || 0);
  const ueclPlayoffEnd = ueclEnd + (league.uecl_playoff_spots || 0);
  const relSpots = league.relegation_spots || 0;
  const relPlayoffSpots = league.relegation_playoff_spots || 0;
  const relStart = total - relSpots + 1;
  const relPlayoffStart = total - relSpots - relPlayoffSpots + 1;

  // Helper: true if `teamId` is strictly mathematically guaranteed to finish in top `k`
  const clinchedTop = (teamId: number, k: number): boolean => {
    if (k <= 0 || k >= total || seasonPool.length === 0) return false;
    const myPts = curPtsByTeam.get(teamId) ?? 0;
    let canCatchOrPass = 0;
    for (const r of rows) {
      if (r.teamId === teamId) continue;
      if ((maxPtsByTeam.get(r.teamId) ?? 0) >= myPts) {
        canCatchOrPass++;
      }
    }
    return canCatchOrPass < k;
  };

  // Helper: true if `teamId` is strictly mathematically locked into bottom `b`
  const lockedBottom = (teamId: number, b: number): boolean => {
    if (b <= 0 || b >= total || seasonPool.length === 0) return false;
    const myMax = maxPtsByTeam.get(teamId) ?? 0;
    let strictlyAhead = 0;
    for (const r of rows) {
      if (r.teamId === teamId) continue;
      if ((curPtsByTeam.get(r.teamId) ?? 0) > myMax) {
        strictlyAhead++;
      }
    }
    return strictlyAhead >= total - b;
  };

  // Detect which point totals have an active H2H tiebreak (>=2 teams tied AND >=1 played match between them)
  const activeH2hPointTotals = new Set<number>();
  if (tiebreaker === 'h2h') {
    const byPts = new Map<number, Set<number>>();
    for (const r of rows) {
      if (!byPts.has(r.pts)) byPts.set(r.pts, new Set());
      byPts.get(r.pts)!.add(r.teamId);
    }
    for (const [ptsVal, idSet] of byPts.entries()) {
      if (idSet.size < 2) continue;
      const hasMatch = matches.some(
        (m) =>
          m.home_goals !== null &&
          m.away_goals !== null &&
          idSet.has(m.home_team_id) &&
          idSet.has(m.away_team_id)
      );
      if (hasMatch) activeH2hPointTotals.add(ptsVal);
    }
  }

  return rows.map((r, idx) => {
    const pos = idx + 1;
    let zone: StandingZone = 'none';
    if (pos <= uclEnd) zone = 'ucl';
    else if (pos <= uclQualEnd) zone = 'ucl_qual';
    else if (pos <= uelEnd) zone = 'uel';
    else if (pos <= uelQualEnd) zone = 'uel_qual';
    else if (pos <= ueclEnd) zone = 'uecl';
    else if (pos <= ueclPlayoffEnd) zone = 'uecl_playoff';
    else if (relSpots > 0 && pos >= relStart) zone = 'relegation';
    else if (relPlayoffSpots > 0 && pos >= relPlayoffStart) zone = 'relegation_playoff';

    const prevPos = prevPosMap ? prevPosMap.get(r.teamId) : undefined;
    const posDelta = prevPos !== undefined ? prevPos - pos : null;

    // Mathematical clinching badge
    let clinchBadge: ClinchBadge | null = null;
    if (total >= 2 && r.g > 0) {
      if (isSplit) {
        const champEnd = uclQualEnd > 0 ? uclQualEnd : uclEnd;
        const relGroupCount = relSpots + relPlayoffSpots;
        if (champEnd > 0 && clinchedTop(r.teamId, champEnd)) {
          clinchBadge = { label: '✓ Campeonato', tone: 'championship' };
        } else if (relSpots > 0 && lockedBottom(r.teamId, relSpots)) {
          clinchBadge = { label: '✗ Descendido', tone: 'relegated' };
        } else if (relGroupCount > 0 && lockedBottom(r.teamId, relGroupCount)) {
          clinchBadge = { label: '✗ Gr. Descenso', tone: 'relegation_group' };
        }
      } else {
        const allUclEnd = uclQualEnd;
        const allEuropeEnd = ueclEnd;
        if (clinchedTop(r.teamId, 1)) {
          clinchBadge = { label: '🏆 Campeón', tone: 'gold' };
        } else if (uclEnd > 0 && clinchedTop(r.teamId, uclEnd)) {
          clinchBadge = { label: '✓ UCL', tone: 'ucl' };
        } else if (allUclEnd > uclEnd && clinchedTop(r.teamId, allUclEnd)) {
          clinchBadge = { label: '✓ UCL Prev', tone: 'ucl' };
        } else if (allEuropeEnd > allUclEnd && clinchedTop(r.teamId, allEuropeEnd)) {
          clinchBadge = { label: '✓ Europa', tone: 'europe' };
        } else if (relSpots > 0 && lockedBottom(r.teamId, relSpots)) {
          clinchBadge = { label: '✗ Descendido', tone: 'relegated' };
        }
      }
    }

    return {
      pos,
      posDelta,
      teamId: r.teamId,
      name: r.name,
      g: r.g,
      w: r.w,
      d: r.d,
      l: r.l,
      gf: r.gf,
      ga: r.ga,
      dif: r.dif,
      pts: r.pts,
      pointsAdjustment: r.pointsAdjustment,
      zone,
      clinchBadge,
      hasH2hTiebreak: activeH2hPointTotals.has(r.pts),
    };
  });
}

/**
 * Computes the mini-table and match list for a group of teams tied on `tiedPoints`
 * under the H2H tiebreaker rule.
 */
export function computeH2hTiebreakDetails(
  leagueName: string,
  standings: StandingRow[],
  matchesUpToRound: DomesticLeagueMatch[],
  allSeasonMatches: DomesticLeagueMatch[],
  tiedPoints: number
): H2hTiebreakDetails {
  const tiedRows = standings.filter((r) => r.pts === tiedPoints);
  const tiedIds = new Set(tiedRows.map((r) => r.teamId));
  const nameById = new Map(tiedRows.map((r) => [r.teamId, r.name]));

  const miniMap = new Map<number, H2hTiebreakMiniRow>();
  for (const r of tiedRows) {
    miniMap.set(r.teamId, {
      teamId: r.teamId,
      name: r.name,
      g: 0,
      w: 0,
      d: 0,
      l: 0,
      gf: 0,
      ga: 0,
      dif: 0,
      pts: 0,
    });
  }

  const playedMatches: H2hTiebreakMatchInfo[] = [];
  const playedIds = new Set<number>();

  for (const m of matchesUpToRound) {
    if (!tiedIds.has(m.home_team_id) || !tiedIds.has(m.away_team_id)) continue;
    if (m.home_goals === null || m.away_goals === null) continue;

    playedIds.add(m.id);
    const h = miniMap.get(m.home_team_id)!;
    const a = miniMap.get(m.away_team_id)!;

    h.g += 1;
    a.g += 1;
    h.gf += m.home_goals;
    h.ga += m.away_goals;
    a.gf += m.away_goals;
    a.ga += m.home_goals;

    if (m.home_goals > m.away_goals) {
      h.w += 1;
      h.pts += 3;
      a.l += 1;
    } else if (m.away_goals > m.home_goals) {
      a.w += 1;
      a.pts += 3;
      h.l += 1;
    } else {
      h.d += 1;
      a.d += 1;
      h.pts += 1;
      a.pts += 1;
    }

    playedMatches.push({
      id: m.id,
      round: m.round,
      homeName: nameById.get(m.home_team_id) || `#${m.home_team_id}`,
      awayName: nameById.get(m.away_team_id) || `#${m.away_team_id}`,
      homeGoals: m.home_goals,
      awayGoals: m.away_goals,
    });
  }

  const pendingMatches: H2hTiebreakMatchInfo[] = [];
  for (const m of allSeasonMatches) {
    if (!tiedIds.has(m.home_team_id) || !tiedIds.has(m.away_team_id)) continue;
    if (playedIds.has(m.id)) continue;
    pendingMatches.push({
      id: m.id,
      round: m.round,
      homeName: nameById.get(m.home_team_id) || `#${m.home_team_id}`,
      awayName: nameById.get(m.away_team_id) || `#${m.away_team_id}`,
      homeGoals: null,
      awayGoals: null,
    });
  }

  playedMatches.sort((a, b) => a.round - b.round || a.id - b.id);
  pendingMatches.sort((a, b) => a.round - b.round || a.id - b.id);

  // Preserve the official standings order of the tied teams
  const miniTable = tiedRows.map((r) => {
    const row = miniMap.get(r.teamId)!;
    return { ...row, dif: row.gf - row.ga };
  });

  return {
    leagueName,
    tiedPoints,
    miniTable,
    playedMatches,
    pendingMatches,
  };
}

/**
 * Picks the most relevant matchday to display by default:
 * - The highest round that already has at least one match on or before today (or has results),
 *   preferring an unfinished round over a finished one if today's date has reached it.
 */
export function getDefaultActiveRound(matches: DomesticLeagueMatch[]): number {
  if (matches.length === 0) return 1;

  const rounds = Array.from(new Set(matches.map((m) => m.round))).sort((a, b) => a - b);
  const nowMs = Date.now();

  let latestByDate: number | null = null;
  let latestPlayed: number | null = null;

  for (const r of rounds) {
    const rMatches = matches.filter((m) => m.round === r);
    const hasPlayed = rMatches.some((m) => m.home_goals !== null && m.away_goals !== null);
    if (hasPlayed) latestPlayed = r;

    const hasStartedByDate = rMatches.some(
      (m) => m.match_date && new Date(m.match_date).getTime() <= nowMs
    );
    if (hasStartedByDate) latestByDate = r;
  }

  if (latestByDate !== null && latestPlayed !== null) {
    return Math.max(latestByDate, latestPlayed);
  }
  return latestPlayed ?? latestByDate ?? rounds[0];
}
