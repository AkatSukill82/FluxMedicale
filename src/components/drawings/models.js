/**
 * Schémas à annoter pendant une consultation. Chaque schéma est une suite de lignes dans un cadre : l'écran et le PDF
 * dessinent la même chose. Les contours sont simples et neutres : ils situent une lésion, ils ne servent pas à mesurer.
 *
 * La droite du patient est toujours à gauche du dessin, comme face à lui ; de dos, c'est l'inverse. Le côté est écrit.
 */

const STEPS = 7;
const round = (number) => Math.round(number * 10) / 10;

/** Courbe douce qui passe par tous les points (Catmull-Rom), en petits segments. */
export function smooth(points, closed = false) {
  const at = (i) => (closed ? points[(i + points.length) % points.length] : points[Math.max(0, Math.min(points.length - 1, i))]);
  const curve = [];
  for (let i = 0; i < points.length - (closed ? 0 : 1); i += 1) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let step = 0; step < STEPS; step += 1) {
      const t = step / STEPS;
      curve.push([0, 1].map((k) => round(0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t ** 2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))));
    }
  }
  curve.push(closed ? curve[0] : points.at(-1));
  return curve;
}

const line = (points, fine = false) => ({ points, fine });
const curve = (points, fine, closed) => line(smooth(points, closed), fine);
const oval = (x, y, rx, ry = rx, fine = false, from = 0, to = 360) => line(
  Array.from({ length: 33 }, (_, i) => { const angle = ((from + ((to - from) * i) / 32) * Math.PI) / 180; return [round(x + rx * Math.cos(angle)), round(y + ry * Math.sin(angle))]; }), fine,
);
const flip = (points, axis) => points.map(([x, y]) => [round(2 * axis - x), y]);
/** Les mêmes lignes, et leur reflet de l'autre côté de l'axe. */
const both = (axis, lines) => [...lines, ...lines.map((one) => ({ ...one, points: flip(one.points, axis) }))];
/** Lignes agrandies ou retournées, puis posées ailleurs. */
const put = (lines, { x = 0, y = 0, scale = 1, mirror }) => lines.map((one) => ({ ...one, points: (mirror === undefined ? one.points : flip(one.points, mirror)).map(([px, py]) => [round(x + px * scale), round(y + py * scale)]) }));

const BODY = [
  [[8, 54], [9, 64], [22, 73], [38, 79], [47, 92], [51, 118], [55, 146], [61, 174], [65, 198], [71, 212], [73, 230], [66, 243], [60, 232], [58, 214], [56, 200], [49, 172], [44, 146], [39, 118], [36, 102]],
  [[36, 102], [35, 122], [31, 152], [34, 182], [39, 212], [37, 250], [31, 292], [32, 320], [26, 366], [30, 388], [26, 397], [13, 397], [12, 384], [14, 364], [13, 324], [12, 292], [8, 250], [2, 214]],
];
const body = (x, back) => [
  oval(x, 31, 18, 24),
  ...both(x, [
    ...BODY.map((part) => curve(part.map(([dx, y]) => [x + dx, y]))),
    ...(back
      ? [curve([[x + 10, 92], [x + 25, 96], [x + 22, 118], [x + 12, 128]], true), curve([[x + 3, 214], [x + 14, 222], [x + 30, 216]], true)]
      : [curve([[x + 6, 80], [x + 20, 79], [x + 34, 83]], true), curve([[x + 15, 288], [x + 22, 296], [x + 29, 288]], true)]),
  ]),
  ...(back ? [line([[x, 74], [x, 212]], true)] : [oval(x, 166, 1.8, 2.4, true)]),
];

