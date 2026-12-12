export type UefaCompetition = 'UCL' | 'UEL' | 'UECL';

export type StageKey =
  | 'UCL_LP'
  | 'UCL_CH_PO'
  | 'UCL_CH_Q3'
  | 'UCL_CH_Q2'
  | 'UCL_CH_Q1'
  | 'UCL_LEAGUE_PO'
  | 'UCL_LEAGUE_Q3'
  | 'UCL_LEAGUE_Q2'
  | 'UEL_LP'
  | 'UEL_CH_PO'
  | 'UEL_CH_Q3'
  | 'UEL_MAIN_PO'
  | 'UEL_MAIN_Q3'
  | 'UEL_MAIN_Q2'
  | 'UEL_MAIN_Q1'
  | 'UECL_LP'
  | 'UECL_CH_PO'
  | 'UECL_CH_Q3'
  | 'UECL_CH_Q2'
  | 'UECL_MAIN_PO'
  | 'UECL_MAIN_Q3'
  | 'UECL_MAIN_Q2'
  | 'UECL_MAIN_Q1';

export interface StageDefinition {
  key: StageKey;
  competition: UefaCompetition;
  pathLabel: string;
  roundLabel: string;
  shortLabel: string;
  isLeaguePhase: boolean;
  expectedTotal: number;
}

export type ManualSeeding =
  | 'classified'
  | 'seeded'
  | 'unseeded'
  | 'pot1'
  | 'pot2'
  | 'pot3'
  | 'pot4'
  | null;

export interface AccessSlot {
  id: string;
  associationRank: number | null; // 1..55, or null for TH / EPS / custom
  country: string;
  slotLabel: string; // CH, N2, N3, N4, N5, N6, CW, UCL TH, UEL TH, UECL TH, EPS 1, EPS 2
  stageKey: StageKey;
  clubName: string;
  coefficient: number | null;
  status: 'active' | 'vacated';
  manualSeeding?: ManualSeeding;
  note?: string;
  isCustom?: boolean;
}

export interface StageEntry {
  id: string;
  slotId: string | null; // non-null if direct entry in this stage
  clubName: string;
  country: string;
  slotLabel: string;
  associationRank: number | null;
  coefficient: number | null;
  isProjected: boolean;
  originLabel?: string; // e.g. "Avanza de UCL CH Q1" or "Baja de UCL CH Q2"
  seeding: 'classified' | 'seeded' | 'unseeded' | 'pot1' | 'pot2' | 'pot3' | 'pot4';
  isManualSeeding: boolean;
  possibleRangeLabel?: string; // e.g. "Bombo 1-2" when not yet mathematically locked
}

export interface StageSeedingResult {
  stage: StageDefinition;
  entries: StageEntry[];
  directAssignedCount: number;
  unassignedSlotsCount: number;
  projectedCount: number;
  classifiedCount: number;
  seededCount: number;
  unseededCount: number;
  cutoffCoefficient: number | null;
}

