import type {
  FixtureMatchData,
  FixtureTeam,
  LeagueFixtureResult,
  ScheduledMatch,
  ScheduledRound,
} from './leagueFixture';

export interface SwissTournamentOutput {
  activeTeams: FixtureTeam[];
  excludedTeams: FixtureTeam[];
  fixture: LeagueFixtureResult;
}

function getPairKey(idA: number, idB: number): string {
  return idA < idB ? `${idA}_${idB}` : `${idB}_${idA}`;
}

/**
 * Builds `numRounds` disjoint perfect matchings on `m` slots (even; if `n` is odd, slot `byeSlot = n`
 * represents FECHA LIBRE) maximizing total H2H matches, especially in the earliest rounds.
 *
 * Uses minimum-remaining-H2H-degree greedy matching + intra-round 2-opt improvements
 * across multiple randomized restarts.
 */
function buildMaxH2hRounds(
  m: number,
  byeSlot: number,
  numRounds: number,
  isH2h: Uint8Array[],
  h2hCounts: Uint16Array[]
): { rounds: Int16Array[]; counts: number[] } {
  const restarts = m > 60 ? 8 : 25;
  let bestRounds: Int16Array[] = [];
  let bestCounts: number[] = [];
  let bestTotalNoH2h = Number.POSITIVE_INFINITY;
  let bestWeightedPenalty = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < restarts; attempt++) {
    const usedEdge: Uint8Array[] = Array.from({ length: m }, () => new Uint8Array(m));
    const remH2hDeg = new Int32Array(m);
    for (let i = 0; i < m; i++) {
      let d = 0;
      for (let j = 0; j < m; j++) {
        if (i !== j && isH2h[i][j]) d++;
      }
      remH2hDeg[i] = d;
    }

    const rounds: Int16Array[] = [];
    const roundNoH2h: number[] = [];
    let failed = false;

    for (let r = 0; r < numRounds; r++) {
      const partner = new Int16Array(m).fill(-1);
      const matched = new Uint8Array(m);

      // Step 1: Min-degree greedy matching prioritizing H2H edges
      for (let step = 0; step < m / 2; step++) {
        let u = -1;
        let bestDeg = Number.POSITIVE_INFINITY;

        for (let i = 0; i < m; i++) {
          if (matched[i]) continue;
          let availH2h = 0;
          for (let j = 0; j < m; j++) {
            if (!matched[j] && i !== j && !usedEdge[i][j] && isH2h[i][j]) {
              availH2h++;
            }
          }
          // Vertices with available H2H neighbors go first (tightest degree first);
          // vertices with 0 H2H neighbors (including byeSlot) wait until the end.
          const key = availH2h === 0 ? 10000 + Math.random() : availH2h + Math.random() * 0.35;
          if (key < bestDeg) {
            bestDeg = key;
            u = i;
          }
        }

        if (u === -1) break;

        let bestV = -1;
        let bestScore = Number.POSITIVE_INFINITY;

        for (let v = 0; v < m; v++) {
          if (matched[v] || v === u || usedEdge[u][v]) continue;
          if (isH2h[u][v]) {
            const score = remH2hDeg[v] + Math.random() * 0.5;
            if (score < bestScore) {
              bestScore = score;
              bestV = v;
            }
          }
        }

        if (bestV === -1) {
          for (let v = 0; v < m; v++) {
            if (matched[v] || v === u || usedEdge[u][v]) continue;
            const score = remH2hDeg[v] + Math.random() * 2;
            if (score < bestScore) {
              bestScore = score;
              bestV = v;
            }
          }
        }

        if (bestV === -1) {
          let repaired = false;
          for (let v = 0; v < m && !repaired; v++) {
            if (matched[v] || v === u) continue;
            for (let a = 0; a < m && !repaired; a++) {
              if (!matched[a]) continue;
              const b = partner[a];
              if (a >= b) continue;
              if (!usedEdge[u][a] && !usedEdge[v][b]) {
                partner[u] = a;
                partner[a] = u;
                partner[v] = b;
                partner[b] = v;
                matched[u] = 1;
                matched[v] = 1;
                repaired = true;
              } else if (!usedEdge[u][b] && !usedEdge[v][a]) {
                partner[u] = b;
                partner[b] = u;
                partner[v] = a;
                partner[a] = v;
                matched[u] = 1;
                matched[v] = 1;
                repaired = true;
              }
            }
          }
          if (!repaired) {
            failed = true;
            break;
          }
        } else {
          partner[u] = bestV;
          partner[bestV] = u;
          matched[u] = 1;
          matched[bestV] = 1;
        }
      }

      if (failed) break;

      // Step 2: Intra-round 2-opt optimization to maximize H2H edges in this round
      let improved = true;
      let passes = 0;
      while (improved && passes < 15) {
        improved = false;
        passes++;
        for (let a = 0; a < m; a++) {
          const b = partner[a];
          if (a >= b) continue;
          const curAB = isH2h[a][b];

          for (let c = a + 1; c < m; c++) {
            if (c === b) continue;
            const d = partner[c];
            if (c >= d || d === a || d === b) continue;

            const curScore = curAB + isH2h[c][d];
            if (curScore === 2) continue;

            // Option 1: (a, c) + (b, d)
            if (!usedEdge[a][c] && !usedEdge[b][d]) {
              const newScore = isH2h[a][c] + isH2h[b][d];
              if (
                newScore > curScore ||
                (newScore === curScore &&
                  h2hCounts[a][c] + h2hCounts[b][d] > h2hCounts[a][b] + h2hCounts[c][d] &&
                  curScore === 1)
              ) {
                partner[a] = c;
                partner[c] = a;
                partner[b] = d;
                partner[d] = b;
                improved = true;
                break;
              }
            }

            // Option 2: (a, d) + (b, c)
            if (!usedEdge[a][d] && !usedEdge[b][c]) {
              const newScore = isH2h[a][d] + isH2h[b][c];
              if (
                newScore > curScore ||
                (newScore === curScore &&
                  h2hCounts[a][d] + h2hCounts[b][c] > h2hCounts[a][b] + h2hCounts[c][d] &&
                  curScore === 1)
              ) {
                partner[a] = d;
                partner[d] = a;
                partner[b] = c;
                partner[c] = b;
                improved = true;
                break;
              }
            }
          }
        }
      }

      // Commit round edges (BYE edge does not count as a NO PJ match)
      let noH2h = 0;
      for (let u = 0; u < m; u++) {
        const v = partner[u];
        if (u < v) {
          usedEdge[u][v] = 1;
          usedEdge[v][u] = 1;
          if (u === byeSlot || v === byeSlot) continue;
          if (isH2h[u][v]) {
            remH2hDeg[u]--;
            remH2hDeg[v]--;
          } else {
            noH2h++;
          }
        }
      }

      rounds.push(partner);
      roundNoH2h.push(noH2h);
    }

    if (failed) continue;

    // Sort rounds so rounds with fewest NO PJ come FIRST, and NO PJ concentrate at the end
    const order = rounds.map((_, i) => i).sort((a, b) => roundNoH2h[a] - roundNoH2h[b]);
    const sortedRounds = order.map((i) => rounds[i]);
    const sortedCounts = order.map((i) => roundNoH2h[i]);

    let totalNoH2h = 0;
    let weightedPenalty = 0;
    for (let r = 0; r < numRounds; r++) {
      totalNoH2h += sortedCounts[r];
      const weight = numRounds - r;
      weightedPenalty += sortedCounts[r] * weight * weight;
    }

    if (
      totalNoH2h < bestTotalNoH2h ||
      (totalNoH2h === bestTotalNoH2h && weightedPenalty < bestWeightedPenalty)
    ) {
      bestTotalNoH2h = totalNoH2h;
      bestWeightedPenalty = weightedPenalty;
      bestRounds = sortedRounds;
      bestCounts = sortedCounts;
      if (bestTotalNoH2h === 0) break;
    }
  }

  return { rounds: bestRounds, counts: bestCounts };
}