/** Main droite, paume vers nous : le pouce est à droite. */
const FINGERS = [[[20, 90], [9, 47], 13], [[37, 80], [31, 19], 14], [[55, 77], [56, 6], 15], [[73, 82], [82, 20], 14], [[92, 126], [124, 84], 16]];
const finger = ([[bx, by], [tx, ty], width]) => {
  const length = Math.hypot(tx - bx, ty - by);
  const [ux, uy] = [(tx - bx) / length, (ty - by) / length];
  const at = (along, across) => [bx + ux * along + uy * across * width, by + uy * along - ux * across * width];
  return { at, length, outline: [at(4, 0.5), at(length * 0.5, 0.52), at(length - width * 0.45, 0.48), at(length - 1, 0.24), at(length, 0), at(length - 1, -0.24), at(length - width * 0.45, -0.48), at(length * 0.5, -0.52), at(4, -0.5)] };
};
const hand = (palm) => {
  const fingers = FINGERS.map(finger);
  const outline = [[28, 172], [28, 146], [19, 120], [13, 98], ...fingers.slice(0, 4).flatMap(({ outline: points }) => points.slice(0)), [83, 106], ...fingers[4].outline, [92, 146], [78, 160], [76, 172]];
  const joints = fingers.flatMap(({ at, length }, i) => (i === 4 ? [0.52] : [0.36, 0.7]).map((share) => curve([at(length * share, 0.34), at(length * share + (palm ? -1.5 : 1.5), 0), at(length * share, -0.34)], true)));
  return [
    curve(outline),
    ...joints,
    ...(palm
      ? [curve([[80, 112], [62, 116], [54, 138], [56, 164]], true), curve([[19, 112], [42, 112], [66, 98]], true), curve([[24, 128], [50, 122], [80, 110]], true)]
      : fingers.map(({ at, length }, i) => { const w = FINGERS[i][2]; return curve([at(length - w * 0.75, 0.26), at(length - w * 0.35, 0.3), at(length - w * 0.14, 0), at(length - w * 0.35, -0.3), at(length - w * 0.75, -0.26)], true, true); })),
  ];
};

/** Plante du pied droit, orteils en haut : le gros orteil est à droite. */
const SOLE = [
  curve([[42, 197], [25, 187], [18, 165], [20, 130], [13, 96], [11, 72], [20, 57], [38, 48], [58, 44], [75, 49], [83, 67], [78, 94], [62, 126], [60, 150], [65, 172], [58, 190]], false, true),
  oval(71, 24, 12, 16), oval(50, 23, 7.5, 12), oval(35.5, 29, 6.6, 11), oval(22.5, 37, 6.2, 10), oval(10.5, 48, 5.8, 8.5),
];

const TRUNK = [[22, 2], [24, 16], [52, 28], [86, 40], [104, 62], [112, 96]];
const FLANK = [[86, 104], [84, 150], [76, 205], [82, 250], [94, 290], [98, 318]];
const trunk = (x) => both(x, [TRUNK, FLANK, [[86, 104], [92, 84], [90, 72]]].map((part) => curve(part.map(([dx, y]) => [x + dx, y]))));

const FACE = [
  curve([[0, 8], [40, 15], [68, 42], [77, 86], [75, 132], [66, 174], [47, 208], [22, 228], [0, 232]].flatMap(([dx, y], i, all) => (i === 0 || i === all.length - 1 ? [[150 + dx, y]] : [[150 + dx, y]])).concat([[22, 228], [47, 208], [66, 174], [75, 132], [77, 86], [68, 42], [40, 15]].map(([dx, y]) => [150 - dx, y])), false, true),
  ...both(150, [
    curve([[227, 104], [237, 96], [242, 112], [237, 136], [226, 148], [223, 145]]),
    curve([[166, 112], [178, 103], [194, 104], [206, 113], [194, 119], [178, 119]], false, true),
    oval(186, 111.5, 7, 7, true), curve([[163, 94], [182, 86], [208, 93]], true),
    curve([[158, 104], [158, 134], [164, 152], [158, 159], [150, 161]], true),
    curve([[192, 212], [194, 240], [214, 258]]),
  ]),
  curve([[126, 186], [142, 181], [150, 183], [158, 181], [174, 186], [150, 197]], false, true), curve([[126, 186], [150, 187], [174, 186]], true),
];

