import { describe, expect, it } from 'vitest';
import { stripText } from '../eval/strip.js';

describe('stripText', () => {
  it('removes status codes and status phrases but keeps quantities', () => {
    expect(stripText('En validant j\'ai eu une page avec « 503 Service Unavailable ». On a 500 commandes.')).toBe(
      "En validant j'ai eu une page avec [...]. On a 500 commandes.",
    );
    expect(stripText('GLS returns HTTP 502 since 9am')).toBe('GLS returns since 9am');
    expect(stripText('erreur 403 sur le portail')).toBe('erreur sur le portail');
    expect(stripText('on a un 503 depuis ce matin, 400 g par colis')).toBe('on a un depuis ce matin, 400 g par colis');
  });
  it('removes quoted error messages but not French apostrophes', () => {
    expect(stripText("J'ai le message 'parcel list invalid'. C'est treize colis.")).toBe("J'ai le message [...]. C'est treize colis.");
    expect(stripText('Error: "Sender EORI missing" on every US label')).toBe('Error: [...] on every US label');
  });
  it('removes machine codes, JSON error blocks and pasted lines', () => {
    expect(stripText('Rejected with EORI_REQUIRED_DDP, see below')).toBe('Rejected with , see below'.replace(' ,', ','));
    expect(stripText('Response {"code": "E42", "message": "phone invalid"} again')).toBe('Response again');
    const pasted = 'Labels fail for DPD.\n{\n  "status": 422,\n  "error": "too many parcels"\n}\n    at Tms.label (tms.js:10)\nPlease help';
    expect(stripText(pasted)).toBe('Labels fail for DPD.\nPlease help');
  });
  it('leaves plain symptom text alone', () => {
    const s = 'Encore les USA en Colissimo avec taxes payées. Ça ne veut rien savoir.';
    expect(stripText(s)).toBe(s);
  });
});
