const bcrypt = require('bcryptjs');
const { Transaction, Account, Category, Setting, BudgetGroup, AiChatMessage, sequelize } = require('../models');
const { Op } = require('sequelize');

// GET /api/settings
const getSettings = async (req, res) => {
  try {
    const settings = await Setting.findAll({
      where: { user_id: req.user.id }
    });
    const rawMap = settings.reduce((acc, s) => {
      acc[s.key] = s.value;
      return acc;
    }, {});

    const hasPin = Boolean(rawMap.pin_lock_hash) || Boolean(rawMap.pin_lock_code);
    const result = { ...rawMap, has_pin: hasPin ? 'true' : 'false' };
    delete result.pin_lock_hash;
    delete result.pin_lock_code;

    res.json(result);
  } catch (error) {
    console.error('Error fetching settings:', error);
    res.status(500).json({ error: 'Error al obtener configuraciones' });
  }
};

// POST /api/settings
const updateSettings = async (req, res) => {
  try {
    const updates = req.body || {}; // { key: value, ... }

    if (updates.pin_lock_code !== undefined) {
      const rawPin = String(updates.pin_lock_code).trim();
      if (rawPin !== '') {
        if (!/^\d{4}$/.test(rawPin)) {
          return res.status(400).json({ error: 'El PIN debe tener exactamente 4 dígitos numéricos.' });
        }
        const hash = await bcrypt.hash(rawPin, 10);
        await Setting.upsert({
          key: 'pin_lock_hash',
          value: hash,
          user_id: req.user.id
        });
        await Setting.destroy({
          where: { key: 'pin_lock_code', user_id: req.user.id }
        });
      }
    }

    for (const [key, value] of Object.entries(updates)) {
      if (key === 'pin_lock_code' || key === 'pin_lock_hash' || key === 'has_pin') continue;
      await Setting.upsert({
        key,
        value: String(value),
        user_id: req.user.id
      });
    }
    res.json({ message: 'Configuraciones actualizadas con éxito' });
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(500).json({ error: 'Error al actualizar configuraciones' });
  }
};

// POST /api/settings/verify-pin
const verifyPin = async (req, res) => {
  try {
    const { pin } = req.body || {};
    if (!pin) {
      return res.status(400).json({ valid: false, error: 'PIN requerido.' });
    }

    const pinStr = String(pin);
    const hashRow = await Setting.findOne({
      where: { user_id: req.user.id, key: 'pin_lock_hash' }
    });

    if (hashRow && hashRow.value) {
      const valid = await bcrypt.compare(pinStr, hashRow.value);
      return res.json({ valid });
    }

    // Migración transparente desde PIN legacy en texto plano
    const legacyRow = await Setting.findOne({
      where: { user_id: req.user.id, key: 'pin_lock_code' }
    });

    if (legacyRow && legacyRow.value) {
      const valid = pinStr === String(legacyRow.value);
      if (valid) {
        const hash = await bcrypt.hash(pinStr, 10);
        await Setting.upsert({
          key: 'pin_lock_hash',
          value: hash,
          user_id: req.user.id
        });
        await legacyRow.destroy();
      }
      return res.json({ valid });
    }

    return res.json({ valid: false, noPinConfigured: true });
  } catch (error) {
    console.error('Error verifying PIN:', error);
    res.status(500).json({ valid: false, error: 'Error al verificar PIN' });
  }
};

// DELETE /api/settings/reset
const resetAllData = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    // Eliminar solo los datos vinculados al usuario autenticado
    await Transaction.destroy({ where: { user_id: req.user.id }, transaction: t });
    await Account.destroy({ where: { user_id: req.user.id }, transaction: t });
    await Category.destroy({ where: { user_id: req.user.id }, transaction: t });
    await BudgetGroup.destroy({ where: { user_id: req.user.id }, transaction: t });
    await Setting.destroy({ where: { user_id: req.user.id }, transaction: t });
    await AiChatMessage.destroy({ where: { user_id: req.user.id }, transaction: t });

    await t.commit();
    res.json({ message: 'Todos tus datos han sido restablecidos a cero.' });
  } catch (error) {
    await t.rollback();
    console.error('Error resetting database:', error);
    res.status(500).json({ error: 'Error al resetear la base de datos' });
  }
};

// POST /api/settings/delete-by-date
const deleteTransactionsByDate = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { startDate, endDate } = req.body;
    if (!startDate || !endDate) {
      await t.rollback();
      return res.status(400).json({ error: 'Se requieren ambas fechas.' });
    }

    // Obtenemos los gastos dentro del rango vinculados al usuario
    const transactions = await Transaction.findAll({
      where: {
        user_id: req.user.id,
        date: {
          [Op.between]: [new Date(startDate + 'T00:00:00'), new Date(endDate + 'T23:59:59.999')]
        }
      },
      transaction: t
    });

    if (transactions.length === 0) {
      await t.rollback();
      return res.status(404).json({ message: 'No se encontraron movimientos en este rango de fechas.' });
    }

    // Ajustar saldos de las cuentas del usuario (solo para padres o movimientos normales)
    for (const tx of transactions) {
      if (!tx.parent_id) {
        const amountVal = Math.abs(parseFloat(tx.amount));
        if (tx.account_id) {
          const account = await Account.findOne({
            where: { id: tx.account_id, user_id: req.user.id },
            transaction: t
          });
          if (account) {
            let newBalance = parseFloat(account.balance);
            if (tx.type === 'ingreso') {
              newBalance -= amountVal;
            } else if (tx.type === 'gasto' || tx.type === 'transferencia') {
              newBalance += amountVal;
            }
            await account.update({ balance: newBalance }, { transaction: t });
          }
        }
        if (tx.type === 'transferencia' && tx.destination_account_id) {
          const destAccount = await Account.findOne({
            where: { id: tx.destination_account_id, user_id: req.user.id },
            transaction: t
          });
          if (destAccount) {
            await destAccount.update({ balance: parseFloat(destAccount.balance) - amountVal }, { transaction: t });
          }
        }
      }

      if (tx.is_split) {
        await Transaction.destroy({
          where: { parent_id: tx.id, user_id: req.user.id },
          transaction: t
        });
      }
      await tx.destroy({ transaction: t });
    }

    await t.commit();
    res.json({ message: `Se eliminaron ${transactions.length} movimientos y se reajustaron los saldos de las cuentas correctamente.` });
  } catch (error) {
    await t.rollback();
    console.error('Error deleting transactions by date:', error);
    res.status(500).json({ error: 'Error al eliminar movimientos por fecha' });
  }
};

module.exports = {
  getSettings,
  updateSettings,
  verifyPin,
  resetAllData,
  deleteTransactionsByDate
};