/** Œil droit vu de face : le coin du nez est à droite. */
const EYE = [
  curve([[12, 82], [40, 48], [88, 34], [134, 52], [164, 90]]), curve([[12, 82], [44, 112], [90, 122], [136, 110], [164, 90]]),
  curve([[14, 62], [46, 28], [92, 16], [140, 34], [162, 62]], true), curve([[150, 78], [146, 90], [152, 100]], true),
  oval(88, 78, 34), oval(88, 78, 12), curve([[6, 24], [54, 2], [110, -2], [160, 16]], true),
];
/** Fond de l'œil droit : la papille est du côté du nez, à droite. */
const FUNDUS = [
  oval(88, 88, 84), oval(122, 86, 11, 13), oval(122, 86, 4.5, 5.5, true), oval(72, 90, 9, 9, true), oval(72, 90, 1.5, 1.5, true),
  curve([[121, 80], [112, 52], [84, 32], [48, 30]], true), curve([[121, 92], [112, 122], [84, 144], [48, 146]], true),
  curve([[125, 80], [134, 56], [150, 38]], true), curve([[125, 92], [134, 118], [150, 136]], true),
  curve([[113, 54], [96, 54], [80, 62]], true), curve([[113, 120], [96, 120], [80, 114]], true),
];
/** Tympan droit : le manche du marteau monte vers l'avant, le reflet est en bas, vers l'avant. */
const EARDRUM = [
  oval(80, 84, 68, 76), oval(80, 84, 61, 69, true), curve([[104, 28], [96, 52], [82, 88]]), oval(105, 27, 5, 5), oval(82, 89, 4, 4),
  line([[85, 95], [112, 134], [98, 142], [85, 95]], true), curve([[30, 48], [66, 38], [104, 32], [128, 44]], true),
];

const LUNG = [[170, 70], [188, 58], [210, 82], [222, 128], [227, 180], [214, 190], [192, 178], [177, 172], [174, 140], [170, 104]];
const KIDNEY = [[262, 62], [288, 58], [306, 86], [306, 124], [288, 150], [264, 146], [258, 126], [266, 104], [258, 82]];
const RENAL = [curve(KIDNEY, false, true), curve([[266, 92], [252, 104], [266, 118]], true), curve([[254, 104], [240, 140], [234, 200], [226, 250]])];

const vertebra = (y, width, height) => line([[150 - width, y], [150 + width, y], [150 + width, y + height], [150 - width, y + height], [150 - width, y]], true);
const SPINE = Array.from({ length: 24 }, (_, i) => vertebra(8 + i * 11.4, i < 7 ? 7 : i < 19 ? 8.5 : 11, 8.4));

const BREAST = [oval(95, 110, 72), oval(95, 110, 16, 16, true), oval(95, 110, 5), line([[95, 38], [95, 94]], true), line([[95, 126], [95, 182]], true), line([[23, 110], [79, 110]], true), line([[111, 110], [167, 110]], true), curve([[42, 60], [20, 34], [6, 20]], true)];

const UTERUS = both(150, [
  curve([[150, 48], [178, 52], [192, 74], [184, 104], [168, 134], [164, 164], [166, 178]]), curve([[166, 178], [172, 196], [172, 232]]),
  curve([[190, 66], [222, 52], [254, 60], [270, 84], [262, 100]]), curve([[262, 100], [256, 92], [250, 100], [246, 90], [252, 76], [222, 66], [192, 80]]),
  oval(236, 116, 20, 13), curve([[216, 112], [200, 104], [188, 98]], true), curve([[150, 72], [166, 78], [156, 108], [153, 160]], true),
]).concat([curve([[134, 178], [150, 186], [166, 178]], true)]);