export const STAGE_DEFINITIONS: StageDefinition[] = [
  // UEFA Champions League (grouped by round: LP -> PO -> Q3 -> Q2 -> Q1, CH before League)
  { key: 'UCL_LP', competition: 'UCL', pathLabel: 'League Phase', roundLabel: 'League Phase', shortLabel: 'UCL League Phase', isLeaguePhase: true, expectedTotal: 36 },
  { key: 'UCL_CH_PO', competition: 'UCL', pathLabel: 'Champions Path', roundLabel: 'Play-off', shortLabel: 'UCL CH PO', isLeaguePhase: false, expectedTotal: 10 },
  { key: 'UCL_LEAGUE_PO', competition: 'UCL', pathLabel: 'League Path', roundLabel: 'Play-off', shortLabel: 'UCL League PO', isLeaguePhase: false, expectedTotal: 4 },
  { key: 'UCL_CH_Q3', competition: 'UCL', pathLabel: 'Champions Path', roundLabel: 'Q3', shortLabel: 'UCL CH Q3', isLeaguePhase: false, expectedTotal: 12 },
  { key: 'UCL_LEAGUE_Q3', competition: 'UCL', pathLabel: 'League Path', roundLabel: 'Q3', shortLabel: 'UCL League Q3', isLeaguePhase: false, expectedTotal: 8 },
  { key: 'UCL_CH_Q2', competition: 'UCL', pathLabel: 'Champions Path', roundLabel: 'Q2', shortLabel: 'UCL CH Q2', isLeaguePhase: false, expectedTotal: 24 },
  { key: 'UCL_LEAGUE_Q2', competition: 'UCL', pathLabel: 'League Path', roundLabel: 'Q2', shortLabel: 'UCL League Q2', isLeaguePhase: false, expectedTotal: 6 },
  { key: 'UCL_CH_Q1', competition: 'UCL', pathLabel: 'Champions Path', roundLabel: 'Q1', shortLabel: 'UCL CH Q1', isLeaguePhase: false, expectedTotal: 32 },

  // UEFA Europa League (LP -> PO -> Q3 -> Q2 -> Q1, CH before Main)
  { key: 'UEL_LP', competition: 'UEL', pathLabel: 'League Phase', roundLabel: 'League Phase', shortLabel: 'UEL League Phase', isLeaguePhase: true, expectedTotal: 36 },
  { key: 'UEL_CH_PO', competition: 'UEL', pathLabel: 'Champions Path', roundLabel: 'Play-off', shortLabel: 'UEL CH PO', isLeaguePhase: false, expectedTotal: 12 },
  { key: 'UEL_MAIN_PO', competition: 'UEL', pathLabel: 'Main Path', roundLabel: 'Play-off', shortLabel: 'UEL Main PO', isLeaguePhase: false, expectedTotal: 12 },
  { key: 'UEL_CH_Q3', competition: 'UEL', pathLabel: 'Champions Path', roundLabel: 'Q3', shortLabel: 'UEL CH Q3', isLeaguePhase: false, expectedTotal: 12 },
  { key: 'UEL_MAIN_Q3', competition: 'UEL', pathLabel: 'Main Path', roundLabel: 'Q3', shortLabel: 'UEL Main Q3', isLeaguePhase: false, expectedTotal: 14 },
  { key: 'UEL_MAIN_Q2', competition: 'UEL', pathLabel: 'Main Path', roundLabel: 'Q2', shortLabel: 'UEL Main Q2', isLeaguePhase: false, expectedTotal: 16 },
  { key: 'UEL_MAIN_Q1', competition: 'UEL', pathLabel: 'Main Path', roundLabel: 'Q1', shortLabel: 'UEL Main Q1', isLeaguePhase: false, expectedTotal: 18 },

  // UEFA Conference League (LP -> PO -> Q3 -> Q2 -> Q1, CH before Main)
  { key: 'UECL_LP', competition: 'UECL', pathLabel: 'League Phase', roundLabel: 'League Phase', shortLabel: 'UECL League Phase', isLeaguePhase: true, expectedTotal: 36 },
  { key: 'UECL_CH_PO', competition: 'UECL', pathLabel: 'Champions Path', roundLabel: 'Play-off', shortLabel: 'UECL CH PO', isLeaguePhase: false, expectedTotal: 10 },
  { key: 'UECL_MAIN_PO', competition: 'UECL', pathLabel: 'Main Path', roundLabel: 'Play-off', shortLabel: 'UECL Main PO', isLeaguePhase: false, expectedTotal: 38 },
  { key: 'UECL_CH_Q3', competition: 'UECL', pathLabel: 'Champions Path', roundLabel: 'Q3', shortLabel: 'UECL CH Q3', isLeaguePhase: false, expectedTotal: 8 },
  { key: 'UECL_MAIN_Q3', competition: 'UECL', pathLabel: 'Main Path', roundLabel: 'Q3', shortLabel: 'UECL Main Q3', isLeaguePhase: false, expectedTotal: 52 },
  { key: 'UECL_CH_Q2', competition: 'UECL', pathLabel: 'Champions Path', roundLabel: 'Q2', shortLabel: 'UECL CH Q2', isLeaguePhase: false, expectedTotal: 16 },
  { key: 'UECL_MAIN_Q2', competition: 'UECL', pathLabel: 'Main Path', roundLabel: 'Q2', shortLabel: 'UECL Main Q2', isLeaguePhase: false, expectedTotal: 88 },
  { key: 'UECL_MAIN_Q1', competition: 'UECL', pathLabel: 'Main Path', roundLabel: 'Q1', shortLabel: 'UECL Main Q1', isLeaguePhase: false, expectedTotal: 58 },
];

