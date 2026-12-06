export const formatCLP = (val) => {
  const num = Math.round(Number(val) || 0);
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
};

export const formatCLPNumber = (val) => {
  if (val === '' || val === null || val === undefined) return '';
  const num = Math.round(Number(val));
  if (Number.isNaN(num)) return '';
  return new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
};