const joint = (x, y, r = 8) => oval(x, y, r, r);
const HAND_JOINTS = FINGERS.map(finger).flatMap(({ at, length }, i) => (i === 4 ? [0.02, 0.55] : [0, 0.4, 0.74]).map((share) => { const [x, y] = at(length * share, 0); return oval(x, y, 5, 5); }));
const outlineOnly = (lines) => lines.filter(({ fine }) => !fine);
const JOINTS = (() => {
  const [x, y] = [200, 0];
  const figure = [...outlineOnly(body(x)), ...both(x, [joint(x + 38, y + 88), joint(x + 50, y + 146), joint(x + 61, y + 200, 6), joint(x + 21, y + 208), joint(x + 22, y + 292), joint(x + 20, y + 372, 6), joint(x + 7, y + 82, 4)])];
  // De dos : la droite du patient est à gauche, le pouce vers l'extérieur.
  const right = [...outlineOnly(hand(false)), ...HAND_JOINTS, joint(52, 164, 7)];
  return [...figure, ...put(right, { x: -4, y: 150, scale: 0.92, mirror: 66 }), ...put(right, { x: 283, y: 150, scale: 0.92 })];
})();

const RIGHT = 'Droite';
const LEFT = 'Gauche';
const sides = (width, y, inset = 6) => [{ x: inset, y, text: RIGHT }, { x: width - inset, y, text: LEFT, anchor: 'end' }];
/** Un organe et son double : la droite du patient à gauche. */
const pair = (lines, { gap, width, y = 0, scale = 1 }) => [...put(lines, { x: 0, y, scale }), ...put(lines, { x: width + gap, y, scale, mirror: width / 2 / scale })];

/**
 * @typedef {{ points: number[][], fine: boolean }} Line
 * `label` nom affiché ; `width` et `height` cadre ; `lines` contours ; `texts` mots écrits sur le schéma ;
 * `specialties` spécialités à qui il est proposé d'abord (noms de src/data/specialites.js).
 */
