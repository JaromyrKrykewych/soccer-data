import type { FixtureMatchData, FixtureTeam } from './leagueFixture';

export interface PotTeam {
  team: FixtureTeam;
  pot: number; // 1..5
  coincidences: number; // number of other selected teams faced
  totalMatches: number; // total matches against selected teams
}

export interface GroupMatch {
  groupName: string;
  round: number; // 1..10 (1..5 Ida, 6..10 Vuelta)
  leg: 'Ida' | 'Vuelta';
  home: FixtureTeam;
  away: FixtureTeam;
  h2hCount: number;
  homeHasLocalHistory: boolean;
}

export interface GroupRound {
  round: number;
  leg: 'Ida' | 'Vuelta';
  matches: GroupMatch[];
  byeTeam: FixtureTeam | null;
}

export interface TournamentGroup {
  name: string; // "Grupo A" .. "Grupo F"
  teams: PotTeam[]; // ordered by pot 1..5
  rounds: GroupRound[]; // 10 rounds (Ida y Vuelta)
  totalPairs: number; // 10 pairs for 5 teams
  noH2hPairs: number;
  missingLocalLegs: number; // legs where home team has no local history
}

export interface GroupTournamentResult {
  usePots: boolean;
  numGroups: number;
  groupSize: number;
  pots: PotTeam[][]; // groupSize pots of numGroups teams (empty if usePots = false)
  allTeamsStats: PotTeam[]; // all teams sorted by H2H coincidences
  groups: TournamentGroup[]; // numGroups groups of groupSize teams
  totalPairs: number;
  totalNoH2hPairs: number;
  totalMatches: number;
}

