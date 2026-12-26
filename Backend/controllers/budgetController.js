const { Account, BudgetGroup, BudgetItem, Category, Transaction, sequelize } = require('../models');
const { Op } = require('sequelize');

const normalizeText = (str) =>
  (str || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Convierte "LUZ, ENEL, GASTOS COMUNES" en regex de palabras/frases completas insensibles a tildes
const parseKeywords = (keywordStr) => {
  if (!keywordStr || typeof keywordStr !== 'string') return [];
  return keywordStr
    .split(',')
    .map((k) => normalizeText(k).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((k) => {
      const pattern = k
        .split(' ')
        .map(escapeRegex)
        .join('\\s+');
      return new RegExp(`(?<![a-z0-9ñ])${pattern}(?![a-z0-9ñ])`);
    });
};

const matchesAnyKeyword = (tx, keywordRegexes) => {
  const orig = normalizeText(tx.original_description).replace(/\s+/g, ' ');
  const custom = normalizeText(tx.custom_description).replace(/\s+/g, ' ');
  return keywordRegexes.some((rx) => rx.test(orig) || rx.test(custom));
};

// Helper para calcular el monto real (y opcionalmente listar los movimientos exactos que lo componen)
const getItemRealDetails = async (item, userId, { includeRelations = false } = {}) => {
  if (!item.categories || item.categories.length === 0) {
    return {
      realAmount: parseFloat(item.real_manual || 0),
      isManual: true,
      totalGastos: 0,
      totalIngresos: 0,
      transactions: []
    };
  }

  const categoryIds = item.categories.map(c => c.id);
  const [year, monthNum] = item.month.split('-').map(Number);
  const startOfMonth = new Date(Date.UTC(year, monthNum - 1, 1, 0, 0, 0, 0));
  const endOfMonth = new Date(Date.UTC(year, monthNum, 0, 23, 59, 59, 999));

  const monthFilter = {
    [Op.or]: [
      { budget_month: item.month },
      {
        [Op.and]: [
          { budget_month: { [Op.or]: [null, ''] } },
          { date: { [Op.between]: [startOfMonth, endOfMonth] } }
        ]
      }
    ]
  };

  const whereClause = {
    user_id: userId, // Aislar transacción por usuario
    category_id: { [Op.in]: categoryIds },
    is_split: false, // Ignorar el "padre" de una división
    type: { [Op.ne]: 'transferencia' },
    [Op.and]: [monthFilter]
  };

  const queryOptions = {
    attributes: includeRelations
      ? ['id', 'amount', 'date', 'original_description', 'custom_description', 'type', 'budget_month', 'parent_id', 'account_id', 'category_id', 'createdAt']
      : ['amount', 'type', 'original_description', 'custom_description'],
    where: whereClause
  };

  if (includeRelations) {
    queryOptions.include = [
      { model: Account, as: 'account', attributes: ['id', 'name'] },
      { model: Category, as: 'category', attributes: ['id', 'name', 'color'] }
    ];
    queryOptions.order = [['date', 'DESC'], ['id', 'DESC']];
  }

  const transactions = await Transaction.findAll(queryOptions);

  const keywordRegexes = parseKeywords(item.keyword);
  const matchedTransactions = keywordRegexes.length > 0
    ? transactions.filter((tx) => matchesAnyKeyword(tx, keywordRegexes))
    : transactions;

  let totalGastos = 0;
  let totalIngresos = 0;
  for (const tx of matchedTransactions) {
    const val = Math.abs(parseFloat(tx.amount) || 0);
    if (tx.type === 'ingreso') totalIngresos += val;
    else totalGastos += val;
  }
  const realAmount = totalGastos > 0 ? Math.max(0, totalGastos - totalIngresos) : totalIngresos;

  return {
    realAmount,
    isManual: false,
    totalGastos,
    totalIngresos,
    transactions: matchedTransactions
  };
};

// Helper para calcular el monto real de un item para un usuario específico
const calculateRealAmount = async (item, userId) => {
  const { realAmount } = await getItemRealDetails(item, userId);
  return realAmount;
};

// Obtener todo el presupuesto de un mes del usuario
exports.getBudget = async (req, res) => {
  try {
    const { month } = req.query; // YYYY-MM
    if (!month) return res.status(400).json({ error: 'Mes es requerido' });

    // Filtrar grupos que pertenezcan al usuario autenticado
    const groups = await BudgetGroup.findAll({
      where: { user_id: req.user.id },
      order: [['order', 'ASC']],
      include: [
        {
          model: BudgetItem,
          as: 'items',
          where: { month },
          required: false,
          include: [{ model: Category, as: 'categories' }]
        }
      ]
    });

    const processedGroups = await Promise.all(groups.map(async (group) => {
      const plainGroup = group.get({ plain: true });
      
      plainGroup.items = await Promise.all(plainGroup.items.map(async (item) => {
        const realAmount = await calculateRealAmount(item, req.user.id);
        const reachedGoal = (realAmount >= item.estimated && item.estimated > 0);
        const effectiveStatus = reachedGoal ? 'Pagado' : item.status;
        
        return {
          ...item,
          real: realAmount,
          status: effectiveStatus,
          isAutoPaid: reachedGoal,
          is_optional: Boolean(item.is_optional)
        };
      }));

      return plainGroup;
    }));

    res.json(processedGroups);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener el presupuesto' });
  }
};

// Obtener historial de un item
exports.getItemHistory = async (req, res) => {
  try {
    const { concept, budget_group_id } = req.query;
    if (!concept || !budget_group_id) {
       return res.status(400).json({ error: 'Concept y budget_group_id son requeridos' });
    }

    // Verificar propiedad del grupo
    const group = await BudgetGroup.findOne({
      where: { id: budget_group_id, user_id: req.user.id }
    });
    if (!group) return res.status(403).json({ error: 'Acceso no autorizado a este grupo' });

    const items = await BudgetItem.findAll({
      where: { concept, budget_group_id },
      order: [['month', 'ASC']],
      include: [{ model: Category, as: 'categories' }]
    });

    const history = await Promise.all(items.map(async (item) => {
      const realAmount = await calculateRealAmount(item, req.user.id);
      return { 
        month: item.month, 
        estimated: parseFloat(item.estimated), 
        real: realAmount 
      };
    }));

    res.json(history);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener el historial' });
  }
};

// Obtener los movimientos exactos que suman al monto real de un item
exports.getItemTransactions = async (req, res) => {
  try {
    const { id } = req.params;

    const item = await BudgetItem.findOne({
      where: { id },
      include: [
        {
          model: BudgetGroup,
          as: 'group',
          where: { user_id: req.user.id },
          attributes: ['id', 'name', 'color', 'textColor']
        },
        {
          model: Category,
          as: 'categories',
          attributes: ['id', 'name']
        }
      ]
    });

    if (!item) {
      return res.status(404).json({ error: 'Concepto de presupuesto no encontrado o no autorizado' });
    }

    const plainItem = item.get({ plain: true });
    const {
      realAmount,
      isManual,
      totalGastos,
      totalIngresos,
      transactions
    } = await getItemRealDetails(plainItem, req.user.id, { includeRelations: true });

    res.json({
      item: {
        id: plainItem.id,
        concept: plainItem.concept,
        month: plainItem.month,
        estimated: parseFloat(plainItem.estimated || 0),
        real: realAmount,
        real_manual: parseFloat(plainItem.real_manual || 0),
        keyword: plainItem.keyword || null,
        is_optional: Boolean(plainItem.is_optional),
        group: plainItem.group || null,
        categories: plainItem.categories || []
      },
      isManual,
      summary: {
        count: transactions.length,
        totalGastos,
        totalIngresos,
        real: realAmount
      },
      transactions
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los movimientos del concepto' });
  }
};

// Crear/Editar Grupo
exports.upsertGroup = async (req, res) => {
  try {
    const { id, name, color, textColor, order } = req.body;
    let group;
    if (id) {
      group = await BudgetGroup.findOne({
        where: { id, user_id: req.user.id }
      });
      if (group) {
        await group.update({ name, color, textColor, order });
      } else {
        return res.status(404).json({ error: 'Grupo no encontrado o no autorizado' });
      }
    } else {
      group = await BudgetGroup.create({ 
        name, 
        color, 
        textColor, 
        order,
        user_id: req.user.id 
      });
    }
    res.json(group);
  } catch (error) {
    res.status(500).json({ error: 'Error al guardar el grupo' });
  }
};

// Crear/Editar Item
exports.upsertItem = async (req, res) => {
    const t = await sequelize.transaction();
    try {
      const { id, concept, budget_group_id, estimated, real_manual, status, month, keyword, category_ids, notes, is_optional } = req.body;
      
      // Validar que el grupo pertenece al usuario
      const group = await BudgetGroup.findOne({
        where: { id: budget_group_id, user_id: req.user.id },
        transaction: t
      });
      if (!group) {
        await t.rollback();
        return res.status(403).json({ error: 'El grupo de presupuesto especificado no pertenece a este usuario.' });
      }

      let item;
      if (id) {
        item = await BudgetItem.findOne({
          where: { id },
          include: [{ model: BudgetGroup, as: 'group', where: { user_id: req.user.id } }],
          transaction: t
        });
        if (item) {
          await item.update({
            concept,
            budget_group_id,
            estimated,
            real_manual,
            status,
            month,
            keyword,
            notes,
            is_optional: is_optional !== undefined ? Boolean(is_optional) : item.is_optional
          }, { transaction: t });
        } else {
          await t.rollback();
          return res.status(404).json({ error: 'Item no encontrado o no autorizado.' });
        }
      } else {
        item = await BudgetItem.create({
          concept,
          budget_group_id,
          estimated,
          real_manual,
          status,
          month,
          keyword,
          notes,
          is_optional: Boolean(is_optional)
        }, { transaction: t });
      }
  
      if (category_ids) {
        // Asegurar que las categorías pertenecen al usuario
        const categories = await Category.findAll({
          where: { id: category_ids, user_id: req.user.id },
          transaction: t
        });
        const matchedCategoryIds = categories.map(c => c.id);
        await item.setCategories(matchedCategoryIds, { transaction: t });
      }
  
      await t.commit();
      res.json(item);
    } catch (error) {
      await t.rollback();
      console.error(error);
      res.status(500).json({ error: 'Error al guardar el item' });
    }
};

// Eliminar Item
exports.deleteItem = async (req, res) => {
  try {
    const { id } = req.params;
    
    // Verificar que el item pertenece a un grupo del usuario
    const item = await BudgetItem.findOne({
      where: { id },
      include: [{ model: BudgetGroup, as: 'group', where: { user_id: req.user.id } }]
    });

    if (!item) {
      return res.status(404).json({ error: 'Item no encontrado o no autorizado' });
    }

    await item.destroy();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar el item' });
  }
};

// Eliminar Grupo (y sus items)
exports.deleteGroup = async (req, res) => {
  try {
    const { id } = req.params;
    
    const group = await BudgetGroup.findOne({
      where: { id, user_id: req.user.id }
    });

    if (!group) {
      return res.status(404).json({ error: 'Grupo no encontrado o no autorizado' });
    }

    await group.destroy(); // onDelete: 'CASCADE' eliminará los items
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar el grupo' });
  }
};

// Importar de mes anterior
exports.importPreviousMonth = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { currentMonth, previousMonth } = req.body;
    
    // Obtener estructura del mes anterior que pertenezca a este usuario
    const prevItems = await BudgetItem.findAll({
      where: { month: previousMonth },
      include: [
        { 
          model: BudgetGroup, 
          as: 'group', 
          where: { user_id: req.user.id } 
        },
        { 
          model: Category, 
          as: 'categories' 
        }
      ],
      transaction: t
    });

    const existingItems = await BudgetItem.findAll({
      where: { month: currentMonth },
      include: [{
        model: BudgetGroup,
        as: 'group',
        where: { user_id: req.user.id },
        attributes: ['id']
      }],
      transaction: t
    });

    const existingKeys = new Set(
      existingItems.map(it => `${it.budget_group_id}|${(it.concept || '').trim().toLowerCase()}`)
    );

    let importedCount = 0;
    let skippedCount = 0;

    for (const item of prevItems) {
      const key = `${item.budget_group_id}|${(item.concept || '').trim().toLowerCase()}`;
      if (existingKeys.has(key)) {
        skippedCount++;
        continue;
      }

      const newItem = await BudgetItem.create({
        concept: item.concept,
        estimated: item.estimated,
        real_manual: 0,
        status: 'Pendiente',
        month: currentMonth,
        keyword: item.keyword,
        notes: item.notes,
        is_optional: Boolean(item.is_optional),
        budget_group_id: item.budget_group_id
      }, { transaction: t });

      if (item.categories && item.categories.length > 0) {
        await newItem.setCategories(item.categories.map(c => c.id), { transaction: t });
      }
      existingKeys.add(key);
      importedCount++;
    }

    await t.commit();
    res.json({ success: true, importedCount, skippedCount });
  } catch (error) {
    await t.rollback();
    console.error(error);
    res.status(500).json({ error: 'Error al importar meses' });
  }
};

// Obtener todos los grupos de presupuesto con el conteo de items asociados
exports.getGroups = async (req, res) => {
  try {
    const groups = await BudgetGroup.findAll({
      where: { user_id: req.user.id },
      order: [['order', 'ASC']],
      include: [{
        model: BudgetItem,
        as: 'items',
        attributes: ['id']
      }]
    });

    const result = groups.map(g => {
      const plain = g.get({ plain: true });
      plain.itemsCount = plain.items ? plain.items.length : 0;
      delete plain.items;
      return plain;
    });

    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los grupos' });
  }
};
