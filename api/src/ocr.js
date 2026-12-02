// Replaceable document-extraction adapter.
//
// OCR_PROVIDER:
//   none  (default) - no extraction; the photo is kept and the reviewer types
//                     the values beside it. Always available.
//   demo            - returns FICTIONAL proposed values so the review screen
//                     can be tested. It does not read the image.
//   http            - posts the image to an owner-approved handwriting service
//                     (OCR_ENDPOINT, OCR_API_KEY). Disabled unless
//                     OCR_PROVIDER_APPROVED=yes, because family register photos
//                     leave our storage. See docs/OPERATIONS.md#ocr.
//
// Every adapter returns:
//   { status: 'ok'|'unavailable'|'failed', provider, message,
//     values: <goat or coffee draft shape, partial>,
//     confidence: { 'days.0.morning': 0.42, ... },
//     regions: { 'days.0.morning': [x, y, w, h] fractions of the image } }

import { blankGoat, blankCoffee } from './domain/registers.js';

export async function extract({ type, imageBytes, contentType, hints }, env, fetchImpl = fetch) {
  const provider = env.OCR_PROVIDER || 'none';
  if (provider === 'none') {
    return { status: 'unavailable', provider, message: 'Automatic reading is not configured. Enter the values from the photo by hand.' };
  }
  if (provider === 'demo') return demoExtract(type, hints);
  if (provider === 'http') {
    if (env.OCR_PROVIDER_APPROVED !== 'yes') {
      return { status: 'unavailable', provider, message: 'The handwriting provider has not been approved by the owner yet. Enter values by hand.' };
    }
    try {
      const r = await fetchImpl(env.OCR_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': contentType || 'image/jpeg', authorization: `Bearer ${env.OCR_API_KEY}`, 'x-register-type': type },
        body: imageBytes,
      });
      if (!r.ok) return { status: 'failed', provider, message: `Provider returned ${r.status}. Enter values by hand.` };
      const body = await r.json();
      return { status: 'ok', provider, message: 'Values proposed by the handwriting provider. Check every field.', values: body.values || {}, confidence: body.confidence || {}, regions: body.regions || {} };
    } catch (e) {
      return { status: 'failed', provider, message: 'Could not reach the handwriting provider. Enter values by hand.' };
    }
  }
  return { status: 'unavailable', provider, message: `Unknown provider "${provider}".` };
}

function demoExtract(type, hints = {}) {
  const blurry = !!hints.blurry;
  const conf = {};
  const low = (p, c) => { conf[p] = blurry ? Math.min(c, 0.35) : c; };
  if (type === 'goat') {
    const g = blankGoat();
    g.herdOwner = 'kalinda'; low('herdOwner', 0.9);
    g.caretaker = 'Demo Caretaker'; low('caretaker', 0.55);
    g.openingStock = '24'; low('openingStock', 0.85);
    g.weekNumber = '48'; low('weekNumber', 0.8);
    g.year = '2026'; low('year', 0.95);
    const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
    const counts = [[24, 24], [24, 26], [26, 26], [26, 25], [25, 25], [25, 24], [24, 24]];
    g.days.forEach((d, i) => {
      d.date = dates[i]; low(`days.${i}.date`, 0.8);
      d.morning = String(counts[i][0]); low(`days.${i}.morning`, i === 3 ? 0.45 : 0.85);
      d.evening = String(counts[i][1]); low(`days.${i}.evening`, 0.85);
      for (const k of ['births', 'missing', 'deaths', 'moves']) { d[k] = 'NIL'; low(`days.${i}.${k}`, 0.75); }
      d.sig = 'present'; low(`days.${i}.sig`, 0.6);
    });
    g.days[1].births = '2'; g.days[1].birthIds = 'K-31, K-32'; g.days[1].birthMothers = [{ motherId: 'K-07', kids: 2 }];
    g.days[3].deaths = '1'; g.days[3].deathIds = 'K-12'; low('days.3.deathIds', 0.4);
    g.days[5].moves = '1'; g.days[5].moveIds = ''; low('days.5.moveIds', 0.2);
    g.summary = { opening: '24', births: '2', deaths: '1', sales: '1', missing: 'NIL', closing: '25' };
    for (const k of Object.keys(g.summary)) low(`summary.${k}`, 0.8);
    low('summary.closing', 0.5);
    g.observations = 'Demo: one kid weak on Thursday.'; low('observations', 0.4);
    g.verifier = { name: '', signature: '', date: '' };
    return { status: 'ok', provider: 'demo', message: 'DEMO extraction: these are fictional values, not read from your photo. Check every field against the image.', values: g, confidence: conf, regions: {} };
  }
  const c = blankCoffee();
  c.plot = 'Demo Block A'; low('plot', 0.7);
  c.checkedBy = 'Demo Checker'; low('checkedBy', 0.5);
  c.sections[0].month = '11'; c.sections[0].year = '2026'; low('sections.0.month', 0.9);
  c.sections[1].month = '12'; c.sections[1].year = '2026'; low('sections.1.month', 0.9);
  const fill = (s, r, date, total, healthy, diseased, dead) => {
    Object.assign(c.sections[s].rows[r], { checkDate: date, total: String(total), healthy: String(healthy), diseased: String(diseased), dead: String(dead), seedNeeded: String(dead), seedReplanted: 'NIL' });
    for (const k of ['checkDate', 'total', 'healthy', 'diseased', 'dead']) low(`sections.${s}.rows.${r}.${k}`, 0.8);
  };
  fill(0, 0, '2026-11-07', 400, 390, 8, 2);
  fill(0, 1, '2026-11-14', 400, 388, 9, 3);
  fill(0, 2, '2026-11-21', 400, 389, 8, 3);
  fill(0, 3, '2026-11-28', 400, 391, 6, 3);
  Object.assign(c.sections[0].rows[3], { herbQty: '2', herbUnit: 'L', herbDate: '2026-11-28', pestQty: '500', pestUnit: 'ml', pestDate: '', appDatesText: 'Omuddo – 28/11; Ebiwuka – 30/11' });
  low('sections.0.rows.3.pestDate', 0.3);
  fill(1, 0, '2026-12-05', 400, 392, 5, 3);
  low('sections.1.rows.0.diseased', 0.4);
  return { status: 'ok', provider: 'demo', message: 'DEMO extraction: these are fictional values, not read from your photo. Check every field against the image.', values: c, confidence: conf, regions: {} };
}
