import React, { useState, useEffect, useMemo } from 'react';
import apiClient from '../api/axios';
import toast from 'react-hot-toast';
import Skeleton from '../components/Skeleton';
import ItemHistoryModal from '../components/ItemHistoryModal';
import BudgetItemTransactionsModal from '../components/BudgetItemTransactionsModal';
import ImportBudgetModal from '../components/ImportBudgetModal';
import ManageGroupsModal from '../components/ManageGroupsModal';
import CategoriesModal from '../components/CategoriesModal';
import SearchableSelect from '../components/SearchableSelect';
import CurrencyInput from '../components/CurrencyInput';
import { formatCLP } from '../utils/currency';

const normalizeText = (str) =>
  (str || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const PALETTES = [
  { color: 'bg-blue-100/50', textColor: 'text-blue-700' },
  { color: 'bg-orange-100/50', textColor: 'text-orange-700' },
  { color: 'bg-emerald-100/50', textColor: 'text-emerald-700' },
  { color: 'bg-purple-100/50', textColor: 'text-purple-700' },
  { color: 'bg-pink-100/50', textColor: 'text-pink-700' },
  { color: 'bg-cyan-100/50', textColor: 'text-cyan-700' },
  { color: 'bg-amber-100/50', textColor: 'text-amber-700' },
];

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export default function Budget() {
  const [budgetData, setBudgetData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  
  // Convertir a formato YYYY-MM para la API
  const monthStr = `${currentMonth.getFullYear()}-${(currentMonth.getMonth() + 1).toString().padStart(2, '0')}`;
  
  const [realCategories, setRealCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('all');
  const [includeOptional, setIncludeOptional] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [editingItem, setEditingItem] = useState(null);
  const [commentingItem, setCommentingItem] = useState(null); // { group, item }
  const [tempComment, setTempComment] = useState('');
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(currentMonth.getFullYear());
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historyItem, setHistoryItem] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isManageGroupsOpen, setIsManageGroupsOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);

  const [formData, setFormData] = useState({
    id: null, concept: '', groupId: '', selectedCategoryIds: [], keyword: '', estimated: 0, real_manual: 0, status: 'Pendiente', notes: '', is_optional: false
  });

  const fetchData = async ({ silent = false } = {}) => {
    if (!silent) setIsLoading(true);
    try {
      const [budgetRes, catsRes, accsRes] = await Promise.all([
        apiClient.get(`/budget?month=${monthStr}`),
        apiClient.get('/categories'),
        apiClient.get('/accounts').catch(() => ({ data: [] }))
      ]);
      setBudgetData(budgetRes.data);
      setRealCategories(catsRes.data);
      setAccounts(Array.isArray(accsRes.data) ? accsRes.data : []);
    } catch (error) {
      console.error('Error loading budget:', error);
      toast.error('Error al cargar el presupuesto');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [monthStr]);

  useEffect(() => {
    const handleUpdate = () => {
      fetchData({ silent: true });
    };
    window.addEventListener('transaction-updated', handleUpdate);
    return () => window.removeEventListener('transaction-updated', handleUpdate);
  }, [monthStr]);

  const openAddModal = (groupId = '') => {
    setEditingItem(null);
    setCategorySearch('');
    setFormData({
      id: null, concept: '', groupId: groupId || (budgetData[0]?.id || ''),
      selectedCategoryIds: [], keyword: '', estimated: '', real_manual: '', status: 'Pendiente', notes: '', is_optional: false
    });
    setIsModalOpen(true);
  };

  const openEditModal = (group, item) => {
    setEditingItem({ groupId: group.id, item });
    setCategorySearch('');
    setFormData({
      id: item.id, 
      concept: item.concept, 
      groupId: group.id,
      selectedCategoryIds: item.categories?.map(c => c.id) || [], 
      keyword: item.keyword || '',
      estimated: item.estimated ? Math.round(Number(item.estimated)) : '', 
      real_manual: item.real_manual ? Math.round(Number(item.real_manual)) : '', 
      status: item.status,
      notes: item.notes || '',
      is_optional: Boolean(item.is_optional)
    });
    setIsModalOpen(true);
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    const randomPalette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
    try {
      const res = await apiClient.post('/budget/groups', {
        name: newGroupName.trim(),
        ...randomPalette,
        order: budgetData.length
      });
      await fetchData({ silent: true });
      setFormData({ ...formData, groupId: res.data.id });
      setNewGroupName('');
      setIsGroupModalOpen(false);
      toast.success('Grupo creado');
    } catch (error) {
      toast.error('Error al crear grupo');
    }
  };

  const importPreviousMonth = async () => {
    const prevDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
    const prevStr = `${prevDate.getFullYear()}-${(prevDate.getMonth() + 1).toString().padStart(2, '0')}`;

    try {
      await apiClient.post('/budget/import', {
        currentMonth: monthStr,
        previousMonth: prevStr
      });
      await fetchData({ silent: true });
      toast.success('Estructura importada correctamente');
    } catch (error) {
      toast.error('Error al importar mes anterior');
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/budget/items', {
        id: formData.id,
        concept: formData.concept,
        budget_group_id: formData.groupId,
        estimated: Number(formData.estimated) || 0,
        real_manual: Number(formData.real_manual) || 0,
        status: formData.status,
        month: monthStr,
        keyword: formData.keyword,
        category_ids: formData.selectedCategoryIds,
        notes: formData.notes,
        is_optional: Boolean(formData.is_optional)
      });
      setIsModalOpen(false);
      await fetchData({ silent: true });
      toast.success('Guardado');
    } catch (error) {
      toast.error('Error al guardar item');
    }
  };

  const handleDeleteItem = async () => {
    if (!editingItem) return;
    if (window.confirm(`¿Eliminar "${formData.concept}"?`)) {
      try {
        await apiClient.delete(`/budget/items/${formData.id}`);
        setIsModalOpen(false);
        await fetchData({ silent: true });
        toast.success('Eliminado');
      } catch (error) {
        toast.error('Error al eliminar');
      }
    }
  };

  const visibleGroups = (budgetData || []).filter(g => g.items && g.items.length > 0);

  const moveGroup = async (visibleIdx, dir) => {
    const targetVisibleIdx = visibleIdx + dir;
    if (targetVisibleIdx < 0 || targetVisibleIdx >= visibleGroups.length) return;

    const currentGroup = visibleGroups[visibleIdx];
    const targetGroup = visibleGroups[targetVisibleIdx];
    const idxA = budgetData.findIndex(g => g.id === currentGroup.id);
    const idxB = budgetData.findIndex(g => g.id === targetGroup.id);
    if (idxA === -1 || idxB === -1) return;

    const reordered = [...budgetData];
    [reordered[idxA], reordered[idxB]] = [reordered[idxB], reordered[idxA]];

    try {
      const updates = reordered
        .map((g, newOrder) => ({ group: g, newOrder }))
        .filter(({ group, newOrder }) => group.order !== newOrder)
        .map(({ group, newOrder }) => apiClient.post('/budget/groups', { id: group.id, order: newOrder }));

      await Promise.all(updates);
      await fetchData({ silent: true });
    } catch (error) {
      toast.error('Error al reordenar');
    }
  };

  const handleToggleStatus = async (group, item) => {
    try {
      const newStatus = item.status === 'Pagado' ? 'Pendiente' : 'Pagado';
      await apiClient.post('/budget/items', {
        id: item.id,
        concept: item.concept,
        budget_group_id: group.id,
        estimated: item.estimated,
        real_manual: item.real_manual,
        status: newStatus,
        month: item.month,
        keyword: item.keyword,
        category_ids: item.categories?.map(c => c.id) || [],
        notes: item.notes,
        is_optional: Boolean(item.is_optional)
      });
      await fetchData({ silent: true });
      toast.success(`Marcado como ${newStatus}`);
    } catch (err) {
      toast.error('Error al actualizar estado');
    }
  };

  const handleSaveNote = async (group, item, noteText) => {
    try {
      await apiClient.post('/budget/items', {
        id: item.id,
        concept: item.concept,
        budget_group_id: group.id,
        estimated: item.estimated,
        real_manual: item.real_manual,
        status: item.status,
        month: item.month,
        keyword: item.keyword,
        category_ids: item.categories?.map(c => c.id) || [],
        notes: noteText,
        is_optional: Boolean(item.is_optional)
      });
      await fetchData({ silent: true });
      setCommentingItem(null);
      setIsEditingNote(false);
      toast.success('Comentario guardado');
    } catch (err) {
      toast.error('Error al guardar comentario');
    }
  };

  const formatCurrency = (val) => formatCLP(val);

  const optionalSummary = useMemo(() => {
    return (budgetData || []).reduce((acc, g) => {
      (g.items || []).forEach(i => {
        if (!i.is_optional) return;
        const est = parseFloat(i.estimated || 0);
        const real = parseFloat(i.real || 0);
        acc.count += 1;
        acc.estimated += est;
        acc.real += real;
        if (i.status !== 'Pagado') {
          acc.pending += Math.max(0, est - real);
        }
      });
      return acc;
    }, { count: 0, estimated: 0, real: 0, pending: 0 });
  }, [budgetData]);

  const totals = (budgetData || []).reduce((acc, g) => {
    (g.items || []).forEach(i => {
      if (!includeOptional && i.is_optional) return;
      acc.est += parseFloat(i.estimated || 0);
      acc.real += parseFloat(i.real || 0);
    });
    return acc;
  }, { est: 0, real: 0 });

  const selectedBalance = useMemo(() => {
    if (selectedAccountId === 'all') {
      return accounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);
    }
    const found = accounts.find(a => a.id.toString() === selectedAccountId.toString());
    return found ? Number(found.balance || 0) : 0;
  }, [accounts, selectedAccountId]);

  const pendingToPay = useMemo(() => {
    return (budgetData || []).reduce((sum, g) => {
      return sum + (g.items || []).reduce((itemSum, i) => {
        if (i.status === 'Pagado') return itemSum;
        if (!includeOptional && i.is_optional) return itemSum;
        const diff = Math.max(0, parseFloat(i.estimated || 0) - parseFloat(i.real || 0));
        return itemSum + diff;
      }, 0);
    }, 0);
  }, [budgetData, includeOptional]);

  const projectedRemaining = selectedBalance - pendingToPay;

  const filteredModalCategories = useMemo(() => {
    const q = normalizeText(categorySearch.trim());
    if (!q) return realCategories;
    return realCategories.filter(cat => normalizeText(cat.name).includes(q));
  }, [realCategories, categorySearch]);

  const monthLabel = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(currentMonth);

  return (
    <div className="flex flex-col gap-5 sm:gap-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">Presupuesto Mensual</h1>
          <div className="flex items-center gap-3 mt-1 bg-slate-100/50 p-1.5 rounded-full w-fit relative">
            <button onClick={() => setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))} className="hover:bg-white p-1 rounded-full text-slate-400 transition-colors"><span className="material-symbols-outlined text-sm">arrow_back_ios</span></button>
            <div className="relative">
              <button 
                onClick={() => {
                  setIsMonthPickerOpen(!isMonthPickerOpen);
                  setPickerYear(currentMonth.getFullYear());
                }}
                className="text-[13px] font-black uppercase tracking-widest text-primary px-3 py-1 hover:bg-white rounded-full transition-all flex items-center gap-1.5 group"
              >
                {monthLabel}
                <span className={`material-symbols-outlined text-sm transition-transform duration-300 ${isMonthPickerOpen ? 'rotate-180' : ''}`}>expand_more</span>
              </button>

              {isMonthPickerOpen && (
                <>
                  <div className="fixed inset-0 z-[90]" onClick={() => setIsMonthPickerOpen(false)}></div>
                  <div className="absolute top-full left-1/2 -translate-x-1/2 mt-3 w-72 bg-[#F0F2F5] rounded-[2.5rem] p-6 shadow-2xl z-[100] border border-white animate-in fade-in zoom-in duration-200">
                    <div className="flex justify-between items-center mb-6 px-2">
                      <button onClick={() => setPickerYear(v => v - 1)} className="neu-button p-2.5 rounded-xl text-slate-400"><span className="material-symbols-outlined text-sm">chevron_left</span></button>
                      <span className="text-sm font-black text-slate-700 tracking-[0.2em]">{pickerYear}</span>
                      <button onClick={() => setPickerYear(v => v + 1)} className="neu-button p-2.5 rounded-xl text-slate-400"><span className="material-symbols-outlined text-sm">chevron_right</span></button>
                    </div>
                    
                    <div className="grid grid-cols-3 gap-3">
                      {MONTHS_SHORT.map((m, i) => {
                        const isSelected = currentMonth.getMonth() === i && currentMonth.getFullYear() === pickerYear;
                        const isToday = new Date().getMonth() === i && new Date().getFullYear() === pickerYear;
                        
                        return (
                          <button
                            key={m}
                            onClick={() => {
                              setCurrentMonth(new Date(pickerYear, i, 1));
                              setIsMonthPickerOpen(false);
                            }}
                            className={`py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${
                              isSelected 
                                ? 'neu-inset-panel text-primary shadow-inner bg-white/50' 
                                : 'neu-button text-slate-500 hover:text-primary active:scale-95'
                            } relative`}
                          >
                            {m}
                            {isToday && (
                              <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-primary rounded-full"></span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
            <button onClick={() => setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))} className="hover:bg-white p-1 rounded-full text-slate-400 transition-colors"><span className="material-symbols-outlined text-sm">arrow_forward_ios</span></button>
          </div>
        </div>
        <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 sm:gap-3 w-full md:w-auto">
          <button 
            onClick={() => setIsManageGroupsOpen(true)} 
            className="neu-button px-2.5 sm:px-5 py-2 sm:py-3 rounded-xl sm:rounded-2xl text-slate-600 hover:text-slate-700 bg-white border border-slate-100 font-black flex items-center justify-center gap-1.5 sm:gap-2 transition-transform hover:scale-105 text-[11px] sm:text-sm whitespace-nowrap"
          >
            <span className="material-symbols-outlined font-bold text-[17px] sm:text-[20px]">folder_managed</span>
            <span className="sm:hidden">Grupos</span>
            <span className="hidden sm:inline">Gestionar Grupos</span>
          </button>
          <button 
            onClick={() => setIsImportModalOpen(true)} 
            className="neu-button px-2.5 sm:px-5 py-2 sm:py-3 rounded-xl sm:rounded-2xl text-emerald-600 hover:text-emerald-700 bg-white border border-slate-100 font-black flex items-center justify-center gap-1.5 sm:gap-2 transition-transform hover:scale-105 text-[11px] sm:text-sm whitespace-nowrap"
          >
            <span className="material-symbols-outlined font-bold text-[17px] sm:text-[20px]">auto_awesome</span>
            <span className="sm:hidden">Importar IA</span>
            <span className="hidden sm:inline">Importar con IA</span>
          </button>
          <button onClick={() => openAddModal()} className="neu-button px-2.5 sm:px-6 py-2 sm:py-3 rounded-xl sm:rounded-2xl bg-primary text-white font-black flex items-center justify-center gap-1.5 sm:gap-2 shadow-lg shadow-primary/30 border-none transition-transform hover:scale-105 text-[11px] sm:text-sm whitespace-nowrap">
            <span className="material-symbols-outlined font-bold text-[17px] sm:text-[20px]">add_task</span>
            <span className="sm:hidden">Añadir</span>
            <span className="hidden sm:inline">Añadir Concepto</span>
          </button>
        </div>
      </div>

      {/* Comparativo Saldo Actual vs Por Pagar */}
      <div className="neu-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 border-t-4 border-primary">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 sm:mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-primary/10 text-primary-dark flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-lg sm:text-xl">account_balance_wallet</span>
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-black text-slate-800 uppercase tracking-wider">Liquidez vs Por Pagar</h2>
              <p className="text-[10px] sm:text-[11px] text-slate-500 font-medium">Compara tu saldo disponible con lo pendiente del mes.</p>
            </div>
          </div>
          <div className="w-full sm:w-72">
            <SearchableSelect
              options={accounts.map(acc => ({
                value: acc.id.toString(),
                label: acc.name,
                sublabel: formatCurrency(acc.balance || 0),
              }))}
              emptyOptions={[{ value: 'all', label: 'Todas las cuentas (Total)' }]}
              value={selectedAccountId}
              onChange={(val) => setSelectedAccountId(val)}
              placeholder="Todas las cuentas (Total)"
              searchPlaceholder="Buscar cuenta..."
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          <div className="bg-white/60 rounded-xl sm:rounded-2xl p-2.5 sm:p-4 border border-white min-w-0">
            <p className="text-slate-400 text-[9px] sm:text-[10px] font-black uppercase tracking-wider sm:tracking-widest mb-0.5 sm:mb-1 leading-tight">Saldo Actual</p>
            {isLoading ? (
              <Skeleton className="h-5 sm:h-7 w-2/3 mt-1" />
            ) : (
              <p className="text-sm sm:text-2xl font-black text-slate-800 tracking-tight truncate">{formatCurrency(selectedBalance)}</p>
            )}
          </div>
          <div className="bg-white/60 rounded-xl sm:rounded-2xl p-2.5 sm:p-4 border border-white min-w-0">
            <p className="text-slate-400 text-[9px] sm:text-[10px] font-black uppercase tracking-wider sm:tracking-widest mb-0.5 sm:mb-1 leading-tight">Falta por Pagar</p>
            {isLoading ? (
              <Skeleton className="h-5 sm:h-7 w-2/3 mt-1" />
            ) : (
              <p className={`text-sm sm:text-2xl font-black tracking-tight truncate ${pendingToPay > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {formatCurrency(pendingToPay)}
              </p>
            )}
          </div>
          <div className="bg-white/60 rounded-xl sm:rounded-2xl p-2.5 sm:p-4 border border-white min-w-0">
            <p className="text-slate-400 text-[9px] sm:text-[10px] font-black uppercase tracking-wider sm:tracking-widest mb-0.5 sm:mb-1 leading-tight">Saldo tras Pagar</p>
            {isLoading ? (
              <Skeleton className="h-5 sm:h-7 w-2/3 mt-1" />
            ) : (
              <p className={`text-sm sm:text-2xl font-black tracking-tight truncate ${projectedRemaining >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                {formatCurrency(projectedRemaining)}
              </p>
            )}
          </div>
        </div>

        <p className="mt-2.5 sm:mt-3 flex items-start gap-1.5 text-[10px] sm:text-[11px] text-slate-400 font-medium leading-snug">
          <span className="material-symbols-outlined text-[13px] shrink-0 mt-0.5">info</span>
          <span>
            "Falta por pagar" suma solo lo pendiente de conceptos aún no pagados, sin restar lo gastado de más en otros ítems.
            {optionalSummary.count > 0 && !includeOptional ? ' Los opcionales no se suman salvo que actives el interruptor.' : ''}
          </span>
        </p>
      </div>

      {optionalSummary.count > 0 && (
        <div className="neu-card rounded-2xl px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2 border border-white/70">
          <button
            type="button"
            role="switch"
            aria-checked={includeOptional}
            onClick={() => setIncludeOptional(prev => !prev)}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${includeOptional ? 'bg-primary' : 'bg-slate-300'}`}>
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${includeOptional ? 'translate-x-4' : 'translate-x-1'}`} />
            </span>
            <span className="text-xs sm:text-sm font-black text-slate-700 group-hover:text-slate-900">
              Incluir opcionales
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-700">
              {optionalSummary.count}
            </span>
          </button>
          <span className="text-[11px] sm:text-xs font-bold text-slate-500">
            {includeOptional ? 'Incluidos' : 'Fuera del estimado'}:{' '}
            <span className="font-black text-slate-700">{formatCurrency(optionalSummary.estimated)}</span>
          </span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 sm:gap-6">
        {[ { label: 'Estimado', val: totals.est, color: 'blue' }, { label: 'Real', val: totals.real, color: 'emerald' }, { label: 'Diferencia', val: totals.real - totals.est, color: totals.real > totals.est ? 'red' : 'primary' } ].map((card, i) => (
          <div key={i} className="neu-card rounded-2xl sm:rounded-3xl p-3 sm:p-6 overflow-hidden min-w-0">
            <p className="text-slate-400 text-[9px] sm:text-[10px] font-black uppercase tracking-wider sm:tracking-widest mb-0.5 sm:mb-1 leading-tight">{card.label}</p>
            {isLoading ? (
              <Skeleton className="h-6 sm:h-8 w-3/4 mt-1" />
            ) : (
              <h3 className={`text-sm sm:text-2xl font-black tracking-tight truncate ${card.label === 'Diferencia' && totals.real > totals.est ? 'text-red-500' : 'text-slate-800'}`}>{formatCurrency(card.val)}</h3>
            )}
          </div>
        ))}
      </div>

      {budgetData.some(g => g.items.length > 0) ? (
        <>
          {/* Vista Mobile: Tarjetas por Grupo sin scroll horizontal */}
          <div className="md:hidden flex flex-col gap-6">
            {isLoading ? (
              Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-32 rounded-3xl" />)
            ) : (
              visibleGroups.map((group, visibleIdx) => {
                const countedItems = group.items.filter(it => includeOptional || !it.is_optional);
                const groupEst = countedItems.reduce((s, it) => s + parseFloat(it.estimated || 0), 0);
                const groupReal = countedItems.reduce((s, it) => s + parseFloat(it.real || 0), 0);

                return (
                  <div key={group.id} className="flex flex-col gap-3">
                    <div className="flex items-center justify-between px-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`${group.color} ${group.textColor} px-2.5 py-1 rounded-xl text-[11px] font-black uppercase tracking-tight truncate`}>
                          {group.name}
                        </span>
                        <span className="text-[11px] font-bold text-slate-400 shrink-0">
                          {formatCurrency(groupReal)} / {formatCurrency(groupEst)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => moveGroup(visibleIdx, -1)} className="p-1 text-slate-400 hover:text-primary"><span className="material-symbols-outlined text-lg">expand_less</span></button>
                        <button type="button" onClick={() => moveGroup(visibleIdx, 1)} className="p-1 text-slate-400 hover:text-primary"><span className="material-symbols-outlined text-lg">expand_more</span></button>
                        <button type="button" onClick={() => openAddModal(group.id)} className="p-1 text-primary-dark hover:text-primary"><span className="material-symbols-outlined text-xl">add_circle</span></button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3">
                      {group.items.map((item) => {
                        const est = parseFloat(item.estimated || 0);
                        const real = parseFloat(item.real || 0);
                        const pct = est > 0 ? Math.min(100, Math.round((real / est) * 100)) : (real > 0 ? 100 : 0);
                        const isOver = real > est && est > 0;
                        const isCommentingThis = commentingItem?.item.id === item.id;

                        return (
                          <div key={item.id} className={`neu-card rounded-2xl p-4 flex flex-col gap-3 border border-white/60 transition-opacity ${(!includeOptional && item.is_optional) ? 'opacity-70' : ''}`}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-bold text-slate-800 text-sm leading-snug break-words">{item.concept}</p>
                                  {item.is_optional && (
                                    <span className="bg-amber-100/80 text-amber-700 border border-amber-200/80 px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider shrink-0">
                                      Opcional
                                    </span>
                                  )}
                                </div>
                                {item.keyword && (
                                  <span className="inline-block text-[10px] text-primary-dark font-semibold italic mt-0.5">
                                    Filtro: "{item.keyword}"
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(group, item)}
                                className={`px-3 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest border transition-all flex items-center gap-1 shrink-0 ${
                                  item.status === 'Pagado'
                                    ? 'bg-emerald-500 text-white border-emerald-400 shadow-md shadow-emerald-200'
                                    : 'bg-white text-slate-500 border-slate-200'
                                }`}
                              >
                                {item.status === 'Pagado' && (
                                  <span className="material-symbols-outlined text-[13px]">
                                    {item.isAutoPaid ? 'auto_awesome' : 'check_circle'}
                                  </span>
                                )}
                                {item.status}
                              </button>
                            </div>

                            {/* Barra de progreso + Montos */}
                            <div>
                              <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden mb-2">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${isOver ? 'bg-red-500' : 'bg-primary'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="flex items-center justify-between text-xs">
                                <button
                                  type="button"
                                  onClick={() => setDetailItem({ id: item.id, concept: item.concept, month: item.month })}
                                  className={`font-black inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 -ml-1.5 hover:bg-primary/10 transition-colors cursor-pointer ${isOver ? 'text-red-500' : 'text-slate-800'}`}
                                  title="Ver movimientos sumados"
                                >
                                  <span>Real: {formatCurrency(real)}</span>
                                  <span className="material-symbols-outlined text-[14px] text-slate-400">receipt_long</span>
                                </button>
                                <span className={`font-bold text-slate-400 ${(!includeOptional && item.is_optional) ? 'line-through decoration-slate-300' : ''}`}>
                                  Est: {formatCurrency(est)}
                                </span>
                              </div>
                            </div>

                            {/* Categorías y Acciones */}
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/50">
                              <div className="flex flex-wrap gap-1 flex-1 min-w-0">
                                {item.categories?.length > 0 ? (
                                  item.categories.map((c, idx) => (
                                    <span key={idx} className="bg-slate-100 text-slate-500 px-2 py-0.5 rounded text-[9px] font-bold uppercase">
                                      {c.name}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[10px] text-slate-400 font-medium italic">Manual</span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setDetailItem({ id: item.id, concept: item.concept, month: item.month })}
                                  className="p-2 rounded-xl text-slate-400 hover:text-primary bg-white/60"
                                  title="Ver movimientos sumados"
                                >
                                  <span className="material-symbols-outlined text-lg">receipt_long</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHistoryItem({ concept: item.concept, groupId: group.id });
                                    setIsHistoryModalOpen(true);
                                  }}
                                  className="p-2 rounded-xl text-slate-400 hover:text-primary bg-white/60"
                                  title="Ver evolución"
                                >
                                  <span className="material-symbols-outlined text-lg">monitoring</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isCommentingThis) {
                                      setCommentingItem(null);
                                    } else {
                                      setCommentingItem({ group, item });
                                      setTempComment(item.notes || '');
                                      setIsEditingNote(!item.notes);
                                    }
                                  }}
                                  className={`p-2 rounded-xl relative ${
                                    item.notes ? 'text-primary-dark bg-primary/10' : 'text-slate-400 bg-white/60'
                                  }`}
                                  title={item.notes ? 'Ver comentario' : 'Añadir comentario'}
                                >
                                  <span className="material-symbols-outlined text-lg">{item.notes ? 'chat' : 'add_comment'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(group, item)}
                                  className="p-2 rounded-xl text-slate-500 hover:text-primary-dark bg-white/60"
                                  title="Editar concepto"
                                >
                                  <span className="material-symbols-outlined text-lg">edit</span>
                                </button>
                              </div>
                            </div>

                            {/* Nota inline dentro de la tarjeta mobile */}
                            {isCommentingThis && (
                              <div className="mt-1 p-3.5 rounded-2xl bg-white/80 border border-slate-200/70 flex flex-col gap-2">
                                <div className="flex justify-between items-center">
                                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Comentario / Guía</span>
                                  {!isEditingNote && item.notes && (
                                    <button type="button" onClick={() => setIsEditingNote(true)} className="text-primary-dark p-1">
                                      <span className="material-symbols-outlined text-sm">edit</span>
                                    </button>
                                  )}
                                </div>
                                {isEditingNote || !item.notes ? (
                                  <>
                                    <textarea
                                      autoFocus
                                      value={tempComment}
                                      onChange={(e) => setTempComment(e.target.value)}
                                      placeholder="Escribe una nota aquí..."
                                      className="neu-input w-full h-20 p-3 rounded-xl text-slate-700 text-xs font-bold outline-none resize-none bg-white"
                                    />
                                    <div className="flex justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!item.notes) setCommentingItem(null);
                                          else { setIsEditingNote(false); setTempComment(item.notes || ''); }
                                        }}
                                        className="neu-button px-3 py-1.5 rounded-xl text-xs font-bold text-red-500"
                                      >
                                        Cancelar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveNote(group, item, tempComment)}
                                        className="neu-button px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-600"
                                      >
                                        Guardar
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <p className="text-slate-600 text-xs font-medium italic whitespace-pre-wrap">"{item.notes}"</p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Vista Desktop: Tabla completa sticky */}
          <div className="hidden md:block neu-inset-panel rounded-3xl border border-white bg-white/30">
            <div className="max-h-[70vh] overflow-y-auto overflow-x-hidden rounded-3xl custom-scrollbar" style={{ scrollbarGutter: 'stable' }}>
            <table className="w-full text-left">
              <thead className="sticky top-0 z-30 bg-[#F8FAFC] shadow-sm">
                <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-200/60">
                  <th className="px-6 py-4 w-1/3 bg-[#F8FAFC]">Concepto</th>
                  <th className="px-6 py-4 text-center bg-[#F8FAFC]">Categorías</th>
                  <th className="px-6 py-4 text-right border-x border-slate-200/50 bg-[#F8FAFC]">Estimado</th>
                  <th className="px-6 py-4 text-right bg-[#F8FAFC]">Real</th>
                  <th className="px-6 py-4 text-center bg-[#F8FAFC]">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/50">
                {isLoading ? (
                  Array(5).fill(0).map((_, i) => (
                    <tr key={i}>
                      <td className="px-10 py-5"><Skeleton className="h-5 w-40" /></td>
                      <td className="px-6 py-5"><Skeleton className="h-4 w-24" /></td>
                      <td className="px-6 py-5"><Skeleton className="h-5 w-20 ml-auto" /></td>
                      <td className="px-6 py-5"><Skeleton className="h-5 w-20 ml-auto" /></td>
                      <td className="px-6 py-5"><Skeleton className="h-8 w-20 mx-auto rounded-full" /></td>
                    </tr>
                  ))
                ) : (
                  visibleGroups.map((group, visibleIdx) => (
                  <React.Fragment key={group.id}>
                    <tr className="bg-slate-100/80 border-b-2 border-slate-200 sticky top-[47px] z-20 backdrop-blur-sm shadow-sm">
                      <td colSpan="4" className="px-6 py-2">
                        <span className={`${group.color} ${group.textColor} px-2 py-1 rounded-lg text-[11px] font-bold uppercase tracking-tighter`}>{group.name}</span>
                      </td>
                      <td className="px-6 py-2">
                         <div className="flex items-center justify-center gap-2">
                            <button onClick={() => moveGroup(visibleIdx, -1)} className="text-slate-300 hover:text-primary"><span className="material-symbols-outlined text-xl">expand_less</span></button>
                            <button onClick={() => moveGroup(visibleIdx, 1)} className="text-slate-300 hover:text-primary"><span className="material-symbols-outlined text-xl">expand_more</span></button>
                            <button onClick={() => openAddModal(group.id)} className="text-slate-300 hover:text-primary ml-1"><span className="material-symbols-outlined text-xl">add_circle</span></button>
                         </div>
                      </td>
                    </tr>
                    {group.items.map((item, iIndex) => (
                      <tr key={item.id} onClick={() => openEditModal(group, item)} className={`hover:bg-white/80 cursor-pointer transition-all group ${iIndex % 2 === 0 ? 'bg-transparent' : 'bg-slate-50/40'} ${(!includeOptional && item.is_optional) ? 'opacity-70' : ''}`}>
                        <td className="px-10 py-4 font-bold text-slate-700 text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{item.concept}</span>
                            {item.is_optional && (
                              <span className="bg-amber-100/80 text-amber-700 border border-amber-200/80 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider">
                                Opcional
                              </span>
                            )}
                          </div>
                          {item.keyword && <span className="block text-[9px] text-primary font-medium italic mt-0.5">Filtro: "{item.keyword}"</span>}
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-wrap gap-1">
                            {item.categories?.map((c, i) => <span key={i} className="bg-slate-100 text-slate-500 px-2 py-0.5 rounded text-[8px] font-bold uppercase">{c.name}</span>)}
                          </div>
                        </td>
                        <td className={`px-6 py-4 text-right text-sm font-bold text-slate-400 border-x border-slate-100/30 ${(!includeOptional && item.is_optional) ? 'line-through decoration-slate-300' : ''}`}>{formatCurrency(item.estimated)}</td>
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailItem({ id: item.id, concept: item.concept, month: item.month });
                            }}
                            title="Ver movimientos sumados"
                            className={`text-sm font-black inline-flex items-center gap-1 px-2 py-1 rounded-xl hover:bg-primary/10 transition-colors cursor-pointer group/real ${item.real > item.estimated ? 'text-red-500' : 'text-slate-800'}`}
                          >
                            <span>{formatCurrency(item.real)}</span>
                            <span className="material-symbols-outlined text-sm text-slate-300 group-hover/real:text-primary-dark transition-colors">receipt_long</span>
                          </button>
                        </td>
                        <td className="px-6 py-4 min-w-[150px]">
                          <div className="flex items-center justify-center gap-2 relative group-actions">
                            {/* Botón de Estado Principal */}
                            <button 
                              onClick={(e) => { 
                                e.stopPropagation(); 
                                handleToggleStatus(group, item);
                              }} 
                              className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest border transition-all flex items-center justify-center gap-1.5 shrink-0 ${
                                item.status === 'Pagado' 
                                  ? 'bg-emerald-500 text-white border-emerald-400 shadow-lg shadow-emerald-200' 
                                  : 'bg-white text-slate-400 border-slate-200 hover:border-primary hover:text-primary shadow-sm'
                              }`}
                            >
                              {item.status === 'Pagado' && (
                                <span className="material-symbols-outlined text-[14px]">
                                  {item.isAutoPaid ? 'auto_awesome' : 'check_circle'}
                                </span>
                              )}
                              {item.status}
                            </button>

                            {/* Iconos de Acción Secundarios */}
                            <div className="flex items-center gap-0.5 ml-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDetailItem({ id: item.id, concept: item.concept, month: item.month });
                                }}
                                className="p-1.5 rounded-xl text-slate-300 hover:text-primary hover:bg-slate-100 transition-all"
                                title="Ver movimientos sumados"
                              >
                                <span className="material-symbols-outlined text-lg">receipt_long</span>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setHistoryItem({ concept: item.concept, groupId: group.id });
                                  setIsHistoryModalOpen(true);
                                }}
                                className="p-1.5 rounded-xl text-slate-300 hover:text-primary hover:bg-slate-100 transition-all"
                                title="Ver evolución"
                              >
                                <span className="material-symbols-outlined text-lg">monitoring</span>
                              </button>
                              
                              <div className="relative">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCommentingItem({ group, item });
                                    setTempComment(item.notes || '');
                                    setIsEditingNote(!item.notes);
                                  }}
                                  className={`p-1.5 rounded-xl transition-all relative ${
                                    item.notes 
                                      ? 'text-primary-dark bg-primary/10 shadow-inner border border-primary/20' 
                                      : 'text-slate-300 hover:text-slate-500 hover:bg-slate-100'
                                  }`}
                                  title={item.notes ? 'Ver comentario' : 'Añadir comentario'}
                                >
                                  <span className="material-symbols-outlined text-lg">
                                    {item.notes ? 'chat' : 'add_comment'}
                                  </span>
                                  {item.notes && (
                                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-primary rounded-full border-2 border-white shadow-sm"></span>
                                  )}
                                </button>

                                {/* Tooltip / Notas flotantes */}
                                {commentingItem?.item.id === item.id && (
                                  <div 
                                    className={`absolute right-0 w-72 bg-[#F0F2F5] rounded-3xl p-5 shadow-2xl z-[50] border border-white animate-in fade-in duration-200 ${
                                      visibleIdx >= visibleGroups.length - 1
                                        ? 'bottom-full mb-2 slide-in-from-bottom-2' 
                                        : 'top-full mt-2 slide-in-from-top-2'
                                    }`}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="flex justify-between items-center mb-3">
                                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Comentario / Guía</label>
                                      {!isEditingNote && item.notes && (
                                        <button 
                                          onClick={() => setIsEditingNote(true)}
                                          className="text-primary-dark hover:text-primary p-1 transition-colors"
                                          title="Editar nota"
                                        >
                                          <span className="material-symbols-outlined text-sm">edit</span>
                                        </button>
                                      )}
                                    </div>

                                    {isEditingNote || !item.notes ? (
                                      <>
                                        <textarea
                                          autoFocus
                                          value={tempComment}
                                          onChange={(e) => setTempComment(e.target.value)}
                                          placeholder="Escribe una nota aquí..."
                                          className="neu-input w-full h-24 p-4 rounded-2xl text-slate-700 text-xs font-bold outline-none resize-none bg-transparent"
                                        />
                                        <div className="flex justify-end gap-2 mt-3">
                                          <button 
                                            onClick={() => {
                                              if (!item.notes) {
                                                setCommentingItem(null);
                                              } else {
                                                setIsEditingNote(false);
                                                setTempComment(item.notes || '');
                                              }
                                            }}
                                            className="neu-button p-2.5 rounded-xl text-red-500 hover:bg-red-50"
                                          >
                                            <span className="material-symbols-outlined text-lg">close</span>
                                          </button>
                                          <button 
                                            onClick={() => handleSaveNote(group, item, tempComment)}
                                            className="neu-button p-2.5 rounded-xl text-emerald-600 hover:bg-emerald-50"
                                          >
                                            <span className="material-symbols-outlined text-lg">check</span>
                                          </button>
                                        </div>
                                      </>
                                    ) : (
                                      <div className="bg-white/40 p-4 rounded-2xl border border-white/60 min-h-[60px]">
                                        <p className="text-slate-600 text-[13px] font-medium leading-relaxed whitespace-pre-wrap italic">
                                          "{item.notes}"
                                        </p>
                                        <div className="flex justify-end mt-4">
                                          <button 
                                              onClick={() => setCommentingItem(null)}
                                              className="text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600"
                                          >
                                            Cerrar
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                )))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      ) : (
        <div className="neu-card rounded-[2.5rem] p-12 text-center animate-in zoom-in duration-300 flex flex-col items-center gap-6">
           <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center">
             <span className="material-symbols-outlined text-4xl text-slate-400">calendar_today</span>
           </div>
           <div>
             <h2 className="text-xl font-black text-slate-800 mb-2">No hay un presupuesto para {new Intl.DateTimeFormat('es-CL', { month: 'long' }).format(currentMonth)}</h2>
             <p className="text-slate-500 max-w-sm mx-auto">Puedes crear tu estructura desde cero o usar el botón de abajo para importar todo lo del mes anterior.</p>
           </div>
           <div className="flex flex-col sm:flex-row gap-4">
             <button onClick={() => setIsImportModalOpen(true)} className="px-8 py-4 bg-primary text-white rounded-2xl font-black shadow-xl hover:scale-105 transition-all flex items-center gap-3 border-none">
               <span className="material-symbols-outlined">auto_awesome</span>
               Importar con IA (Excel/Imagen)
             </button>
             <button onClick={importPreviousMonth} className="px-8 py-4 bg-white/80 rounded-2xl font-black text-primary-dark shadow-xl hover:scale-105 transition-all flex items-center gap-3 border-none">
               <span className="material-symbols-outlined">content_copy</span>
               Importar del mes anterior
             </button>
           </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in zoom-in duration-200">
          <div className="bg-[#F0F2F5] w-full max-w-lg rounded-[2.5rem] p-8 relative max-h-[90vh] overflow-y-auto shadow-2xl border border-white">
            <button onClick={() => setIsModalOpen(false)} className="absolute top-6 right-6 text-slate-400 hover:text-slate-800"><span className="material-symbols-outlined font-black text-2xl">close</span></button>
            <h2 className="text-2xl font-black text-slate-800 mb-6 flex items-center gap-2"><span className="material-symbols-outlined text-primary">{editingItem ? 'edit_document' : 'add_circle'}</span>{editingItem ? 'Editar Concepto' : 'Nuevo Concepto'}</h2>
            <form onSubmit={handleSaveItem} className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5"><label className="text-[10px] uppercase font-black tracking-widest text-slate-400 ml-1">Nombre</label><input required value={formData.concept} onChange={e => setFormData({...formData, concept: e.target.value})} className="neu-input w-full px-5 py-3.5 rounded-2xl text-slate-700 font-bold outline-none" /></div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-black tracking-widest text-slate-400 ml-1">Grupo</label>
                <div className="flex gap-2 items-center">
                  <div className="flex-1 min-w-0">
                    <SearchableSelect
                      options={budgetData.map(g => ({ value: g.id.toString(), label: g.name }))}
                      value={formData.groupId ? formData.groupId.toString() : ''}
                      onChange={(val) => setFormData({ ...formData, groupId: val })}
                      placeholder="Seleccionar grupo..."
                      searchPlaceholder="Buscar grupo..."
                      buttonClassName="neu-input w-full px-5 py-3.5 rounded-2xl text-slate-700 font-bold outline-none bg-white flex items-center justify-between gap-2 cursor-pointer"
                    />
                  </div>
                  <button type="button" onClick={() => setIsGroupModalOpen(true)} className="neu-button w-14 h-14 rounded-2xl flex items-center justify-center text-primary-dark hover:scale-105 transition-transform shrink-0"><span className="material-symbols-outlined">library_add</span></button>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center ml-1">
                  <label className="text-[10px] uppercase font-black tracking-widest text-slate-400">
                    Vincular Categorías {formData.selectedCategoryIds.length > 0 && `(${formData.selectedCategoryIds.length})`}
                  </label>
                  <button 
                    type="button" 
                    onClick={() => setIsCategoryModalOpen(true)} 
                    className="text-[10px] font-black uppercase text-emerald-600 hover:text-emerald-700 tracking-wider flex items-center gap-0.5 border-none bg-transparent cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px] font-bold">add</span>
                    Crear Categoría
                  </button>
                </div>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-slate-400 text-base absolute left-3 pointer-events-none">search</span>
                  <input
                    type="text"
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Buscar categoría..."
                    className="w-full pl-9 pr-8 py-2 text-xs font-bold text-slate-700 bg-white/80 rounded-xl border border-slate-200/70 focus:outline-none focus:border-primary/60"
                  />
                  {categorySearch && (
                    <button
                      type="button"
                      onClick={() => setCategorySearch('')}
                      className="absolute right-2.5 text-slate-400 hover:text-slate-600 flex items-center"
                    >
                      <span className="material-symbols-outlined text-sm">close</span>
                    </button>
                  )}
                </div>
                <div className="bg-white/50 p-4 rounded-2xl border border-slate-200/50 flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                  {filteredModalCategories.length === 0 ? (
                    <p className="text-xs font-bold text-slate-400 w-full text-center py-2">Sin categorías que coincidan</p>
                  ) : (
                    filteredModalCategories.map(cat => (
                      <button 
                        key={cat.id} 
                        type="button" 
                        onClick={() => {
                          const s = formData.selectedCategoryIds;
                          setFormData({
                            ...formData,
                            selectedCategoryIds: s.includes(cat.id) ? s.filter(id => id !== cat.id) : [...s, cat.id]
                          });
                        }} 
                        className={`px-3 py-1.5 rounded-xl text-[9px] font-bold uppercase transition-all ${
                          formData.selectedCategoryIds.includes(cat.id) 
                            ? 'bg-primary text-slate-900 border border-primary-dark/20' 
                            : 'bg-white text-slate-400 border border-transparent'
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))
                  )}
                </div>
              </div>
              {formData.selectedCategoryIds.length > 0 ? (
                <div className="flex flex-col gap-1.5 animate-in slide-in-from-top-2 duration-300"><label className="text-[10px] uppercase font-black tracking-widest font-black text-primary ml-1">Filtro por palabra clave (Opcional)</label><input value={formData.keyword} onChange={e => setFormData({...formData, keyword: e.target.value.toUpperCase()})} placeholder="Ej: LUZ, ENEL, EA..." className="neu-input w-full px-5 py-3.5 rounded-2xl text-primary-dark font-black outline-none border-2 border-primary/20" /><p className="text-[9px] text-slate-400 italic ml-1">Separa varias palabras clave con comas. Busca palabras completas (ej. "EA" no coincidirá con "Uber Eats").</p></div>
              ) : (
                <div className="flex flex-col gap-1.5 animate-in slide-in-from-top-2 duration-300">
                  <label className="text-[10px] uppercase font-black tracking-widest font-black text-emerald-600 ml-1">Monto Real (Manual)</label>
                  <CurrencyInput
                    value={formData.real_manual}
                    onChange={(val) => setFormData({...formData, real_manual: val})}
                    className="neu-input w-full px-5 py-3.5 rounded-2xl text-emerald-700 font-black outline-none"
                    placeholder="$0"
                  />
                  <p className="text-[9px] text-slate-400 italic ml-1">Para gastos que no están en el banco.</p>
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-black tracking-widest font-black text-slate-400 ml-1">Monto Estimado</label>
                <CurrencyInput
                  value={formData.estimated}
                  onChange={(val) => setFormData({...formData, estimated: val})}
                  className="neu-input w-full px-5 py-3.5 rounded-2xl text-slate-800 font-black outline-none"
                  placeholder="$0"
                />
              </div>
              <div className="bg-white/60 rounded-2xl p-3.5 border border-white flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-700">Gasto opcional (prescindible)</p>
                  <p className="text-[10px] text-slate-400 font-medium leading-snug">
                    Por defecto no se suma al Estimado ni a Falta por pagar. Se mantiene al importar el mes anterior.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.is_optional}
                  onClick={() => setFormData({ ...formData, is_optional: !formData.is_optional })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${formData.is_optional ? 'bg-amber-500' : 'bg-slate-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${formData.is_optional ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
             <div className="flex flex-col gap-1.5"><label className="text-[10px] uppercase font-black tracking-widest font-black text-slate-400 ml-1">Notas / Comentario</label><textarea value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} placeholder="Ej: Este mes salió más caro por..." className="neu-input w-full h-24 px-5 py-3.5 rounded-2xl text-slate-700 font-bold outline-none resize-none bg-transparent" /></div>
              <div className="flex gap-4 mt-4">
                {editingItem && <button type="button" onClick={handleDeleteItem} className="neu-button w-14 h-14 rounded-2xl flex items-center justify-center text-red-500 hover:bg-red-50 transition-colors"><span className="material-symbols-outlined">delete</span></button>}
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 px-6 py-4 rounded-2xl font-black text-slate-400">Cancelar</button>
                <button type="submit" className="flex-[2] bg-primary text-white px-6 py-4 rounded-2xl font-black shadow-lg shadow-primary/30 transition-all active:scale-95">Guardar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isGroupModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-md z-[110] flex items-center justify-center p-4 animate-in fade-in zoom-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-[2.5rem] p-8 shadow-2xl relative border border-slate-100">
             <h3 className="text-xl font-black text-slate-800 mb-6 flex items-center gap-2">Nuevo Grupo</h3>
             <div className="flex flex-col gap-1.5 mb-8">
               <label className="text-[10px] uppercase font-black tracking-widest text-slate-400 ml-1">Nombre</label>
               <input autoFocus value={newGroupName} onChange={e => setNewGroupName(e.target.value)} placeholder="Ej: Inversiones..." className="neu-input w-full px-5 py-4 rounded-2xl text-slate-700 font-bold outline-none" />
               <p className="text-[10px] text-slate-400 mt-2 px-1">Se le asignará un color único aleatoriamente.</p>
             </div>
             <div className="flex gap-3">
               <button onClick={() => { setIsGroupModalOpen(false); setNewGroupName(''); }} className="flex-1 font-black text-slate-400 py-4">Cancelar</button>
               <button onClick={handleCreateGroup} className="flex-[2] bg-primary text-white py-4 rounded-2xl font-black shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all">Crear</button>
             </div>
          </div>
        </div>
      )}

      <ItemHistoryModal 
        isOpen={isHistoryModalOpen}
        onClose={() => {
          setIsHistoryModalOpen(false);
          setHistoryItem(null);
        }}
        concept={historyItem?.concept}
        budgetGroupId={historyItem?.groupId}
      />

      <BudgetItemTransactionsModal
        isOpen={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        itemId={detailItem?.id}
        concept={detailItem?.concept}
        month={detailItem?.month}
      />

      <ImportBudgetModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={() => fetchData({ silent: true })}
        month={monthStr}
      />

      <ManageGroupsModal
        isOpen={isManageGroupsOpen}
        onClose={() => setIsManageGroupsOpen(false)}
        onSuccess={() => fetchData({ silent: true })}
      />

      <CategoriesModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        onSuccess={() => fetchData({ silent: true })}
        zIndexClass="z-[120]"
      />
    </div>
  );
}
