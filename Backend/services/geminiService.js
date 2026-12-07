const { GoogleGenAI } = require('@google/genai');

// Modelos vigentes y económicos de la serie 3.x (y alias oficial más ligero) en orden de preferencia
const DEFAULT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
  'gemini-3.5-flash'
];

const RETRYABLE_STATUS_CODES = new Set([404, 429, 500, 502, 503, 504]);
const RETRYABLE_MESSAGE_REGEX = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|timeout|aborted|fetch failed|ECONNRESET|ETIMEDOUT/i;

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

/**
 * Construye la lista deduplicada de modelos candidatos en orden de prioridad.
 */
function getModelCandidates(preferredModel = null) {
  const rawList = [
    preferredModel,
    process.env.GEMINI_MODEL,
    ...DEFAULT_MODELS
  ];

  const seen = new Set();
  const candidates = [];
  for (const item of rawList) {
    const clean = typeof item === 'string' ? item.trim() : '';
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      candidates.push(clean);
    }
  }
  return candidates;
}

/**
 * Determina si un error de Gemini corresponde a saturación, indisponibilidad o timeout
 * y amerita reintentar con el siguiente modelo de respaldo.
 */
function isRetryableGeminiError(error) {
  if (!error) return false;
  if (RETRYABLE_STATUS_CODES.has(error.status)) return true;
  if (error.name === 'AbortError' || error.name === 'TimeoutError') return true;
  return RETRYABLE_MESSAGE_REGEX.test(String(error.message || ''));
}

/**
 * Ejecuta generateContent con timeout por intento y fallback automático entre modelos vigentes.
 */
async function generateContentWithFallback({
  contents,
  config = {},
  timeoutMs = 20000,
  preferredModel = null
}) {
  const candidates = getModelCandidates(preferredModel);
  let lastError = null;

  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          ...config,
          abortSignal: AbortSignal.timeout(timeoutMs)
        }
      });
      return { response, model };
    } catch (error) {
      lastError = error;
      console.warn(`[Gemini] Modelo ${model} falló (${error.status || error.name || 'ERR'}): ${error.message}`);

      if (!isRetryableGeminiError(error)) {
        throw error;
      }
    }
  }

  if (lastError && isRetryableGeminiError(lastError)) {
    lastError.isGeminiUnavailable = true;
    lastError.userMessage = 'El asistente de IA está con alta demanda en este momento. Por favor intenta nuevamente en unos segundos.';
  }

  throw lastError || new Error('No fue posible obtener respuesta de Gemini.');
}

module.exports = {
  DEFAULT_MODELS,
  getModelCandidates,
  isRetryableGeminiError,
  generateContentWithFallback
};
