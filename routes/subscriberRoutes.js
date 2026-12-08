const express = require('express');
const router = express.Router();
const {
  getAllSubscribers,
  createSubscriber,
  bulkImportSubscribers,
  bulkDeleteSubscribers,
  updateSubscriber,
  deleteSubscriber
} = require('../controllers/subscriberController');
const { verifyToken } = require('../middleware/auth');

router.get('/', verifyToken, getAllSubscribers);
router.post('/', verifyToken, createSubscriber);
router.post('/bulk-import', verifyToken, bulkImportSubscribers);
router.post('/bulk-delete', verifyToken, bulkDeleteSubscribers);
router.put('/:id', verifyToken, updateSubscriber);
router.delete('/:id', verifyToken, deleteSubscriber);

module.exports = router;