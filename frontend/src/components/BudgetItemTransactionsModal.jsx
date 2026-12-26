import React, { useState, useEffect, useCallback } from 'react';
import apiClient from '../api/axios';
import Skeleton from './Skeleton';
import { formatCLP } from '../utils/currency';

const formatMonthLabel = (monthStr) => {
  if (!monthStr || typeof monthStr !== 'string' || !monthStr.includes('-')) return monthStr || '';
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  return new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
};

const formatTxDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return 'N/A';
  const base = dateStr.split('T')[0];
  const d = new Date(`${base}T00:00:00`);
  if (Number.isNaN(d.getTime())) return base;
  return d.toLocaleDateString('es-CL');
};

export default function BudgetItemTransactionsModal({ isOpen, onClose, itemId, concept, month }) {
  const [detail, setDetail] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchTransactions = useCallback(async () => {
    if (!itemId) return;
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient.get(`/budget/items/${itemId}/transactions`);
      setDetail(res.data);
    } catch (error) {
      console.error('Error fetching budget item transactions:', error);
      setErrorMsg(error.response?.data?.error || 'No se pudieron cargar los movimientos de este concepto.');
      setDetail(null);
    } finally {
      setIsLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    if (isOpen && itemId) {
      fetchTransactions();
    }
  }, [isOpen, itemId, fetchTransactions]);

  useEffect(() => {
    if (!isOpen || !itemId) return;
    const handleUpdate = () => fetchTransactions();
    window.addEventListener('transaction-updated', handleUpdate);
    return () => window.removeEventListener('transaction-updated', handleUpdate);
  }, [isOpen, itemId, fetchTransactions]);

  if (!isOpen) return null;

  const itemInfo = detail?.item;
  const summary = detail?.summary;
  const transactions = detail?.transactions || [];
  const isManual = Boolean(detail?.isManual);
  const displayConcept = itemInfo?.concept || concept || 'Concepto';
  const displayMonth = formatMonthLabel(itemInfo?.month || month);
  const hasNetting = summary && summary.totalGastos > 0 && summary.totalIngresos > 0;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="bg-[#F0F2F5] w-full max-w-2xl rounded-[2rem] sm:rounded-[2.5rem] relative z-10 flex flex-col max-h-[88vh] border border-white overflow-hidden animate-in fade-in zoom-in duration-200 shadow-2xl">
        {/* Cabecera */}
        <div className="p-5 sm:p-7 pb-4 border-b border-slate-200/60">
          <div className="flex justify-between items-start gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h2 className="text-lg sm:text-2xl font-black text-slate-800 tracking-tight truncate">
                  Movimientos del concepto
                </h2>
                {itemInfo?.group && (
                  <span className={`${itemInfo.group.color} ${itemInfo.group.textColor} px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-tight shrink-0`}>
                    {itemInfo.group.name}
                  </span>
                )}
              </div>
              <p className="text-xs font-bold text-slate-500">
                <span className="text-primary-dark font-black">{displayConcept}</span>
                {displayMonth && <span className="uppercase text-[10px] font-black text-slate-400 tracking-widest ml-2">• {displayMonth}</span>}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:bg-white/80 hover:text-slate-700 transition-colors shrink-0 cursor-pointer"
              title="Cerrar"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          {/* Filtros activos y resumen */}
          {!isLoading && detail && (
            <div className="mt-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {isManual ? (
                  <span className="bg-amber-100/80 text-amber-700 border border-amber-200/80 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                    Real manual (sin categorías)
                  </span>
                ) : (
                  <>
                    {(itemInfo?.categories || []).map((c) => (
                      <span key={c.id} className="bg-white/80 text-slate-600 border border-white px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase">
                        {c.name}
                      </span>
                    ))}
                    {itemInfo?.keyword && (
                      <span className="bg-primary/10 text-primary-dark border border-primary/20 px-2 py-0.5 rounded-lg text-[10px] font-black italic">
                        Filtro: "{itemInfo.keyword}"
                      </span>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="bg-white/70 rounded-2xl px-3.5 py-2.5 border border-white">
                  <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400">Estimado</p>
                  <p className="text-base sm:text-xl font-black text-slate-700 mt-0.5">{formatCLP(itemInfo?.estimated || 0)}</p>
                </div>
                <div className="bg-white/70 rounded-2xl px-3.5 py-2.5 border border-white">
                  <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400">Real sumado</p>
                  <p className={`text-base sm:text-xl font-black mt-0.5 ${
                    (summary?.real || 0) > (itemInfo?.estimated || 0) && (itemInfo?.estimated || 0) > 0
                      ? 'text-red-500'
                      : 'text-emerald-600'
                  }`}>
                    {formatCLP(summary?.real || 0)}
                  </p>
                </div>
              </div>

              {hasNetting && (
                <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5 px-1">
                  <span className="material-symbols-outlined text-sm text-slate-400">info</span>
                  <span>
                    Gastos: <strong className="text-slate-700">{formatCLP(summary.totalGastos)}</strong>
                    {' '}− Reembolsos/Ingresos: <strong className="text-emerald-600">{formatCLP(summary.totalIngresos)}</strong>
                  </span>
                </p>
              )}
            </div>
          )}
        </div>

        {/* Lista de movimientos */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 pt-4 custom-scrollbar">
          {isLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-16 rounded-2xl" />
              <Skeleton className="h-16 rounded-2xl" />
              <Skeleton className="h-16 rounded-2xl" />
            </div>
          ) : errorMsg ? (
            <div className="bg-red-50/80 border border-red-200 rounded-2xl p-5 text-center">
              <p className="text-sm font-bold text-red-600">{errorMsg}</p>
            </div>
          ) : isManual ? (
            <div className="bg-white/60 border border-white rounded-3xl p-8 text-center flex flex-col items-center gap-3">
              <span className="material-symbols-outlined text-4xl text-amber-400">edit_note</span>
              <p className="text-sm font-black text-slate-700">Este concepto usa un monto real manual</p>
              <p className="text-xs font-medium text-slate-500 max-w-sm">
                No tiene categorías vinculadas, por lo que el valor ({formatCLP(itemInfo?.real_manual || 0)}) se edita directamente en el concepto y no proviene de movimientos bancarios.
              </p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="bg-white/60 border border-white rounded-3xl p-8 text-center flex flex-col items-center gap-3">
              <span className="material-symbols-outlined text-4xl text-slate-300">receipt_long</span>
              <p className="text-sm font-black text-slate-600">Sin movimientos registrados</p>
              <p className="text-xs font-medium text-slate-400 max-w-sm">
                Aún no hay gastos ni ingresos en este mes que coincidan con las categorías{itemInfo?.keyword ? ` y el filtro "${itemInfo.keyword}"` : ''} de este concepto.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {transactions.map((tx) => {
                const isIngreso = tx.type === 'ingreso';
                const displayDesc = tx.custom_description || tx.original_description || 'Sin descripción';
                const showOriginal = tx.custom_description && tx.original_description && tx.custom_description !== tx.original_description;
                const amountVal = Math.abs(parseFloat(tx.amount) || 0);

                return (
                  <div
                    key={tx.id}
                    className="bg-white/75 hover:bg-white rounded-2xl p-3.5 sm:p-4 border border-white flex items-center justify-between gap-3 transition-colors shadow-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs sm:text-sm font-bold text-slate-800 truncate">{displayDesc}</p>
                        {tx.parent_id && (
                          <span className="px-1.5 py-0.5 bg-blue-50 text-blue-600 border border-blue-100 rounded text-[8px] font-black uppercase tracking-wider shrink-0">
                            Dividido
                          </span>
                        )}
                        {tx.budget_month && (
                          <span className="px-1.5 py-0.5 bg-primary/10 text-primary-dark rounded text-[8px] font-black uppercase tracking-wider shrink-0">
                            Mes: {tx.budget_month}
                          </span>
                        )}
                      </div>
                      {showOriginal && (
                        <p className="text-[10px] font-medium text-slate-400 truncate mt-0.5">
                          Original: {tx.original_description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-bold text-slate-400 mt-1">
                        <span className="flex items-center gap-1">
                          <span className="material-symbols-outlined text-[13px]">event</span>
                          {formatTxDate(tx.date)}
                        </span>
                        {tx.account?.name && (
                          <span className="flex items-center gap-1 truncate max-w-[160px]">
                            <span className="material-symbols-outlined text-[13px]">account_balance_wallet</span>
                            <span className="truncate">{tx.account.name}</span>
                          </span>
                        )}
                        {tx.category?.name && (
                          <span className="flex items-center gap-1 truncate max-w-[140px]">
                            <span className="material-symbols-outlined text-[13px]">sell</span>
                            <span className="truncate">{tx.category.name}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <p className={`text-sm sm:text-base font-black whitespace-nowrap tracking-tight shrink-0 ${
                      isIngreso ? 'text-emerald-600' : 'text-slate-800'
                    }`}>
                      {isIngreso ? '+' : '-'}{formatCLP(amountVal)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="px-5 sm:px-7 py-4 border-t border-slate-200/60 bg-white/40 flex items-center justify-between gap-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
            {isLoading
              ? 'Cargando...'
              : isManual
                ? 'Entrada manual'
                : `${transactions.length} ${transactions.length === 1 ? 'movimiento sumado' : 'movimientos sumados'}`}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="neu-button px-5 py-2 rounded-xl text-xs font-black text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
