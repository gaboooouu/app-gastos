import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { FaHamburger, FaCar, FaGamepad, FaHome, FaDog, FaGift, FaHeartbeat, FaCoffee, FaShoppingBag, FaPlane, FaUtensils, FaTshirt, FaGasPump, FaGraduationCap, FaDumbbell, FaBaby, FaBus, FaTools, FaPhone, FaWifi } from 'react-icons/fa';

const iconMap = {
  FaHamburger: <FaHamburger />,
  FaCar: <FaCar />,
  FaGamepad: <FaGamepad />,
  FaHome: <FaHome />,
  FaDog: <FaDog />,
  FaGift: <FaGift />,
  FaHeartbeat: <FaHeartbeat />,
  FaCoffee: <FaCoffee />,
  FaShoppingBag: <FaShoppingBag />,
  FaPlane: <FaPlane />,
  FaUtensils: <FaUtensils />,
  FaTshirt: <FaTshirt />,
  FaGasPump: <FaGasPump />,
  FaGraduationCap: <FaGraduationCap />,
  FaDumbbell: <FaDumbbell />,
  FaBaby: <FaBaby />,
  FaBus: <FaBus />,
  FaTools: <FaTools />,
  FaPhone: <FaPhone />,
  FaWifi: <FaWifi />,
};
import apiClient from '../api/axios';
import SearchableSelect from './SearchableSelect';
import CurrencyInput from './CurrencyInput';
import { formatCLP } from '../utils/currency';

