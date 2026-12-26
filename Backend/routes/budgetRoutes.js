const express = require('express');
const router = express.Router();
const budgetController = require('../controllers/budgetController');
const budgetImportController = require('../controllers/budgetImportController');
const multer = require('multer');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB
  }
});

router.get('/', budgetController.getBudget);
router.get('/groups', budgetController.getGroups);
router.post('/groups', budgetController.upsertGroup);
router.delete('/groups/:id', budgetController.deleteGroup);
router.post('/items', budgetController.upsertItem);
router.get('/items/history', budgetController.getItemHistory);
router.get('/items/:id/transactions', budgetController.getItemTransactions);
router.delete('/items/:id', budgetController.deleteItem);
router.post('/import', budgetController.importPreviousMonth);

// Nuevas rutas de Importación con IA
router.post('/analyze-file', upload.single('file'), budgetImportController.analyzeBudgetFile);
router.post('/save-imported', budgetImportController.saveImportedBudget);

module.exports = router;