export const STAGE_MAP = new Map<StageKey, StageDefinition>(
  STAGE_DEFINITIONS.map((s) => [s.key, s])
);

const ASSOCIATIONS_2027_28: { rank: number; country: string }[] = [
  { rank: 1, country: 'England' },
  { rank: 2, country: 'Italy' },
  { rank: 3, country: 'Spain' },
  { rank: 4, country: 'Germany' },
  { rank: 5, country: 'France' },
  { rank: 6, country: 'Portugal' },
  { rank: 7, country: 'Netherlands' },
  { rank: 8, country: 'Belgium' },
  { rank: 9, country: 'Türkiye' },
  { rank: 10, country: 'Czechia' },
  { rank: 11, country: 'Greece' },
  { rank: 12, country: 'Poland' },
  { rank: 13, country: 'Denmark' },
  { rank: 14, country: 'Norway' },
  { rank: 15, country: 'Cyprus' },
  { rank: 16, country: 'Switzerland' },
  { rank: 17, country: 'Austria' },
  { rank: 18, country: 'Scotland' },
  { rank: 19, country: 'Sweden' },
  { rank: 20, country: 'Croatia' },
  { rank: 21, country: 'Israel' },
  { rank: 22, country: 'Hungary' },
  { rank: 23, country: 'Ukraine' },
  { rank: 24, country: 'Serbia' },
  { rank: 25, country: 'Romania' },
  { rank: 26, country: 'Slovenia' },
  { rank: 27, country: 'Azerbaijan' },
  { rank: 28, country: 'Russia' },
  { rank: 29, country: 'Slovakia' },
  { rank: 30, country: 'Bulgaria' },
  { rank: 31, country: 'Republic of Ireland' },
  { rank: 32, country: 'Iceland' },
  { rank: 33, country: 'Armenia' },
  { rank: 34, country: 'Moldova' },
  { rank: 35, country: 'Finland' },
  { rank: 36, country: 'Kosovo' },
  { rank: 37, country: 'Kazakhstan' },
  { rank: 38, country: 'Bosnia and Herzegovina' },
  { rank: 39, country: 'Latvia' },
  { rank: 40, country: 'Faroe Island' },
  { rank: 41, country: 'Malta' },
  { rank: 42, country: 'Liechtenstein' },
  { rank: 43, country: 'Estonia' },
  { rank: 44, country: 'Albania' },
  { rank: 45, country: 'North Macedonia' },
  { rank: 46, country: 'Lithuania' },
  { rank: 47, country: 'Northern Ireland' },
  { rank: 48, country: 'Gibraltar' },
  { rank: 49, country: 'Andorra' },
  { rank: 50, country: 'Belarus' },
  { rank: 51, country: 'Luxembourg' },
  { rank: 52, country: 'Montenegro' },
  { rank: 53, country: 'Georgia' },
  { rank: 54, country: 'Wales' },
  { rank: 55, country: 'San Marino' },
];