const normalizeText = (str) =>
  (str || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export default function EditTransactionModal({ isOpen, onClose, transaction, accounts, onSuccess, onOpenNewCategory, categoryUpdateHash }) {
  const [type, setType] = useState('gasto');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [description, setDescription] = useState('');
  const [accountId, setAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [budgetMonth, setBudgetMonth] = useState('');
  const [useManualBudgetMonth, setUseManualBudgetMonth] = useState(false);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [dropdownDirection, setDropdownDirection] = useState('down');
  const dropdownRef = useRef(null);
  const categorySearchRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsCategoryDropdownOpen(false);
        setCategorySearch('');
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isCategoryDropdownOpen) {
      requestAnimationFrame(() => categorySearchRef.current?.focus());
    }
  }, [isCategoryDropdownOpen]);

  useEffect(() => {
    if (isOpen) {
      // Cargar categorías al abrir el modal (y cuando categoryUpdateHash cambie)
      apiClient.get('/categories')
        .then(res => setCategories(res.data))
        .catch(err => console.error('Error fetching categories:', err));
    }
  }, [isOpen, categoryUpdateHash]);

  useEffect(() => {
    if (isOpen && transaction) {
      setType(transaction.type || 'gasto');
      setAmount(transaction.amount ? Math.round(Math.abs(Number(transaction.amount))) : '');
      setDate(transaction.date ? transaction.date.split('T')[0] : '');
      setDescription(transaction.custom_description || transaction.original_description || '');
      setAccountId(transaction.account_id ? transaction.account_id.toString() : '');
      setDestinationAccountId(transaction.destination_account_id ? transaction.destination_account_id.toString() : '');
      setCategoryId(transaction.category_id ? transaction.category_id.toString() : '');
      setBudgetMonth(transaction.budget_month || '');
      setUseManualBudgetMonth(!!transaction.budget_month);
    }
  }, [isOpen, transaction]);

  if (!isOpen || !transaction) return null;

  const isTransfer = type === 'transferencia';
  const destAccount = accounts.find(a => a.id.toString() === destinationAccountId.toString());

  const handleOriginChange = (newOriginId) => {
    if (isTransfer && newOriginId === destinationAccountId) {
      setDestinationAccountId(accountId);
    }
    setAccountId(newOriginId);
  };

  const handleDestinationChange = (newDestId) => {
    if (newDestId === accountId) {
      setAccountId(destinationAccountId);
    }
    setDestinationAccountId(newDestId);
  };

  const handleSwapAccounts = () => {
    const prevOrigin = accountId;
    setAccountId(destinationAccountId);
    setDestinationAccountId(prevOrigin);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isTransfer && !description.trim()) {
      toast.error('La descripción es obligatoria.');
      return;
    }

    if (!accountId) {
      toast.error(isTransfer ? 'Debes seleccionar la cuenta de origen.' : 'Debes seleccionar una cuenta.');
      return;
    }
    if (isTransfer) {
      if (!destinationAccountId) {
        toast.error('Debes seleccionar la cuenta de destino.');
        return;
      }
      if (accountId === destinationAccountId) {
        toast.error('La cuenta origen y destino deben ser diferentes.');
        return;
      }
    }
    const amountVal = Number(amount) || 0;
    if (!amountVal || amountVal <= 0) {
      toast.error('Ingresa un monto válido mayor a 0.');
      return;
    }

    setLoading(true);
    try {
      const payload = isTransfer
        ? {
            custom_description: description.trim() || `Transferencia a ${destAccount?.name || 'cuenta'}`,
            date,
            account_id: parseInt(accountId),
            destination_account_id: parseInt(destinationAccountId),
            amount: amountVal,
            type: 'transferencia',
          }
        : {
            custom_description: description.trim(),
            category_id: categoryId ? parseInt(categoryId) : null,
            budget_month: budgetMonth || null,
            date: date,
            account_id: parseInt(accountId),
            amount: amountVal,
            type: type,
          };

      await apiClient.put(`/transactions/${transaction.id}`, payload);
      
      toast.success(isTransfer ? 'Transferencia actualizada con éxito' : 'Movimiento actualizado con éxito');
      onSuccess();
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.error || 'Error al actualizar el movimiento.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    const msg = isTransfer
      ? '¿Estás seguro de eliminar esta transferencia? Se revertirá el saldo en ambas cuentas.'
      : '¿Estás seguro de que deseas eliminar este movimiento? Se ajustará el saldo de tu cuenta.';
    if (!confirm(msg)) return;
    
    setLoading(true);
    try {
      await apiClient.delete(`/transactions/${transaction.id}`);
      toast.success('Movimiento eliminado');
      onSuccess();
      onClose();
    } catch (error) {
      console.error(error);
      toast.error('Error al eliminar el movimiento.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-[10px] bg-slate-900/50 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#F0F2F5] rounded-3xl p-8 relative max-h-[95vh] overflow-y-auto custom-scrollbar">
        <button 
          onClick={onClose}
          className="absolute top-6 right-6 text-slate-400 hover:text-slate-800 transition-colors"
        >
          <span className="material-symbols-outlined">close</span>
        </button>

        <h2 className="text-2xl font-black text-slate-800 mb-6 tracking-tight">
          {isTransfer ? 'Editar Transferencia' : 'Editar Movimiento'}
        </h2>

        {isTransfer && (
          <div className="mb-4 bg-indigo-50/90 border border-indigo-100 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-xs text-indigo-800">
            <span className="material-symbols-outlined text-indigo-600 text-base shrink-0 mt-0.5">info</span>
            <span>Transferencia <strong>entre tus propias cuentas</strong>. No afecta tu saldo total ni tu presupuesto.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          
          {/* Tipo de Movimiento */}
          {!isTransfer && (
            <div className="bg-slate-200/50 p-1.5 rounded-xl flex mb-2">
              <button
                type="button"
                onClick={() => setType('gasto')}
                className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all ${
                  type === 'gasto' 
                    ? 'bg-red-500 text-white shadow-sm' 
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Gasto (-)
              </button>
              <button
                type="button"
                onClick={() => setType('ingreso')}
                className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all ${
                  type === 'ingreso' 
                    ? 'bg-primary-dark text-white shadow-sm' 
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Ingreso (+)
              </button>
            </div>
          )}

          {/* Cuenta */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">
              {isTransfer ? 'Desde (Cuenta Origen)' : 'Cuenta'}
            </label>
            <SearchableSelect
              options={accounts.map(acc => ({
                value: acc.id.toString(),
                label: acc.name,
                sublabel: formatCLP(acc.balance || 0),
              }))}
              value={accountId}
              onChange={handleOriginChange}
              placeholder="Seleccionar cuenta..."
              searchPlaceholder="Buscar cuenta..."
              buttonClassName="neu-input w-full p-[10px] rounded-xl text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-primary/50 bg-white flex items-center justify-between gap-2 cursor-pointer"
            />
          </div>

          {isTransfer && (
            <>
              <div className="flex justify-center -my-2 relative z-10">
                <button
                  type="button"
                  onClick={handleSwapAccounts}
                  title="Invertir origen y destino"
                  className="neu-button w-9 h-9 rounded-full flex items-center justify-center text-indigo-600 hover:bg-indigo-50 transition-transform active:scale-90 border border-white"
                >
                  <span className="material-symbols-outlined text-lg">swap_vert</span>
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">Hacia (Cuenta Destino)</label>
                <SearchableSelect
                  options={accounts.map(acc => ({
                    value: acc.id.toString(),
                    label: acc.name,
                    sublabel: formatCLP(acc.balance || 0),
                  }))}
                  value={destinationAccountId}
                  onChange={handleDestinationChange}
                  placeholder="Seleccionar cuenta destino..."
                  searchPlaceholder="Buscar cuenta..."
                  buttonClassName="neu-input w-full p-[10px] rounded-xl text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white flex items-center justify-between gap-2 cursor-pointer"
                />
              </div>
            </>
          )}

          {/* Monto */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">Monto</label>
            <CurrencyInput
              value={amount}
              onChange={setAmount}
              disabled={transaction.is_split}
              className={`neu-input w-full p-[10px] rounded-xl text-slate-700 font-bold focus:outline-none focus:ring-2 focus:ring-primary/50 ${transaction.is_split ? 'opacity-60 cursor-not-allowed' : ''}`}
              placeholder="Ej. $15.000"
            />
            {transaction.is_split && (
              <p className="text-[11px] text-slate-500 font-medium">El monto de un movimiento dividido se edita desde sus divisiones.</p>
            )}
          </div>

          {/* Variables siempre editables (Descripción y Categoría) */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">
              {isTransfer ? 'Nota / Descripción (Opcional)' : 'Descripción'}
            </label>
            <input 
              type="text" 
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="neu-input w-full p-[10px] rounded-xl text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-primary/50"
              placeholder={isTransfer ? 'Ej. Traspaso a ahorro...' : 'Ej. Supermercado, Cine, etc.'}
            />
          </div>

          {!isTransfer && (
            <div className="flex flex-col gap-2">
            <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">Categoría (Opcional)</label>
            <div className="flex gap-2 items-center">
              <div className="relative flex-1" ref={dropdownRef}>
                  <button 
                    type="button"
                    onClick={() => {
                      if (!isCategoryDropdownOpen) {
                        const rect = dropdownRef.current.getBoundingClientRect();
                        if (window.innerHeight - rect.bottom < 260) {
                          setDropdownDirection('up');
                        } else {
                          setDropdownDirection('down');
                        }
                      } else {
                        setCategorySearch('');
                      }
                      setIsCategoryDropdownOpen(!isCategoryDropdownOpen);
                    }}
                    className="neu-input w-full p-[10px] rounded-xl text-left text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-primary/50 bg-white flex justify-between items-center"
                  >
                    <div className="flex items-center gap-3">
                      {categoryId && categories.find(c => c.id.toString() === categoryId.toString()) ? (
                        <>
                          <div className={`w-6 h-6 rounded flex items-center justify-center text-xs ${categories.find(c => c.id.toString() === categoryId.toString()).color || 'bg-slate-200 text-slate-700'}`}>
                            {categories.find(c => c.id.toString() === categoryId.toString()).icon && iconMap[categories.find(c => c.id.toString() === categoryId.toString()).icon] 
                              ? iconMap[categories.find(c => c.id.toString() === categoryId.toString()).icon] 
                              : <span className="material-symbols-outlined text-[14px]">category</span>}
                          </div>
                          <span>{categories.find(c => c.id.toString() === categoryId.toString()).name}</span>
                        </>
                      ) : (
                        <span>-- Sin Categoría --</span>
                      )}
                    </div>
                    <span className="material-symbols-outlined text-slate-400">expand_more</span>
                  </button>
                  
                  {isCategoryDropdownOpen && (
                    <div className={`absolute z-50 mt-2 bg-white rounded-xl shadow-xl shadow-slate-200/50 border border-slate-100 max-h-64 overflow-y-auto pb-2 ${dropdownDirection === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'}`} style={{ width: 'calc(100% + 3.5rem + 0.5rem)' }}>
                       <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm p-2 border-b border-slate-100">
                         <div className="relative flex items-center">
                           <span className="material-symbols-outlined text-slate-400 text-base absolute left-2.5 pointer-events-none">search</span>
                           <input
                             ref={categorySearchRef}
                             type="text"
                             value={categorySearch}
                             onChange={(e) => setCategorySearch(e.target.value)}
                             placeholder="Buscar categoría..."
                             className="w-full pl-8 pr-7 py-2 text-xs font-bold text-slate-700 bg-slate-50 rounded-lg border border-slate-200/70 focus:outline-none focus:border-primary/60"
                           />
                           {categorySearch && (
                             <button
                               type="button"
                               onClick={() => setCategorySearch('')}
                               className="absolute right-2 text-slate-400 hover:text-slate-600 flex items-center"
                             >
                               <span className="material-symbols-outlined text-sm">close</span>
                             </button>
                           )}
                         </div>
                       </div>
                       {!categorySearch.trim() && (
                         <button
                           type="button"
                           className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors text-slate-700 font-medium"
                           onClick={() => { setCategoryId(''); setCategorySearch(''); setIsCategoryDropdownOpen(false); }}
                         >
                           -- Sin Categoría --
                         </button>
                       )}
                       {(() => {
                         const q = normalizeText(categorySearch.trim());
                         const filtered = q
                           ? categories.filter(c => normalizeText(c.name).includes(q))
                           : categories;
                         if (filtered.length === 0) {
                           return <div className="px-5 py-4 text-center text-xs font-bold text-slate-400">Sin categorías que coincidan</div>;
                         }
                         return filtered.map(cat => (
                           <button
                             key={cat.id}
                             type="button"
                             className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors flex flex-row items-center justify-between border-t border-slate-50"
                             onClick={() => { setCategoryId(cat.id.toString()); setCategorySearch(''); setIsCategoryDropdownOpen(false); }}
                           >
                             <div className="flex items-center gap-3">
                               <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm shadow-sm opacity-100 ${cat.color || 'bg-slate-200 text-slate-700'}`}>
                                 {iconMap[cat.icon] || <span className="material-symbols-outlined text-sm">category</span>}
                               </div>
                               <span className="font-medium text-slate-700">{cat.name}</span>
                             </div>
                             <span className="text-[11px] font-bold tracking-wider text-slate-400/80">
                               {cat.budget_type === 'libre' ? 'Libre (Ocio)' : cat.budget_type === 'ahorro' ? 'Ahorro' : 'Necesario (Fijo)'}
                             </span>
                           </button>
                         ));
                       })()}
                    </div>
                  )}
                </div>
              <button
                type="button"
                onClick={onOpenNewCategory}
                className="shrink-0 neu-button w-14 h-14 rounded-xl flex items-center justify-center bg-primary/20 text-primary-dark hover:bg-primary/40 transition-colors"
                title="Nueva Categoría"
              >
                <span className="material-symbols-outlined text-2xl font-bold">add</span>
              </button>
            </div>
          </div>
          )}

          {/* Fecha (Siempre editable) */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">
              {isTransfer ? 'Fecha Transferencia' : 'Fecha Movimiento'}
            </label>
            <input 
              type="date" 
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="neu-input w-full p-[10px] rounded-xl text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-primary/50 bg-white"
            />
          </div>

          {/* Mes de Presupuesto Toggle */}
          {!isTransfer && (
            <div className="flex flex-col gap-3 mt-2 border-t border-slate-200/50 pt-4">
              <label className="flex items-center gap-3 cursor-pointer group">
                <div className="relative">
                  <input 
                    type="checkbox" 
                    className="sr-only" 
                    checked={useManualBudgetMonth} 
                    onChange={(e) => {
                      setUseManualBudgetMonth(e.target.checked);
                      if (!e.target.checked) setBudgetMonth('');
                    }} 
                  />
                  <div className={`w-10 h-5 rounded-full shadow-inner transition-colors ${useManualBudgetMonth ? 'bg-primary' : 'bg-slate-300'}`}></div>
                  <div className={`absolute left-0.5 top-0.5 bg-white w-4 h-4 rounded-full shadow-md transition-transform ${useManualBudgetMonth ? 'translate-x-5' : 'translate-x-0'}`}></div>
                </div>
                <span className="text-xs font-black text-slate-600 uppercase tracking-widest group-hover:text-primary transition-colors">¿Asignar a otro mes de presupuesto?</span>
              </label>

              {useManualBudgetMonth && (
                <div className="animate-in slide-in-from-top-2 duration-300 flex flex-col gap-2 bg-white/50 p-4 rounded-2xl border border-white">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">Seleccionar Mes Objetivo</label>
                  <select 
                    value={budgetMonth}
                    onChange={(e) => setBudgetMonth(e.target.value)}
                    className="neu-input w-full p-3 rounded-xl text-slate-700 font-bold focus:outline-none bg-transparent"
                  >
                    <option value="">-- Seleccionar --</option>
                    {(() => {
                      const options = [];
                      const now = new Date();
                      for (let i = -3; i <= 3; i++) {
                        const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
                        const val = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
                        const label = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(d);
                        options.push(<option key={val} value={val}>{label}</option>);
                      }
                      return options;
                    })()}
                  </select>
                  <p className="text-[9px] text-slate-400 italic font-medium">Esto hará que el gasto cuente para las metas de ahorro del mes elegido.</p>
                </div>
              )}
            </div>
          )}


          <div className="flex gap-4 mt-4">
            <button
              type="button"
              onClick={handleDelete}
              disabled={loading}
              className="neu-button p-4 rounded-xl font-bold flex items-center justify-center gap-2 text-red-500 hover:text-red-700 bg-red-50/50 hover:bg-red-100 transition-colors w-1/4 shrink-0"
              title="Eliminar Movimiento"
            >
              <span className="material-symbols-outlined text-lg">delete</span>
            </button>
            <button 
              type="submit" 
              disabled={loading}
              className={`neu-button flex-1 p-4 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors ${
                 isTransfer
                   ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/20 shadow-lg'
                   : type === 'ingreso'
                     ? 'bg-primary hover:bg-primary-dark text-slate-900 shadow-primary/20'
                     : 'bg-red-500 hover:bg-red-600 text-white shadow-red-500/20 shadow-lg'
              }`}
            >
              {loading ? (
                <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
              ) : (
                <span className="material-symbols-outlined text-sm">
                  save
                </span>
              )}
              {loading ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