interface DirectedEdge {
  roundIdx: number;
  home: number;
  away: number;
}

/**
 * Orients all real matches across `activeRounds` so that every team `u` has
 * `floor(played[u] / 2) <= homeCount[u] <= ceil(played[u] / 2)`
 * (i.e. exact 4H/4A for every team that plays 8 matches, and 3H/4A or 4H/3A for any team with a BYE),
 * while maximizing matches where the home team has real non-neutral local H2H history.
 */
function orientBalancedHomeAway(
  activeRounds: Int16Array[],
  n: number,
  byeSlot: number,
  hasHomeHistory: Uint8Array[]
): DirectedEdge[] {
  const edges: DirectedEdge[] = [];
  const homeCount = new Int32Array(n);
  const playedCount = new Int32Array(n);

  for (let r = 0; r < activeRounds.length; r++) {
    const partner = activeRounds[r];
    for (let u = 0; u < n; u++) {
      const v = partner[u];
      if (u >= v || v === byeSlot) continue;

      playedCount[u]++;
      playedCount[v]++;

      const uLocal = hasHomeHistory[u][v] === 1;
      const vLocal = hasHomeHistory[v][u] === 1;
      let home = u;
      let away = v;

      if (uLocal && !vLocal) {
        home = u;
        away = v;
      } else if (!uLocal && vLocal) {
        home = v;
        away = u;
      } else if (homeCount[v] < homeCount[u] || (homeCount[v] === homeCount[u] && (r + u + v) % 2 === 1)) {
        home = v;
        away = u;
      }

      edges.push({ roundIdx: r, home, away });
      homeCount[home]++;
    }
  }

  const targetMin = new Int32Array(n);
  const targetMax = new Int32Array(n);
  for (let u = 0; u < n; u++) {
    targetMin[u] = Math.floor(playedCount[u] / 2);
    targetMax[u] = Math.ceil(playedCount[u] / 2);
  }

  // Build adjacency list of directed edge indices for fast Dijkstra on larger `n`
  const runAugment = (isSource: (u: number) => boolean, isSink: (u: number) => boolean) => {
    for (let guard = 0; guard < n * 4; guard++) {
      let source = -1;
      for (let u = 0; u < n; u++) {
        if (isSource(u)) {
          source = u;
          break;
        }
      }
      if (source === -1) break;

      const dist = new Int32Array(n).fill(1e9);
      const prevEdge = new Int32Array(n).fill(-1);
      const prevNode = new Int32Array(n).fill(-1);
      const settled = new Uint8Array(n);
      dist[source] = 0;

      let sink = -1;

      for (let step = 0; step < n; step++) {
        let u = -1;
        let bestD = 1e9;
        for (let i = 0; i < n; i++) {
          if (!settled[i] && dist[i] < bestD) {
            bestD = dist[i];
            u = i;
          }
        }
        if (u === -1) break;
        settled[u] = 1;

        if (u !== source && isSink(u)) {
          sink = u;
          break;
        }

        for (let eIdx = 0; eIdx < edges.length; eIdx++) {
          const e = edges[eIdx];
          if (e.home !== u) continue;
          const v = e.away;
          if (settled[v]) continue;

          const losesLocal = hasHomeHistory[u][v] === 1 && hasHomeHistory[v][u] === 0;
          const flipCost = losesLocal ? 10 : 1;

          if (dist[u] + flipCost < dist[v]) {
            dist[v] = dist[u] + flipCost;
            prevNode[v] = u;
            prevEdge[v] = eIdx;
          }
        }
      }

      if (sink === -1) break;

      let curr = sink;
      while (curr !== source) {
        const eIdx = prevEdge[curr];
        const e = edges[eIdx];
        const oldHome = e.home;
        const oldAway = e.away;
        e.home = oldAway;
        e.away = oldHome;
        curr = prevNode[curr];
      }

      homeCount[source]--;
      homeCount[sink]++;
    }
  };

  // Pass 1: Push excess (> targetMax) to deficit (< targetMin)
  runAugment((u) => homeCount[u] > targetMax[u], (v) => homeCount[v] < targetMin[v]);
  // Pass 2: Push any remaining excess (> targetMax) to any slack (< targetMax)
  runAugment((u) => homeCount[u] > targetMax[u], (v) => homeCount[v] < targetMax[v]);
  // Pass 3: Pull from any slack (> targetMin) into any remaining deficit (< targetMin)
  runAugment((u) => homeCount[u] > targetMin[u], (v) => homeCount[v] < targetMin[v]);

  return edges;
}

