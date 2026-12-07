const { Transaction, Account, Category, sequelize } = require('../models');
const { Op } = require('sequelize');
const { checkAndNotifySpending } = require('../services/notificationService');

// GET /api/transactions/history/splits
const getSplitHistory = async (req, res) => {
  try {
    const { description } = req.query;
    if (!description) return res.status(400).json({ error: 'Description is required' });

    // Encontrar la transacción más reciente con esta descripción que fue dividida por el usuario actual
    const lastParent = await Transaction.findOne({
      where: { 
        original_description: description,
        is_split: true,
        user_id: req.user.id
      },
      order: [['date', 'DESC']]
    });

    if (!lastParent) return res.json([]);

    // Obtener sus hijos
    const children = await Transaction.findAll({
      where: { parent_id: lastParent.id, user_id: req.user.id }
    });

    res.json(children);
  } catch (error) {
    console.error('Error fetching split history:', error);
    res.status(500).json({ error: 'Error fetching split history' });
  }
};

// GET /api/transactions
const getTransactions = async (req, res) => {
  try {
    const { account_id, parent_id } = req.query;
    const whereClause = { user_id: req.user.id };
    if (account_id) {
      whereClause[Op.or] = [
        { account_id },
        { destination_account_id: account_id }
      ];
    }
    if (parent_id) whereClause.parent_id = parent_id;

    const transactions = await Transaction.findAll({
      where: whereClause,
      include: [
        { model: Account, as: 'account', attributes: ['id', 'name', 'type', 'currency'] },
        { model: Account, as: 'destinationAccount', attributes: ['id', 'name', 'type', 'currency'] },
        { model: Category, as: 'category' }
      ],
      order: [['date', 'DESC']]
    });

    res.json(transactions);
  } catch (error) {
    console.error('Error fetching transactions:', error);
    res.status(500).json({ 
      error: 'Error fetching transactions', 
      details: error.message
    });
  }
};