function getPairKey(idA: number, idB: number): string {
  return idA < idB ? `${idA}_${idB}` : `${idB}_${idA}`;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Generates a group-stage Ida y Vuelta tournament (e.g. 6x5 = 30 teams with pots, or 10x5 = 50 teams without pots):
 * - When `usePots` is true: seeds teams into `groupSize` pots of `numGroups` based on H2H rivals
 *   and assigns 1 team per pot to each group, optimizing swaps within each pot.
 * - When `usePots` is false: freely groups teams without pot restrictions to maximize H2H density
 *   (especially effective in sparse lower divisions like 10 groups of 5).
 * - Builds a home & away (Ida y Vuelta) fixture per group, with FECHA LIBRE each round for odd group sizes,
 *   and pushes any `NO PJ` pair to the final rounds of each leg.
 */
export function generateGroupStageTournament(
  teams: FixtureTeam[],
  h2hMatchesDict: Map<string, FixtureMatchData[]>,
  numGroups = 6,
  groupSize = 5,
  usePots = true
): GroupTournamentResult {
  const expectedTotal = numGroups * groupSize;
  if (teams.length !== expectedTotal) {
    throw new Error(`Se requieren exactamente ${expectedTotal} equipos (actual: ${teams.length}).`);
  }

  const n = teams.length;
  const h2hCount: Uint16Array[] = Array.from({ length: n }, () => new Uint16Array(n));
  const isNoH2h: Uint8Array[] = Array.from({ length: n }, () => new Uint8Array(n));
  const hasHomeHistory: Uint8Array[] = Array.from({ length: n }, () => new Uint8Array(n));

  const coincidences = new Int32Array(n);
  const totalMatches = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const teamA = teams[i];
      const teamB = teams[j];
      const matches = h2hMatchesDict.get(getPairKey(teamA.id, teamB.id)) || [];

      if (matches.length === 0) {
        isNoH2h[i][j] = 1;
        isNoH2h[j][i] = 1;
      } else {
        h2hCount[i][j] = matches.length;
        h2hCount[j][i] = matches.length;
        coincidences[i]++;
        coincidences[j]++;
        totalMatches[i] += matches.length;
        totalMatches[j] += matches.length;

        let aHome = false;
        let bHome = false;
        for (let k = 0; k < matches.length; k++) {
          const m = matches[k];
          if (m.is_neutral) continue;
          if (m.home_team_id === teamA.id) aHome = true;
          else if (m.home_team_id === teamB.id) bHome = true;
          if (aHome && bHome) break;
        }
        hasHomeHistory[i][j] = aHome ? 1 : 0;
        hasHomeHistory[j][i] = bHome ? 1 : 0;
      }
    }
  }

  // Sort team indices descending by H2H coincidences, then total H2H matches, then name
  const sortedIndices = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    if (coincidences[b] !== coincidences[a]) return coincidences[b] - coincidences[a];
    if (totalMatches[b] !== totalMatches[a]) return totalMatches[b] - totalMatches[a];
    return teams[a].current_name.localeCompare(teams[b].current_name);
  });

  const allTeamsStats: PotTeam[] = sortedIndices.map((idx, rank) => ({
    team: teams[idx],
    pot: Math.floor(rank / numGroups) + 1,
    coincidences: coincidences[idx],
    totalMatches: totalMatches[idx],
  }));

  // Partition into `groupSize` pots of `numGroups` teams each when `usePots` is enabled
  const potIndices: number[][] = [];
  const pots: PotTeam[][] = [];
  if (usePots) {
    for (let p = 0; p < groupSize; p++) {
      const slice = sortedIndices.slice(p * numGroups, (p + 1) * numGroups);
      potIndices.push(slice);
      pots.push(
        slice.map((idx) => ({
          team: teams[idx],
          pot: p + 1,
          coincidences: coincidences[idx],
          totalMatches: totalMatches[idx],
        }))
      );
    }
  }

  // Cost of a single group (array of `groupSize` team indices)
  const evalGroupCost = (groupMembers: number[]): number => {
    let noH2h = 0;
    let missingLocal = 0;
    for (let i = 0; i < groupMembers.length; i++) {
      const a = groupMembers[i];
      for (let j = i + 1; j < groupMembers.length; j++) {
        const b = groupMembers[j];
        if (isNoH2h[a][b]) {
          noH2h++;
        } else {
          if (!hasHomeHistory[a][b]) missingLocal++;
          if (!hasHomeHistory[b][a]) missingLocal++;
        }
      }
    }
    // Primary: minimize total NO PJ (weight 10000), secondary: spread unavoidable NO PJ (noH2h^2 * 50),
    // tertiary: minimize missing local-venue legs (weight 1)
    return noH2h * 10000 + noH2h * noH2h * 50 + missingLocal;
  };

  const evalAllCost = (assignment: number[][]): number => {
    let total = 0;
    for (let g = 0; g < numGroups; g++) {
      total += evalGroupCost(assignment[g]);
    }
    return total;
  };

  // Multi-start greedy + 2-swap local search + simulated annealing
  const restarts = usePots ? 60 : 40;
  let bestAssignment: number[][] = [];
  let bestCost = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < restarts; attempt++) {
    const assignment: number[][] = Array.from({ length: numGroups }, () => []);

    if (usePots) {
      // Pot-constrained initialization
      const pot0 = shuffle(potIndices[0]);
      for (let g = 0; g < numGroups; g++) {
        assignment[g].push(pot0[g]);
      }

      for (let p = 1; p < groupSize; p++) {
        const candidates = shuffle(potIndices[p]);
        const usedGroups = new Set<number>();

        for (const teamIdx of candidates) {
          let chosenGroup = -1;
          let chosenDelta = Number.POSITIVE_INFINITY;

          for (let g = 0; g < numGroups; g++) {
            if (usedGroups.has(g)) continue;
            let delta = 0;
            for (const existing of assignment[g]) {
              if (isNoH2h[teamIdx][existing]) {
                delta += 10000;
              } else {
                if (!hasHomeHistory[teamIdx][existing]) delta += 1;
                if (!hasHomeHistory[existing][teamIdx]) delta += 1;
              }
            }
            if (delta < chosenDelta) {
              chosenDelta = delta;
              chosenGroup = g;
            }
          }

          assignment[chosenGroup].push(teamIdx);
          usedGroups.add(chosenGroup);
        }
      }
    } else {
      // Unrestricted initialization: seed groups with low-degree or random teams, then greedily pack H2H clusters
      const pool =
        attempt % 2 === 0
          ? shuffle(sortedIndices)
          : sortedIndices.slice().reverse(); // lowest-degree first so sparse teams grab their few rivals
      const available = new Set<number>(pool);

      for (let g = 0; g < numGroups; g++) {
        // Pick first available team as seed
        const first = pool.find((idx) => available.has(idx))!;
        assignment[g].push(first);
        available.delete(first);

        while (assignment[g].length < groupSize) {
          let bestCandidate = -1;
          let bestDelta = Number.POSITIVE_INFINITY;

          for (const cand of available) {
            let delta = 0;
            for (const existing of assignment[g]) {
              if (isNoH2h[cand][existing]) {
                delta += 10000;
              } else {
                if (!hasHomeHistory[cand][existing]) delta += 1;
                if (!hasHomeHistory[existing][cand]) delta += 1;
              }
            }
            // Slight random tie-break across restarts
            const jitter = Math.random() * 0.5;
            if (delta + jitter < bestDelta) {
              bestDelta = delta + jitter;
              bestCandidate = cand;
            }
          }

          assignment[g].push(bestCandidate);
          available.delete(bestCandidate);
        }
      }
    }

    // Steepest-descent 2-swaps
    const runLocalSearch = () => {
      let improved = true;
      while (improved) {
        improved = false;
        if (usePots) {
          for (let p = 0; p < groupSize; p++) {
            for (let g1 = 0; g1 < numGroups; g1++) {
              for (let g2 = g1 + 1; g2 < numGroups; g2++) {
                const before = evalGroupCost(assignment[g1]) + evalGroupCost(assignment[g2]);
                const tmp = assignment[g1][p];
                assignment[g1][p] = assignment[g2][p];
                assignment[g2][p] = tmp;

                const after = evalGroupCost(assignment[g1]) + evalGroupCost(assignment[g2]);
                if (after < before) {
                  improved = true;
                } else {
                  assignment[g2][p] = assignment[g1][p];
                  assignment[g1][p] = tmp;
                }
              }
            }
          }
        } else {
          for (let g1 = 0; g1 < numGroups; g1++) {
            for (let g2 = g1 + 1; g2 < numGroups; g2++) {
              for (let p1 = 0; p1 < groupSize; p1++) {
                for (let p2 = 0; p2 < groupSize; p2++) {
                  const before = evalGroupCost(assignment[g1]) + evalGroupCost(assignment[g2]);
                  const tmp = assignment[g1][p1];
                  assignment[g1][p1] = assignment[g2][p2];
                  assignment[g2][p2] = tmp;

                  const after = evalGroupCost(assignment[g1]) + evalGroupCost(assignment[g2]);
                  if (after < before) {
                    improved = true;
                  } else {
                    assignment[g2][p2] = assignment[g1][p1];
                    assignment[g1][p1] = tmp;
                  }
                }
              }
            }
          }
        }
      }
    };

    runLocalSearch();

    // Short simulated annealing perturbation to escape local optima
    let currentCost = evalAllCost(assignment);
    let temp = 4000;
    const saSteps = usePots ? 250 : 400;
    for (let step = 0; step < saSteps; step++) {
      const g1 = Math.floor(Math.random() * numGroups);
      let g2 = Math.floor(Math.random() * (numGroups - 1));
      if (g2 >= g1) g2++;

      const p1 = Math.floor(Math.random() * groupSize);
      const p2 = usePots ? p1 : Math.floor(Math.random() * groupSize);

      const before = evalGroupCost(assignment[g1]) + evalGroupCost(assignment[g2]);
      const tmp = assignment[g1][p1];
      assignment[g1][p1] = assignment[g2][p2];
      assignment[g2][p2] = tmp;
      const after = evalGroupCost(assignment[g1]) + evalGroupCost(assignment[g2]);

      const delta = after - before;
      if (delta <= 0 || Math.random() < Math.exp(-delta / temp)) {
        currentCost += delta;
        if (currentCost < bestCost) {
          bestCost = currentCost;
          bestAssignment = assignment.map((g) => g.slice());
        }
      } else {
        assignment[g2][p2] = assignment[g1][p1];
        assignment[g1][p1] = tmp;
      }
      temp *= 0.98;
    }

    runLocalSearch();
    const finalCost = evalAllCost(assignment);
    if (finalCost < bestCost) {
      bestCost = finalCost;
      bestAssignment = assignment.map((g) => g.slice());
      if (bestCost === 0) break;
    }
  }

  // Helper: build 10-round Ida y Vuelta fixture for a group of 5 teams
  // pushing any NO PJ pairs to the latest rounds of the Ida (rounds 4-5) and mirroring for Vuelta (rounds 6-10).
  const buildGroupFixture = (groupName: string, memberIndices: number[]): GroupRound[] => {
    // For 5 teams, a circle-method round-robin has 5 rounds (2 matches + 1 BYE per round).
    // Test a few permutations of the 5 slots to push any NO PJ matches to the latest rounds of the Ida.
    const slots = memberIndices.slice(); // length 5
    const byeMarker = -1;

    const build5Rounds = (perm: number[]) => {
      // 6-slot circle method where index 5 is BYE
      const circle = [perm[0], perm[1], perm[2], perm[3], perm[4], byeMarker];
      const rotating = circle.slice(1);
      const idaRounds: { pairs: [number, number][]; bye: number; noH2h: number }[] = [];

      for (let r = 0; r < 5; r++) {
        const pairs: [number, number][] = [];
        let bye = -1;
        const fixed = circle[0];
        const opp = rotating[0];
        if (fixed === byeMarker || opp === byeMarker) {
          bye = fixed === byeMarker ? opp : fixed;
        } else {
          pairs.push([fixed, opp]);
        }

        for (let i = 1; i < 3; i++) {
          const a = rotating[i];
          const b = rotating[5 - i];
          if (a === byeMarker || b === byeMarker) {
            bye = a === byeMarker ? b : a;
          } else {
            pairs.push([a, b]);
          }
        }

        let noH2h = 0;
        for (const [a, b] of pairs) {
          if (isNoH2h[a][b]) noH2h++;
        }
        idaRounds.push({ pairs, bye, noH2h });

        const last = rotating.pop()!;
        rotating.unshift(last);
      }

      // Sort Ida rounds so rounds with 0 NO PJ come first and NO PJ come last
      idaRounds.sort((a, b) => a.noH2h - b.noH2h);
      return idaRounds;
    };

    let bestIda = build5Rounds(slots);
    let bestIdaScore = bestIda.reduce((acc, r, idx) => acc + r.noH2h * (5 - idx) * (5 - idx), 0);

    for (let t = 0; t < 15 && bestIdaScore > 0; t++) {
      const candidate = build5Rounds(shuffle(slots));
      const score = candidate.reduce((acc, r, idx) => acc + r.noH2h * (5 - idx) * (5 - idx), 0);
      if (score < bestIdaScore) {
        bestIdaScore = score;
        bestIda = candidate;
      }
    }

    // Balance Ida home/away (2 home + 2 away for each of the 5 teams in Ida; Vuelta flips them)
    const idaHomeCount = new Map<number, number>(slots.map((id) => [id, 0]));
    const idaRoundsStructured: GroupRound[] = [];
    const vueltaRoundsStructured: GroupRound[] = [];

    bestIda.forEach((rObj, rIdx) => {
      const idaMatches: GroupMatch[] = [];
      const vueltaMatches: GroupMatch[] = [];

      rObj.pairs.forEach(([a, b], pIdx) => {
        const countA = idaHomeCount.get(a) ?? 0;
        const countB = idaHomeCount.get(b) ?? 0;
        let homeIdx = a;
        let awayIdx = b;
        if (countA > countB || (countA === countB && (rIdx + pIdx) % 2 === 1)) {
          homeIdx = b;
          awayIdx = a;
        }
        idaHomeCount.set(homeIdx, (idaHomeCount.get(homeIdx) ?? 0) + 1);

        idaMatches.push({
          groupName,
          round: rIdx + 1,
          leg: 'Ida',
          home: teams[homeIdx],
          away: teams[awayIdx],
          h2hCount: h2hCount[homeIdx][awayIdx],
          homeHasLocalHistory: hasHomeHistory[homeIdx][awayIdx] === 1,
        });

        vueltaMatches.push({
          groupName,
          round: rIdx + 6,
          leg: 'Vuelta',
          home: teams[awayIdx],
          away: teams[homeIdx],
          h2hCount: h2hCount[awayIdx][homeIdx],
          homeHasLocalHistory: hasHomeHistory[awayIdx][homeIdx] === 1,
        });
      });

      const byeTeam = rObj.bye >= 0 ? teams[rObj.bye] : null;
      idaRoundsStructured.push({
        round: rIdx + 1,
        leg: 'Ida',
        matches: idaMatches,
        byeTeam,
      });
      vueltaRoundsStructured.push({
        round: rIdx + 6,
        leg: 'Vuelta',
        matches: vueltaMatches,
        byeTeam,
      });
    });

    return [...idaRoundsStructured, ...vueltaRoundsStructured];
  };

  // Assemble final groups A..F
  const groupLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const groups: TournamentGroup[] = [];
  let totalPairsAll = 0;
  let totalNoH2hPairsAll = 0;
  let totalMatchesAll = 0;

  for (let g = 0; g < numGroups; g++) {
    const groupName = `Grupo ${groupLetters[g]}`;
    const memberIndices = bestAssignment[g];

    let groupNoH2h = 0;
    let groupMissingLocal = 0;
    const groupTotalPairs = (groupSize * (groupSize - 1)) / 2;

    for (let i = 0; i < memberIndices.length; i++) {
      const a = memberIndices[i];
      for (let j = i + 1; j < memberIndices.length; j++) {
        const b = memberIndices[j];
        if (isNoH2h[a][b]) {
          groupNoH2h++;
        } else {
          if (!hasHomeHistory[a][b]) groupMissingLocal++;
          if (!hasHomeHistory[b][a]) groupMissingLocal++;
        }
      }
    }

    const groupTeams: PotTeam[] = memberIndices.map((idx, potIdx) => ({
      team: teams[idx],
      pot: usePots ? potIdx + 1 : 0,
      coincidences: coincidences[idx],
      totalMatches: totalMatches[idx],
    }));
    if (!usePots) {
      groupTeams.sort((a, b) => b.coincidences - a.coincidences || a.team.current_name.localeCompare(b.team.current_name));
    }

    const rounds = buildGroupFixture(groupName, memberIndices);
    const groupMatchesCount = rounds.reduce((acc, r) => acc + r.matches.length, 0);

    totalPairsAll += groupTotalPairs;
    totalNoH2hPairsAll += groupNoH2h;
    totalMatchesAll += groupMatchesCount;

    groups.push({
      name: groupName,
      teams: groupTeams,
      rounds,
      totalPairs: groupTotalPairs,
      noH2hPairs: groupNoH2h,
      missingLocalLegs: groupMissingLocal,
    });
  }

  return {
    usePots,
    numGroups,
    groupSize,
    pots,
    allTeamsStats,
    groups,
    totalPairs: totalPairsAll,
    totalNoH2hPairs: totalNoH2hPairsAll,
    totalMatches: totalMatchesAll,
  };
}

