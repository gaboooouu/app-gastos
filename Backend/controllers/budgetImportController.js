const { BudgetGroup, BudgetItem, sequelize } = require('../models');
const { Op } = require('sequelize');
const xlsx = require('xlsx');
const { generateContentWithFallback } = require('../services/geminiService');

/**
 * Analiza un archivo subido (Excel, CSV o Imagen) y extrae conceptos de presupuesto estructurados usando Gemini.
 */
exports.analyzeBudgetFile = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Debes subir un archivo para analizar.' });
    }

    const fileBuffer = req.file.buffer;
    const mimeType = req.file.mimetype;
    const originalName = req.file.originalname.toLowerCase();

    const isImage = mimeType.startsWith('image/') || 
                    originalName.endsWith('.png') || 
                    originalName.endsWith('.jpg') || 
                    originalName.endsWith('.jpeg');

    let contents = [];

    if (isImage) {
      contents.push({
        role: 'user',
        parts: [
          { text: 'Extrae los ítems de presupuesto de esta imagen en el formato JSON estructurado requerido. Identifica las agrupaciones horizontales o verticales (celdas combinadas de Excel) y asócialas correctamente.' },
          {
            inlineData: {
              data: fileBuffer.toString('base64'),
              mimeType: mimeType
            }
          }
        ]
      });
    } else {
      // Intentar leer el buffer como planilla Excel o CSV
      const workbook = xlsx.read(fileBuffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      
      // Convertir la hoja a una matriz (arreglo bidimensional) para preservar el formato crudo
      const rawData = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
      
      // Convertir la matriz a formato de texto tipo CSV limpio
      const csvContent = rawData.map(row => 
        row.map(cell => {
          if (cell === null || cell === undefined) return '';
          let valStr = String(cell).replace(/"/g, '""');
          if (valStr.includes(',') || valStr.includes('\n') || valStr.includes('"')) {
            return `"${valStr}"`;
          }
          return valStr;
        }).join(',')
      ).join('\n');

      contents.push({
        role: 'user',
        parts: [
          { text: `Extrae los ítems de presupuesto de estos datos tabulares:\n\n${csvContent}` }
        ]
      });
    }

    const systemInstruction = `Eres un experto financiero y asistente de presupuesto de la aplicación FinVue.
Tu tarea es analizar los datos de un archivo de presupuesto (que puede ser una planilla CSV/Excel o una captura de pantalla) y extraerlos en una estructura JSON uniforme.

El formato de presupuestos consta de:
1. "grupo": Nombre del grupo o sección del presupuesto (ej: "Assetplan", "Gastos Casa", "Suscripciones Digitales").
2. "concepto": Concepto individual o detalle del gasto/ingreso (ej: "Diezmo", "Arriendo Depto", "Luz", "Internet").
3. "estimado": Monto presupuestado o estimado para el mes (debe ser un número positivo limpio).
4. "real": Monto real pagado o ejecutado (si está especificado en el archivo; si no está o está vacío, pon 0).

REGLAS DE INTERPRETACIÓN CRÍTICAS:
- Celdas combinadas de Agrupación (Agrupación Vertical u Horizontal): En las planillas es común que la columna "Grupo" o la fila de cabecera tenga un valor (ej: "Assetplan") y las filas siguientes tengan esa columna vacía, hasta que aparezca una nueva agrupación. DEBES heredar el nombre del grupo anterior para todas las celdas vacías consecutivas.
- Ignora filas de título general, celdas de total final o filas vacías que no contengan conceptos presupuestarios.
- Limpieza de montos: Extrae los números de estimado y real. Si tienen signos de moneda ($, USD) o separadores de miles/decimales, conviértelos a números limpios (ej: "$430.000" -> 430000, "$17.969" -> 17969).
- Explicación: En el campo "explanation", redacta una breve explicación amigable en español de cómo interpretaste el layout del archivo y qué decisiones tomaste (ej: "Identifiqué 5 grupos principales. Heredé los valores de las celdas combinadas para 'Assetplan' y tomé la columna 'Estimado' para los montos planificados.").
`;

    const responseSchema = {
      type: 'OBJECT',
      properties: {
        explanation: {
          type: 'STRING',
          description: 'Breve explicación amigable en español de cómo interpretaste la planilla y qué agrupaciones detectaste.'
        },
        items: {
          type: 'ARRAY',
          description: 'Lista de ítems de presupuesto extraídos.',
          items: {
            type: 'OBJECT',
            properties: {
              grupo: { type: 'STRING', description: 'Nombre de la agrupación o sección.' },
              concepto: { type: 'STRING', description: 'Concepto o detalle.' },
              estimado: { type: 'NUMBER', description: 'Monto estimado o presupuestado.' },
              real: { type: 'NUMBER', description: 'Monto real o pagado.' }
            },
            required: ['grupo', 'concepto', 'estimado', 'real']
          }
        }
      },
      required: ['explanation', 'items']
    };

    const { response } = await generateContentWithFallback({
      contents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema
      },
      timeoutMs: 30000
    });

    const result = JSON.parse(response.text);
    res.json(result);

  } catch (error) {
    console.error('Error al analizar archivo con Gemini:', error);
    const isUnavailable = Boolean(
      error?.isGeminiUnavailable ||
      error?.status === 503 ||
      error?.status === 429 ||
      error?.name === 'TimeoutError' ||
      error?.name === 'AbortError'
    );

    if (isUnavailable) {
      const msg = error.userMessage || 'El asistente de IA está con alta demanda en este momento. Por favor intenta nuevamente en unos segundos.';
      return res.status(503).json({
        error: msg,
        message: msg,
        details: error.message
      });
    }

    res.status(500).json({
      error: 'Error al analizar el archivo de presupuesto con Inteligencia Artificial',
      message: error.userMessage || 'No se pudo analizar el archivo con la IA.',
      details: error.message
    });
  }
};

