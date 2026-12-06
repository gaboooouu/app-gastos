import React, { useState } from 'react';
import toast from 'react-hot-toast';
import apiClient from '../api/axios';
import TransactionModal from './TransactionModal';
import CategoriesModal from './CategoriesModal';

export default function QuickAddTransaction() {
  const [isOpen, setIsOpen] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [categoryUpdateHash, setCategoryUpdateHash] = useState(0);

  const handleOpen = async () => {
    setIsLoadingAccounts(true);
    try {
      const res = await apiClient.get('/accounts');
      setAccounts(Array.isArray(res.data) ? res.data : []);
      setIsOpen(true);
    } catch (error) {
      console.error('Error cargando cuentas para movimiento rápido:', error);
      toast.error('No se pudieron cargar tus cuentas.');
    } finally {
      setIsLoadingAccounts(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        disabled={isLoadingAccounts}
        title="Agregar movimiento"
        aria-label="Agregar movimiento"
        className="fixed bottom-44 right-6 lg:bottom-24 lg:right-8 w-14 h-14 rounded-full bg-slate-900 hover:bg-slate-800 text-primary flex items-center justify-center shadow-xl hover:shadow-2xl transition-all duration-300 z-40 cursor-pointer border border-white/20 active:scale-95 hover:scale-105 disabled:opacity-70"
      >
        {isLoadingAccounts ? (
          <span className="material-symbols-outlined text-2xl animate-spin">progress_activity</span>
        ) : (
          <span className="material-symbols-outlined text-3xl font-bold">add</span>
        )}
      </button>

      <TransactionModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        accounts={accounts}
        onSuccess={() => window.dispatchEvent(new Event('transaction-updated'))}
        onOpenNewCategory={() => setIsCategoryModalOpen(true)}
        categoryUpdateHash={categoryUpdateHash}
      />

      <CategoriesModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        onSuccess={() => setCategoryUpdateHash((prev) => prev + 1)}
        zIndexClass="z-[120]"
      />
    </>
  );
}