/**
 * Generates a Swiss / League-Phase style fixture (default 8 rounds):
 * - When `onlyWithCoincidences` is true (default), automatically filters out teams that have
 *   0 H2H coincidences within `teams` and returns them in `excludedTeams`.
 * - Works for both even and odd numbers of active teams (adds FECHA LIBRE when odd).
 * - Maximizes total real H2H matches across the `numRounds` rounds and concentrates H2H matches
 *   in the earliest rounds (pushing any unavoidable `Sin H2H` to the final rounds).
 * - Guarantees balanced Home/Away (exact 4H/4A for 8 played games; 3H/4A or 4H/3A if a team had a BYE),
 *   prioritizing local H2H history.
 */
export function generateSwissLeagueFixture(
  teams: FixtureTeam[],
  h2hMatchesDict: Map<string, FixtureMatchData[]>,
  numRounds = 8,
  onlyWithCoincidences = true
): SwissTournamentOutput {
  let activeTeams = teams;
  let excludedTeams: FixtureTeam[] = [];

  if (onlyWithCoincidences) {
    const withH2h: FixtureTeam[] = [];
    const withoutH2h: FixtureTeam[] = [];

    for (let i = 0; i < teams.length; i++) {
      let hasAny = false;
      for (let j = 0; j < teams.length; j++) {
        if (i === j) continue;
        const matches = h2hMatchesDict.get(getPairKey(teams[i].id, teams[j].id));
        if (matches && matches.length > 0) {
          hasAny = true;
          break;
        }
      }
      if (hasAny) withH2h.push(teams[i]);
      else withoutH2h.push(teams[i]);
    }

    activeTeams = withH2h;
    excludedTeams = withoutH2h;
  }

  const n = activeTeams.length;
  if (n <= numRounds) {
    throw new Error(
      `Se necesitan al menos ${numRounds + 1} equipos con coincidencias H2H para armar ${numRounds} jornadas (actual: ${n}).`
    );
  }

  const hasBye = n % 2 === 1;
  const m = hasBye ? n + 1 : n;
  const byeSlot = hasBye ? n : -1;

  const isH2h: Uint8Array[] = Array.from({ length: m }, () => new Uint8Array(m));
  const h2hCounts: Uint16Array[] = Array.from({ length: m }, () => new Uint16Array(m));
  const hasHomeHistory: Uint8Array[] = Array.from({ length: n }, () => new Uint8Array(n));

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const teamA = activeTeams[i];
      const teamB = activeTeams[j];
      const matches = h2hMatchesDict.get(getPairKey(teamA.id, teamB.id)) || [];

      if (matches.length > 0) {
        isH2h[i][j] = 1;
        isH2h[j][i] = 1;
        h2hCounts[i][j] = matches.length;
        h2hCounts[j][i] = matches.length;

        let aHome = false;
        let bHome = false;
        for (let k = 0; k < matches.length; k++) {
          const match = matches[k];
          if (match.is_neutral) continue;
          if (match.home_team_id === teamA.id) aHome = true;
          else if (match.home_team_id === teamB.id) bHome = true;
          if (aHome && bHome) break;
        }
        hasHomeHistory[i][j] = aHome ? 1 : 0;
        hasHomeHistory[j][i] = bHome ? 1 : 0;
      }
    }
  }

  const { rounds: bestActiveRounds, counts: bestCounts } = buildMaxH2hRounds(
    m,
    byeSlot,
    numRounds,
    isH2h,
    h2hCounts
  );

  const directedEdges = orientBalancedHomeAway(bestActiveRounds, n, byeSlot, hasHomeHistory);

  const roundBuckets: ScheduledMatch[][] = Array.from({ length: numRounds }, () => []);
  for (const e of directedEdges) {
    roundBuckets[e.roundIdx].push({
      round: e.roundIdx + 1,
      home: activeTeams[e.home],
      away: activeTeams[e.away],
      h2hCount: h2hCounts[e.home][e.away],
      homeHasLocalHistory: hasHomeHistory[e.home][e.away] === 1,
      awayHasLocalHistory: hasHomeHistory[e.away][e.home] === 1,
    });
  }

  const rounds: ScheduledRound[] = [];
  let totalMatches = 0;
  let totalNoH2hMatches = 0;
  let firstNoH2hRound: number | null = null;

  for (let r = 0; r < numRounds; r++) {
    const matches = roundBuckets[r];
    matches.sort((a, b) => {
      if (a.h2hCount === 0 && b.h2hCount > 0) return 1;
      if (a.h2hCount > 0 && b.h2hCount === 0) return -1;
      return b.h2hCount - a.h2hCount;
    });

    const byeTeam =
      byeSlot >= 0 && bestActiveRounds[r][byeSlot] >= 0
        ? activeTeams[bestActiveRounds[r][byeSlot]]
        : null;

    const noH2hCount = bestCounts[r];
    totalMatches += matches.length;
    totalNoH2hMatches += noH2hCount;
    if (noH2hCount > 0 && firstNoH2hRound === null) {
      firstNoH2hRound = r + 1;
    }

    rounds.push({
      round: r + 1,
      matches,
      byeTeam,
      noH2hCount,
    });
  }

  return {
    activeTeams,
    excludedTeams,
    fixture: {
      rounds,
      totalMatches,
      totalNoH2hMatches,
      firstNoH2hRound,
    },
  };
}
