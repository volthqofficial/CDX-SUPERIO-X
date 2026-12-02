/**
 * overview-contracts.js — Schemas y constantes para la integridad de datos.
 * Aísla la estructura de los datos de la lógica de negocio.
 */

export const INTEGRITY_LEVELS = Object.freeze({
  CDX_MEASURED: 'cdx_measured',
  THIRD_PARTY: 'third_party',
  PROVIDER_REPORTED: 'provider_reported',
  USER_SUBMITTED: 'user_submitted'
});

/**
 * @typedef {Object} MetricValue
 * @property {number} value
 * @property {string} unit - '%', 'ms', '$', 't/s'
 * @property {string} sourceType - INTEGRITY_LEVELS
 * @property {string} measuredAt
 * @property {boolean} verified
 */

/**
 * @typedef {Object} AIModel
 * @property {string} id
 * @property {string} name
 * @property {string} provider
 * @property {Object.<string, MetricValue>} metrics
 * @property {string} version
 * @property {boolean} isPrivate
 */

export const MOCK_CONTRACT = Object.freeze({
  version: '1.0.0',
  entities: ['model', 'benchmark', 'metric']
});