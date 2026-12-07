const { Account, Transaction, sequelize } = require('../models');

// GET /api/accounts
const getAccounts = async (req, res) => {
  try {
    const accounts = await Account.findAll({
      where: { user_id: req.user.id }
    });
    res.json(accounts);
  } catch (error) {
    console.error('Error fetching accounts:', error);
    res.status(500).json({ error: 'Error fetching accounts' });
  }
};

// POST /api/accounts
const createAccount = async (req, res) => {
  try {
    const { name, currency, type, balance } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'El nombre de la cuenta es requerido.' });
    }

    const account = await Account.create({
      name: name.trim(),
      balance: balance || 0.00,
      currency: currency || 'CLP',
      type: type || 'manual',
      user_id: req.user.id
    });

    res.status(201).json(account);
  } catch (error) {
    console.error('Error creating account:', error);
    res.status(500).json({ error: 'Error creating account' });
  }
};

// PUT /api/accounts/:id
const updateAccount = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, balance } = req.body;

    const account = await Account.findOne({
      where: { id, user_id: req.user.id }
    });

    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada o no autorizada' });

    account.name = name || account.name;
    if (balance !== undefined) {
      account.balance = balance;
    }

    await account.save();
    res.json(account);
  } catch (error) {
    console.error('Error updating account:', error);
    res.status(500).json({ error: 'Error updating account' });
  }
};

// DELETE /api/accounts/:id
const deleteAccount = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;

    const account = await Account.findOne({
      where: { id, user_id: req.user.id },
      transaction: t
    });

    if (!account) {
      await t.rollback();
      return res.status(404).json({ error: 'Cuenta no encontrada o no autorizada' });
    }

    await Transaction.update(
      { destination_account_id: null },
      { where: { destination_account_id: id, user_id: req.user.id }, transaction: t }
    );

    await Transaction.destroy({
      where: { account_id: id, user_id: req.user.id },
      transaction: t
    });

    await account.destroy({ transaction: t });
    await t.commit();
    res.json({ message: 'Cuenta y transacciones eliminadas correctamente' });
  } catch (error) {
    await t.rollback();
    console.error('Error deleting account:', error);
    res.status(500).json({ error: 'Error al eliminar la cuenta' });
  }
};

module.exports = {
  getAccounts,
  createAccount,
  updateAccount,
  deleteAccount
};