/**
 * Generates the official UEFA 2027-28 Access List slots matching `public/2027-28-uefa-access-list.pdf`.
 */
export function createDefault202728Slots(): AccessSlot[] {
  const slots: AccessSlot[] = [];

  const pushSlot = (
    id: string,
    associationRank: number | null,
    country: string,
    slotLabel: string,
    stageKey: StageKey
  ) => {
    slots.push({
      id,
      associationRank,
      country,
      slotLabel,
      stageKey,
      clubName: '',
      coefficient: null,
      status: 'active',
    });
  };

  // Title Holders & European Performance Spots
  pushSlot('special-ucl-th', null, 'UEFA', 'UCL TH', 'UCL_LP');
  pushSlot('special-uel-th', null, 'UEFA', 'UEL TH', 'UCL_LP');
  pushSlot('special-eps-1', null, 'UEFA', 'EPS 1', 'UCL_LP');
  pushSlot('special-eps-2', null, 'UEFA', 'EPS 2', 'UCL_LP');
  pushSlot('special-uecl-th', null, 'UEFA', 'UECL TH', 'UEL_LP');

  for (const { rank, country } of ASSOCIATIONS_2027_28) {
    const p = `r${rank}`;

    if (rank >= 1 && rank <= 4) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_LP');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LP');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UCL_LP');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UCL_LP');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_LP');
      pushSlot(`${p}-n5`, rank, country, 'N5', 'UEL_LP');
      pushSlot(`${p}-n6`, rank, country, 'N6', 'UECL_MAIN_PO');
    } else if (rank === 5) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_LP');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LP');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UCL_LP');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UCL_LEAGUE_Q3');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_LP');
      pushSlot(`${p}-n5`, rank, country, 'N5', 'UEL_LP');
      pushSlot(`${p}-n6`, rank, country, 'N6', 'UECL_MAIN_PO');
    } else if (rank === 6) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_LP');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LP');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UCL_LEAGUE_Q3');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_LP');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UEL_MAIN_Q2');
      pushSlot(`${p}-n5`, rank, country, 'N5', 'UECL_MAIN_Q2');
    } else if (rank === 7) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_LP');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LEAGUE_Q3');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_LP');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UEL_MAIN_Q2');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UECL_MAIN_Q2');
    } else if (rank === 8 || rank === 9) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_LP');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LEAGUE_Q3');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_PO');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UEL_MAIN_Q2');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UECL_MAIN_Q2');
    } else if (rank === 10) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_LP');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LEAGUE_Q2');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_PO');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UEL_MAIN_Q2');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UECL_MAIN_Q2');
    } else if (rank === 11 || rank === 12) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_PO');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LEAGUE_Q2');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_PO');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UEL_MAIN_Q2');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UECL_MAIN_Q2');
    } else if (rank === 13 || rank === 14) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_PO');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LEAGUE_Q2');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_Q3');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UECL_MAIN_Q2');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UECL_MAIN_Q2');
    } else if (rank === 15) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_Q2');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UCL_LEAGUE_Q2');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_Q3');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UECL_MAIN_Q2');
      pushSlot(`${p}-n4`, rank, country, 'N4', 'UECL_MAIN_Q2');
    } else if (rank >= 16 && rank <= 22) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_Q2');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_Q1');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UECL_MAIN_Q2');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UECL_MAIN_Q2');
    } else if (rank >= 23 && rank <= 29) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_Q1');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_Q1');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UECL_MAIN_Q2');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UECL_MAIN_Q2');
    } else if (rank >= 30 && rank <= 33) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_Q1');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UEL_MAIN_Q1');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UECL_MAIN_Q2');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UECL_MAIN_Q1');
    } else if (rank >= 34 && rank <= 38) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_Q1');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UECL_MAIN_Q2');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UECL_MAIN_Q1');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UECL_MAIN_Q1');
    } else if (rank === 42) {
      // Liechtenstein only enters Cup Winner
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UECL_MAIN_Q1');
    } else if (rank >= 39 && rank <= 50) {
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_Q1');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UECL_MAIN_Q1');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UECL_MAIN_Q1');
      pushSlot(`${p}-n3`, rank, country, 'N3', 'UECL_MAIN_Q1');
    } else {
      // Ranks 51..55
      pushSlot(`${p}-ch`, rank, country, 'CH', 'UCL_CH_Q1');
      pushSlot(`${p}-cw`, rank, country, 'CW', 'UECL_MAIN_Q1');
      pushSlot(`${p}-n2`, rank, country, 'N2', 'UECL_MAIN_Q1');
    }
  }

  return slots;
}

