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

export default function TransactionModal({
  isOpen,
  onClose,
  accounts,
  onSuccess,
  onOpenNewCategory,
  categoryUpdateHash,
  initialType = 'gasto',
  initialAccountId = '',
}) {
  const [type, setType] = useState(initialType);
  const [amount, setAmount] = useState('');
  const getLocalDateString = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().split('T')[0];
  };

  const [date, setDate] = useState(getLocalDateString());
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
    if (isOpen) {
      setType(initialType || 'gasto');
      const selectedOrigin = initialAccountId
        ? initialAccountId.toString()
        : (accounts[0]?.id ? accounts[0].id.toString() : '');
      setAccountId(selectedOrigin);
      const otherAcc = accounts.find(a => a.id.toString() !== selectedOrigin);
      setDestinationAccountId(otherAcc ? otherAcc.id.toString() : '');
    }
  }, [isOpen, initialType, initialAccountId, accounts]);

  if (!isOpen) return null;

  const isTransfer = type === 'transferencia';
  const originAccount = accounts.find(a => a.id.toString() === accountId.toString());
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
    if (!isTransfer && !description.trim()) {
      toast.error('La descripción es obligatoria.');
      return;
    }

    setLoading(true);
    try {
      const payload = isTransfer
        ? {
            account_id: parseInt(accountId),
            destination_account_id: parseInt(destinationAccountId),
            amount: amountVal,
            date,
            original_description: description.trim() || `Transferencia a ${destAccount?.name || 'cuenta'}`,
            custom_description: description.trim() || `Transferencia a ${destAccount?.name || 'cuenta'}`,
            type: 'transferencia',
          }
        : {
            account_id: parseInt(accountId),
            amount: amountVal,
            date: date,
            original_description: description.trim(),
            custom_description: description.trim(),
            type: type, // 'gasto' | 'ingreso'
            category_id: categoryId ? parseInt(categoryId) : null,
            budget_month: budgetMonth || null,
          };

      await apiClient.post('/transactions', payload);

      toast.success(
        isTransfer
          ? 'Transferencia realizada con éxito'
          : type === 'gasto'
            ? 'Gasto registrado con éxito'
            : 'Ingreso registrado con éxito'
      );
      setAmount('');
      setDescription('');
      setCategoryId('');
      setDate(getLocalDateString());
      onSuccess();
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.error || 'Error al guardar el movimiento.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#F0F2F5] rounded-3xl p-8 relative max-h-[95vh] overflow-y-auto custom-scrollbar">
        <button 
          onClick={onClose}
          className="absolute top-6 right-6 text-slate-400 hover:text-slate-800 transition-colors"
        >
          <span className="material-symbols-outlined">close</span>
        </button>

        <h2 className="text-2xl font-black text-slate-800 mb-6 tracking-tight">Agregar Movimiento</h2>

        <div className="bg-slate-200/50 p-1.5 rounded-xl flex gap-1 mb-5">
          <button
            type="button"
            onClick={() => setType('gasto')}
            className={`flex-1 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all ${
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
            className={`flex-1 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              type === 'ingreso' 
                ? 'bg-primary-dark text-white shadow-sm' 
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Ingreso (+)
          </button>
          <button
            type="button"
            onClick={() => setType('transferencia')}
            className={`flex-1 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1 ${
              type === 'transferencia' 
                ? 'bg-indigo-600 text-white shadow-sm' 
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">swap_horiz</span>
            Transferir
          </button>
        </div>

        {isTransfer && (
          <div className="mb-4 bg-indigo-50/90 border border-indigo-100 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-xs text-indigo-800 animate-in fade-in duration-150">
            <span className="material-symbols-outlined text-indigo-600 text-base shrink-0 mt-0.5">info</span>
            <span>Esta opción transfiere dinero <strong>entre tus propias cuentas</strong>. No afecta tu saldo total ni tu presupuesto.</span>
          </div>
        )}

        {accounts.length === 0 ? (
          <div className="text-center p-6 bg-orange-100 text-orange-800 rounded-xl mb-6 font-medium text-sm">
            No tienes cuentas registradas. Para registrar movimientos, primero debes añadir una cuenta en el Dashboard o en Mis Cuentas.
          </div>
        ) : isTransfer && accounts.length < 2 ? (
          <div className="text-center p-6 bg-indigo-50 text-indigo-800 rounded-xl mb-6 font-medium text-sm border border-indigo-100">
            Necesitas al menos 2 cuentas registradas para transferir dinero entre ellas.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            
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


            <div className="flex flex-col gap-2">
              <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">Monto</label>
              <CurrencyInput
                value={amount}
                onChange={setAmount}
                className="neu-input w-full p-[10px] rounded-xl text-slate-700 font-bold focus:outline-none focus:ring-2 focus:ring-primary/50"
                placeholder="Ej. $15.000"
              />
              {isTransfer && Number(amount) > 0 && originAccount && destAccount && (
                <div className="bg-white/70 rounded-xl p-3 border border-white flex flex-col gap-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-semibold truncate pr-2">{originAccount.name}:</span>
                    <span className="font-bold text-slate-700 shrink-0">
                      {formatCLP(originAccount.balance || 0)} →{' '}
                      <span className={Number(originAccount.balance || 0) - Number(amount) < 0 ? 'text-amber-600' : 'text-red-500'}>
                        {formatCLP(Number(originAccount.balance || 0) - Number(amount))}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-semibold truncate pr-2">{destAccount.name}:</span>
                    <span className="font-bold text-slate-700 shrink-0">
                      {formatCLP(destAccount.balance || 0)} →{' '}
                      <span className="text-emerald-600">
                        {formatCLP(Number(destAccount.balance || 0) + Number(amount))}
                      </span>
                    </span>
                  </div>
                  {Number(originAccount.balance || 0) - Number(amount) < 0 && (
                    <p className="text-[11px] text-amber-600 font-semibold pt-1 border-t border-slate-100">
                      Este monto supera el saldo actual de {originAccount.name}.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">
                {isTransfer ? 'Nota / Descripción (Opcional)' : 'Descripción'}
              </label>
              <input 
                type="text" 
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="neu-input w-full p-[10px] rounded-xl text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-primary/50"
                placeholder={isTransfer ? 'Ej. Traspaso a ahorro, efectivo...' : 'Ej. Supermercado, Cine, etc.'}
              />
            </div>

            {!isTransfer && (
              <>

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

            {/* Mes de Presupuesto Toggle */}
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

              </>
            )}

            <button 
              type="submit" 
              disabled={loading}
              className={`neu-button mt-4 p-[10px] rounded-xl font-bold flex items-center justify-center gap-2 transition-colors ${
                isTransfer
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/20 shadow-lg'
                  : type === 'gasto'
                    ? 'bg-red-500 hover:bg-red-600 text-white shadow-red-500/20 shadow-lg'
                    : 'bg-primary hover:bg-primary-dark text-slate-900 shadow-primary/20 shadow-lg'
              }`}
            >
              {loading ? (
                <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
              ) : (
                <span className="material-symbols-outlined text-sm">
                  {isTransfer ? 'swap_horiz' : type === 'gasto' ? 'remove' : 'add'}
                </span>
              )}
              {loading
                ? 'Guardando...'
                : isTransfer
                  ? 'Realizar Transferencia'
                  : `Guardar ${type === 'gasto' ? 'Gasto' : 'Ingreso'}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
