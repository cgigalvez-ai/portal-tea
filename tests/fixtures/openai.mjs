export function identified(value, page = null) {
  return { value, status: 'identified', confidence: 'high', page };
}
export const unknown = () => ({
  value: null,
  status: 'not_identified',
  confidence: null,
  page: null,
});
/** Synthetic observations only. Never calls a network or reads owner credentials. */
export function openAIExtraction(slot, page = null) {
  const fields =
    slot === 'certificate' || slot === 'factory'
      ? {
          documentType: identified(
            slot === 'factory' ? 'factory_certificate' : 'operability_certificate',
            page,
          ),
          brand: identified('JLG', page),
          models: identified(['450AJ'], page),
          serial: identified('000123-O', page),
          ...(slot === 'certificate'
            ? {
                inspectedOn: unknown(),
                issuedOn: identified('2026-10-01', page),
                expiresOn: identified('2027-10-01', page),
                capacityValue: unknown(),
                capacityUnit: unknown(),
                heightValue: unknown(),
                heightUnit: unknown(),
              }
            : {}),
          legible: identified(true, page),
        }
      : slot === 'manual'
        ? {
            documentType: identified('manufacturer_manual', page),
            brand: identified('JLG', page),
            models: identified(['450AJ', '510AJ'], page),
            serialRangeStart: unknown(),
            serialRangeEnd: unknown(),
            legible: identified(true, page),
          }
        : slot === 'manual-photo'
          ? {
              legible: identified(true),
              showsPhysicalManual: identified(true),
              showsEquipmentContext: identified(true),
              showsManualOnEquipment: identified(true),
            }
          : {
              legible: identified(true),
              showsPempBasket: identified(true),
              showsAccess: identified(true),
              showsDoor: identified(true),
            };
  return { fields, issues: [], explanation: 'Evidencia sintética identificable.' };
}
export function openAIResponse(extraction, extra = {}) {
  return {
    id: `resp_${crypto.randomUUID()}`,
    model: 'gpt-6.1-terra',
    service_tier: 'default',
    status: 'completed',
    usage: {
      input_tokens: 1000,
      output_tokens: 100,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
    },
    output: [
      {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: JSON.stringify(extraction) }],
      },
    ],
    ...extra,
  };
}
export const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
