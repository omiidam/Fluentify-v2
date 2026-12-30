'use strict';

const orchestrator = require('./orchestrator');
const confirm = require('./confirm');
const registry = require('./tools/registry');
const executor = require('./tools/executor');
const data = require('./tools/data');
const navigation = require('./tools/navigation');
const capabilities = require('./capabilities');

module.exports = {
  run: orchestrator.run,
  detectIntent: orchestrator.detectIntent,
  handleConfirmationMessage: orchestrator.handleConfirmationMessage,
  enabled: orchestrator.enabled,
  maxRounds: orchestrator.maxRounds,
  confirm,
  registry,
  executor,
  data,
  navigation,
  capabilities,
};
