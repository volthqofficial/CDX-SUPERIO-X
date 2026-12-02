/**
 * overview-data.js — Proveedor de datos.
 * Simula la respuesta de una API con datos que respetan el contrato.
 */

export async function fetchOverviewData(mode) {
  // Simulamos latencia de red
  await new Promise(r => setTimeout(r, 300));

  if (mode === 'you') {
    return {
      models: [
        {
          id: 'prv-01', name: 'CDX-Sentinel-v2', provider: 'Internal', version: 'v2.1',
          metrics: {
            accuracy: { value: 94.2, unit: '%', sourceType: 'cdx_measured', verified: true },
            latency: { value: 310, unit: 'ms', sourceType: 'cdx_measured', verified: true },
            cost: { value: 0.012, unit: '$', sourceType: 'user_submitted', verified: false },
            usage: { value: 1250000, unit: 'req', sourceType: 'cdx_measured', verified: true }
          }
        },
        {
          id: 'prv-02', name: 'CDX-Sentinel-v1', provider: 'Internal', version: 'v1.0',
          metrics: {
            accuracy: { value: 88.5, unit: '%', sourceType: 'cdx_measured', verified: true },
            latency: { value: 450, unit: 'ms', sourceType: 'cdx_measured', verified: true },
            cost: { value: 0.018, unit: '$', sourceType: 'user_submitted', verified: false },
            usage: { value: 850000, unit: 'req', sourceType: 'cdx_measured', verified: true }
          }
        }
      ]
    };
  }

  // WORLD mode
  return {
    models: [
      {
        id: 'gpt-4o', name: 'GPT-4o', provider: 'OpenAI', version: 'latest',
        metrics: {
          accuracy: { value: 91.4, unit: '%', sourceType: 'third_party', verified: true },
          latency: { value: 280, unit: 'ms', sourceType: 'third_party', verified: true },
          cost: { value: 0.005, unit: '$', sourceType: 'provider_reported', verified: false }
        }
      },
      {
        id: 'claude-3-5', name: 'Claude 3.5 Sonnet', provider: 'Anthropic', version: 'latest',
        metrics: {
          accuracy: { value: 92.8, unit: '%', sourceType: 'third_party', verified: true },
          latency: { value: 340, unit: 'ms', sourceType: 'third_party', verified: true },
          cost: { value: 0.003, unit: '$', sourceType: 'provider_reported', verified: false }
        }
      }
    ]
  };
}