'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  AccessSlot,
  ManualSeeding,
  STAGE_DEFINITIONS,
  STAGE_MAP,
  StageEntry,
  StageKey,
  UefaCompetition,
  applyRussiaSuspensionRebalance,
  computeStagesSeeding,
  createDefault202728Slots,
} from '../../business/uefaAccessList';

export interface DbTeamOption {
  id: number;
  current_name: string;
  country_name: string;
}

interface AccessListClientProps {
  dbTeams: DbTeamOption[];
}

const STORAGE_KEY_SLOTS = 'uefa_access_list_2027_28_slots';
const STORAGE_KEY_NAME = 'uefa_access_list_2027_28_filename';

const COMP_META: Record<
  UefaCompetition,
  { name: string; badge: string; activeTab: string; border: string }
> = {
  UCL: {
    name: 'UEFA Champions League',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    activeTab: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
    border: 'border-sky-500/30',
  },
  UEL: {
    name: 'UEFA Europa League',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    activeTab: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
    border: 'border-amber-500/30',
  },
  UECL: {
    name: 'UEFA Conference League',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    activeTab: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
    border: 'border-emerald-500/30',
  },
};

function parseCoefficientText(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export default function AccessListClient({ dbTeams }: AccessListClientProps) {
  const [slots, setSlots] = useState<AccessSlot[]>(() => createDefault202728Slots());
  const [fileName, setFileName] = useState('uefa-access-2027-28');
  const [isLoaded, setIsLoaded] = useState(false);

  // View controls
  const [activeView, setActiveView] = useState<'seeding' | 'editor'>('seeding');
  const [selectedComp, setSelectedComp] = useState<UefaCompetition>('UCL');
  const [includeProjected, setIncludeProjected] = useState(false); // OFF by default

  // Modal state for adding or editing a qualified club in a round
  const [modalState, setModalState] = useState<{
    mode: 'add' | 'edit';
    stageKey: StageKey;
    editingSlotId?: string;
  } | null>(null);
  const [modalSlotId, setModalSlotId] = useState<string>(''); // '' or '__custom__'
  const [modalCustomCountry, setModalCustomCountry] = useState('');
  const [modalCustomLabel, setModalCustomLabel] = useState('Extra');
  const [modalClubName, setModalClubName] = useState('');
  const [modalCoeffText, setModalCoeffText] = useState('');
  const [modalManualSeeding, setModalManualSeeding] = useState<ManualSeeding>(null);
  const [modalStageKey, setModalStageKey] = useState<StageKey>('UCL_LP');
  const [showClubSuggestions, setShowClubSuggestions] = useState(false);

  // Editor filters
  const [editorSearch, setEditorSearch] = useState('');
  const [editorCompFilter, setEditorCompFilter] = useState<'ALL' | UefaCompetition>('ALL');
  const [editorStageFilter, setEditorStageFilter] = useState<'ALL' | StageKey>('ALL');
  const [editorStatusFilter, setEditorStatusFilter] = useState<'all' | 'assigned' | 'pending' | 'vacated'>('all');

  // Local text cache for coefficient inputs inside Editor table so typing decimals ("45.") never glitches
  const [editorCoeffDrafts, setEditorCoeffDrafts] = useState<Record<string, string>>({});

  // Load saved state from localStorage
  useEffect(() => {
    try {
      const savedSlots = localStorage.getItem(STORAGE_KEY_SLOTS);
      if (savedSlots) {
        const parsed = JSON.parse(savedSlots);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSlots(parsed);
        }
      }
      const savedName = localStorage.getItem(STORAGE_KEY_NAME);
      if (savedName !== null) {
        setFileName(savedName);
      }
    } catch (e) {
      console.error('Error leyendo Access List de localStorage:', e);
    }
    setIsLoaded(true);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY_SLOTS, JSON.stringify(slots));
      localStorage.setItem(STORAGE_KEY_NAME, fileName);
    } catch (e) {
      console.error('Error guardando Access List en localStorage:', e);
    }
  }, [slots, fileName, isLoaded]);

  // Compute seeding across all stages
  const stagesSeeding = useMemo(
    () => computeStagesSeeding(slots, includeProjected),
    [slots, includeProjected]
  );

  // Summary stats
  const summaryStats = useMemo(() => {
    const active = slots.filter((s) => s.status === 'active');
    const assigned = active.filter((s) => s.clubName.trim() !== '').length;
    const withCoeff = active.filter((s) => s.coefficient !== null).length;
    const vacated = slots.length - active.length;
    const russiaSlots = slots.filter((s) => s.country === 'Russia');
    const russiaSuspended = russiaSlots.length > 0 && russiaSlots.every((s) => s.status === 'vacated');
    return {
      totalActive: active.length,
      assigned,
      withCoeff,
      vacated,
      russiaSuspended,
    };
  }, [slots]);

  // Autocomplete suggestions for modal club input
  const clubSuggestions = useMemo(() => {
    const q = modalClubName.toLowerCase().trim();
    if (!q) return [];
    return dbTeams
      .filter((t) => t.current_name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [modalClubName, dbTeams]);

  // Available (unassigned) slots for the modal's current round
  const availableSlotsForModal = useMemo(() => {
    if (!modalState) return [];
    return slots.filter(
      (s) =>
        s.stageKey === modalState.stageKey &&
        s.status === 'active' &&
        s.clubName.trim() === ''
    );
  }, [slots, modalState]);

  // Slot mutation helpers
  const updateSlot = (id: string, patch: Partial<AccessSlot>) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const deleteSlot = (id: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== id));
  };

  const openAddModal = (stageKey: StageKey) => {
    const available = slots.filter(
      (s) => s.stageKey === stageKey && s.status === 'active' && s.clubName.trim() === ''
    );
    setModalState({ mode: 'add', stageKey });
    setModalStageKey(stageKey);
    setModalSlotId(available.length > 0 ? available[0].id : '__custom__');
    setModalCustomCountry('');
    setModalCustomLabel('Extra');
    setModalClubName('');
    setModalCoeffText('');
    setModalManualSeeding(null);
    setShowClubSuggestions(false);
  };

  const openEditModal = (slotId: string) => {
    const slot = slots.find((s) => s.id === slotId);
    if (!slot) return;
    setModalState({ mode: 'edit', stageKey: slot.stageKey, editingSlotId: slot.id });
    setModalStageKey(slot.stageKey);
    setModalSlotId(slot.id);
    setModalCustomCountry(slot.country);
    setModalCustomLabel(slot.slotLabel);
    setModalClubName(slot.clubName);
    setModalCoeffText(slot.coefficient !== null ? String(slot.coefficient) : '');
    setModalManualSeeding(slot.manualSeeding ?? null);
    setShowClubSuggestions(false);
  };

  const closeModal = () => {
    setModalState(null);
    setShowClubSuggestions(false);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalState) return;

    const trimmedClub = modalClubName.trim();
    if (!trimmedClub) {
      alert('Ingresá el nombre del club clasificado.');
      return;
    }

    const parsedCoeff = parseCoefficientText(modalCoeffText);
    if (modalCoeffText.trim() !== '' && parsedCoeff === null) {
      alert('El coeficiente debe ser un número válido (ej: 45.500).');
      return;
    }

    if (modalState.mode === 'edit' && modalState.editingSlotId) {
      updateSlot(modalState.editingSlotId, {
        clubName: trimmedClub,
        coefficient: parsedCoeff,
        stageKey: modalStageKey,
        manualSeeding: modalManualSeeding,
      });
    } else if (modalSlotId === '__custom__' || !modalSlotId) {
      const newSlot: AccessSlot = {
        id: `custom-${Date.now()}`,
        associationRank: null,
        country: modalCustomCountry.trim() || 'UEFA',
        slotLabel: modalCustomLabel.trim() || 'Extra',
        stageKey: modalStageKey,
        clubName: trimmedClub,
        coefficient: parsedCoeff,
        status: 'active',
        manualSeeding: modalManualSeeding,
        isCustom: true,
      };
      setSlots((prev) => [newSlot, ...prev]);
    } else {
      updateSlot(modalSlotId, {
        clubName: trimmedClub,
        coefficient: parsedCoeff,
        manualSeeding: modalManualSeeding,
      });
    }

    closeModal();
  };

  const handleClearClubFromModal = () => {
    if (!modalState?.editingSlotId) return;
    const slot = slots.find((s) => s.id === modalState.editingSlotId);
    if (!slot) return;
    if (slot.isCustom) {
      deleteSlot(slot.id);
    } else {
      updateSlot(slot.id, { clubName: '', coefficient: null, manualSeeding: null });
    }
    closeModal();
  };

  const toggleRussiaSuspension = () => {
    const suspend = !summaryStats.russiaSuspended;
    setSlots((prev) => applyRussiaSuspensionRebalance(prev, suspend));
  };

  const handleResetDefault = () => {
    if (
      !confirm(
        '¿Restablecer toda la plantilla UEFA 2027-28 a sus valores por defecto? Se perderán los cambios no exportados.'
      )
    ) {
      return;
    }
    setSlots(createDefault202728Slots());
    setFileName('uefa-access-2027-28');
    setEditorCoeffDrafts({});
  };

  // JSON Export
  const handleExportJson = () => {
    const dateStr = new Date().toISOString().split('T')[0];
    const cleanName = fileName
      .trim()
      .replace(/\.json$/i, '')
      .replace(/[<>:"/\\|?*]+/g, '-')
      .trim();
    const finalName = cleanName || `uefa-access-2027-28-${dateStr}`;

    const payload = {
      version: 1,
      type: 'uefa-access-list',
      season: '2027-28',
      name: finalName,
      updatedAt: new Date().toISOString(),
      slots,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${finalName}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // JSON Import
  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result as string;
        const data = JSON.parse(text);
        const importedSlots: AccessSlot[] = Array.isArray(data)
          ? data
          : data && data.type === 'uefa-access-list' && Array.isArray(data.slots)
            ? data.slots
            : [];

        if (importedSlots.length === 0) {
          alert('El archivo no tiene un formato válido de UEFA Access List.');
          return;
        }

        setSlots(importedSlots);
        setEditorCoeffDrafts({});
        setFileName(file.name.replace(/\.json$/i, ''));
        alert(`Se cargaron con éxito ${importedSlots.length} cupos desde "${file.name}".`);
      } catch (err) {
        console.error('Error importando Access List JSON:', err);
        alert('Error al leer el archivo JSON.');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  // Filtered slots for Editor tab
  const filteredEditorSlots = useMemo(() => {
    const q = editorSearch.toLowerCase().trim();
    return slots.filter((s) => {
      const stage = STAGE_MAP.get(s.stageKey);
      if (editorCompFilter !== 'ALL' && stage?.competition !== editorCompFilter) return false;
      if (editorStageFilter !== 'ALL' && s.stageKey !== editorStageFilter) return false;
      if (editorStatusFilter === 'assigned' && (s.status !== 'active' || !s.clubName.trim())) return false;
      if (editorStatusFilter === 'pending' && (s.status !== 'active' || s.clubName.trim() !== '')) return false;
      if (editorStatusFilter === 'vacated' && s.status !== 'vacated') return false;
      if (q) {
        const hay = `${s.country} ${s.clubName} ${s.slotLabel} ${stage?.shortLabel ?? ''} ${s.note ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [slots, editorSearch, editorCompFilter, editorStageFilter, editorStatusFilter]);

  const stagesForSelectedComp = useMemo(
    () => STAGE_DEFINITIONS.filter((s) => s.competition === selectedComp),
    [selectedComp]
  );

  // Reusable card for a club inside Clasificados / Seeded / Unseeded / Pots
  const renderEntryCard = (entry: StageEntry, rankNum: number, isLeaguePhase: boolean) => (
    <div
      key={entry.id}
      className={`flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors ${
        entry.isProjected
          ? 'bg-slate-950/40 border-slate-800/60 border-dashed'
          : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono text-slate-500 w-5">{rankNum}.</span>
          <span className={`font-semibold truncate ${entry.isProjected ? 'text-slate-300 italic' : 'text-white'}`}>
            {entry.clubName}
          </span>
          {entry.isManualSeeding && (
            <span
              className="text-[9px] px-1.5 py-0.2 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30 font-semibold"
              title="Ubicado manualmente"
            >
              Manual
            </span>
          )}
        </div>
        <div className="text-[10px] text-slate-500 pl-6 flex items-center gap-1.5 flex-wrap">
          <span>
            {entry.associationRank ? `#${entry.associationRank} ` : ''}
            {entry.country}
          </span>
          <span>•</span>
          <span className="font-mono text-slate-400">{entry.slotLabel}</span>
          {entry.possibleRangeLabel && (
            <>
              <span>•</span>
              <span className="text-sky-400/90 font-medium">{entry.possibleRangeLabel}</span>
            </>
          )}
          {entry.originLabel && (
            <>
              <span>•</span>
              <span className="text-sky-400/80">{entry.originLabel}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span className="font-mono text-xs font-semibold text-sky-300 px-1.5">
          {entry.coefficient !== null ? entry.coefficient.toFixed(3) : '—'}
        </span>

        {/* Quick manual move + edit buttons (only for direct slots) */}
        {entry.slotId && (
          <div className="flex items-center gap-1">
            {!isLeaguePhase ? (
              <>
                {entry.seeding !== 'seeded' && (
                  <button
                    type="button"
                    onClick={() => updateSlot(entry.slotId!, { manualSeeding: 'seeded' })}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer font-semibold"
                    title="Mover manualmente a Seeded"
                  >
                    S
                  </button>
                )}
                {entry.seeding !== 'unseeded' && (
                  <button
                    type="button"
                    onClick={() => updateSlot(entry.slotId!, { manualSeeding: 'unseeded' })}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-orange-500/10 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 cursor-pointer font-semibold"
                    title="Mover manualmente a Unseeded"
                  >
                    U
                  </button>
                )}
                {entry.isManualSeeding && (
                  <button
                    type="button"
                    onClick={() => updateSlot(entry.slotId!, { manualSeeding: null })}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                    title="Volver a cálculo automático"
                  >
                    ↺
                  </button>
                )}
              </>
            ) : (
              <>
                {(['pot1', 'pot2', 'pot3', 'pot4'] as const).map((pKey, pIdx) =>
                  entry.seeding !== pKey ? (
                    <button
                      key={pKey}
                      type="button"
                      onClick={() => updateSlot(entry.slotId!, { manualSeeding: pKey })}
                      className="text-[10px] px-1 py-0.5 rounded bg-slate-800 hover:bg-sky-500/25 text-slate-300 hover:text-sky-300 border border-slate-700 cursor-pointer font-mono"
                      title={`Mover a Bombo ${pIdx + 1}`}
                    >
                      B{pIdx + 1}
                    </button>
                  ) : null
                )}
                {entry.isManualSeeding && (
                  <button
                    type="button"
                    onClick={() => updateSlot(entry.slotId!, { manualSeeding: null })}
                    className="text-[10px] px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                    title="Volver a cálculo automático"
                  >
                    ↺
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => openEditModal(entry.slotId!)}
              className="text-[11px] px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 cursor-pointer"
              title="Editar club / coeficiente"
            >
              ✎
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const activeModalStageDef = modalState ? STAGE_MAP.get(modalState.stageKey) : null;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans pb-24 selection:bg-sky-500 selection:text-slate-950">
      {/* Background glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-linear-to-b from-sky-500/10 via-indigo-500/5 to-transparent blur-3xl pointer-events-none -z-10" />

      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md sticky top-0 z-40 px-6 md:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">🌍</span>
              <h1 className="text-2xl font-bold tracking-tight text-sky-400">
                UEFA Access List <span className="text-white">2027-28</span>
              </h1>
            </div>
            <p className="text-slate-400 text-sm">
              Carga los clubes clasificados y sus coeficientes UEFA para definir Seeded, Unseeded y Bombos.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/2027-28-uefa-access-list.pdf"
              target="_blank"
              rel="noreferrer"
              className="bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-3 py-2 rounded-lg transition font-medium text-xs flex items-center gap-1.5"
              title="Abrir el PDF oficial de referencia 2027-28"
            >
              📄 Ver PDF
            </a>
            <Link
              href="/"
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2 rounded-lg transition font-medium text-sm flex items-center gap-1.5"
            >
              🏠 Menú Principal
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 md:px-8 mt-6">
        {/* Top Controls & Stats Bar */}
        <section className="bg-slate-950 border border-slate-800 rounded-xl p-5 mb-6 shadow-xl">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
            {/* Quick Progress Stats */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-slate-900/70 border border-slate-800 rounded-lg px-3.5 py-2">
                <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Clubes Cargados</span>
                <span className="text-base font-bold font-mono text-white">
                  {summaryStats.assigned} <span className="text-slate-500 text-xs">/ {summaryStats.totalActive}</span>
                </span>
              </div>
              <div className="bg-slate-900/70 border border-slate-800 rounded-lg px-3.5 py-2">
                <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Con Coeficiente</span>
                <span className="text-base font-bold font-mono text-sky-400">
                  {summaryStats.withCoeff} <span className="text-slate-500 text-xs">/ {summaryStats.totalActive}</span>
                </span>
              </div>
              {summaryStats.vacated > 0 && (
                <div className="bg-slate-900/70 border border-amber-500/20 rounded-lg px-3.5 py-2">
                  <span className="text-[10px] text-amber-400/80 uppercase tracking-wider block">Vacantes / Susp.</span>
                  <span className="text-base font-bold font-mono text-amber-400">{summaryStats.vacated}</span>
                </div>
              )}
            </div>

            {/* JSON Save / Load + Quick Rebalance Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="Nombre del archivo..."
                  className="bg-slate-900 border border-slate-800 text-slate-200 placeholder:text-slate-600 rounded-lg pl-3 pr-7 py-1.5 text-xs w-48 focus:outline-none focus:ring-1 focus:ring-sky-500/40"
                />
                {fileName && (
                  <button
                    type="button"
                    onClick={() => setFileName('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-[10px] cursor-pointer"
                    title="Borrar nombre"
                  >
                    ✕
                  </button>
                )}
              </div>
              <input
                type="file"
                id="import-access-json"
                accept=".json"
                className="hidden"
                onChange={handleImportJson}
              />
              <button
                type="button"
                onClick={() => document.getElementById('import-access-json')?.click()}
                className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-lg transition font-medium cursor-pointer"
              >
                📥 Cargar JSON
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="text-xs bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/30 px-3 py-1.5 rounded-lg transition font-medium cursor-pointer"
              >
                📤 Guardar JSON
              </button>
              <button
                type="button"
                onClick={toggleRussiaSuspension}
                className={`text-xs px-3 py-1.5 rounded-lg transition font-medium border cursor-pointer ${
                  summaryStats.russiaSuspended
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                }`}
                title="Marcar o reactivar los 4 cupos de Rusia como suspendidos/vacantes"
              >
                {summaryStats.russiaSuspended ? '✅ Reactivar Rusia' : '🚫 Suspender Rusia'}
              </button>
              <button
                type="button"
                onClick={handleResetDefault}
                className="text-xs bg-slate-900 hover:bg-rose-950/50 text-slate-400 hover:text-rose-300 border border-slate-800 hover:border-rose-500/30 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                title="Restablecer la plantilla oficial 2027-28"
              >
                ↺ Reset
              </button>
            </div>
          </div>

          {/* Primary Mode Tabs + Projection Toggle */}
          <div className="mt-4 pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveView('seeding')}
                className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition border cursor-pointer ${
                  activeView === 'seeding'
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                🎯 Clasificados y Seeded
              </button>
              <button
                type="button"
                onClick={() => setActiveView('editor')}
                className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition border cursor-pointer ${
                  activeView === 'editor'
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                📋 Editor de Cupos ({slots.length})
              </button>
            </div>

            {activeView === 'seeding' && (
              <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-900/70 border border-slate-800 px-3 py-1.5 rounded-lg">
                <input
                  type="checkbox"
                  checked={includeProjected}
                  onChange={(e) => setIncludeProjected(e.target.checked)}
                  className="accent-sky-500 w-4 h-4 cursor-pointer"
                />
                <span className="text-xs text-slate-300 font-medium">
                  Proyectar rondas anteriores y descensos (UCL → UEL → UECL)
                </span>
              </label>
            )}
          </div>
        </section>

        {/* ================================================================= */}
        {/* VIEW 1: CLASIFICADOS + SEEDED / UNSEEDED & LEAGUE PHASE POTS      */}
        {/* ================================================================= */}
        {activeView === 'seeding' && (
          <div>
            {/* Competition Selector */}
            <div className="flex flex-wrap gap-2 mb-6">
              {(['UCL', 'UEL', 'UECL'] as UefaCompetition[]).map((comp) => (
                <button
                  key={comp}
                  type="button"
                  onClick={() => setSelectedComp(comp)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold transition border cursor-pointer ${
                    selectedComp === comp
                      ? COMP_META[comp].activeTab
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {COMP_META[comp].name}
                </button>
              ))}
            </div>

            {/* Stages List */}
            <div className="space-y-6">
              {stagesForSelectedComp.map((stageDef) => {
                const res = stagesSeeding.get(stageDef.key);
                if (!res) return null;

                const classifiedEntries = res.entries.filter((e) => e.seeding === 'classified');
                const seededEntries = res.entries.filter((e) => e.seeding === 'seeded');
                const unseededEntries = res.entries.filter((e) => e.seeding === 'unseeded');

                return (
                  <section
                    key={stageDef.key}
                    className={`bg-slate-950 border ${COMP_META[stageDef.competition].border} rounded-xl p-5 shadow-xl`}
                  >
                    {/* Stage Header */}
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 pb-3 mb-4 border-b border-slate-800">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${COMP_META[stageDef.competition].badge}`}
                          >
                            {stageDef.competition}
                          </span>
                          <h2 className="text-lg font-bold text-white">
                            {stageDef.pathLabel} — {stageDef.roundLabel}
                          </h2>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Cargados: {res.directAssignedCount}
                          {res.unassignedSlotsCount > 0 ? ` • Cupos libres: ${res.unassignedSlotsCount}` : ''}
                          {includeProjected && res.projectedCount > 0 ? ` • Proyectados: ${res.projectedCount}` : ''}
                          {' • '}Total oficial de ronda: {res.stage.expectedTotal}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {!stageDef.isLeaguePhase && res.entries.length > 0 && (
                          <>
                            <span className="text-[11px] px-2 py-1 rounded bg-slate-900 text-slate-300 border border-slate-800 font-semibold">
                              Clasificados: {classifiedEntries.length}
                            </span>
                            <span className="text-[11px] px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                              Seeded: {seededEntries.length}
                            </span>
                            <span className="text-[11px] px-2 py-1 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30 font-semibold">
                              Unseeded: {unseededEntries.length}
                            </span>
                            {res.cutoffCoefficient !== null && (
                              <span className="text-[11px] px-2 py-1 rounded bg-slate-900 text-sky-300 border border-slate-700 font-mono">
                                Corte: {res.cutoffCoefficient.toFixed(3)}
                              </span>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openAddModal(stageDef.key)}
                          className="text-xs bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 border border-sky-500/40 px-3 py-1.5 rounded-lg transition font-semibold cursor-pointer flex items-center gap-1"
                        >
                          <span>+</span> Sumar Clasificado
                        </button>
                      </div>
                    </div>

                    {res.entries.length === 0 ? (
                      <div className="text-center py-6 text-slate-500 text-xs italic bg-slate-900/30 rounded-lg border border-dashed border-slate-800">
                        Todavía no hay clubes clasificados cargados en esta ronda. Usá &quot;+ Sumar Clasificado&quot; para agregar uno.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* Clasificados (Por definir matemáticamente) */}
                        {classifiedEntries.length > 0 && (
                          <div className="rounded-xl border border-slate-700/80 bg-slate-900/40 p-3.5">
                            <div className="flex justify-between items-center mb-2.5 pb-2 border-b border-slate-800">
                              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                                📋 Clasificados (por definir)
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {classifiedEntries.length} {classifiedEntries.length === 1 ? 'club' : 'clubes'} — aún sin definición matemática (o movelos manualmente)
                              </span>
                            </div>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                              {classifiedEntries.map((entry, idx) =>
                                renderEntryCard(entry, idx + 1, stageDef.isLeaguePhase)
                              )}
                            </div>
                          </div>
                        )}

                        {stageDef.isLeaguePhase ? (
                          /* League Phase: 4 Pots grid */
                          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                            {(['pot1', 'pot2', 'pot3', 'pot4'] as const).map((potKey, potIdx) => {
                              const potEntries = res.entries.filter((e) => e.seeding === potKey);
                              return (
                                <div
                                  key={potKey}
                                  className="bg-slate-900/50 border border-slate-800 rounded-xl p-3"
                                >
                                  <div className="flex justify-between items-center mb-2 pb-1.5 border-b border-slate-800">
                                    <span className="text-xs font-bold uppercase tracking-wider text-sky-300">
                                      Bombo {potIdx + 1}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500">
                                      {potEntries.length} / {Math.ceil(stageDef.expectedTotal / 4)}
                                    </span>
                                  </div>
                                  {potEntries.length === 0 ? (
                                    <p className="text-[11px] text-slate-600 italic py-3 text-center">
                                      Sin clubes confirmados aún
                                    </p>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {potEntries.map((entry, idx) =>
                                        renderEntryCard(entry, idx + 1, true)
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          /* Qualifying Rounds: Seeded vs Unseeded 2-column split */
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {(['seeded', 'unseeded'] as const).map((groupKey) => {
                              const groupEntries =
                                groupKey === 'seeded' ? seededEntries : unseededEntries;
                              const isSeeded = groupKey === 'seeded';
                              const halfTarget = Math.ceil(res.stage.expectedTotal / 2);
                              return (
                                <div
                                  key={groupKey}
                                  className={`rounded-xl border p-3.5 ${
                                    isSeeded
                                      ? 'bg-emerald-950/15 border-emerald-500/25'
                                      : 'bg-orange-950/15 border-orange-500/25'
                                  }`}
                                >
                                  <div className="flex justify-between items-center mb-2.5 pb-2 border-b border-slate-800/80">
                                    <span
                                      className={`text-xs font-bold uppercase tracking-wider ${
                                        isSeeded ? 'text-emerald-400' : 'text-orange-400'
                                      }`}
                                    >
                                      {isSeeded ? '🟢 Seeded (Cabezas de serie)' : '🟠 Unseeded'}
                                    </span>
                                    <span className="text-[11px] font-mono text-slate-400">
                                      {groupEntries.length} / {halfTarget}
                                    </span>
                                  </div>

                                  {groupEntries.length === 0 ? (
                                    <p className="text-[11px] text-slate-600 italic py-4 text-center">
                                      Ningún club confirmado aún en {isSeeded ? 'Seeded' : 'Unseeded'}
                                    </p>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {groupEntries.map((entry, idx) =>
                                        renderEntryCard(entry, idx + 1, false)
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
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

        {/* ================================================================= */}
        {/* VIEW 2: FULL ACCESS LIST EDITOR (55 ASSOCIATIONS + REBALANCING)   */}
        {/* ================================================================= */}
        {activeView === 'editor' && (
          <section className="bg-slate-950 border border-slate-800 rounded-xl p-5 shadow-xl">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-4 pb-4 border-b border-slate-800">
              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <input
                  type="text"
                  value={editorSearch}
                  onChange={(e) => setEditorSearch(e.target.value)}
                  placeholder="Buscar país, club o cupo..."
                  className="bg-slate-900 border border-slate-800 text-slate-200 rounded-lg px-3 py-1.5 text-xs w-56 focus:outline-none focus:ring-1 focus:ring-sky-500/40"
                />
                <select
                  value={editorCompFilter}
                  onChange={(e) => {
                    setEditorCompFilter(e.target.value as 'ALL' | UefaCompetition);
                    setEditorStageFilter('ALL');
                  }}
                  className="bg-slate-900 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                >
                  <option value="ALL">Todas las copas</option>
                  <option value="UCL">UCL</option>
                  <option value="UEL">UEL</option>
                  <option value="UECL">UECL</option>
                </select>
                <select
                  value={editorStageFilter}
                  onChange={(e) => setEditorStageFilter(e.target.value as 'ALL' | StageKey)}
                  className="bg-slate-900 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                >
                  <option value="ALL">Todas las rondas</option>
                  {STAGE_DEFINITIONS.filter(
                    (s) => editorCompFilter === 'ALL' || s.competition === editorCompFilter
                  ).map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.shortLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={editorStatusFilter}
                  onChange={(e) => setEditorStatusFilter(e.target.value as typeof editorStatusFilter)}
                  className="bg-slate-900 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                >
                  <option value="all">Todos los estados</option>
                  <option value="assigned">Solo con club asignado</option>
                  <option value="pending">Solo pendientes</option>
                  <option value="vacated">Solo vacantes / susp.</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => openAddModal(editorStageFilter !== 'ALL' ? editorStageFilter : 'UCL_LP')}
                className="text-xs bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 rounded-lg transition font-semibold cursor-pointer whitespace-nowrap"
              >
                + Sumar Clasificado / Cupo
              </button>
            </div>

            <div className="text-xs text-slate-500 mb-2">
              Mostrando {filteredEditorSlots.length} de {slots.length} cupos. Podés mover cualquier cupo de ronda o marcarlo como vacante para resolver casos especiales (Rusia, campeón por liga, etc.).
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-800 max-h-[65vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                  <tr>
                    <th className="p-3 w-12 text-center">#</th>
                    <th className="p-3 w-40">País</th>
                    <th className="p-3 w-20 text-center">Cupo</th>
                    <th className="p-3 w-44">Ronda (Rebalanceo)</th>
                    <th className="p-3">Club Clasificado</th>
                    <th className="p-3 w-28 text-right">Coef. UEFA</th>
                    <th className="p-3 w-32 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {filteredEditorSlots.map((slot) => {
                    const isVacated = slot.status === 'vacated';
                    const coeffDisplay =
                      editorCoeffDrafts[slot.id] !== undefined
                        ? editorCoeffDrafts[slot.id]
                        : slot.coefficient !== null
                          ? String(slot.coefficient)
                          : '';

                    return (
                      <tr
                        key={slot.id}
                        className={`transition-colors ${
                          isVacated ? 'bg-slate-900/40 opacity-55' : 'hover:bg-slate-900/30'
                        }`}
                      >
                        <td className="p-2.5 text-center font-mono text-slate-500">
                          {slot.associationRank ?? '★'}
                        </td>
                        <td className="p-2.5 font-medium text-slate-200">{slot.country}</td>
                        <td className="p-2.5 text-center">
                          <span className="font-mono text-[11px] bg-slate-900 border border-slate-800 px-2 py-0.5 rounded text-slate-300">
                            {slot.slotLabel}
                          </span>
                        </td>
                        <td className="p-2.5">
                          <select
                            value={slot.stageKey}
                            onChange={(e) =>
                              updateSlot(slot.id, {
                                stageKey: e.target.value as StageKey,
                                manualSeeding: null,
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-sky-500/40"
                          >
                            {STAGE_DEFINITIONS.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.shortLabel}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={slot.clubName}
                            disabled={isVacated}
                            onChange={(e) => updateSlot(slot.id, { clubName: e.target.value })}
                            placeholder="Escribir club..."
                            className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500/40 disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="p-2.5 text-right">
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={isVacated}
                            value={coeffDisplay}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setEditorCoeffDrafts((prev) => ({ ...prev, [slot.id]: raw }));
                              const parsed = parseCoefficientText(raw);
                              if (raw.trim() === '' || parsed !== null) {
                                updateSlot(slot.id, { coefficient: parsed });
                              }
                            }}
                            onBlur={() => {
                              setEditorCoeffDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[slot.id];
                                return copy;
                              });
                            }}
                            placeholder="Ej: 45.500"
                            className="w-24 text-right font-mono bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-sky-300 placeholder:text-slate-600 focus:outline-none focus:border-sky-500/40 disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateSlot(slot.id, {
                                  status: isVacated ? 'active' : 'vacated',
                                })
                              }
                              className={`text-[11px] px-2 py-1 rounded border transition cursor-pointer font-medium ${
                                isVacated
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25'
                                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-amber-300 hover:border-amber-500/30'
                              }`}
                              title={isVacated ? 'Reactivar cupo' : 'Marcar como vacante / suspendido'}
                            >
                              {isVacated ? 'Vacante' : 'Activo'}
                            </button>
                            {slot.isCustom && (
                              <button
                                type="button"
                                onClick={() => deleteSlot(slot.id)}
                                className="text-[11px] px-1.5 py-1 rounded bg-rose-950/50 text-rose-400 border border-rose-900/50 hover:bg-rose-900/60 cursor-pointer"
                                title="Eliminar cupo manual"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* ================================================================= */}
      {/* MODAL: SUMAR / EDITAR CLUB CLASIFICADO                            */}
      {/* ================================================================= */}
      {modalState && activeModalStageDef && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={closeModal}
        >
          <div
            className="bg-slate-950 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-slate-800">
              <div>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${COMP_META[activeModalStageDef.competition].badge}`}
                >
                  {activeModalStageDef.shortLabel}
                </span>
                <h3 className="text-lg font-bold text-white mt-1.5">
                  {modalState.mode === 'add' ? 'Sumar Club Clasificado' : 'Editar Club Clasificado'}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="text-slate-500 hover:text-white text-sm px-2 py-1 rounded cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-4">
              {/* Slot selector (in Add mode) or Country/Slot info + Stage selector (in Edit mode) */}
              {modalState.mode === 'add' ? (
                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                    Cupo disponible en esta ronda
                  </label>
                  <select
                    value={modalSlotId}
                    onChange={(e) => setModalSlotId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500/50"
                  >
                    {availableSlotsForModal.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.associationRank ? `#${s.associationRank} ` : '★ '}
                        {s.country} — {s.slotLabel}
                      </option>
                    ))}
                    <option value="__custom__">➕ Cupo manual / extra</option>
                  </select>
                </div>
              ) : (() => {
                const editingSlot = slots.find((s) => s.id === modalState.editingSlotId);
                return (
                  <div className="space-y-3">
                    {editingSlot && (
                      <div className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
                        <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                          País / Cupo
                        </span>
                        <span className="text-sm font-bold text-white">
                          {editingSlot.associationRank ? `#${editingSlot.associationRank} ` : '★ '}
                          {editingSlot.country}{' '}
                          <span className="font-mono text-xs text-sky-300 bg-slate-950 border border-slate-800 px-1.5 py-0.5 rounded ml-1">
                            {editingSlot.slotLabel}
                          </span>
                        </span>
                      </div>
                    )}
                    <div>
                      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                        Ronda (rebalanceo manual)
                      </label>
                      <select
                        value={modalStageKey}
                        onChange={(e) => {
                          setModalStageKey(e.target.value as StageKey);
                          setModalManualSeeding(null);
                        }}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500/50"
                      >
                        {STAGE_DEFINITIONS.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.shortLabel} ({s.pathLabel} — {s.roundLabel})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })()}

              {/* Extra country/label fields if custom slot */}
              {modalState.mode === 'add' && modalSlotId === '__custom__' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                      País / Org
                    </label>
                    <input
                      type="text"
                      value={modalCustomCountry}
                      onChange={(e) => setModalCustomCountry(e.target.value)}
                      placeholder="Ej: Spain / UEFA"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500/50"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                      Etiqueta de Cupo
                    </label>
                    <input
                      type="text"
                      value={modalCustomLabel}
                      onChange={(e) => setModalCustomLabel(e.target.value)}
                      placeholder="Ej: Extra / TH"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500/50"
                    />
                  </div>
                </div>
              )}

              {/* Club Name with custom autocomplete (supports spaces & free text) */}
              <div className="relative">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                  Club Clasificado
                </label>
                <input
                  type="text"
                  autoFocus={modalState.mode === 'add'}
                  value={modalClubName}
                  onChange={(e) => {
                    setModalClubName(e.target.value);
                    setShowClubSuggestions(e.target.value.trim().length > 0);
                  }}
                  onBlur={() => setTimeout(() => setShowClubSuggestions(false), 150)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setShowClubSuggestions(false);
                    }
                  }}
                  placeholder="Ej: Real Madrid, AC Milan, KR..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500/50"
                />
                {showClubSuggestions && clubSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden z-20 max-h-48 overflow-y-auto divide-y divide-slate-800">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setShowClubSuggestions(false);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-sky-300 bg-slate-950/70 hover:bg-slate-800 flex justify-between items-center cursor-pointer"
                    >
                      <span>Usar &quot;{modalClubName.trim()}&quot; (club nuevo)</span>
                      <span className="text-[10px] text-slate-400">Cerrar ✕</span>
                    </button>
                    {clubSuggestions.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setModalClubName(t.current_name);
                          setShowClubSuggestions(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-sky-500/15 hover:text-white flex justify-between items-center cursor-pointer"
                      >
                        <span className="font-semibold">{t.current_name}</span>
                        {t.country_name && (
                          <span className="text-[10px] text-slate-500">{t.country_name}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Coefficient plain text numeric input */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                    Coeficiente UEFA
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={modalCoeffText}
                    onChange={(e) => setModalCoeffText(e.target.value)}
                    placeholder="Ej: 45.500"
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm font-mono text-sky-300 placeholder:text-slate-600 focus:outline-none focus:border-sky-500/50"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                    Ubicación en la ronda
                  </label>
                  <select
                    value={modalManualSeeding ?? 'auto'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalManualSeeding(val === 'auto' ? null : (val as ManualSeeding));
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-sky-500/50"
                  >
                    <option value="auto">Automático (por cálculo)</option>
                    <option value="classified">Mantener en Clasificados</option>
                    {(STAGE_MAP.get(modalStageKey)?.isLeaguePhase ?? activeModalStageDef.isLeaguePhase) ? (
                      <>
                        <option value="pot1">Forzar Bombo 1</option>
                        <option value="pot2">Forzar Bombo 2</option>
                        <option value="pot3">Forzar Bombo 3</option>
                        <option value="pot4">Forzar Bombo 4</option>
                      </>
                    ) : (
                      <>
                        <option value="seeded">Forzar Seeded</option>
                        <option value="unseeded">Forzar Unseeded</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex justify-between items-center pt-3 border-t border-slate-800">
                {modalState.mode === 'edit' ? (
                  <button
                    type="button"
                    onClick={handleClearClubFromModal}
                    className="text-xs text-rose-400 hover:text-rose-300 bg-rose-950/40 hover:bg-rose-950/70 border border-rose-900/50 px-3 py-2 rounded-lg transition cursor-pointer font-medium"
                  >
                    🗑 Quitar club
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="text-xs bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-4 py-2 rounded-lg transition cursor-pointer font-medium"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="text-xs bg-sky-600 hover:bg-sky-500 text-white px-4 py-2 rounded-lg transition cursor-pointer font-bold"
                  >
                    {modalState.mode === 'add' ? 'Agregar Clasificado' : 'Guardar Cambios'}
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
