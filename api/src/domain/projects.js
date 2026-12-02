// Starting project list, taken from the workbook's project and section names.
// Spelling variants seen in the source are kept as aliases so rows still match.
// Admins can add, rename or archive projects in the app.

export const SEED_PROJECTS = [
  {
    id: 'p_masindi', name: 'Masindi', parentId: null,
    aliases: ['Masindi', 'Masindi Town'],
    notes: 'Covers the Kitinwa and Kyamaiso sites.',
  },
  {
    id: 'p_kitinwa', name: 'Kitinwa', parentId: 'p_masindi',
    aliases: ['Kitinwa', 'Masindi Kitinwa', 'Kitinwa Sugarcane plantation', 'Kitinwa bean plantation'],
    notes: 'Sugarcane blocks registered with Kinyara, bean plots and stores.',
  },
  {
    id: 'p_kyamaiso', name: 'Kyamaiso', parentId: 'p_masindi',
    aliases: ['Kyamaiso', 'Masindi Kyamaiso', 'Masindi Kyamiaso', 'Kyamiaso', 'Kyamiso'],
    notes: 'Maize plantation. Source spells it Kyamaiso, Kyamiaso and Kyamiso.',
  },
  { id: 'p_lukoola', name: 'Lukoola', parentId: null, aliases: ['Lukoola', 'Lukoola farm'], notes: 'Goat and coffee farm.' },
  {
    id: 'p_buziga', name: 'Buziga construction', parentId: null,
    aliases: ['Buziga', 'Buziga construction', 'Buziga lease'],
    notes: 'Completion of the first flat.',
  },
  { id: 'p_milktruck', name: 'Milk Truck', parentId: null, aliases: ['Milk Truck', 'Milk track', 'milk truck'], notes: 'Source also spells it "Milk track".' },
  { id: 'p_dumptruck', name: 'Dump Truck', parentId: null, aliases: ['Dump Truck'], notes: '' },
  { id: 'p_nakawuka', name: 'Nakawuka', parentId: null, aliases: ['Nakawuka', 'Grave finishing'], notes: 'Grave finishing and the Nakawuka sitting.' },
  {
    id: 'p_legal', name: 'Legal and estate administration', parentId: null,
    aliases: ['Legal', 'Legal costs', 'Estate Admin', 'Estaate Admin', 'Letters of admin', 'URA'],
    notes: 'Letters of administration, titles, estate creditors.',
  },
];

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Best project for a piece of text: the longest alias it contains. */
export function resolveProject(text, projects) {
  const t = ' ' + norm(text) + ' ';
  let best = null;
  for (const p of projects) {
    if (p.archived) continue;
    for (const a of [p.name, ...(p.aliases || [])]) {
      const n = norm(a);
      if (n && t.includes(' ' + n + ' ') && (!best || n.length > best.len)) best = { id: p.id, len: n.length };
    }
  }
  return best ? best.id : null;
}

/** Project id plus all of its sub-sites (e.g. Masindi -> Kitinwa, Kyamaiso). */
export function projectFamily(id, projects) {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of projects) if (p.parentId && out.has(p.parentId) && !out.has(p.id)) { out.add(p.id); grew = true; }
  }
  return out;
}
