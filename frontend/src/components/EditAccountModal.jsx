import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import apiClient from '../api/axios';
import CurrencyInput from './CurrencyInput';

export default function EditAccountModal({ isOpen, onClose, account, onSuccess }) {
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (account) {
      setName(account.name || '');
      setBalance(account.balance !== undefined && account.balance !== null ? Math.round(Number(account.balance)) : '');
    }
  }, [account]);

  if (!isOpen || !account) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('El nombre de la cuenta es requerido');
      return;
    }
    setLoading(true);
    try {
      await apiClient.put(`/accounts/${account.id}`, {
        name: name.trim(),
        balance: parseFloat(balance) || 0,
      });
      toast.success('Cuenta actualizada exitosamente');
      onSuccess();
      onClose();
    } catch (error) {
      console.error(error);
      toast.error('Error al actualizar la cuenta');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#F0F2F5] rounded-3xl p-8 relative">
        <button 
          onClick={onClose}
          className="absolute top-6 right-6 text-slate-400 hover:text-slate-800 transition-colors"
        >
          <span className="material-symbols-outlined">close</span>
        </button>

        <h2 className="text-2xl font-black text-slate-800 mb-6 tracking-tight">Editar Cuenta</h2>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">Nombre de la cuenta</label>
            <input 
              type="text" 
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="neu-input w-full p-4 rounded-xl text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-slate-300"
              placeholder="Ej. Billetera Efectivo"
            />
          </div>
          
          <div className="flex flex-col gap-2">
            <label className="text-sm font-bold text-slate-500 uppercase tracking-wide">Saldo Actual</label>
            <CurrencyInput
              value={balance}
              onChange={setBalance}
              allowNegative
              className="neu-input w-full p-4 rounded-xl text-slate-700 font-bold focus:outline-none focus:ring-2 focus:ring-slate-300"
              placeholder="Ej. $50.000"
            />
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="neu-button mt-4 p-4 rounded-xl font-bold text-slate-800 hover:text-primary-dark w-full flex items-center justify-center gap-2"
          >
            {loading ? (
              <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
            ) : (
              <span className="material-symbols-outlined text-sm">save</span>
            )}
            {loading ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </form>
      </div>
    </div>
  );
}