// POST /api/transactions
const createTransaction = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { 
      account_id, destination_account_id, amount, date, original_description, 
      custom_description, category_id, type 
    } = req.body;

    if (type === 'transferencia') {
      if (!account_id || !destination_account_id || !amount) {
        await t.rollback();
        return res.status(400).json({ error: 'Cuenta origen, cuenta destino y monto son obligatorios.' });
      }
      if (Number(account_id) === Number(destination_account_id)) {
        await t.rollback();
        return res.status(400).json({ error: 'La cuenta origen y destino deben ser diferentes.' });
      }

      const amountVal = Math.abs(parseFloat(amount));
      if (!amountVal || amountVal <= 0) {
        await t.rollback();
        return res.status(400).json({ error: 'El monto debe ser mayor a 0.' });
      }

      const originAccount = await Account.findOne({
        where: { id: account_id, user_id: req.user.id },
        transaction: t
      });
      const destAccount = await Account.findOne({
        where: { id: destination_account_id, user_id: req.user.id },
        transaction: t
      });

      if (!originAccount || !destAccount) {
        await t.rollback();
        return res.status(404).json({ error: 'Cuenta origen o destino no encontrada.' });
      }

      const desc = (custom_description || original_description || '').trim() || `Transferencia a ${destAccount.name}`;

      const newTransfer = await Transaction.create({
        account_id: originAccount.id,
        destination_account_id: destAccount.id,
        amount: amountVal,
        date: date || new Date(),
        original_description: desc,
        custom_description: desc,
        category_id: null,
        budget_month: null,
        type: 'transferencia',
        source: 'manual',
        user_id: req.user.id
      }, { transaction: t });

      await originAccount.update({ balance: parseFloat(originAccount.balance) - amountVal }, { transaction: t });
      await destAccount.update({ balance: parseFloat(destAccount.balance) + amountVal }, { transaction: t });

      await t.commit();

      const transferCreated = await Transaction.findByPk(newTransfer.id, {
        include: [
          { model: Account, as: 'account', attributes: ['id', 'name', 'type', 'currency'] },
          { model: Account, as: 'destinationAccount', attributes: ['id', 'name', 'type', 'currency'] },
          { model: Category, as: 'category' }
        ]
      });

      return res.status(201).json(transferCreated);
    }

    if (!account_id || !amount || !original_description || !type) {
      await t.rollback();
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // 1. Obtener la cuenta para validar y asegurar que pertenece al usuario
    const account = await Account.findOne({ 
      where: { id: account_id, user_id: req.user.id },
      transaction: t 
    });
    
    if (!account) {
      await t.rollback();
      return res.status(404).json({ error: 'Account not found or unauthorized' });
    }

    // 2. Crear la transacción asociada al usuario
    const newTransaction = await Transaction.create({
      account_id,
      destination_account_id: null,
      amount,
      date: date || new Date(),
      original_description,
      custom_description: custom_description || null,
      category_id: category_id || null,
      budget_month: req.body.budget_month || null,
      type, // 'ingreso' o 'gasto'
      source: 'manual', 
      user_id: req.user.id
    }, { transaction: t });

    // 3. Actualizar el saldo (balance) de la cuenta
    const amountVal = parseFloat(amount);
    let newBalance = parseFloat(account.balance);
    if (type === 'ingreso') {
      newBalance += amountVal;
    } else if (type === 'gasto') {
      newBalance -= Math.abs(amountVal); 
    }

    await account.update({ balance: newBalance }, { transaction: t });

    // 4. Confirmar todo
    await t.commit();

    // Traerlo con las relaciones listas para devolver al cliente
    const transactionCreated = await Transaction.findByPk(newTransaction.id, {
      include: [
        { model: Account, as: 'account', attributes: ['id', 'name', 'type', 'currency'] },
        { model: Account, as: 'destinationAccount', attributes: ['id', 'name', 'type', 'currency'] },
        { model: Category, as: 'category' }
      ]
    });

    // 5. Verificar presupuesto y notificar
    checkAndNotifySpending(req.user.id);

    res.status(201).json(transactionCreated);
  } catch (error) {
    await t.rollback();
    console.error('Error creating manual transaction:', error);
    res.status(500).json({ error: 'Error creating transaction' });
  }
};

