import React from 'react';
import { formatCLPNumber } from '../utils/currency';

export default function CurrencyInput({
  value,
  onChange,
  placeholder = '$0',
  className = '',
  disabled = false,
  required = false,
  allowNegative = false,
}) {
  const getDisplayValue = () => {
    if (value === '' || value === null || value === undefined) return '';
    if (allowNegative && value === '-') return '-';
    const num = Math.round(Number(value));
    if (Number.isNaN(num)) return '';
    if (num < 0) return `-$${formatCLPNumber(Math.abs(num))}`;
    return `$${formatCLPNumber(num)}`;
  };

  const handleChange = (e) => {
    const raw = e.target.value;
    const trimmed = raw.trim();
    const hasMinus = allowNegative && trimmed.startsWith('-');
    const digits = raw.replace(/\D/g, '');

    if (!digits) {
      if (hasMinus) {
        onChange('-');
      } else {
        onChange('');
      }
      return;
    }

    const parsed = parseInt(digits, 10);
    onChange(hasMinus && parsed > 0 ? -parsed : parsed);
  };

  const handleFocus = (e) => {
    const num = Number(value);
    if (value !== '' && value !== null && value !== undefined && !Number.isNaN(num) && Math.round(num) === 0) {
      e.target.select();
    }
  };

  const handleBlur = () => {
    if (value === '-') {
      onChange('');
    }
  };

  return (
    <input
      type="text"
      inputMode={allowNegative ? 'text' : 'numeric'}
      value={getDisplayValue()}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      placeholder={placeholder}
      disabled={disabled}
      required={required}
      className={className}
    />
  );
}
