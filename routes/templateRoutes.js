const express = require('express');
const router = express.Router();
const {
  getAllTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate
} = require('../controllers/templateController');
const { verifyToken } = require('../middleware/auth');

router.get('/', getAllTemplates);
router.post('/', verifyToken, createTemplate);
router.put('/:id', verifyToken, updateTemplate);
router.delete('/:id', verifyToken, deleteTemplate);

module.exports = router;