// PUT /api/transactions/:id
const updateTransaction = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { custom_description, category_id, amount, date, type, account_id, destination_account_id, budget_month } = req.body;

    const transaction = await Transaction.findOne({
      where: { id, user_id: req.user.id },
      transaction: t
    });

    if (!transaction) {
      await t.rollback();
      return res.status(404).json({ error: 'Movimiento no encontrado o no autorizado' });
    }

    const oldAmount = Math.abs(parseFloat(transaction.amount));
    const newAmount = amount !== undefined ? Math.abs(parseFloat(amount)) : oldAmount;
    const oldType = transaction.type;
    const newType = type !== undefined ? type : oldType;
    const oldAccountId = transaction.account_id;
    const newAccountId = account_id !== undefined ? parseInt(account_id, 10) : oldAccountId;
    const oldDestId = transaction.destination_account_id;
    const newDestId = newType === 'transferencia'
      ? (destination_account_id !== undefined && destination_account_id !== null && destination_account_id !== ''
          ? parseInt(destination_account_id, 10)
          : oldDestId)
      : null;

    if (transaction.is_split && newType === 'transferencia') {
      await t.rollback();
      return res.status(400).json({ error: 'No puedes convertir un movimiento dividido en transferencia.' });
    }

    if (transaction.is_split && amount !== undefined && Math.abs(newAmount - oldAmount) > 0.01) {
      await t.rollback();
      return res.status(400).json({ error: 'No puedes modificar el monto de un movimiento dividido directamente. Edita sus divisiones.' });
    }

    if (newType === 'transferencia') {
      if (!newDestId) {
        await t.rollback();
        return res.status(400).json({ error: 'Debes indicar la cuenta destino de la transferencia.' });
      }
      if (newAccountId === newDestId) {
        await t.rollback();
        return res.status(400).json({ error: 'La cuenta origen y destino deben ser diferentes.' });
      }
    }

    // Validar cuentas nuevas
    if (newAccountId !== oldAccountId) {
      const originExists = await Account.findOne({
        where: { id: newAccountId, user_id: req.user.id },
        transaction: t
      });
      if (!originExists) {
        await t.rollback();
        return res.status(404).json({ error: 'La cuenta de origen no existe o no pertenece al usuario' });
      }
    }

    if (newType === 'transferencia' && newDestId !== oldDestId) {
      const destExists = await Account.findOne({
        where: { id: newDestId, user_id: req.user.id },
        transaction: t
      });
      if (!destExists) {
        await t.rollback();
        return res.status(404).json({ error: 'La cuenta de destino no existe o no pertenece al usuario' });
      }
    }

    // Ajustar saldos de forma atómica con deltas por cuenta (solo si NO es hija de split)
    if (!transaction.parent_id) {
      const deltas = new Map();
      const addDelta = (accId, delta) => {
        if (!accId || !delta) return;
        deltas.set(accId, (deltas.get(accId) || 0) + delta);
      };

      // Revertir efecto anterior
      if (oldType === 'ingreso') addDelta(oldAccountId, -oldAmount);
      else if (oldType === 'gasto') addDelta(oldAccountId, oldAmount);
      else if (oldType === 'transferencia') {
        addDelta(oldAccountId, oldAmount);
        addDelta(oldDestId, -oldAmount);
      }

      // Aplicar nuevo efecto
      if (newType === 'ingreso') addDelta(newAccountId, newAmount);
      else if (newType === 'gasto') addDelta(newAccountId, -newAmount);
      else if (newType === 'transferencia') {
        addDelta(newAccountId, -newAmount);
        addDelta(newDestId, newAmount);
      }

      for (const [accId, delta] of deltas.entries()) {
        if (Math.abs(delta) < 0.001) continue;
        const acc = await Account.findOne({
          where: { id: accId, user_id: req.user.id },
          transaction: t
        });
        if (acc) {
          await acc.update({ balance: parseFloat(acc.balance) + delta }, { transaction: t });
        }
      }
    }

    const updatedDate = date !== undefined ? date : transaction.date;

    await transaction.update({
      custom_description: custom_description !== undefined ? custom_description : transaction.custom_description,
      category_id: newType === 'transferencia' ? null : (category_id !== undefined ? category_id : transaction.category_id),
      budget_month: newType === 'transferencia' ? null : (budget_month !== undefined ? budget_month : transaction.budget_month),
      amount: newAmount,
      date: updatedDate,
      type: newType,
      account_id: newAccountId,
      destination_account_id: newDestId,
    }, { transaction: t });

    // Si es un padre dividido, propagar cuenta, fecha y tipo a las hijas
    if (transaction.is_split) {
      await Transaction.update(
        {
          account_id: newAccountId,
          date: updatedDate,
          type: newType
        },
        {
          where: { parent_id: transaction.id, user_id: req.user.id },
          transaction: t
        }
      );
    }

    await t.commit();

    const updatedWithRelations = await Transaction.findByPk(transaction.id, {
      include: [
        { model: Account, as: 'account', attributes: ['id', 'name', 'type', 'currency'] },
        { model: Account, as: 'destinationAccount', attributes: ['id', 'name', 'type', 'currency'] },
        { model: Category, as: 'category' }
      ]
    });

    if (newType !== 'transferencia') {
      checkAndNotifySpending(req.user.id);
    }

    res.json(updatedWithRelations);
  } catch (error) {
    await t.rollback();
    console.error('Error updating transaction:', error);
    res.status(500).json({ error: 'Error al actualizar el movimiento' });
  }
};

