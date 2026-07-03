import React, { useState, useRef } from 'react';
import toast from 'react-hot-toast';
import apiClient from '../api/axios';

export default function ImportBudgetModal({ isOpen, onClose, onSuccess, month }) {
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [step, setStep] = useState(1); // 1: Upload, 2: Preview & Edit
  const [explanation, setExplanation] = useState('');
  const [previewItems, setPreviewItems] = useState([]);
  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      validateAndSetFile(droppedFile);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const validateAndSetFile = (selectedFile) => {
    const validTypes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'image/png',
      'image/jpeg',
      'image/jpg'
    ];
    const isExcelOrCsv = selectedFile.name.endsWith('.xlsx') || 
                         selectedFile.name.endsWith('.xls') || 
                         selectedFile.name.endsWith('.csv');
    const isImage = selectedFile.type.startsWith('image/');

    if (validTypes.includes(selectedFile.type) || isExcelOrCsv || isImage) {
      setFile(selectedFile);
    } else {
      toast.error('Formato no soportado. Sube un archivo Excel, CSV o una Imagen.');
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current.click();
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setIsAnalyzing(true);
    
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await apiClient.post('/budget/analyze-file', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      
      setExplanation(res.data.explanation || '');
      setPreviewItems(res.data.items || []);
      setStep(2);
      toast.success('¡Archivo analizado con éxito!');
    } catch (error) {
      console.error('Error al analizar archivo:', error);
      toast.error(error.response?.data?.error || 'Error al analizar el archivo con Inteligencia Artificial.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFieldChange = (index, field, value) => {
    const updated = [...previewItems];
    if (field === 'estimado' || field === 'real') {
      updated[index][field] = parseFloat(value) || 0;
    } else {
      updated[index][field] = value;
    }
    setPreviewItems(updated);
  };

  const handleDeleteRow = (index) => {
    const updated = previewItems.filter((_, i) => i !== index);
    setPreviewItems(updated);
  };

  const handleAddRow = () => {
    setPreviewItems([
      ...previewItems,
      { grupo: 'Otros', concepto: 'Nuevo Concepto', estimado: 0, real: 0 }
    ]);
  };

  const handleConfirmImport = async () => {
    if (previewItems.length === 0) {
      toast.error('No hay elementos para importar.');
      return;
    }

    setIsSaving(true);
    try {
      await apiClient.post('/budget/save-imported', {
        month: month,
        items: previewItems
      });
      
      toast.success('¡Presupuesto importado con éxito!');
      onSuccess();
      handleClose();
    } catch (error) {
      console.error('Error al guardar presupuesto:', error);
      toast.error('Error al guardar el presupuesto en base de datos.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClose = () => {
    setFile(null);
    setStep(1);
    setExplanation('');
    setPreviewItems([]);
    onClose();
  };

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(val);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
      <div className={`bg-[#F0F2F5] rounded-[2.5rem] p-8 relative shadow-2xl border border-white transition-all duration-300 w-full ${step === 1 ? 'max-w-md' : 'max-w-4xl'}`}>
        <button 
          onClick={handleClose}
          className="absolute top-6 right-6 text-slate-400 hover:text-slate-800 transition-colors z-10"
        >
          <span className="material-symbols-outlined font-black text-2xl">close</span>
        </button>

        {step === 1 ? (
          <div>
            <h2 className="text-2xl font-black text-slate-800 mb-2 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-3xl">auto_awesome</span>
              Importar con IA
            </h2>
            <p className="text-sm font-bold text-slate-500 mb-6">
              Sube tu planilla Excel, CSV o una captura de pantalla y Gemini interpretará las celdas y agrupaciones.
            </p>

            {isAnalyzing ? (
              <div className="flex flex-col items-center justify-center py-12 gap-5">
                <div className="w-16 h-16 rounded-full border-4 border-primary/20 border-t-primary animate-spin"></div>
                <div className="text-center">
                  <p className="font-black text-slate-700 animate-pulse text-md">Analizando planilla...</p>
                  <p className="text-xs font-bold text-slate-400 mt-1">La IA está detectando celdas combinadas y montos.</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                <div 
                  className={`border-2 border-dashed rounded-3xl p-8 flex flex-col items-center justify-center gap-3 transition-colors cursor-pointer min-h-[180px] ${
                    dragActive 
                      ? 'border-primary bg-primary/5' 
                      : 'border-slate-300 hover:border-primary/50'
                  }`}
                  onDragEnter={handleDrag}
                  onDragLeave={handleDrag}
                  onDragOver={handleDrag}
                  onDrop={handleDrop}
                  onClick={handleUploadClick}
                >
                  <input 
                    ref={fileInputRef}
                    type="file" 
                    className="hidden" 
                    onChange={handleFileChange}
                    accept=".xlsx,.xls,.csv,image/png,image/jpeg,image/jpg"
                  />
                  <div className="w-14 h-14 rounded-full bg-white flex items-center justify-center shadow-md">
                    <span className="material-symbols-outlined text-primary text-3xl">upload_file</span>
                  </div>
                  {file ? (
                    <div className="text-center">
                      <p className="text-sm font-black text-slate-700 max-w-[240px] truncate">{file.name}</p>
                      <p className="text-[10px] font-bold text-slate-400 mt-0.5">{(file.size / 1024).toFixed(1)} KB</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="text-sm font-black text-slate-700">Arrastra tu archivo aquí</p>
                      <p className="text-[11px] font-bold text-slate-400 mt-0.5">Excel, CSV o Captura de pantalla</p>
                    </div>
                  )}
                </div>

                <div className="flex gap-3">
                  <button 
                    onClick={handleClose}
                    className="flex-1 font-black text-slate-400 py-4 hover:text-slate-600 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button 
                    disabled={!file}
                    onClick={handleAnalyze}
                    className={`flex-[2] py-4 rounded-2xl font-black shadow-lg transition-all flex items-center justify-center gap-2 ${
                      file 
                        ? 'bg-primary text-white shadow-primary/20 hover:scale-[1.02] active:scale-95 cursor-pointer' 
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm font-bold">query_stats</span>
                    Analizar con IA
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-6 max-h-[85vh] overflow-y-auto pr-1">
            <h2 className="text-2xl font-black text-slate-800 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-3xl">preview</span>
              Previsualización de Presupuesto
            </h2>

            {/* AI Explanation bubble */}
            <div className="bg-emerald-50 border border-emerald-100 rounded-3xl p-5 flex items-start gap-4 shadow-sm">
              <div className="w-10 h-10 rounded-2xl bg-emerald-100/50 flex items-center justify-center text-emerald-600 shrink-0">
                <span className="material-symbols-outlined text-2xl">smart_toy</span>
              </div>
              <div>
                <h4 className="text-xs font-black text-emerald-800 uppercase tracking-wider">Interpretación de la IA</h4>
                <p className="text-slate-600 text-sm font-semibold mt-1 leading-relaxed">{explanation}</p>
              </div>
            </div>

            {/* Editable Table */}
            <div className="neu-inset-panel rounded-3xl overflow-hidden bg-white/40 border border-white max-h-[40vh] overflow-y-auto">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-[#F8FAFC] shadow-sm z-10">
                  <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-200/50">
                    <th className="px-6 py-4">Grupo / Sección</th>
                    <th className="px-6 py-4">Concepto</th>
                    <th className="px-6 py-4 text-right">Estimado ($)</th>
                    <th className="px-6 py-4 text-right">Real ($)</th>
                    <th className="px-6 py-4 text-center w-16">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/50">
                  {previewItems.map((item, index) => (
                    <tr key={index} className="hover:bg-white/30 transition-colors">
                      <td className="px-6 py-2">
                        <input 
                          type="text"
                          value={item.grupo}
                          onChange={(e) => handleFieldChange(index, 'grupo', e.target.value)}
                          className="w-full bg-transparent focus:bg-white outline-none p-1.5 rounded-lg border border-transparent focus:border-slate-200 font-bold text-slate-700 text-sm"
                        />
                      </td>
                      <td className="px-6 py-2">
                        <input 
                          type="text"
                          value={item.concepto}
                          onChange={(e) => handleFieldChange(index, 'concepto', e.target.value)}
                          className="w-full bg-transparent focus:bg-white outline-none p-1.5 rounded-lg border border-transparent focus:border-slate-200 font-bold text-slate-800 text-sm"
                        />
                      </td>
                      <td className="px-6 py-2 text-right">
                        <input 
                          type="number"
                          value={item.estimado}
                          onChange={(e) => handleFieldChange(index, 'estimado', e.target.value)}
                          className="w-24 bg-transparent focus:bg-white text-right outline-none p-1.5 rounded-lg border border-transparent focus:border-slate-200 font-black text-slate-800 text-sm"
                        />
                      </td>
                      <td className="px-6 py-2 text-right">
                        <input 
                          type="number"
                          value={item.real}
                          onChange={(e) => handleFieldChange(index, 'real', e.target.value)}
                          className="w-24 bg-transparent focus:bg-white text-right outline-none p-1.5 rounded-lg border border-transparent focus:border-slate-200 font-black text-emerald-600 text-sm"
                        />
                      </td>
                      <td className="px-6 py-2 text-center">
                        <button 
                          onClick={() => handleDeleteRow(index)}
                          className="text-slate-400 hover:text-red-500 p-1.5 rounded-xl hover:bg-red-50 transition-all flex items-center justify-center mx-auto"
                        >
                          <span className="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-4 mt-2">
              <button 
                onClick={handleAddRow}
                className="neu-button px-5 py-2.5 rounded-2xl text-xs font-black text-primary-dark flex items-center gap-1.5 hover:scale-[1.02] transition-transform active:scale-95"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                Añadir Fila
              </button>

              <div className="flex gap-3 w-full sm:w-auto">
                <button 
                  onClick={() => setStep(1)}
                  className="flex-1 sm:flex-none font-black text-slate-400 py-3.5 px-6 rounded-2xl hover:text-slate-600 transition-colors text-sm"
                >
                  Atrás
                </button>
                <button 
                  disabled={isSaving}
                  onClick={handleConfirmImport}
                  className="flex-1 sm:flex-none bg-primary text-white font-black py-3.5 px-8 rounded-2xl shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-2 text-sm"
                >
                  {isSaving ? (
                    <span className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
                  ) : (
                    <span className="material-symbols-outlined text-[18px]">check_circle</span>
                  )}
                  {isSaving ? 'Guardando...' : 'Confirmar e Importar'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