/**
 * Exports the 6-groups-of-5 Ida y Vuelta tournament to an .xlsx workbook
 * compatible with Microsoft Excel and Google Sheets:
 * - Sheet 1: Bombos y Grupos
 * - Sheet 2: Fixture (Ida y Vuelta, 10 jornadas, con Fecha Libre)
 * - Sheet 3: Tablas de Grupos (fórmulas dinámicas con P° fuera del filtro)
 * - Sheet 4: Posiciones Ordenadas (Google Sheets SORT automático por PTS > DG > GF con P° fija)
 */
export async function exportGroupTournamentToXlsx(
  tournament: GroupTournamentResult,
  fileNameBase: string
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Soccer Data - Comparador Histórico';
  workbook.created = new Date();

  const styleHeaderRow = (row: import('exceljs').Row, accentArgb = 'FFEC4899') => {
    row.height = 24;
    row.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0F172A' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        bottom: { style: 'medium', color: { argb: accentArgb } },
      };
    });
  };

  // =========================================================================
  // SHEET 1: Bombos y Grupos (or Resumen de Grupos when usePots = false)
  // =========================================================================
  const totalTeams = tournament.numGroups * tournament.groupSize;
  const overviewSheet = workbook.addWorksheet(
    tournament.usePots ? 'Bombos y Grupos' : 'Resumen de Grupos',
    {
      views: [{ state: 'frozen', ySplit: 1 }],
    }
  );

  overviewSheet.columns = [
    { header: tournament.usePots ? 'Bombo' : '#', key: 'pot', width: 12 },
    { header: 'Equipo', key: 'team', width: 28 },
    { header: 'País', key: 'country', width: 20 },
    { header: `Rivales H2H (de ${totalTeams - 1})`, key: 'coincidences', width: 20 },
    { header: 'PJ Totales H2H', key: 'totalMatches', width: 16 },
    { header: 'Grupo Asignado', key: 'group', width: 16 },
  ];
  styleHeaderRow(overviewSheet.getRow(1));

  const teamGroupLookup = new Map<number, string>();
  tournament.groups.forEach((g) => {
    g.teams.forEach((pt) => teamGroupLookup.set(pt.team.id, g.name));
  });

  if (tournament.usePots) {
    tournament.pots.forEach((potTeams, potIdx) => {
      const potFill = potIdx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
      potTeams.forEach((pt) => {
        const row = overviewSheet.addRow({
          pot: `Bombo ${pt.pot}`,
          team: pt.team.current_name,
          country: pt.team.countries?.name || 'Desconocido',
          coincidences: pt.coincidences,
          totalMatches: pt.totalMatches,
          group: teamGroupLookup.get(pt.team.id) || '',
        });
        row.eachCell((cell, col) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: potFill } };
          cell.border = {
            bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
            right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: col === 2 || col === 3 ? 'left' : 'center',
          };
          if (col === 1 || col === 6) {
            cell.font = { bold: true, color: { argb: 'FF0F172A' } };
          }
        });
      });
    });
  } else {
    tournament.allTeamsStats.forEach((pt, idx) => {
      const rowFill = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
      const row = overviewSheet.addRow({
        pot: idx + 1,
        team: pt.team.current_name,
        country: pt.team.countries?.name || 'Desconocido',
        coincidences: pt.coincidences,
        totalMatches: pt.totalMatches,
        group: teamGroupLookup.get(pt.team.id) || '',
      });
      row.eachCell((cell, col) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
        cell.border = {
          bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col === 2 || col === 3 ? 'left' : 'center',
        };
        if (col === 1 || col === 6) {
          cell.font = { bold: true, color: { argb: 'FF0F172A' } };
        }
      });
    });
  }

  // Add Groups Summary matrix below
  overviewSheet.addRow([]);
  const summaryTitle = overviewSheet.addRow(['RESUMEN DE GRUPOS']);
  summaryTitle.getCell(1).font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };

  const slotHeaders = Array.from({ length: tournament.groupSize }, (_, i) =>
    tournament.usePots ? `Bombo ${i + 1}` : `Equipo ${i + 1}`
  );
  const groupHeader = overviewSheet.addRow([
    'Grupo',
    ...slotHeaders,
    'Cruces H2H',
    'Sin H2H',
  ]);
  overviewSheet.getColumn(7).width = 14;
  overviewSheet.getColumn(8).width = 12;
  styleHeaderRow(groupHeader, 'FF10B981');

  tournament.groups.forEach((g, idx) => {
    const row = overviewSheet.addRow([
      g.name,
      g.teams[0]?.team.current_name || '',
      g.teams[1]?.team.current_name || '',
      g.teams[2]?.team.current_name || '',
      g.teams[3]?.team.current_name || '',
      g.teams[4]?.team.current_name || '',
      `${g.totalPairs - g.noH2hPairs}/${g.totalPairs}`,
      g.noH2hPairs,
    ]);
    const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
    row.eachCell((cell, col) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col === 1 || col >= 7 ? 'center' : 'left',
      };
      if (col === 1) cell.font = { bold: true, color: { argb: 'FF0F172A' } };
      if (col === 8 && g.noH2hPairs > 0) {
        cell.font = { bold: true, color: { argb: 'FFC2410C' } };
      }
    });
  });

  // =========================================================================
  // SHEET 2: Fixture (Ida y Vuelta — 10 jornadas, ordenado por Jornada y Grupo)
  // =========================================================================
  const fixtureSheet = workbook.addWorksheet('Fixture', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  fixtureSheet.columns = [
    { header: 'Grupo', key: 'group', width: 12 },
    { header: 'Jornada', key: 'round', width: 10 },
    { header: 'Rueda', key: 'leg', width: 10 },
    { header: 'Local', key: 'home', width: 28 },
    { header: 'Visitante', key: 'away', width: 28 },
    { header: 'Goles L', key: 'goalsHome', width: 10 },
    { header: 'Goles V', key: 'goalsAway', width: 10 },
    { header: 'Historial H2H', key: 'h2h', width: 22 },
  ];
  styleHeaderRow(fixtureSheet.getRow(1));

  const totalRounds = tournament.groups[0]?.rounds.length ?? 10;

  for (let rIdx = 0; rIdx < totalRounds; rIdx++) {
    const isEvenRound = rIdx % 2 === 0;
    const baseFill = isEvenRound ? 'FFFFFFFF' : 'FFF8FAFC';

    tournament.groups.forEach((group) => {
      const roundObj = group.rounds[rIdx];
      if (!roundObj) return;

      roundObj.matches.forEach((match) => {
        const h2hLabel =
          match.h2hCount === 0
            ? 'Sin H2H'
            : match.homeHasLocalHistory
              ? `${match.h2hCount} PJ (Local OK)`
              : `${match.h2hCount} PJ (Sin local)`;

        const row = fixtureSheet.addRow({
          group: group.name,
          round: roundObj.round,
          leg: roundObj.leg,
          home: match.home.current_name,
          away: match.away.current_name,
          goalsHome: null,
          goalsAway: null,
          h2h: h2hLabel,
        });

        const fillArgb = match.h2hCount === 0 ? 'FFFFF7ED' : baseFill;
        row.eachCell({ includeEmpty: true }, (cell, col) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
          cell.border = {
            bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
            right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: col === 4 || col === 5 ? 'left' : 'center',
          };
          if (col === 8 && match.h2hCount === 0) {
            cell.font = { color: { argb: 'FFC2410C' }, bold: true, size: 10 };
          } else if (col === 8) {
            cell.font = { color: { argb: 'FF475569' }, size: 10 };
          }
        });
      });

      if (roundObj.byeTeam) {
        const byeRow = fixtureSheet.addRow({
          group: group.name,
          round: roundObj.round,
          leg: roundObj.leg,
          home: roundObj.byeTeam.current_name,
          away: 'FECHA LIBRE',
          goalsHome: null,
          goalsAway: null,
          h2h: 'Libre',
        });
        byeRow.eachCell({ includeEmpty: true }, (cell, col) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
          cell.font = { italic: true, color: { argb: 'FF64748B' }, size: 10 };
          cell.border = {
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: col === 4 || col === 5 ? 'left' : 'center',
          };
        });
      }
    });
  }

  const lastFixtureRow = fixtureSheet.rowCount;
  fixtureSheet.autoFilter = `A1:H${lastFixtureRow}`;

  // =========================================================================
  // SHEET 3: Tablas de Grupos (fórmulas compatibles Excel & Google Sheets)
  // =========================================================================
  const tablesSheet = workbook.addWorksheet('Tablas de Grupos');
  tablesSheet.columns = [
    { width: 7 },  // A: P°
    { width: 28 }, // B: Equipo
    { width: 18 }, // C: País
    { width: 8 },  // D: PJ
    { width: 8 },  // E: PG
    { width: 8 },  // F: PE
    { width: 8 },  // G: PP
    { width: 8 },  // H: GF
    { width: 8 },  // I: GC
    { width: 8 },  // J: DG
    { width: 10 }, // K: PTS
    { width: 8 },  // L: PEN
  ];

  const colHome = `Fixture!$D$2:$D$${lastFixtureRow}`;
  const colAway = `Fixture!$E$2:$E$${lastFixtureRow}`;
  const colGoalsHome = `Fixture!$F$2:$F$${lastFixtureRow}`;
  const colGoalsAway = `Fixture!$G$2:$G$${lastFixtureRow}`;

  const groupSourceRanges: { name: string; startRow: number; endRow: number }[] = [];

  tournament.groups.forEach((group, gIdx) => {
    if (gIdx > 0) {
      tablesSheet.addRow([]);
    }
    const titleRow = tablesSheet.addRow([group.name.toUpperCase()]);
    titleRow.height = 22;
    titleRow.getCell(1).font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };

    const headerRow = tablesSheet.addRow([
      'P°',
      'Equipo',
      'País',
      'PJ',
      'PG',
      'PE',
      'PP',
      'GF',
      'GC',
      'DG',
      'PTS',
      'PEN',
    ]);
    styleHeaderRow(headerRow);

    const startRow = tablesSheet.rowCount + 1;

    group.teams.forEach((pt, idx) => {
      const r = tablesSheet.rowCount + 1;
      const row = tablesSheet.addRow([
        idx + 1,
        pt.team.current_name,
        pt.team.countries?.name || 'Desconocido',
        { formula: `E${r}+F${r}+G${r}`, result: 0 },
        {
          formula: `SUMPRODUCT((${colHome}=B${r})*(${colGoalsHome}<>"")*(${colGoalsAway}<>"")*(${colGoalsHome}>${colGoalsAway}))+SUMPRODUCT((${colAway}=B${r})*(${colGoalsHome}<>"")*(${colGoalsAway}<>"")*(${colGoalsAway}>${colGoalsHome}))`,
          result: 0,
        },
        {
          formula: `SUMPRODUCT(((${colHome}=B${r})+(${colAway}=B${r}))*(${colGoalsHome}<>"")*(${colGoalsAway}<>"")*(${colGoalsHome}=${colGoalsAway}))`,
          result: 0,
        },
        {
          formula: `SUMPRODUCT((${colHome}=B${r})*(${colGoalsHome}<>"")*(${colGoalsAway}<>"")*(${colGoalsHome}<${colGoalsAway}))+SUMPRODUCT((${colAway}=B${r})*(${colGoalsHome}<>"")*(${colGoalsAway}<>"")*(${colGoalsAway}<${colGoalsHome}))`,
          result: 0,
        },
        {
          formula: `SUMIFS(${colGoalsHome},${colHome},B${r},${colGoalsHome},">=0",${colGoalsAway},">=0")+SUMIFS(${colGoalsAway},${colAway},B${r},${colGoalsHome},">=0",${colGoalsAway},">=0")`,
          result: 0,
        },
        {
          formula: `SUMIFS(${colGoalsAway},${colHome},B${r},${colGoalsHome},">=0",${colGoalsAway},">=0")+SUMIFS(${colGoalsHome},${colAway},B${r},${colGoalsHome},">=0",${colGoalsAway},">=0")`,
          result: 0,
        },
        { formula: `H${r}-I${r}`, result: 0 },
        { formula: `E${r}*3+F${r}-L${r}`, result: 0 },
        {
          formula: `SUMPRODUCT(((${colHome}=B${r})+(${colAway}=B${r}))*(${colGoalsHome}="-")*(${colGoalsAway}="-"))`,
          result: 0,
        },
      ]);

      const isZebra = idx % 2 === 1;
      row.eachCell((cell, col) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isZebra ? 'FFF8FAFC' : 'FFFFFFFF' },
        };
        cell.border = {
          bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col === 2 || col === 3 ? 'left' : 'center',
        };
        if (col === 1) cell.font = { bold: true, color: { argb: 'FF64748B' } };
        if (col === 11) cell.font = { bold: true, color: { argb: 'FF0F172A' } };
        if (col === 12) cell.font = { color: { argb: 'FFC2410C' } };
      });
    });

    const endRow = tablesSheet.rowCount;
    groupSourceRanges.push({ name: group.name, startRow, endRow });
  });

  // =========================================================================
  // SHEET 4: Posiciones Ordenadas (Auto-sorted PTS > DG > GF for Google Sheets)
  // =========================================================================
  const sortedSheet = workbook.addWorksheet('Posiciones Ordenadas');
  sortedSheet.columns = [
    { width: 7 },  // A: P° (fija, fuera del SORT)
    { width: 28 }, // B: Equipo
    { width: 18 }, // C: País
    { width: 8 },  // D: PJ
    { width: 8 },  // E: PG
    { width: 8 },  // F: PE
    { width: 8 },  // G: PP
    { width: 8 },  // H: GF
    { width: 8 },  // I: GC
    { width: 8 },  // J: DG
    { width: 10 }, // K: PTS
    { width: 8 },  // L: PEN
  ];

  groupSourceRanges.forEach((src, gIdx) => {
    if (gIdx > 0) {
      sortedSheet.addRow([]);
    }
    const titleRow = sortedSheet.addRow([src.name.toUpperCase()]);
    titleRow.height = 22;
    titleRow.getCell(1).font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };

    const headerRow = sortedSheet.addRow([
      'P°',
      'Equipo',
      'País',
      'PJ',
      'PG',
      'PE',
      'PP',
      'GF',
      'GC',
      'DG',
      'PTS',
      'PEN',
    ]);
    styleHeaderRow(headerRow, 'FF10B981');

    const groupTeamCount = src.endRow - src.startRow + 1;
    const firstSortedRow = sortedSheet.rowCount + 1;

    for (let idx = 0; idx < groupTeamCount; idx++) {
      const r = firstSortedRow + idx;
      const row = sortedSheet.getRow(r);
      row.getCell(1).value = idx + 1;

      const isZebra = idx % 2 === 1;
      for (let col = 1; col <= 12; col++) {
        const cell = row.getCell(col);
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isZebra ? 'FFF8FAFC' : 'FFFFFFFF' },
        };
        cell.border = {
          bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col === 2 || col === 3 ? 'left' : 'center',
        };
        if (col === 1) cell.font = { bold: true, color: { argb: 'FF64748B' } };
        if (col === 11) cell.font = { bold: true, color: { argb: 'FF0F172A' } };
        if (col === 12) cell.font = { color: { argb: 'FFC2410C' } };
      }
    }

    // Dynamic Google Sheets SORT formula (PTS col 10 desc, DG col 9 desc, GF col 7 desc)
    sortedSheet.getCell(`B${firstSortedRow}`).value = {
      formula: `SORT('Tablas de Grupos'!B${src.startRow}:L${src.endRow},10,FALSE,9,FALSE,7,FALSE)`,
    };
  });

  // Download .xlsx file in browser
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileNameBase}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
