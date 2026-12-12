'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Template extends Model {
    static associate(models) {}
  }
  Template.init({
    slug: {
      type: DataTypes.STRING,
      allowNull: true
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false
    },
    category: {
      type: DataTypes.STRING,
      defaultValue: 'marketing'
    },
    htmlContent: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    isPublic: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    isSystem: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    authorName: {
      type: DataTypes.STRING,
      allowNull: true
    },
    authorEmail: {
      type: DataTypes.STRING,
      allowNull: false
    }
  }, {
    sequelize,
    modelName: 'Template',
  });
  return Template;
};