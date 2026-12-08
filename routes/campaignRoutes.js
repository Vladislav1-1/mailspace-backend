const express = require('express');
const router = express.Router();
const {
  getAllCampaigns,
  getCampaignById,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  sendCampaignNow,
  trackOpen
} = require('../controllers/campaignController');
const { verifyToken } = require('../middleware/auth');

router.get('/track/:campaignId', trackOpen);
router.get('/track/:campaignId/:subscriberId', trackOpen);
router.get('/', getAllCampaigns);
router.post('/', verifyToken, createCampaign);
router.get('/:id', getCampaignById);
router.put('/:id', verifyToken, updateCampaign);
router.delete('/:id', verifyToken, deleteCampaign);
router.post('/:id/send', verifyToken, sendCampaignNow);

module.exports = router;