export const MODELS = [
  {
    id: 'corps', label: 'Corps', width: 340, height: 420, lines: put([...body(88), ...body(252, true)], { y: 14 }),
    texts: [{ x: 6, y: 14, text: RIGHT }, { x: 170, y: 14, text: LEFT, anchor: 'middle' }, { x: 334, y: 14, text: RIGHT, anchor: 'end' }],
    specialties: ['Médecine Générale', 'Dermatologie', 'Neurologie', 'Médecine physique et réadaptation', 'Médecine du sport', "Médecine d'urgence", 'Chirurgie', 'Chirurgie plastique', 'Pédiatrie', 'Gériatrie'],
  },
  { id: 'visage', label: 'Visage', width: 300, height: 268, lines: FACE, texts: sides(300, 16), specialties: ['Dermatologie', 'Chirurgie plastique', 'Oto-rhino-laryngologie (ORL)', 'Stomatologie', 'Ophtalmologie'] },
  { id: 'yeux', label: 'Yeux', width: 370, height: 150, lines: put(pair(EYE, { gap: 14, width: 176 }), { x: 2, y: 20 }), texts: sides(370, 146), specialties: ['Ophtalmologie'] },
  { id: 'fond_oeil', label: "Fond de l'œil", width: 370, height: 196, lines: put(pair(FUNDUS, { gap: 14, width: 176 }), { x: 2, y: 2 }), texts: sides(370, 190), specialties: ['Ophtalmologie', 'Endocrino-diabétologie'] },
  { id: 'tympans', label: 'Tympans', width: 350, height: 186, lines: put(pair(EARDRUM, { gap: 20, width: 160 }), { x: 5, y: 2 }), texts: sides(350, 180), specialties: ['Oto-rhino-laryngologie (ORL)', 'Pédiatrie', 'Médecine Générale'] },
  { id: 'articulations', label: 'Articulations', width: 400, height: 404, lines: JOINTS, texts: sides(400, 340), specialties: ['Rhumatologie', 'Médecine physique et réadaptation', 'Médecine du sport', 'Chirurgie orthopédique'] },
  { id: 'dos', label: 'Dos', width: 300, height: 322, lines: [...trunk(150), ...SPINE], texts: [{ x: 6, y: 316, text: LEFT }, { x: 294, y: 316, text: RIGHT, anchor: 'end' }], specialties: ['Médecine physique et réadaptation', 'Médecine du sport', 'Chirurgie orthopédique', 'Neurochirurgie', 'Rhumatologie', 'Médecine Générale'] },
  { id: 'mains', label: 'Dos des mains', width: 300, height: 192, lines: put(pair(put(hand(false), { mirror: 66 }), { gap: 20, width: 134 }), { x: 6, y: 2 }), texts: sides(300, 188), specialties: ['Chirurgie orthopédique', 'Chirurgie plastique', 'Rhumatologie', 'Dermatologie'] },
  { id: 'paumes', label: 'Paumes', width: 300, height: 192, lines: put(pair(hand(true), { gap: 20, width: 134 }), { x: 6, y: 2 }), texts: sides(300, 188), specialties: ['Chirurgie plastique'] },
  { id: 'pieds', label: 'Plantes des pieds', width: 230, height: 222, lines: put(pair(SOLE, { gap: 26, width: 90 }), { x: 12, y: 2 }), texts: sides(230, 218), specialties: ['Endocrino-diabétologie', 'Chirurgie orthopédique'] },
  { id: 'thorax', label: 'Thorax', width: 300, height: 322, lines: [...trunk(150), ...both(150, [curve(LUNG, true, true)]), curve([[150, 124], [176, 122], [196, 146], [190, 172], [160, 178], [140, 162], [138, 136]], false, true)], texts: sides(300, 316), specialties: ['Cardiologie', 'Pneumologie', 'Médecine Générale'] },
  {
    id: 'ventre', label: 'Ventre', width: 300, height: 322,
    lines: [...trunk(150), ...both(150, [curve([[150, 132], [170, 146], [196, 178], [226, 196]]), line([[184, 160], [184, 300]], true)]), line([[78, 196], [222, 196]], true), line([[70, 252], [230, 252]], true), oval(150, 224, 3, 4)],
    texts: sides(300, 316), specialties: ['Gastro-entérologie', 'Chirurgie', 'Médecine Générale'],
  },
  { id: 'reins', label: 'Reins et vessie', width: 300, height: 330, lines: put([...both(200, RENAL), curve([[172, 262], [200, 252], [228, 262], [234, 290], [218, 312], [200, 318], [182, 312], [166, 290]], false, true)], { x: -50, y: 0 }), texts: sides(300, 316), specialties: ['Urologie', 'Néphrologie'] },
  { id: 'uterus', label: 'Utérus et ovaires', width: 300, height: 240, lines: put(UTERUS, { y: -18 }), texts: sides(300, 232), specialties: ['Gynécologie-obstétrique'] },
  { id: 'seins', label: 'Seins', width: 390, height: 206, lines: put(pair(BREAST, { gap: 20, width: 175 }), { x: 10, y: -6 }), texts: sides(390, 200), specialties: ['Gynécologie-obstétrique', 'Oncologie médicale', 'Radiodiagnostic'] },
  { id: 'feuille', label: 'Feuille blanche', width: 360, height: 240, lines: [], texts: [], specialties: [] },
];

export const modelOf = (id) => MODELS.find((model) => model.id === id) || MODELS.at(-1);
/** Ceux de sa spécialité d'abord. */
export const modelsFor = (specialty) => {
  const own = MODELS.filter(({ specialties }) => specialties.includes(specialty));
  const first = own.length ? own : MODELS.filter(({ specialties }) => specialties.includes('Médecine Générale'));
  return { first, others: MODELS.filter((model) => !first.includes(model)) };
};
