'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class CampaignOpen extends Model {
    static associate(models) {}
  }
  CampaignOpen.init({
    campaignId: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    subscriberId: {
      type: DataTypes.INTEGER,
      allowNull: false
    }
  }, {
    sequelize,
    modelName: 'CampaignOpen',
  });
  return CampaignOpen;
};