const RUSSIA_REBALANCE_MOVES: {
  slotId: string;
  fromStage: StageKey;
  toStage: StageKey;
}[] = [
  { slotId: 'r23-ch', fromStage: 'UCL_CH_Q1', toStage: 'UCL_CH_Q2' },
  { slotId: 'r16-cw', fromStage: 'UEL_MAIN_Q1', toStage: 'UEL_MAIN_Q2' },
  { slotId: 'r39-cw', fromStage: 'UECL_MAIN_Q1', toStage: 'UECL_MAIN_Q2' },
  { slotId: 'r40-cw', fromStage: 'UECL_MAIN_Q1', toStage: 'UECL_MAIN_Q2' },
  { slotId: 'r41-cw', fromStage: 'UECL_MAIN_Q1', toStage: 'UECL_MAIN_Q2' },
  { slotId: 'r42-cw', fromStage: 'UECL_MAIN_Q1', toStage: 'UECL_MAIN_Q2' },
  { slotId: 'r43-cw', fromStage: 'UECL_MAIN_Q1', toStage: 'UECL_MAIN_Q2' },
  { slotId: 'r44-cw', fromStage: 'UECL_MAIN_Q1', toStage: 'UECL_MAIN_Q2' },
];

const RUSSIA_REBALANCE_MAP = new Map(RUSSIA_REBALANCE_MOVES.map((m) => [m.slotId, m]));

/**
 * Applies or reverts the official UEFA Access List rebalancing for Russia's suspension (2027-28):
 * - Marks Russia's 4 slots as vacated (or active when reverting).
 * - Promotes CH #23 (Ukraine) UCL CH Q1 -> Q2.
 * - Promotes CW #16 (Switzerland) UEL Main Q1 -> Q2.
 * - Promotes CW #39..#44 (Latvia, Faroe Island, Malta, Liechtenstein, Estonia, Albania) UECL Main Q1 -> Q2.
 */
export function applyRussiaSuspensionRebalance(slots: AccessSlot[], suspend: boolean): AccessSlot[] {
  return slots.map((s) => {
    if (s.country === 'Russia') {
      return {
        ...s,
        status: suspend ? 'vacated' : 'active',
        manualSeeding: null,
        note: suspend ? 'Suspendida' : '',
      };
    }

    const move = RUSSIA_REBALANCE_MAP.get(s.id);
    if (move) {
      if (suspend && s.stageKey === move.fromStage) {
        return {
          ...s,
          stageKey: move.toStage,
          manualSeeding: null,
          note: 'Subido por susp. Rusia',
        };
      }
      if (!suspend && s.stageKey === move.toStage) {
        return {
          ...s,
          stageKey: move.fromStage,
          manualSeeding: null,
          note: '',
        };
      }
    }

    return s;
  });
}

interface RawEntry {
  id: string;
  slotId: string | null;
  clubName: string;
  country: string;
  slotLabel: string;
  associationRank: number | null;
  coefficient: number | null;
  isProjected: boolean;
  originLabel?: string;
  manualSeeding?: ManualSeeding;
}

