const express = require('express');
const inventoryController = require('../controllers/inventoryController');
const { protect, restrictTo } = require('../middleware/auth');

const router = express.Router();

router.use(protect, restrictTo('admin'));

router.get('/logs', inventoryController.getInventoryLogs);
router.get('/low-stock', inventoryController.getLowStockItems);

module.exports = router;
