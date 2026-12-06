import React, { useState, useEffect, useRef, useMemo } from 'react';

const normalizeText = (str) =>
  (str || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export default function SearchableSelect({
  options = [],
  value = '',
  onChange,
  placeholder = 'Seleccionar...',
  searchPlaceholder = 'Buscar...',
  emptyOptions = [],
  buttonClassName = '',
  dropdownClassName = '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [direction, setDirection] = useState('down');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setSearchTerm('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }, [isOpen]);

  const allOptions = useMemo(() => [...emptyOptions, ...options], [emptyOptions, options]);

  const selectedOption = useMemo(
    () => allOptions.find((opt) => String(opt.value) === String(value)),
    [allOptions, value]
  );

  const filteredOptions = useMemo(() => {
    const q = normalizeText(searchTerm.trim());
    if (!q) return options;
    return options.filter(
      (opt) =>
        normalizeText(opt.label).includes(q) ||
        normalizeText(opt.sublabel).includes(q) ||
        normalizeText(opt.badge).includes(q)
    );
  }, [options, searchTerm]);

  const filteredEmptyOptions = useMemo(() => {
    const q = normalizeText(searchTerm.trim());
    if (!q) return emptyOptions;
    return emptyOptions.filter((opt) => normalizeText(opt.label).includes(q));
  }, [emptyOptions, searchTerm]);

  const handleToggle = () => {
    if (!isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setDirection(window.innerHeight - rect.bottom < 260 ? 'up' : 'down');
    } else if (isOpen) {
      setSearchTerm('');
    }
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (val) => {
    onChange(val);
    setIsOpen(false);
    setSearchTerm('');
  };

  return (
    <div className="relative w-full" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        className={
          buttonClassName ||
          'neu-input w-full px-4 py-3 rounded-xl text-left text-slate-700 font-bold bg-white focus:outline-none focus:ring-2 focus:ring-primary/50 flex items-center justify-between gap-2 cursor-pointer'
        }
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {selectedOption?.icon && (
            <div className={`w-6 h-6 rounded flex items-center justify-center text-xs shrink-0 ${selectedOption.iconBg || 'bg-slate-200 text-slate-700'}`}>
              {selectedOption.icon}
            </div>
          )}
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.sublabel && (
            <span className="text-xs text-slate-400 font-semibold shrink-0 hidden sm:inline">
              • {selectedOption.sublabel}
            </span>
          )}
        </div>
        <span className={`material-symbols-outlined text-slate-400 text-xl shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
          expand_more
        </span>
      </button>

      {isOpen && (
        <div
          className={`absolute left-0 right-0 z-[70] bg-white rounded-2xl shadow-2xl shadow-slate-300/60 border border-slate-100 max-h-64 overflow-y-auto custom-scrollbar ${
            direction === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          } ${dropdownClassName}`}
        >
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm p-2 border-b border-slate-100">
            <div className="relative flex items-center">
              <span className="material-symbols-outlined text-slate-400 text-base absolute left-2.5 pointer-events-none">
                search
              </span>
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-2 text-xs font-bold text-slate-700 bg-slate-50 rounded-xl border border-slate-200/70 focus:outline-none focus:border-primary/60"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 text-slate-400 hover:text-slate-600 flex items-center"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              )}
            </div>
          </div>

          <div className="py-1">
            {filteredEmptyOptions.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={`empty-${opt.value}`}
                  type="button"
                  onClick={() => handleSelect(opt.value)}
                  className={`w-full text-left px-4 py-2.5 text-sm font-semibold transition-colors flex items-center justify-between ${
                    isSelected ? 'bg-primary/10 text-primary-dark' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <span className="material-symbols-outlined text-base text-primary-dark">check</span>}
                </button>
              );
            })}

            {filteredOptions.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelect(opt.value)}
                  className={`w-full text-left px-4 py-2.5 text-sm transition-colors flex items-center justify-between gap-2 border-t border-slate-50 ${
                    isSelected ? 'bg-primary/10 text-primary-dark font-bold' : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {opt.icon && (
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${opt.iconBg || 'bg-slate-200 text-slate-700'}`}>
                        {opt.icon}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate leading-tight">{opt.label}</p>
                      {opt.sublabel && (
                        <p className="text-[11px] text-slate-400 font-semibold truncate">{opt.sublabel}</p>
                      )}
                    </div>
                  </div>
                  {opt.badge && (
                    <span className="text-[10px] font-bold text-slate-400 shrink-0">{opt.badge}</span>
                  )}
                </button>
              );
            })}

            {filteredEmptyOptions.length === 0 && filteredOptions.length === 0 && (
              <div className="px-4 py-5 text-center text-xs font-bold text-slate-400">
                Sin resultados
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