function sortByCoefficientDesc(entries: RawEntry[]): RawEntry[] {
  return entries.slice().sort((a, b) => {
    const aHas = a.coefficient !== null && !Number.isNaN(a.coefficient);
    const bHas = b.coefficient !== null && !Number.isNaN(b.coefficient);
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (aHas && bHas && b.coefficient! !== a.coefficient!) {
      return b.coefficient! - a.coefficient!;
    }
    const aRank = a.associationRank ?? 999;
    const bRank = b.associationRank ?? 999;
    if (aRank !== bRank) return aRank - bRank;
    return (a.clubName || a.country).localeCompare(b.clubName || b.country);
  });
}

// Topological cascade of qualifying rounds: winners advance (top half by coeff), losers drop down (bottom half)
const PROJECTION_CASCADE: {
  from: StageKey;
  winnersTo: StageKey;
  losersTo?: StageKey;
}[] = [
  { from: 'UCL_CH_Q1', winnersTo: 'UCL_CH_Q2', losersTo: 'UECL_CH_Q2' },
  { from: 'UCL_CH_Q2', winnersTo: 'UCL_CH_Q3', losersTo: 'UEL_CH_Q3' },
  { from: 'UCL_CH_Q3', winnersTo: 'UCL_CH_PO', losersTo: 'UEL_CH_PO' },
  { from: 'UCL_CH_PO', winnersTo: 'UCL_LP', losersTo: 'UEL_LP' },
  { from: 'UCL_LEAGUE_Q2', winnersTo: 'UCL_LEAGUE_Q3', losersTo: 'UEL_MAIN_Q3' },
  { from: 'UCL_LEAGUE_Q3', winnersTo: 'UCL_LEAGUE_PO', losersTo: 'UEL_LP' },
  { from: 'UCL_LEAGUE_PO', winnersTo: 'UCL_LP', losersTo: 'UEL_LP' },
  { from: 'UEL_CH_Q3', winnersTo: 'UEL_CH_PO', losersTo: 'UECL_CH_PO' },
  { from: 'UEL_CH_PO', winnersTo: 'UEL_LP', losersTo: 'UECL_LP' },
  { from: 'UEL_MAIN_Q1', winnersTo: 'UEL_MAIN_Q2', losersTo: 'UECL_MAIN_Q2' },
  { from: 'UEL_MAIN_Q2', winnersTo: 'UEL_MAIN_Q3', losersTo: 'UECL_MAIN_Q3' },
  { from: 'UEL_MAIN_Q3', winnersTo: 'UEL_MAIN_PO', losersTo: 'UECL_MAIN_PO' },
  { from: 'UEL_MAIN_PO', winnersTo: 'UEL_LP', losersTo: 'UECL_LP' },
  { from: 'UECL_CH_Q2', winnersTo: 'UECL_CH_Q3' },
  { from: 'UECL_CH_Q3', winnersTo: 'UECL_CH_PO' },
  { from: 'UECL_CH_PO', winnersTo: 'UECL_LP' },
  { from: 'UECL_MAIN_Q1', winnersTo: 'UECL_MAIN_Q2' },
  { from: 'UECL_MAIN_Q2', winnersTo: 'UECL_MAIN_Q3' },
  { from: 'UECL_MAIN_Q3', winnersTo: 'UECL_MAIN_PO' },
  { from: 'UECL_MAIN_PO', winnersTo: 'UECL_LP' },
];

/**
 * Computes Clasificados / Seeded / Unseeded (for qualifying rounds) and Clasificados / Pots 1..4
 * (for League Phases) for every stage in the UEFA Access List.
 *
 * - Only clubs that have been assigned (`clubName.trim() !== ''`) appear in the stage view
 *   (plus projected clubs when `includeProjected` is true).
 * - A club only moves automatically to `seeded`, `unseeded`, or `pot1..pot4` once its position
 *   is mathematically guaranteed against the remaining unknown slots of that round
 *   (`expectedTotal - knownWithCoeff`), UNLESS the user manually placed it (`manualSeeding`).
 */