// DELETE /api/transactions/:id
const deleteTransaction = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const transaction = await Transaction.findOne({
      where: { id, user_id: req.user.id },
      transaction: t
    });

    if (!transaction) {
      await t.rollback();
      return res.status(404).json({ error: 'Movimiento no encontrado o no autorizado' });
    }

    if (transaction.parent_id) {
      // Hija de split: no altera el saldo de la cuenta
      const parentId = transaction.parent_id;
      await transaction.destroy({ transaction: t });

      const remainingChildren = await Transaction.count({
        where: { parent_id: parentId, user_id: req.user.id },
        transaction: t
      });
      if (remainingChildren === 0) {
        await Transaction.update(
          { is_split: false },
          { where: { id: parentId, user_id: req.user.id }, transaction: t }
        );
      }
    } else {
      const amountVal = Math.abs(parseFloat(transaction.amount));
      // Movimiento normal, transferencia o padre de split: revertir saldo
      const account = await Account.findOne({
        where: { id: transaction.account_id, user_id: req.user.id },
        transaction: t
      });

      if (account) {
        let newBalance = parseFloat(account.balance);

        if (transaction.type === 'ingreso') {
          newBalance -= amountVal;
        } else if (transaction.type === 'gasto' || transaction.type === 'transferencia') {
          newBalance += amountVal;
        }

        await account.update({ balance: newBalance }, { transaction: t });
      }

      if (transaction.type === 'transferencia' && transaction.destination_account_id) {
        const destAccount = await Account.findOne({
          where: { id: transaction.destination_account_id, user_id: req.user.id },
          transaction: t
        });
        if (destAccount) {
          await destAccount.update({ balance: parseFloat(destAccount.balance) - amountVal }, { transaction: t });
        }
      }

      if (transaction.is_split) {
        await Transaction.destroy({
          where: { parent_id: transaction.id, user_id: req.user.id },
          transaction: t
        });
      }

      await transaction.destroy({ transaction: t });
    }

    await t.commit();

    if (transaction.type !== 'transferencia') {
      checkAndNotifySpending(req.user.id);
    }

    res.json({ message: 'Movimiento eliminado correctamente' });
  } catch (error) {
    await t.rollback();
    console.error('Error deleting transaction:', error);
    res.status(500).json({ error: 'Error al eliminar el movimiento' });
  }
};

// POST /api/transactions/:id/split
const splitTransaction = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { splits } = req.body; 

    const parent = await Transaction.findOne({
      where: { id, user_id: req.user.id },
      transaction: t
    });
    
    if (!parent) {
      await t.rollback();
      return res.status(404).json({ error: 'Transaction not found or unauthorized' });
    }

    if (parent.type === 'transferencia') {
      await t.rollback();
      return res.status(400).json({ error: 'No se puede dividir una transferencia entre cuentas.' });
    }

    if (parent.is_split) {
      // Si ya estaba dividida, primero eliminamos las divisiones anteriores
      await Transaction.destroy({ where: { parent_id: id, user_id: req.user.id }, transaction: t });
    }

    // 1. Crear las nuevas sub-transacciones (hijos)
    const childrenData = splits.map(split => ({
      account_id: parent.account_id,
      amount: split.amount,
      date: parent.date, 
      original_description: parent.original_description,
      custom_description: split.custom_description || parent.custom_description,
      category_id: split.category_id || null,
      budget_month: split.budget_month || parent.budget_month,
      type: parent.type,
      source: 'manual', 
      parent_id: parent.id,
      is_split: false,
      user_id: req.user.id
    }));

    await Transaction.bulkCreate(childrenData, { transaction: t });

    // 2. Marcar al padre como dividido
    await parent.update({ is_split: true }, { transaction: t });

    await t.commit();

    res.json({ message: 'Transaction split successfully' });
  } catch (error) {
    await t.rollback();
    console.error('Error splitting transaction:', error);
    res.status(500).json({ error: 'Error splitting transaction' });
  }
};

module.exports = {
  getTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  splitTransaction,
  getSplitHistory
};
