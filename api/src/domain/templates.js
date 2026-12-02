// Where each field sits on the paper forms, as fractions of the page
// (measured from LUKOOLA_MS (1).pdf and LUKOOLA_COFFEE.pdf, A4 landscape).
// Used to highlight the originating row or cell on a photo that was cropped to
// the page edges. An OCR provider may return its own, more exact, boxes.

const W = 1052;
const H = 744;
const box = (x0, y0, x1, y1) => [x0 / W, y0 / H, (x1 - x0) / W, (y1 - y0) / H];

const GOAT_COLS = { date: [30, 118], morning: [118, 205], evening: [205, 290], births: [290, 447], birthIds: [290, 447], birthMothers: [290, 447], missing: [447, 605], missingIds: [447, 605], deaths: [605, 762], deathIds: [605, 762], moves: [762, 919], moveIds: [762, 919], moveType: [762, 919], sig: [919, 1020] };
const GOAT_SUMMARY = { opening: [60, 165], births: [225, 330], deaths: [390, 495], sales: [555, 660], missing: [720, 825], closing: [885, 990] };

const COFFEE_COLS = { checkDate: [68, 148], total: [148, 216], healthy: [216, 288], diseased: [288, 356], dead: [356, 418], seedNeeded: [418, 490], seedReplanted: [490, 566], herbQty: [566, 662], herbUnit: [566, 662], herbDate: [760, 849], pestQty: [662, 760], pestUnit: [662, 760], pestDate: [760, 849], appDatesText: [760, 849], notes: [849, 1023] };
const COFFEE_SECTION_ROWS_TOP = [162, 460];
const COFFEE_ROW_H = 42.5;

export function regionFor(type, path) {
  const p = path.split('.');
  if (type === 'goat') {
    if (p[0] === 'days') {
      const y0 = 180 + Number(p[1]) * 37.7;
      const col = GOAT_COLS[p[2]] || [30, 1020];
      return box(col[0], y0, col[1], y0 + 37.7);
    }
    if (p[0] === 'summary') { const c = GOAT_SUMMARY[p[1]] || [30, 1020]; return box(c[0], 480, c[1], 522); }
    if (p[0] === 'observations') return box(30, 528, 1020, 590);
    if (p[0] === 'verifier') return p[1] === 'name' ? box(30, 592, 265, 632) : p[1] === 'signature' ? box(360, 592, 560, 632) : box(694, 592, 822, 632);
    if (p[0] === 'herdOwner' || p[0] === 'herdOwnerOther') return box(220, 75, 830, 95);
    if (p[0] === 'caretaker') return box(30, 95, 265, 135);
    if (p[0] === 'openingStock') return box(360, 95, 490, 135);
    if (p[0] === 'weekNumber' || p[0] === 'year') return box(694, 95, 786, 135);
    return null;
  }
  if (type === 'coffee') {
    if (p[0] === 'farm') return box(25, 62, 335, 82);
    if (p[0] === 'plot') return box(358, 62, 665, 82);
    if (p[0] === 'checkedBy') return box(690, 62, 1000, 82);
    if (p[0] === 'sections') {
      const s = Number(p[1]);
      if (p[2] === 'month' || p[2] === 'year') return s === 0 ? box(25, 88, 600, 108) : box(25, 386, 600, 406);
      if (p[2] === 'rows') {
        const y0 = COFFEE_SECTION_ROWS_TOP[s] + Number(p[3]) * COFFEE_ROW_H;
        const col = COFFEE_COLS[p[4]] || [30, 1023];
        return box(col[0], y0, col[1], y0 + COFFEE_ROW_H);
      }
      return s === 0 ? box(25, 88, 1023, 375) : box(25, 386, 1023, 672);
    }
  }
  return null;
}