export function computeStagesSeeding(
  slots: AccessSlot[],
  includeProjected: boolean
): Map<StageKey, StageSeedingResult> {
  const bucket = new Map<StageKey, RawEntry[]>();
  const unassignedCountByStage = new Map<StageKey, number>();

  STAGE_DEFINITIONS.forEach((s) => {
    bucket.set(s.key, []);
    unassignedCountByStage.set(s.key, 0);
  });

  // For projection cascade, we track full pools (including placeholders) only if includeProjected is true
  const cascadePool = new Map<StageKey, RawEntry[]>();
  STAGE_DEFINITIONS.forEach((s) => cascadePool.set(s.key, []));

  for (const slot of slots) {
    if (slot.status !== 'active') continue;
    const isAssigned = slot.clubName.trim() !== '';

    const raw: RawEntry = {
      id: slot.id,
      slotId: slot.id,
      clubName: slot.clubName,
      country: slot.country,
      slotLabel: slot.slotLabel,
      associationRank: slot.associationRank,
      coefficient: slot.coefficient,
      isProjected: false,
      manualSeeding: slot.manualSeeding ?? null,
    };

    cascadePool.get(slot.stageKey)?.push(raw);

    if (isAssigned) {
      bucket.get(slot.stageKey)?.push(raw);
    } else {
      unassignedCountByStage.set(
        slot.stageKey,
        (unassignedCountByStage.get(slot.stageKey) ?? 0) + 1
      );
    }
  }

  if (includeProjected) {
    for (const step of PROJECTION_CASCADE) {
      const current = sortByCoefficientDesc(cascadePool.get(step.from) || []);
      const half = Math.floor(current.length / 2);
      const fromLabel = STAGE_MAP.get(step.from)?.shortLabel ?? step.from;

      const winners = current.slice(0, half);
      const losers = current.slice(half);

      const winCascade = cascadePool.get(step.winnersTo);
      const winVisible = bucket.get(step.winnersTo);
      if (winCascade && winVisible) {
        winners.forEach((e, idx) => {
          const proj: RawEntry = {
            ...e,
            id: `${e.id}__w_${step.winnersTo}_${idx}`,
            slotId: null,
            isProjected: true,
            manualSeeding: null,
            originLabel: `Avanza de ${fromLabel}`,
          };
          winCascade.push(proj);
          if (proj.clubName.trim() !== '') {
            winVisible.push(proj);
          }
        });
      }

      if (step.losersTo) {
        const loseCascade = cascadePool.get(step.losersTo);
        const loseVisible = bucket.get(step.losersTo);
        if (loseCascade && loseVisible) {
          losers.forEach((e, idx) => {
            const proj: RawEntry = {
              ...e,
              id: `${e.id}__l_${step.losersTo}_${idx}`,
              slotId: null,
              isProjected: true,
              manualSeeding: null,
              originLabel: `Baja de ${fromLabel}`,
            };
            loseCascade.push(proj);
            if (proj.clubName.trim() !== '') {
              loseVisible.push(proj);
            }
          });
        }
      }
    }
  }

  const results = new Map<StageKey, StageSeedingResult>();

  const ENTRY_ONLY_ROUNDS = new Set<StageKey>(['UCL_CH_Q1', 'UCL_LEAGUE_Q2', 'UEL_MAIN_Q1', 'UECL_MAIN_Q1']);

  for (const stage of STAGE_DEFINITIONS) {
    const sorted = sortByCoefficientDesc(bucket.get(stage.key) || []);
    const activeDirectInStage = (cascadePool.get(stage.key) || []).filter((e) => !e.isProjected).length;
    const effectiveExpectedTotal =
      ENTRY_ONLY_ROUNDS.has(stage.key) && activeDirectInStage > 0
        ? activeDirectInStage
        : stage.expectedTotal;
    const targetTotal = Math.max(effectiveExpectedTotal, sorted.length);
    const knownWithCoeff = sorted.filter(
      (e) => e.coefficient !== null && !Number.isNaN(e.coefficient)
    );
    const unknownCount = Math.max(0, targetTotal - knownWithCoeff.length);
    const half = Math.ceil(targetTotal / 2);
    const potSize = Math.max(1, Math.ceil(targetTotal / 4));

    const entries: StageEntry[] = sorted.map((item) => {
      // Respect explicit manual placement first
      if (item.manualSeeding) {
        const validManual = stage.isLeaguePhase
          ? item.manualSeeding === 'classified' ||
            item.manualSeeding === 'pot1' ||
            item.manualSeeding === 'pot2' ||
            item.manualSeeding === 'pot3' ||
            item.manualSeeding === 'pot4'
          : item.manualSeeding === 'classified' ||
            item.manualSeeding === 'seeded' ||
            item.manualSeeding === 'unseeded';

        if (validManual) {
          return {
            ...item,
            seeding: item.manualSeeding,
            isManualSeeding: true,
          };
        }
      }

      // Automatic mathematical certainty calculation
      if (item.coefficient === null || Number.isNaN(item.coefficient)) {
        return {
          ...item,
          seeding: 'classified',
          isManualSeeding: false,
        };
      }

      // Count how many other known clubs have strictly higher or equal-but-higher-ranked coefficient
      let higherCount = 0;
      for (const other of knownWithCoeff) {
        if (other.id === item.id) continue;
        if (other.coefficient! > item.coefficient) {
          higherCount++;
        }
      }

      const bestRank = higherCount + 1; // if all `unknownCount` unknown teams finish below this club
      const worstRank = higherCount + unknownCount + 1; // if all `unknownCount` unknown teams finish above

      if (stage.isLeaguePhase) {
        const bestPot = Math.min(4, Math.floor((bestRank - 1) / potSize) + 1);
        const worstPot = Math.min(4, Math.floor((worstRank - 1) / potSize) + 1);

        if (bestPot === worstPot) {
          return {
            ...item,
            seeding: `pot${bestPot}` as StageEntry['seeding'],
            isManualSeeding: false,
          };
        }
        return {
          ...item,
          seeding: 'classified',
          isManualSeeding: false,
          possibleRangeLabel: `Bombo ${bestPot}–${worstPot}`,
        };
      } else {
        if (worstRank <= half) {
          return {
            ...item,
            seeding: 'seeded',
            isManualSeeding: false,
          };
        }
        if (bestRank > half) {
          return {
            ...item,
            seeding: 'unseeded',
            isManualSeeding: false,
          };
        }
        return {
          ...item,
          seeding: 'classified',
          isManualSeeding: false,
        };
      }
    });

    const seededEntries = entries.filter((e) => e.seeding === 'seeded');
    const unseededEntries = entries.filter((e) => e.seeding === 'unseeded');
    const classifiedEntries = entries.filter((e) => e.seeding === 'classified');

    // Cutoff coefficient: lowest coefficient among seeded when round is full or seeded has entries
    const seededWithCoeff = seededEntries.filter((e) => e.coefficient !== null);
    const cutoffCoefficient =
      seededWithCoeff.length > 0
        ? seededWithCoeff[seededWithCoeff.length - 1].coefficient
        : null;

    const directAssignedCount = entries.filter((e) => !e.isProjected).length;
    const projectedCount = entries.length - directAssignedCount;

    results.set(stage.key, {
      stage: { ...stage, expectedTotal: effectiveExpectedTotal },
      entries,
      directAssignedCount,
      unassignedSlotsCount: unassignedCountByStage.get(stage.key) ?? 0,
      projectedCount,
      classifiedCount: classifiedEntries.length,
      seededCount: seededEntries.length,
      unseededCount: unseededEntries.length,
      cutoffCoefficient,
    });
  }

  return results;
}
