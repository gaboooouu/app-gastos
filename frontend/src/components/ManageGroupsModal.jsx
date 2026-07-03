import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import apiClient from '../api/axios';

export default function ManageGroupsModal({ isOpen, onClose, onSuccess }) {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchGroups = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/budget/groups');
      setGroups(res.data);
    } catch (error) {
      console.error('Error al cargar grupos:', error);
      toast.error('Error al cargar grupos de presupuesto');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchGroups();
    }
  }, [isOpen]);

  const handleDelete = async (group) => {
    const isUsed = group.itemsCount > 0;
    
    let message = `¿Estás seguro de que deseas eliminar el grupo "${group.name}"?`;
    if (isUsed) {
      message = `⚠️ ¡ATENCIÓN CRÍTICA!\n\nEl grupo "${group.name}" está en uso por ${group.itemsCount} conceptos de presupuesto en tu historial.\n\nSi eliminas este grupo, se borrarán TODOS los conceptos de presupuesto asociados de forma permanente de todos los meses.\n\n¿Estás seguro de que deseas continuar?`;
    }

    if (!window.confirm(message)) return;

    try {
      await apiClient.delete(`/budget/groups/${group.id}`);
      toast.success('Grupo eliminado correctamente');
      fetchGroups();
      if (onSuccess) onSuccess(); // Recargar datos de la página principal de presupuestos
    } catch (error) {
      console.error('Error al eliminar grupo:', error);
      toast.error(error.response?.data?.error || 'Error al eliminar el grupo');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="w-full max-w-md bg-[#F0F2F5] rounded-[2.5rem] p-8 relative shadow-2xl border border-white">
        <button 
          onClick={onClose}
          className="absolute top-6 right-6 text-slate-400 hover:text-slate-800 transition-colors"
        >
          <span className="material-symbols-outlined font-black text-2xl">close</span>
        </button>

        <h2 className="text-2xl font-black text-slate-800 mb-2 flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-3xl font-bold">folder_managed</span>
          Gestionar Grupos
        </h2>
        <p className="text-xs font-bold text-slate-500 mb-6">
          Revisa y administra los grupos de presupuesto que has creado.
        </p>

        {loading && groups.length === 0 ? (
          <div className="flex justify-center items-center py-12">
            <div className="w-10 h-10 rounded-full border-4 border-primary/20 border-t-primary animate-spin"></div>
          </div>
        ) : groups.length === 0 ? (
          <div className="text-center py-12 bg-white/40 rounded-3xl border border-white">
            <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">folder_open</span>
            <p className="text-sm font-bold text-slate-500">No tienes grupos de presupuesto.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 max-h-[50vh] overflow-y-auto pr-1">
            {groups.map((group) => (
              <div 
                key={group.id} 
                className="bg-white/70 hover:bg-white transition-colors rounded-2xl p-4 border border-white flex justify-between items-center shadow-sm"
              >
                <div className="flex items-center gap-3">
                  {/* Color badge preview */}
                  <span className={`w-4 h-4 rounded-full ${group.color.replace('/50', '')} shadow-inner shrink-0`}></span>
                  <div>
                    <h4 className="text-sm font-black text-slate-800">{group.name}</h4>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
                      {group.itemsCount} {group.itemsCount === 1 ? 'concepto' : 'conceptos'} en uso
                    </p>
                  </div>
                </div>

                <button 
                  onClick={() => handleDelete(group)}
                  className="text-slate-400 hover:text-red-500 p-2.5 rounded-xl hover:bg-red-50 transition-all flex items-center justify-center shrink-0"
                  title="Eliminar grupo"
                >
                  <span className="material-symbols-outlined text-[20px]">delete</span>
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-8 flex justify-end">
          <button 
            onClick={onClose}
            className="neu-button px-6 py-3.5 rounded-2xl font-black text-slate-500 hover:text-slate-800 hover:scale-[1.02] active:scale-95 transition-all text-sm w-full"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