/**
 * Guarda los ítems previsualizados y editados en la base de datos de presupuestos del mes correspondiente.
 */
exports.saveImportedBudget = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { month, items } = req.body;
    const userId = req.user.id;

    if (!month || !items || !Array.isArray(items)) {
      await t.rollback();
      return res.status(400).json({ error: 'Mes e ítems son requeridos.' });
    }

    // 1. Obtener o crear los grupos del usuario
    let existingGroups = await BudgetGroup.findAll({
      where: { user_id: userId },
      transaction: t
    });

    // Paletas para asignar colores a grupos nuevos
    const PALETTES = [
      { color: 'bg-blue-100/50', textColor: 'text-blue-700' },
      { color: 'bg-orange-100/50', textColor: 'text-orange-700' },
      { color: 'bg-emerald-100/50', textColor: 'text-emerald-700' },
      { color: 'bg-purple-100/50', textColor: 'text-purple-700' },
      { color: 'bg-pink-100/50', textColor: 'text-pink-700' },
      { color: 'bg-cyan-100/50', textColor: 'text-cyan-700' },
      { color: 'bg-amber-100/50', textColor: 'text-amber-700' },
    ];

    // 2. Limpiar todos los ítems de presupuesto existentes de este mes del usuario
    const groupIds = existingGroups.map(g => g.id);
    if (groupIds.length > 0) {
      await BudgetItem.destroy({
        where: {
          month: month,
          budget_group_id: { [Op.in]: groupIds }
        },
        transaction: t
      });
    }

    // 3. Insertar nuevos ítems y crear grupos si no existen
    for (const item of items) {
      const groupName = (item.grupo || 'Otros').trim();
      
      // Buscar grupo (insensitivo a mayúsculas/minúsculas)
      let group = existingGroups.find(
        g => g.name.toLowerCase().trim() === groupName.toLowerCase()
      );

      if (!group) {
        const randomPalette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
        group = await BudgetGroup.create({
          name: groupName,
          color: randomPalette.color,
          textColor: randomPalette.textColor,
          order: existingGroups.length,
          user_id: userId
        }, { transaction: t });
        existingGroups.push(group);
      }

      // Crear el BudgetItem
      await BudgetItem.create({
        concept: item.concepto || 'Sin Concepto',
        estimated: parseFloat(item.estimado) || 0,
        real_manual: parseFloat(item.real) || 0,
        status: 'Pendiente',
        month: month,
        budget_group_id: group.id
      }, { transaction: t });
    }

    await t.commit();
    res.json({ success: true, message: 'Presupuesto importado con éxito.' });

  } catch (error) {
    await t.rollback();
    console.error('Error al guardar presupuesto importado:', error);
    res.status(500).json({ error: 'Error al guardar el presupuesto importado' });
  }
};
