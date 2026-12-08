import { formatCleanNumber } from '@/src/engine/calculator';
import type {
  BatchDesignItem,
  BatchLayoutResult,
  DimensionCallout,
  FabricationResult,
  Mesh3DData,
  MeshDim3D,
  MeshEdge3D,
  MeshFace3D,
  PlacedDimension,
  PlacedPiece,
  Point2D,
  Point3D,
  Polyline2D,
  TextNote2D,
} from '@/src/types/engineering';

function invalidFab(error: string): FabricationResult {
  return {
    valid: false,
    error,
    shape_kind: '',
    title: '',
    elevation_lines: [],
    elevation_dims: [],
    flat_patterns: [],
    flat_dims: [],
    flat_notes: [],
    blank_width_mm: 0,
    blank_height_mm: 0,
    surface_area_m2: 0,
    unit_weight_kg: 0,
    total_weight_kg: 0,
    total_weight_tons: 0,
    summary_specs: [],
    stations_headers: [],
    stations_rows: [],
    mesh_3d: null,
  };
}

function finalizeMesh3D(faces: MeshFace3D[], edges: MeshEdge3D[], dims3d: MeshDim3D[]): Mesh3DData {
  const pts: Point3D[] = [];
  for (const f of faces) {
    for (const v of f.verts) pts.push(v);
  }
  if (pts.length === 0) {
    return { faces: [], edges: [], dims3d: [], center: [0, 0, 0], bbox_size: 100 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, y, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 10);
  return { faces, edges, dims3d, center: [cx, cy, cz], bbox_size: span };
}

function buildLoftedShell3D(params: {
  outerRings: Point3D[][];
  innerRings: Point3D[][];
  outerRole?: 'outer' | 'branch';
  splitIndices?: number[];
  weldRingIndices?: number[];
  capEnds?: boolean;
}): { faces: MeshFace3D[]; edges: MeshEdge3D[] } {
  const {
    outerRings,
    innerRings,
    outerRole = 'outer',
    splitIndices = [],
    weldRingIndices = [],
    capEnds = true,
  } = params;
  const faces: MeshFace3D[] = [];
  const edges: MeshEdge3D[] = [];
  if (outerRings.length < 2 || outerRings[0].length === 0) {
    return { faces, edges };
  }
  const nPts = outerRings[0].length;
  const splitSet = new Set(splitIndices);
  const weldSet = new Set(weldRingIndices);

  for (let rI = 0; rI < outerRings.length - 1; rI++) {
    const ro0 = outerRings[rI];
    const ro1 = outerRings[rI + 1];
    const ri0 = innerRings[rI];
    const ri1 = innerRings[rI + 1];
    for (let j = 0; j < nPts; j++) {
      const jn = (j + 1) % nPts;
      faces.push({ verts: [ro0[j], ro0[jn], ro1[jn], ro1[j]], role: outerRole });
      faces.push({ verts: [ri0[jn], ri0[j], ri1[j], ri1[jn]], role: 'inner' });
      if (splitSet.has(j)) {
        edges.push({ p1: ro0[j], p2: ro1[j], role: 'split' });
      }
    }
  }

  if (capEnds) {
    const endPairs: [Point3D[], Point3D[], boolean][] = [
      [outerRings[0], innerRings[0], true],
      [outerRings[outerRings.length - 1], innerRings[innerRings.length - 1], false],
    ];
    for (const [ringO, ringI, flip] of endPairs) {
      for (let j = 0; j < nPts; j++) {
        const jn = (j + 1) % nPts;
        if (flip) {
          faces.push({ verts: [ringO[jn], ringO[j], ringI[j], ringI[jn]], role: 'rim' });
        } else {
          faces.push({ verts: [ringO[j], ringO[jn], ringI[jn], ringI[j]], role: 'rim' });
        }
      }
    }
  }

  for (const wIdx of weldSet) {
    if (wIdx >= 0 && wIdx < outerRings.length) {
      const ro = outerRings[wIdx];
      for (let j = 0; j < nPts; j++) {
        edges.push({ p1: ro[j], p2: ro[(j + 1) % nPts], role: 'weld' });
      }
    }
  }

  return { faces, edges };
}

function meanDiameter(dMm: number, tMm: number, dimRef: string): number {
  if (dimRef === 'خارجي OD') return dMm - tMm;
  if (dimRef === 'داخلي ID') return dMm + tMm;
  return dMm;
}

function dist3(a: Point3D, b: Point3D): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function triArea3(a: Point3D, b: Point3D, c: Point3D): number {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  return 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
}

function intersectCircles2D(p1: Point2D, r1: number, p2: Point2D, r2: number, side = 1): Point2D {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const d = Math.hypot(dx, dy);
  if (d < 1e-9) return [p1[0] + r1, p1[1]];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2.0 * d);
  const hSq = Math.max(0.0, r1 * r1 - a * a);
  const h = Math.sqrt(hSq);
  const ux = dx / d;
  const uy = dy / d;
  const mx = p1[0] + a * ux;
  const my = p1[1] + a * uy;
  return [mx + side * h * uy, my - side * h * ux];
}

function normalizeFlatGeometry(
  polys: Polyline2D[],
  dims: DimensionCallout[],
  notes: TextNote2D[],
): {
  polys: Polyline2D[];
  dims: DimensionCallout[];
  notes: TextNote2D[];
  width: number;
  height: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasPts = false;
  for (const pl of polys) {
    for (const [x, y] of pl.points) {
      hasPts = true;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!hasPts) {
    return { polys, dims, notes, width: 0, height: 0 };
  }
  const sh = (pt: Point2D): Point2D => [pt[0] - minX, pt[1] - minY];
  return {
    polys: polys.map((pl) => ({ ...pl, points: pl.points.map(sh) })),
    dims: dims.map((d) => ({ ...d, p1: sh(d.p1), p2: sh(d.p2) })),
    notes: notes.map((n) => ({ ...n, x: n.x - minX, y: n.y - minY })),
    width: maxX - minX,
    height: maxY - minY,
  };
}

function applyEndSeamAllowance(
  bottomPts: Point2D[],
  topPts: Point2D[],
  seamMm: number,
): [Point2D[], Point2D[]] {
  if (seamMm <= 0 || bottomPts.length < 2 || topPts.length < 2) {
    return [bottomPts, topPts];
  }
  const b = [...bottomPts];
  const t = [...topPts];

  const dx0 = t[0][0] - b[0][0];
  const dy0 = t[0][1] - b[0][1];
  const L0 = Math.hypot(dx0, dy0) || 1.0;
  let nx0 = -dy0 / L0;
  let ny0 = dx0 / L0;
  if ((b[1][0] - b[0][0]) * nx0 + (b[1][1] - b[0][1]) * ny0 > 0) {
    nx0 = -nx0;
    ny0 = -ny0;
  }
  const bStart: Point2D = [b[0][0] + nx0 * seamMm, b[0][1] + ny0 * seamMm];
  const tStart: Point2D = [t[0][0] + nx0 * seamMm, t[0][1] + ny0 * seamMm];

  const lastB = b[b.length - 1];
  const prevB = b[b.length - 2];
  const lastT = t[t.length - 1];
  const dx1 = lastT[0] - lastB[0];
  const dy1 = lastT[1] - lastB[1];
  const L1 = Math.hypot(dx1, dy1) || 1.0;
  let nx1 = -dy1 / L1;
  let ny1 = dx1 / L1;
  if ((prevB[0] - lastB[0]) * nx1 + (prevB[1] - lastB[1]) * ny1 > 0) {
    nx1 = -nx1;
    ny1 = -ny1;
  }
  const bEnd: Point2D = [lastB[0] + nx1 * seamMm, lastB[1] + ny1 * seamMm];
  const tEnd: Point2D = [lastT[0] + nx1 * seamMm, lastT[1] + ny1 * seamMm];

  return [
    [bStart, ...b, bEnd],
    [tStart, ...t, tEnd],
  ];
}

export function buildConcentricCone(params: {
  d1Mm: number;
  d2Mm: number;
  hMm: number;
  tMm: number;
  densityKgM3: number;
  quantity?: number;
  dimRef?: string;
  seamMm?: number;
  segments?: number;
  splitParts?: number;
}): FabricationResult {
  const {
    hMm,
    tMm,
    densityKgM3,
    quantity = 1,
    dimRef = 'خارجي OD',
    seamMm = 0,
    segments = 72,
    splitParts = 1,
  } = params;
  let { d1Mm, d2Mm } = params;

  if (
    Math.min(d1Mm, d2Mm, hMm, densityKgM3) <= 0 ||
    tMm < 0 ||
    quantity < 1 ||
    seamMm < 0 ||
    splitParts < 1
  ) {
    return invalidFab('جميع الأبعاد والارتفاع والكثافة والعدد يجب أن تكون قيماً صحيحة موجبة.');
  }

  let d1m = meanDiameter(d1Mm, tMm, dimRef);
  let d2m = meanDiameter(d2Mm, tMm, dimRef);
  if (d1m <= 0 || d2m <= 0) {
    return invalidFab('السمك أكبر من القطر المُدخل. يرجى مراجعة الأبعاد.');
  }
  if (d2m > d1m) {
    [d1m, d2m] = [d2m, d1m];
    [d1Mm, d2Mm] = [d2Mm, d1Mm];
  }

  const r1 = d1m / 2.0;
  const r2 = d2m / 2.0;
  const dr = r1 - r2;
  const slant = Math.hypot(hMm, dr);

  const elevOutline: Polyline2D = {
    points: [
      [-d1Mm / 2.0, 0],
      [d1Mm / 2.0, 0],
      [d2Mm / 2.0, hMm],
      [-d2Mm / 2.0, hMm],
    ],
    closed: true,
    layer: 'ELEVATION_OUTLINE',
    style: 'solid',
  };
  const elevCenter: Polyline2D = {
    points: [
      [0, -hMm * 0.08],
      [0, hMm * 1.08],
    ],
    closed: false,
    layer: 'CENTERLINES',
    style: 'center',
  };
  const elevDims: DimensionCallout[] = [
    { p1: [-d1Mm / 2.0, 0], p2: [d1Mm / 2.0, 0], offset: 28, text: `Ø1 = ${formatCleanNumber(d1Mm)} مم` },
    { p1: [-d2Mm / 2.0, hMm], p2: [d2Mm / 2.0, hMm], offset: 28, text: `Ø2 = ${formatCleanNumber(d2Mm)} مم` },
    { p1: [d1Mm / 2.0, 0], p2: [d2Mm / 2.0, hMm], offset: 32, text: `H = ${formatCleanNumber(hMm)} مم` },
  ];

  const flatPolys: Polyline2D[] = [];
  const flatDims: DimensionCallout[] = [];
  const flatNotes: TextNote2D[] = [];
  const stationsRows: string[][] = [];

  let areaMm2 = 0;
  let thetaDeg = 0;
  let L1 = 0;
  let L2 = 0;
  let chordOut = 0;

  if (dr < 1e-4) {
    const circ = Math.PI * d1m;
    const partCirc = circ / splitParts;
    const partW = partCirc + 2.0 * seamMm;
    const gapSplit = splitParts > 1 ? 25.0 : 0.0;
    for (let pIdx = 0; pIdx < splitParts; pIdx++) {
      const ox = pIdx * (partW + gapSplit);
      const outerPts: Point2D[] = [
        [ox, 0],
        [ox + partW, 0],
        [ox + partW, hMm],
        [ox, hMm],
      ];
      flatPolys.push({ points: outerPts, closed: true, layer: 'CUT_OUTER', style: 'solid' });
      if (seamMm > 0) {
        flatPolys.push({
          points: [
            [ox + seamMm, 0],
            [ox + seamMm, hMm],
          ],
          closed: false,
          layer: 'BEND_LINES',
          style: 'dashed',
        });
        flatPolys.push({
          points: [
            [ox + seamMm + partCirc, 0],
            [ox + seamMm + partCirc, hMm],
          ],
          closed: false,
          layer: 'BEND_LINES',
          style: 'dashed',
        });
      }
      if (splitParts > 1) {
        flatNotes.push({ x: ox + partW * 0.5, y: hMm * 0.5, text: `جزء ${pIdx + 1}/${splitParts}`, height: 11 });
      }
    }
    const totalW = splitParts * partW + Math.max(0, splitParts - 1) * gapSplit;
    areaMm2 = circ * hMm;
    chordOut = partW;
    flatDims.push({
      p1: [0, 0],
      p2: [partW, 0],
      offset: 28,
      text: `عرض ${splitParts > 1 ? 'الجزء' : 'المحيط'} = ${partW.toFixed(1)} مم`,
    });
    flatDims.push({ p1: [totalW, 0], p2: [totalW, hMm], offset: 28, text: `H = ${formatCleanNumber(hMm)} مم` });
    stationsRows.push(['0%', '0.0', '0.0', hMm.toFixed(2)]);
    stationsRows.push(['50%', (circ / 2.0).toFixed(2), '0.0', hMm.toFixed(2)]);
    stationsRows.push(['100%', circ.toFixed(2), '0.0', hMm.toFixed(2)]);
  } else {
    L1 = (r1 * slant) / dr;
    L2 = L1 - slant;
    const thetaRad = (2.0 * Math.PI * dr) / slant;
    thetaDeg = (thetaRad * 180.0) / Math.PI;
    const baseAngle = Math.PI / 2.0;

    const subTheta = thetaRad / splitParts;
    const subSegs = splitParts > 1 ? Math.max(16, Math.ceil(segments / splitParts)) : segments;
    const subHalf = subTheta / 2.0;

    const gapSplit = 25.0;
    let cursorX = 0.0;

    for (let pIdx = 0; pIdx < splitParts; pIdx++) {
      const subOuter: Point2D[] = [];
      const subInner: Point2D[] = [];
      for (let i = 0; i <= subSegs; i++) {
        const ang = baseAngle - subHalf + (subTheta * i) / subSegs;
        subOuter.push([L1 * Math.cos(ang), L1 * Math.sin(ang)]);
        subInner.push([L2 * Math.cos(ang), L2 * Math.sin(ang)]);
      }

      const subPolysLocal: Polyline2D[] = [];
      if (seamMm > 0) {
        subPolysLocal.push({ points: [subInner[0], subOuter[0]], closed: false, layer: 'BEND_LINES', style: 'dashed' });
        subPolysLocal.push({
          points: [subInner[subInner.length - 1], subOuter[subOuter.length - 1]],
          closed: false,
          layer: 'BEND_LINES',
          style: 'dashed',
        });
      }
      const [innerExt, outerExt] = applyEndSeamAllowance(subInner, subOuter, seamMm);
      const cutContour = [...outerExt, ...[...innerExt].reverse()];
      subPolysLocal.push({ points: cutContour, closed: true, layer: 'CUT_OUTER', style: 'solid' });

      for (const k of [1, 2, 3]) {
        const idxS = Math.floor((subSegs * k) / 4);
        subPolysLocal.push({ points: [subInner[idxS], subOuter[idxS]], closed: false, layer: 'BEND_LINES', style: 'dashed' });
      }
      subPolysLocal.push({
        points: [
          [0, L2 * 0.94],
          [0, L1 * 1.03],
        ],
        closed: false,
        layer: 'CENTERLINES',
        style: 'center',
      });

      const chordSub = Math.hypot(
        subOuter[subOuter.length - 1][0] - subOuter[0][0],
        subOuter[subOuter.length - 1][1] - subOuter[0][1],
      );
      let subDimsLocal: DimensionCallout[] = [];
      if (pIdx === 0) {
        chordOut = chordSub;
        subDimsLocal = [
          {
            p1: subOuter[0],
            p2: subOuter[subOuter.length - 1],
            offset: 30,
            text: `${splitParts > 1 ? 'وتر الجزء' : 'الوتر الخارجي'} = ${chordSub.toFixed(1)} مم`,
          },
          { p1: [0, L2], p2: [0, L1], offset: 30, text: `الراسم S = ${slant.toFixed(1)} مم` },
        ];
      }

      const noteTxt =
        splitParts > 1
          ? `جزء ${pIdx + 1}/${splitParts} (θ=${((subTheta * 180) / Math.PI).toFixed(1)}°)`
          : `R1=${L1.toFixed(1)}  R2=${L2.toFixed(1)}  θ=${thetaDeg.toFixed(2)}°`;

      const loc = normalizeFlatGeometry(subPolysLocal, subDimsLocal, [
        { x: 0, y: (L1 + L2) / 2.0, text: noteTxt, height: 11 },
      ]);
      for (const pl of loc.polys) {
        flatPolys.push({ ...pl, points: pl.points.map((pt) => [pt[0] + cursorX, pt[1]]) });
      }
      for (const d of loc.dims) {
        flatDims.push({
          ...d,
          p1: [d.p1[0] + cursorX, d.p1[1]],
          p2: [d.p2[0] + cursorX, d.p2[1]],
        });
      }
      for (const n of loc.notes) {
        flatNotes.push({ ...n, x: n.x + cursorX });
      }
      cursorX += loc.width + gapSplit;
    }

    areaMm2 = Math.PI * (r1 + r2) * slant;
    const halfTheta = thetaRad / 2.0;
    for (const stepPct of [0, 25, 50, 75, 100]) {
      const ang = baseAngle - halfTheta + (thetaRad * stepPct) / 100.0;
      const ox = L1 * Math.cos(ang);
      const oy = L1 * Math.sin(ang);
      const ix = L2 * Math.cos(ang);
      const iy = L2 * Math.sin(ang);
      stationsRows.push([
        `${stepPct}%`,
        `${(((ang - (baseAngle - halfTheta)) * 180) / Math.PI).toFixed(2)}°`,
        `(${ox.toFixed(1)}, ${oy.toFixed(1)})`,
        `(${ix.toFixed(1)}, ${iy.toFixed(1)})`,
      ]);
    }
  }

  const norm = normalizeFlatGeometry(flatPolys, flatDims, flatNotes);
  const areaM2 = areaMm2 / 1e6;
  const unitW = tMm > 0 ? areaM2 * (tMm / 1000.0) * densityKgM3 : 0.0;
  const totW = unitW * quantity;
  const coneHalfAngle = (Math.atan2(dr, hMm) * 180.0) / Math.PI;

  const specs: [string, string][] = [
    [
      'الشكل الهندسي',
      `مسلوب دائري مركزي (${splitParts > 1 ? `مقسّم إلى ${splitParts} أجزاء` : 'قطعة واحدة'})`,
    ],
    [
      'الأقطار (مع مرجع السماكة)',
      `Ø1=${formatCleanNumber(d1Mm)} → Ø2=${formatCleanNumber(d2Mm)} مم (متوسط: ${formatCleanNumber(d1m)} → ${formatCleanNumber(d2m)} مم)`,
    ],
    ['الارتفاع الرأسي / طول الراسم', `H = ${formatCleanNumber(hMm)} مم  |  S = ${slant.toFixed(2)} مم`],
    ['زاوية المخروط (نصف الزاوية)', `${coneHalfAngle.toFixed(2)}°`],
    [
      'زاوية قطاع الإفراد الكلية (θ)',
      `${thetaDeg.toFixed(2)}°${splitParts > 1 ? ` (${(thetaDeg / splitParts).toFixed(2)}° لكل جزء)` : ''}`,
    ],
    ['نصف قطر القوس الخارجي / الداخلي', `R1 = ${L1.toFixed(2)} مم  |  R2 = ${L2.toFixed(2)} مم`],
    [
      'طول الوتر / محيط الدائرتين',
      `وتر = ${chordOut.toFixed(1)} مم  |  C1=${(Math.PI * d1m).toFixed(1)} / C2=${(Math.PI * d2m).toFixed(1)} مم`,
    ],
    ['أبعاد لوح القص المطلوب (Blank)', `${norm.width.toFixed(1)} × ${norm.height.toFixed(1)} مم`],
    ['المساحة السطحية للقطعة الكاملة', `${areaM2.toFixed(4)} م²`],
    ['وزن المسلوب / الإجمالي', `${unitW.toFixed(2)} كجم  |  إجمالي (${quantity}): ${totW.toFixed(2)} كجم`],
  ];

  const steps3d = splitParts > 1 ? Math.max(36, splitParts * 8) : 36;
  const ro1_3d = Math.max(d1Mm * 0.5, 2.0);
  const ro2_3d = Math.max(d2Mm * 0.5, 2.0);
  const tVis = Math.min(ro1_3d * 0.45, ro2_3d * 0.45, Math.max(tMm, ro1_3d * 0.035));
  const ri1_3d = Math.max(0.5, ro1_3d - tVis);
  const ri2_3d = Math.max(0.5, ro2_3d - tVis);

  const ringBotO: Point3D[] = [];
  const ringTopO: Point3D[] = [];
  const ringBotI: Point3D[] = [];
  const ringTopI: Point3D[] = [];
  for (let k = 0; k < steps3d; k++) {
    const phi = (2 * Math.PI * k) / steps3d;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    ringBotO.push([ro1_3d * c, ro1_3d * s, 0]);
    ringTopO.push([ro2_3d * c, ro2_3d * s, hMm]);
    ringBotI.push([ri1_3d * c, ri1_3d * s, 0]);
    ringTopI.push([ri2_3d * c, ri2_3d * s, hMm]);
  }
  const splitIdxs3d =
    splitParts > 1
      ? Array.from({ length: splitParts }, (_, k) => Math.round((k * steps3d) / splitParts) % steps3d)
      : [0];
  const { faces: mFaces, edges: mEdges } = buildLoftedShell3D({
    outerRings: [ringBotO, ringTopO],
    innerRings: [ringBotI, ringTopI],
    outerRole: 'outer',
    splitIndices: splitIdxs3d,
    weldRingIndices: [0, 1],
  });
  mEdges.push({ p1: [0, 0, -hMm * 0.1], p2: [0, 0, hMm * 1.1], role: 'centerline' });
  const dims3d: MeshDim3D[] = [
    { p1: [-ro1_3d, 0, 0], p2: [ro1_3d, 0, 0], offset_dir: [0, -1, -0.3], text: `Ø1 = ${formatCleanNumber(d1Mm)} مم` },
    { p1: [-ro2_3d, 0, hMm], p2: [ro2_3d, 0, hMm], offset_dir: [0, -1, 0.4], text: `Ø2 = ${formatCleanNumber(d2Mm)} مم` },
    { p1: [ro1_3d, 0, 0], p2: [ro1_3d, 0, hMm], offset_dir: [1, 0, 0], text: `H = ${formatCleanNumber(hMm)} مم` },
  ];
  const mesh3d = finalizeMesh3D(mFaces, mEdges, dims3d);

  const splitTag = splitParts > 1 ? ` [مقسم ${splitParts} أجزاء]` : '';
  return {
    valid: true,
    error: '',
    shape_kind: 'مسلوب دائري مركزي',
    title: `مسلوب مركزي Ø${formatCleanNumber(d1Mm)}/Ø${formatCleanNumber(d2Mm)} × H${formatCleanNumber(hMm)} (سمك ${formatCleanNumber(tMm)} مم)${splitTag}`,
    elevation_lines: [elevOutline, elevCenter],
    elevation_dims: elevDims,
    flat_patterns: norm.polys,
    flat_dims: norm.dims,
    flat_notes: norm.notes,
    blank_width_mm: norm.width,
    blank_height_mm: norm.height,
    surface_area_m2: areaM2,
    unit_weight_kg: unitW,
    total_weight_kg: totW,
    total_weight_tons: totW / 1000.0,
    summary_specs: specs,
    stations_headers: ['المحطة', 'الزاوية', 'إحداثي القوس الخارجي (X,Y)', 'إحداثي القوس الداخلي (X,Y)'],
    stations_rows: stationsRows,
    mesh_3d: mesh3d,
  };
}

export function buildEccentricCone(params: {
  d1Mm: number;
  d2Mm: number;
  hMm: number;
  offsetMm: number;
  tMm: number;
  densityKgM3: number;
  quantity?: number;
  dimRef?: string;
  seamMm?: number;
  segments?: number;
  splitParts?: number;
}): FabricationResult {
  const {
    d1Mm,
    d2Mm,
    hMm,
    offsetMm,
    tMm,
    densityKgM3,
    quantity = 1,
    dimRef = 'خارجي OD',
    seamMm = 0,
    segments = 48,
    splitParts = 1,
  } = params;

  if (
    Math.min(d1Mm, d2Mm, hMm, densityKgM3) <= 0 ||
    tMm < 0 ||
    offsetMm < 0 ||
    quantity < 1 ||
    seamMm < 0 ||
    splitParts < 1
  ) {
    return invalidFab('يرجى إدخال أبعاد موجبة وإزاحة لا مركزية صحيحة.');
  }

  const d1m = meanDiameter(d1Mm, tMm, dimRef);
  const d2m = meanDiameter(d2Mm, tMm, dimRef);
  if (d1m <= 0 || d2m <= 0) {
    return invalidFab('السمك أكبر من القطر المُدخل.');
  }

  const r1 = d1m / 2.0;
  const r2 = d2m / 2.0;
  const segsPerPart = splitParts > 1 ? Math.max(10, Math.ceil(segments / splitParts)) : segments;
  const totalSegs = segsPerPart * splitParts;

  const P3: Point3D[] = [];
  const Q3: Point3D[] = [];
  for (let i = 0; i <= totalSegs; i++) {
    const phi = (2.0 * Math.PI * i) / totalSegs;
    P3.push([r1 * Math.cos(phi), r1 * Math.sin(phi), 0]);
    Q3.push([offsetMm + r2 * Math.cos(phi), r2 * Math.sin(phi), hMm]);
  }

  const dphi = (2.0 * Math.PI) / totalSegs;
  const c1 = 2.0 * r1 * Math.sin(dphi / 2.0);
  const c2 = 2.0 * r2 * Math.sin(dphi / 2.0);

  const flatPolys: Polyline2D[] = [];
  const flatDims: DimensionCallout[] = [];
  const flatNotes: TextNote2D[] = [];
  let areaMm2 = 0;
  let cursorX = 0;
  const gapSplit = 25.0;
  let allBasePts: Point2D[] = [];

  for (let pIdx = 0; pIdx < splitParts; pIdx++) {
    const sIdx = pIdx * segsPerPart;
    const subP3 = P3.slice(sIdx, sIdx + segsPerPart + 1);
    const subQ3 = Q3.slice(sIdx, sIdx + segsPerPart + 1);

    const g0 = dist3(subP3[0], subQ3[0]);
    const P2: Point2D[] = [[0, 0]];
    const Q2: Point2D[] = [[0, g0]];
    for (let i = 0; i < segsPerPart; i++) {
      const diagI = dist3(subP3[i], subQ3[i + 1]);
      const gNext = dist3(subP3[i + 1], subQ3[i + 1]);
      const qNext = intersectCircles2D(P2[i], diagI, Q2[i], c2, 1);
      const pNext = intersectCircles2D(qNext, gNext, P2[i], c1, -1);
      Q2.push(qNext);
      P2.push(pNext);
      areaMm2 +=
        triArea3(subP3[i], subQ3[i], subQ3[i + 1]) + triArea3(subP3[i], subQ3[i + 1], subP3[i + 1]);
    }

    const subPolys: Polyline2D[] = [];
    if (seamMm > 0) {
      subPolys.push({ points: [P2[0], Q2[0]], closed: false, layer: 'BEND_LINES', style: 'dashed' });
      subPolys.push({
        points: [P2[P2.length - 1], Q2[Q2.length - 1]],
        closed: false,
        layer: 'BEND_LINES',
        style: 'dashed',
      });
    }
    const [pExt, qExt] = applyEndSeamAllowance(P2, Q2, seamMm);
    subPolys.push({ points: [...pExt, ...[...qExt].reverse()], closed: true, layer: 'CUT_OUTER', style: 'solid' });

    const stepG = Math.max(1, Math.floor(segsPerPart / (splitParts === 1 ? 12 : 6)));
    for (let i = 0; i <= segsPerPart; i += stepG) {
      subPolys.push({ points: [P2[i], Q2[i]], closed: false, layer: 'BEND_LINES', style: 'dashed' });
    }

    const subDims: DimensionCallout[] =
      pIdx === 0
        ? [
            {
              p1: P2[0],
              p2: P2[P2.length - 1],
              offset: 30,
              text: `وتر القوس (${splitParts > 1 ? 'الجزء' : 'القاعدة'})`,
            },
          ]
        : [];
    const midI = Math.floor(segsPerPart / 2);
    const noteStr =
      splitParts > 1 ? `جزء ${pIdx + 1}/${splitParts}` : `إفراد التثليث (${totalSegs} ضلع)`;
    const loc = normalizeFlatGeometry(subPolys, subDims, [
      { x: P2[midI][0], y: (P2[midI][1] + Q2[midI][1]) / 2.0, text: noteStr, height: 11 },
    ]);
    for (const pl of loc.polys) {
      flatPolys.push({ ...pl, points: pl.points.map((pt) => [pt[0] + cursorX, pt[1]]) });
    }
    for (const d of loc.dims) {
      flatDims.push({ ...d, p1: [d.p1[0] + cursorX, d.p1[1]], p2: [d.p2[0] + cursorX, d.p2[1]] });
    }
    for (const n of loc.notes) {
      flatNotes.push({ ...n, x: n.x + cursorX });
    }
    if (pIdx === 0) allBasePts = P2;
    cursorX += loc.width + gapSplit;
  }

  const elevOutline: Polyline2D = {
    points: [
      [-d1Mm / 2.0, 0],
      [d1Mm / 2.0, 0],
      [offsetMm + d2Mm / 2.0, hMm],
      [offsetMm - d2Mm / 2.0, hMm],
    ],
    closed: true,
    layer: 'ELEVATION_OUTLINE',
    style: 'solid',
  };
  const elevC1: Polyline2D = {
    points: [
      [0, -hMm * 0.08],
      [0, hMm * 0.45],
    ],
    closed: false,
    layer: 'CENTERLINES',
    style: 'center',
  };
  const elevC2: Polyline2D = {
    points: [
      [offsetMm, hMm * 0.55],
      [offsetMm, hMm * 1.08],
    ],
    closed: false,
    layer: 'CENTERLINES',
    style: 'center',
  };
  const elevDims: DimensionCallout[] = [
    { p1: [-d1Mm / 2.0, 0], p2: [d1Mm / 2.0, 0], offset: 28, text: `Ø1 = ${formatCleanNumber(d1Mm)} مم` },
    {
      p1: [offsetMm - d2Mm / 2.0, hMm],
      p2: [offsetMm + d2Mm / 2.0, hMm],
      offset: 26,
      text: `Ø2 = ${formatCleanNumber(d2Mm)} مم`,
    },
    { p1: [0, hMm], p2: [offsetMm, hMm], offset: 50, text: `إزاحة e = ${formatCleanNumber(offsetMm)} مم` },
  ];

  const norm = normalizeFlatGeometry(flatPolys, flatDims, flatNotes);
  const areaM2 = areaMm2 / 1e6;
  const unitW = tMm > 0 ? areaM2 * (tMm / 1000.0) * densityKgM3 : 0.0;
  const totW = unitW * quantity;

  const genLengths = Array.from({ length: totalSegs + 1 }, (_, i) => dist3(P3[i], Q3[i]));
  const stationsRows: string[][] = [];
  const stepSt = Math.max(1, Math.floor(segsPerPart / 12));
  for (let i = 0; i <= segsPerPart; i += stepSt) {
    const deg = (360.0 * i) / totalSegs;
    const gLen = dist3(P3[i], Q3[i]);
    const dLen = i < totalSegs ? dist3(P3[i], Q3[(i + 1) % totalSegs]) : 0.0;
    const coordTxt =
      i < allBasePts.length ? `(${allBasePts[i][0].toFixed(1)}, ${allBasePts[i][1].toFixed(1)})` : '—';
    stationsRows.push([`${deg.toFixed(0)}°`, gLen.toFixed(1), dLen ? dLen.toFixed(1) : '—', coordTxt]);
  }

  const specs: [string, string][] = [
    [
      'الشكل الهندسي',
      `مسلوب دائري لامركزي (${splitParts > 1 ? `مقسّم إلى ${splitParts} أجزاء` : 'التثليث الدقيق'})`,
    ],
    [
      'الأقطار والارتفاع',
      `Ø1=${formatCleanNumber(d1Mm)} → Ø2=${formatCleanNumber(d2Mm)} مم  |  H=${formatCleanNumber(hMm)} مم`,
    ],
    ['الإزاحة اللامركزية (Offset e)', `${formatCleanNumber(offsetMm)} مم`],
    [
      'أقصر / أطول راسم',
      `أقصر = ${Math.min(...genLengths).toFixed(2)} مم  |  أطول = ${Math.max(...genLengths).toFixed(2)} مم`,
    ],
    ['أبعاد لوح القص (Blank)', `${norm.width.toFixed(1)} × ${norm.height.toFixed(1)} مم`],
    ['المساحة السطحية للقطعة الكاملة', `${areaM2.toFixed(4)} م²`],
    ['وزن المسلوب / الإجمالي', `${unitW.toFixed(2)} كجم  |  إجمالي (${quantity}): ${totW.toFixed(2)} كجم`],
  ];

  const steps3d = splitParts > 1 ? Math.max(36, splitParts * 8) : 36;
  const ro1_3d = Math.max(d1Mm * 0.5, 2.0);
  const ro2_3d = Math.max(d2Mm * 0.5, 2.0);
  const tVis = Math.min(ro1_3d * 0.45, ro2_3d * 0.45, Math.max(tMm, ro1_3d * 0.035));
  const ri1_3d = Math.max(0.5, ro1_3d - tVis);
  const ri2_3d = Math.max(0.5, ro2_3d - tVis);
  const ringBotO: Point3D[] = [];
  const ringTopO: Point3D[] = [];
  const ringBotI: Point3D[] = [];
  const ringTopI: Point3D[] = [];
  for (let k = 0; k < steps3d; k++) {
    const phi = (2 * Math.PI * k) / steps3d;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    ringBotO.push([ro1_3d * c, ro1_3d * s, 0]);
    ringTopO.push([offsetMm + ro2_3d * c, ro2_3d * s, hMm]);
    ringBotI.push([ri1_3d * c, ri1_3d * s, 0]);
    ringTopI.push([offsetMm + ri2_3d * c, ri2_3d * s, hMm]);
  }
  const splitIdxs3d =
    splitParts > 1
      ? Array.from({ length: splitParts }, (_, k) => Math.round((k * steps3d) / splitParts) % steps3d)
      : [0];
  const { faces: mFaces, edges: mEdges } = buildLoftedShell3D({
    outerRings: [ringBotO, ringTopO],
    innerRings: [ringBotI, ringTopI],
    outerRole: 'outer',
    splitIndices: splitIdxs3d,
    weldRingIndices: [0, 1],
  });
  mEdges.push({ p1: [0, 0, -hMm * 0.08], p2: [0, 0, hMm * 0.55], role: 'centerline' });
  mEdges.push({ p1: [offsetMm, 0, hMm * 0.45], p2: [offsetMm, 0, hMm * 1.12], role: 'centerline' });
  const dims3d: MeshDim3D[] = [
    { p1: [-ro1_3d, 0, 0], p2: [ro1_3d, 0, 0], offset_dir: [0, -1, -0.3], text: `Ø1 = ${formatCleanNumber(d1Mm)} مم` },
    {
      p1: [offsetMm - ro2_3d, 0, hMm],
      p2: [offsetMm + ro2_3d, 0, hMm],
      offset_dir: [0, -1, 0.4],
      text: `Ø2 = ${formatCleanNumber(d2Mm)} مم`,
    },
    { p1: [0, 0, hMm], p2: [offsetMm, 0, hMm], offset_dir: [0, 0, 1], text: `e = ${formatCleanNumber(offsetMm)} مم` },
    { p1: [-ro1_3d, 0, 0], p2: [-ro1_3d, 0, hMm], offset_dir: [-1, 0, 0], text: `H = ${formatCleanNumber(hMm)} مم` },
  ];
  const mesh3d = finalizeMesh3D(mFaces, mEdges, dims3d);

  const splitTag = splitParts > 1 ? ` [مقسم ${splitParts} أجزاء]` : '';
  return {
    valid: true,
    error: '',
    shape_kind: 'مسلوب لامركزي',
    title: `مسلوب لامركزي Ø${formatCleanNumber(d1Mm)}/Ø${formatCleanNumber(d2Mm)} إزاحة ${formatCleanNumber(offsetMm)} × H${formatCleanNumber(hMm)}${splitTag}`,
    elevation_lines: [elevOutline, elevC1, elevC2],
    elevation_dims: elevDims,
    flat_patterns: norm.polys,
    flat_dims: norm.dims,
    flat_notes: norm.notes,
    blank_width_mm: norm.width,
    blank_height_mm: norm.height,
    surface_area_m2: areaM2,
    unit_weight_kg: unitW,
    total_weight_kg: totW,
    total_weight_tons: totW / 1000.0,
    summary_specs: specs,
    stations_headers: ['زاوية الدوران', 'طول الراسم (مم)', 'طول القطر المائل (مم)', 'إحداثي القاعدة (X,Y)'],
    stations_rows: stationsRows,
    mesh_3d: mesh3d,
  };
}

export function buildSquareToRound(params: {
  aMm: number;
  bMm: number;
  dMm: number;
  hMm: number;
  tMm: number;
  densityKgM3: number;
  quantity?: number;
  exMm?: number;
  eyMm?: number;
  dimRef?: string;
  seamMm?: number;
  ptsPerQuad?: number;
}): FabricationResult {
  const {
    aMm,
    bMm,
    dMm,
    hMm,
    tMm,
    densityKgM3,
    quantity = 1,
    exMm = 0,
    eyMm = 0,
    dimRef = 'خارجي OD',
    seamMm = 0,
    ptsPerQuad = 8,
  } = params;

  if (Math.min(aMm, bMm, dMm, hMm, densityKgM3) <= 0 || tMm < 0 || quantity < 1 || seamMm < 0) {
    return invalidFab('يرجى إدخال أبعاد موجبة صحيحة للمربع/المستطيل والدائرة والارتفاع.');
  }

  const am = meanDiameter(aMm, tMm, dimRef);
  const bm = meanDiameter(bMm, tMm, dimRef);
  const dm = meanDiameter(dMm, tMm, dimRef);
  if (Math.min(am, bm, dm) <= 0) {
    return invalidFab('السمك أكبر من الأبعاد المُدخلة.');
  }

  const r = dm / 2.0;
  const M0: Point3D = [0, -bm / 2.0, 0];
  const C: Point3D[] = [
    [am / 2.0, -bm / 2.0, 0],
    [am / 2.0, bm / 2.0, 0],
    [-am / 2.0, bm / 2.0, 0],
    [-am / 2.0, -bm / 2.0, 0],
  ];
  const totalPts = 4 * ptsPerQuad;
  const Q3: Point3D[] = [];
  for (let k = 0; k <= totalPts; k++) {
    const ang = -Math.PI / 2.0 + (2.0 * Math.PI * k) / totalPts;
    Q3.push([exMm + r * Math.cos(ang), eyMm + r * Math.sin(ang), hMm]);
  }

  const dphi = (2.0 * Math.PI) / totalPts;
  const cArc = 2.0 * r * Math.sin(dphi / 2.0);
  const seamLen0 = dist3(M0, Q3[0]);
  const m02d: Point2D = [0, 0];
  const q02d: Point2D = [0, seamLen0];

  const bottomChain: Point2D[] = [m02d];
  const topChain: Point2D[] = [q02d];
  const bendLines: Polyline2D[] = [];
  let areaMm2 = 0;

  let curB3 = M0;
  let curB2 = m02d;
  let curQIdx = 0;
  let curQ2 = q02d;

  for (let quadIdx = 0; quadIdx < 4; quadIdx++) {
    const nextC3 = C[quadIdx];
    const dBc = dist3(curB3, nextC3);
    const dQc = dist3(Q3[curQIdx], nextC3);
    const nextC2 = intersectCircles2D(curQ2, dQc, curB2, dBc, -1);
    areaMm2 += triArea3(curB3, nextC3, Q3[curQIdx]);
    bottomChain.push(nextC2);
    bendLines.push({ points: [nextC2, curQ2], closed: false, layer: 'BEND_LINES', style: 'dashed' });
    curB3 = nextC3;
    curB2 = nextC2;

    for (let s = 0; s < ptsPerQuad; s++) {
      const nxtQ3 = Q3[curQIdx + 1];
      const dBq = dist3(curB3, nxtQ3);
      const nxtQ2 = intersectCircles2D(curB2, dBq, curQ2, cArc, 1);
      areaMm2 += triArea3(curB3, Q3[curQIdx], nxtQ3);
      topChain.push(nxtQ2);
      curQIdx += 1;
      curQ2 = nxtQ2;
    }
    bendLines.push({ points: [curB2, curQ2], closed: false, layer: 'BEND_LINES', style: 'dashed' });
  }

  const dCm = dist3(curB3, M0);
  const dQm = dist3(Q3[curQIdx], M0);
  const mEnd2d = intersectCircles2D(curQ2, dQm, curB2, dCm, -1);
  areaMm2 += triArea3(curB3, M0, Q3[curQIdx]);
  bottomChain.push(mEnd2d);

  const flatPolys: Polyline2D[] = [...bendLines];
  if (seamMm > 0) {
    flatPolys.push({ points: [bottomChain[0], topChain[0]], closed: false, layer: 'BEND_LINES', style: 'dashed' });
    flatPolys.push({
      points: [bottomChain[bottomChain.length - 1], topChain[topChain.length - 1]],
      closed: false,
      layer: 'BEND_LINES',
      style: 'dashed',
    });
  }
  const [bExt, tExt] = applyEndSeamAllowance(bottomChain, topChain, seamMm);
  flatPolys.push({ points: [...bExt, ...[...tExt].reverse()], closed: true, layer: 'CUT_OUTER', style: 'solid' });

  const elevOutline: Polyline2D = {
    points: [
      [-aMm / 2.0, 0],
      [aMm / 2.0, 0],
      [exMm + dMm / 2.0, hMm],
      [exMm - dMm / 2.0, hMm],
    ],
    closed: true,
    layer: 'ELEVATION_OUTLINE',
    style: 'solid',
  };
  const elevCenter: Polyline2D = {
    points: [
      [0, -hMm * 0.08],
      [exMm, hMm * 1.08],
    ],
    closed: false,
    layer: 'CENTERLINES',
    style: 'center',
  };
  const elevDims: DimensionCallout[] = [
    {
      p1: [-aMm / 2.0, 0],
      p2: [aMm / 2.0, 0],
      offset: -Math.max(22, hMm * 0.16),
      text: `A = ${formatCleanNumber(aMm)} × B = ${formatCleanNumber(bMm)} مم`,
    },
    {
      p1: [exMm - dMm / 2.0, hMm],
      p2: [exMm + dMm / 2.0, hMm],
      offset: Math.max(22, hMm * 0.16),
      text: `Ø = ${formatCleanNumber(dMm)} مم`,
    },
    {
      p1: [aMm / 2.0, 0],
      p2: [exMm + dMm / 2.0, hMm],
      offset: Math.max(26, aMm * 0.14),
      text: `H = ${formatCleanNumber(hMm)} مم`,
    },
  ];

  const norm = normalizeFlatGeometry(
    flatPolys,
    [{ p1: bottomChain[1], p2: bottomChain[2], offset: -22, text: `ضلع B=${formatCleanNumber(bm)} مم` }],
    [{ x: bottomChain[2][0], y: topChain[Math.floor(totalPts / 2)][1] * 0.6, text: 'إفراد مربع/مستطيل إلى دائري' }],
  );

  const areaM2 = areaMm2 / 1e6;
  const unitW = tMm > 0 ? areaM2 * (tMm / 1000.0) * densityKgM3 : 0.0;
  const totW = unitW * quantity;

  const stationsRows: string[][] = [
    ['منتصف الأمام (اللحام)', dist3(M0, Q3[0]).toFixed(2), `(${bottomChain[0][0].toFixed(1)}, ${bottomChain[0][1].toFixed(1)})`],
    ['الركن C1', dist3(C[0], Q3[0]).toFixed(2), `(${bottomChain[1][0].toFixed(1)}, ${bottomChain[1][1].toFixed(1)})`],
    ['الركن C2', dist3(C[1], Q3[ptsPerQuad]).toFixed(2), `(${bottomChain[2][0].toFixed(1)}, ${bottomChain[2][1].toFixed(1)})`],
    ['الركن C3', dist3(C[2], Q3[2 * ptsPerQuad]).toFixed(2), `(${bottomChain[3][0].toFixed(1)}, ${bottomChain[3][1].toFixed(1)})`],
    ['الركن C4', dist3(C[3], Q3[3 * ptsPerQuad]).toFixed(2), `(${bottomChain[4][0].toFixed(1)}, ${bottomChain[4][1].toFixed(1)})`],
  ];

  const specs: [string, string][] = [
    ['الشكل الهندسي', 'تحويلة مربع/مستطيل إلى دائري (Square-to-Round)'],
    ['مقاس القاعدة المستطيلة', `A=${formatCleanNumber(aMm)} × B=${formatCleanNumber(bMm)} مم`],
    [
      'القطر العلوي والارتفاع',
      `Ø=${formatCleanNumber(dMm)} مم  |  H=${formatCleanNumber(hMm)} مم  |  إزاحة (${formatCleanNumber(exMm)}, ${formatCleanNumber(eyMm)}) مم`,
    ],
    ['أبعاد لوح القص (Blank)', `${norm.width.toFixed(1)} × ${norm.height.toFixed(1)} مم`],
    ['المساحة السطحية للقطعة', `${areaM2.toFixed(4)} م²`],
    ['وزن القطعة / الإجمالي', `${unitW.toFixed(2)} كجم  |  إجمالي (${quantity}): ${totW.toFixed(2)} كجم`],
  ];

  const tVis = Math.min(aMm * 0.25, bMm * 0.25, dMm * 0.25, Math.max(tMm, Math.min(aMm, bMm) * 0.025));
  const roTop = dMm * 0.5;
  const riTop = Math.max(0.5, roTop - tVis);
  const ao = aMm * 0.5;
  const bo = bMm * 0.5;
  const ai = Math.max(0.5, ao - tVis);
  const bi = Math.max(0.5, bo - tVis);

  const Co: Point3D[] = [
    [ao, -bo, 0],
    [ao, bo, 0],
    [-ao, bo, 0],
    [-ao, -bo, 0],
  ];
  const Ci: Point3D[] = [
    [ai, -bi, 0],
    [ai, bi, 0],
    [-ai, bi, 0],
    [-ai, -bi, 0],
  ];
  const botO3d: Point3D[] = [];
  const botI3d: Point3D[] = [];
  const topO3d: Point3D[] = [];
  const topI3d: Point3D[] = [];
  for (let k = 0; k < totalPts; k++) {
    const ang = -Math.PI / 2.0 + (2.0 * Math.PI * k) / totalPts;
    topO3d.push([exMm + roTop * Math.cos(ang), eyMm + roTop * Math.sin(ang), hMm]);
    topI3d.push([exMm + riTop * Math.cos(ang), eyMm + riTop * Math.sin(ang), hMm]);
    const qIdx = Math.floor((k + Math.floor(ptsPerQuad / 2)) / ptsPerQuad) % 4;
    botO3d.push(Co[qIdx]);
    botI3d.push(Ci[qIdx]);
  }
  const { faces: mFaces, edges: mEdges } = buildLoftedShell3D({
    outerRings: [botO3d, topO3d],
    innerRings: [botI3d, topI3d],
    outerRole: 'outer',
    splitIndices: [0, 1, 2, 3].map((k) => k * ptsPerQuad),
    weldRingIndices: [0, 1],
  });
  const dims3d: MeshDim3D[] = [
    {
      p1: [-ao, -bo, 0],
      p2: [ao, -bo, 0],
      offset_dir: [0, -1, 0],
      text: `A=${formatCleanNumber(aMm)} × B=${formatCleanNumber(bMm)} مم`,
    },
    {
      p1: [exMm - roTop, eyMm, hMm],
      p2: [exMm + roTop, eyMm, hMm],
      offset_dir: [0, 0, 1],
      text: `Ø = ${formatCleanNumber(dMm)} مم`,
    },
    { p1: [ao, -bo, 0], p2: [ao, -bo, hMm], offset_dir: [1, 0, 0], text: `H = ${formatCleanNumber(hMm)} مم` },
  ];
  const mesh3d = finalizeMesh3D(mFaces, mEdges, dims3d);

  return {
    valid: true,
    error: '',
    shape_kind: 'مربع إلى دائري',
    title: `تحويلة ${formatCleanNumber(aMm)}×${formatCleanNumber(bMm)} → Ø${formatCleanNumber(dMm)} × H${formatCleanNumber(hMm)}`,
    elevation_lines: [elevOutline, elevCenter],
    elevation_dims: elevDims,
    flat_patterns: norm.polys,
    flat_dims: norm.dims,
    flat_notes: norm.notes,
    blank_width_mm: norm.width,
    blank_height_mm: norm.height,
    surface_area_m2: areaM2,
    unit_weight_kg: unitW,
    total_weight_kg: totW,
    total_weight_tons: totW / 1000.0,
    summary_specs: specs,
    stations_headers: ['النقطة', 'طول خط الثني (مم)', 'إحداثي القاعدة (X,Y)'],
    stations_rows: stationsRows,
    mesh_3d: mesh3d,
  };
}

export function buildMiteredElbow(params: {
  dMm: number;
  rBendMm: number;
  angleDeg: number;
  segmentsCount: number;
  tMm: number;
  densityKgM3: number;
  quantity?: number;
  dimRef?: string;
  seamMm?: number;
  arcSteps?: number;
}): FabricationResult {
  const {
    dMm,
    rBendMm,
    angleDeg,
    segmentsCount,
    tMm,
    densityKgM3,
    quantity = 1,
    dimRef = 'خارجي OD',
    seamMm = 0,
    arcSteps = 72,
  } = params;

  if (
    Math.min(dMm, rBendMm, angleDeg, densityKgM3) <= 0 ||
    tMm < 0 ||
    segmentsCount < 2 ||
    quantity < 1
  ) {
    return invalidFab('أدخل القطر ونصف قطر الانحناء والزاوية وعدد القطع (≥ 2) بشكل صحيح.');
  }
  if (angleDeg > 180.0) {
    return invalidFab('زاوية الكوع يجب أن تكون أقل من أو تساوي 180 درجة.');
  }

  const dm = meanDiameter(dMm, tMm, dimRef);
  if (dm <= 0) return invalidFab('السمك أكبر من القطر المُدخل.');
  const rm = dm / 2.0;
  const rOut = dMm / 2.0;

  const cuts = segmentsCount - 1;
  const gammaRad = ((angleDeg * Math.PI) / 180.0) / (2.0 * cuts);
  if (gammaRad >= (80.0 * Math.PI) / 180.0) {
    return invalidFab('زاوية القص لكل وصلة كبيرة جداً. زد عدد الوصلات.');
  }

  const centerHalf = rBendMm * Math.tan(gammaRad);
  const amp = rm * Math.tan(gammaRad);
  if (centerHalf <= amp + 0.5) {
    return invalidFab('نصف قطر الانحناء (R) صغير جداً مقارنة بقطر الماسورة وعدد الوصلات.');
  }

  const elevLines: Polyline2D[] = [];
  const thetaTotal = (angleDeg * Math.PI) / 180.0;
  let prevInner: Point2D = [rBendMm - rOut, 0];
  let prevOuter: Point2D = [rBendMm + rOut, 0];
  const jointAngles = [
    0,
    ...Array.from({ length: cuts }, (_, k) => gammaRad * (2 * k + 1)),
    thetaTotal,
  ];
  for (let idx = 0; idx < jointAngles.length - 1; idx++) {
    const a1 = jointAngles[idx + 1];
    const pIn1: Point2D = [(rBendMm - rOut) * Math.cos(a1), (rBendMm - rOut) * Math.sin(a1)];
    const pOut1: Point2D = [(rBendMm + rOut) * Math.cos(a1), (rBendMm + rOut) * Math.sin(a1)];
    elevLines.push({
      points: [prevInner, prevOuter, pOut1, pIn1],
      closed: true,
      layer: 'ELEVATION_OUTLINE',
      style: 'solid',
    });
    prevInner = pIn1;
    prevOuter = pOut1;
  }

  const clPts: Point2D[] = Array.from({ length: 37 }, (_, i) => [
    rBendMm * Math.cos((thetaTotal * i) / 36),
    rBendMm * Math.sin((thetaTotal * i) / 36),
  ]);
  elevLines.push({ points: clPts, closed: false, layer: 'CENTERLINES', style: 'center' });

  const elevDims: DimensionCallout[] = [
    { p1: [rBendMm - rOut, 0], p2: [rBendMm + rOut, 0], offset: 26, text: `Ø = ${formatCleanNumber(dMm)} مم` },
    { p1: [0, 0], p2: [rBendMm, 0], offset: 54, text: `R = ${formatCleanNumber(rBendMm)} مم` },
  ];

  const circ = Math.PI * dm;
  const flatPolys: Polyline2D[] = [];
  const flatNotes: TextNote2D[] = [];

  const endBot: Point2D[] = [
    [0, 0],
    [circ, 0],
  ];
  const endTop: Point2D[] = Array.from({ length: arcSteps + 1 }, (_, i) => [
    (circ * i) / arcSteps,
    centerHalf + amp * Math.cos((2.0 * Math.PI * i) / arcSteps),
  ]);
  const [ebExt, etExt] = applyEndSeamAllowance(endBot, endTop, seamMm);
  flatPolys.push({ points: [...ebExt, ...[...etExt].reverse()], closed: true, layer: 'CUT_OUTER', style: 'solid' });
  flatNotes.push({
    x: circ / 2.0,
    y: centerHalf * 0.45,
    text: `إفراد وصلة طرفية (عدد 2) — زاوية ${((gammaRad * 180) / Math.PI).toFixed(1)}°`,
  });

  const yOffset = centerHalf + amp + Math.max(25.0, dMm * 0.15) + centerHalf + amp;
  if (cuts >= 2) {
    const midBot: Point2D[] = Array.from({ length: arcSteps + 1 }, (_, i) => [
      (circ * i) / arcSteps,
      yOffset - (centerHalf + amp * Math.cos((2.0 * Math.PI * i) / arcSteps)),
    ]);
    const midTop: Point2D[] = Array.from({ length: arcSteps + 1 }, (_, i) => [
      (circ * i) / arcSteps,
      yOffset + (centerHalf + amp * Math.cos((2.0 * Math.PI * i) / arcSteps)),
    ]);
    const [mbExt, mtExt] = applyEndSeamAllowance(midBot, midTop, seamMm);
    flatPolys.push({ points: [...mbExt, ...[...mtExt].reverse()], closed: true, layer: 'CUT_OUTER', style: 'solid' });
    flatPolys.push({
      points: [
        [0, yOffset],
        [circ, yOffset],
      ],
      closed: false,
      layer: 'CENTERLINES',
      style: 'center',
    });
    flatNotes.push({
      x: circ / 2.0,
      y: yOffset,
      text: `إفراد وصلة وسطى (عدد ${cuts - 1}) — زاوية ${(((2 * gammaRad) * 180) / Math.PI).toFixed(1)}°`,
    });
  }

  const norm = normalizeFlatGeometry(
    flatPolys,
    [{ p1: [0, 0], p2: [circ, 0], offset: -22, text: `محيط الإفراد = ${circ.toFixed(1)} مم` }],
    flatNotes,
  );

  const totalClLenMm = 2.0 * cuts * centerHalf;
  const areaM2 = (circ * totalClLenMm) / 1e6;
  const unitW = tMm > 0 ? areaM2 * (tMm / 1000.0) * densityKgM3 : 0.0;
  const totW = unitW * quantity;

  const stationsRows: string[][] = [];
  for (let k = 0; k <= 12; k++) {
    const deg = k * 30.0;
    const hEnd = centerHalf + amp * Math.cos((deg * Math.PI) / 180.0);
    const hMid = 2.0 * hEnd;
    stationsRows.push([`${deg.toFixed(0)}°`, ((circ * k) / 12.0).toFixed(1), hEnd.toFixed(2), hMid.toFixed(2)]);
  }

  const gammaDeg = (gammaRad * 180) / Math.PI;
  const specs: [string, string][] = [
    ['الشكل الهندسي', `كوع مواسير مجزأ (${segmentsCount} قطع / ${cuts} لحام)`],
    ['القطر ونصف قطر الانحناء', `Ø=${formatCleanNumber(dMm)} مم  |  R=${formatCleanNumber(rBendMm)} مم  |  الزاوية الكلية ${formatCleanNumber(angleDeg)}°`],
    ['زاوية القطع (Miter γ)', `${gammaDeg.toFixed(2)}° للطرفية  |  ${(2 * gammaDeg).toFixed(2)}° للوسطى`],
    [
      'أقصر / أطول ارتفاع للوصلة الوسطى',
      `${(2 * (centerHalf - amp)).toFixed(1)} → ${(2 * (centerHalf + amp)).toFixed(1)} مم`,
    ],
    ['أبعاد لوح القص (نموذج الإفراد)', `${norm.width.toFixed(1)} × ${norm.height.toFixed(1)} مم`],
    ['المساحة السطحية للكوع الكامل', `${areaM2.toFixed(4)} م²`],
    ['وزن الكوع / الإجمالي', `${unitW.toFixed(2)} كجم  |  إجمالي (${quantity}): ${totW.toFixed(2)} كجم`],
  ];

  const nCirc = 28;
  const tVis = Math.min(rOut * 0.4, Math.max(tMm, rOut * 0.05));
  const rInPipe = Math.max(0.5, rOut - tVis);
  const outerRings3d: Point3D[][] = [];
  const innerRings3d: Point3D[][] = [];
  for (const ja of jointAngles) {
    const ca = Math.cos(ja);
    const sa = Math.sin(ja);
    const ringO: Point3D[] = [];
    const ringI: Point3D[] = [];
    for (let k = 0; k < nCirc; k++) {
      const phi = (2.0 * Math.PI * k) / nCirc;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      const roLocal = rBendMm + rOut * cp;
      const riLocal = rBendMm + rInPipe * cp;
      ringO.push([roLocal * ca, rOut * sp, roLocal * sa]);
      ringI.push([riLocal * ca, rInPipe * sp, riLocal * sa]);
    }
    outerRings3d.push(ringO);
    innerRings3d.push(ringI);
  }
  const { faces: mFaces, edges: mEdges } = buildLoftedShell3D({
    outerRings: outerRings3d,
    innerRings: innerRings3d,
    outerRole: 'outer',
    weldRingIndices: outerRings3d.map((_, i) => i),
  });
  const dims3d: MeshDim3D[] = [
    { p1: [rBendMm - rOut, 0, 0], p2: [rBendMm + rOut, 0, 0], offset_dir: [0, 0, -1], text: `Ø = ${formatCleanNumber(dMm)} مم` },
    { p1: [0, 0, 0], p2: [rBendMm, 0, 0], offset_dir: [0, -1, -0.3], text: `R = ${formatCleanNumber(rBendMm)} مم` },
  ];
  const mesh3d = finalizeMesh3D(mFaces, mEdges, dims3d);

  return {
    valid: true,
    error: '',
    shape_kind: 'كوع مواسير مجزأ',
    title: `كوع Ø${formatCleanNumber(dMm)} بزاوية ${formatCleanNumber(angleDeg)}° (${segmentsCount} وصلات)`,
    elevation_lines: elevLines,
    elevation_dims: elevDims,
    flat_patterns: norm.polys,
    flat_dims: norm.dims,
    flat_notes: norm.notes,
    blank_width_mm: norm.width,
    blank_height_mm: norm.height,
    surface_area_m2: areaM2,
    unit_weight_kg: unitW,
    total_weight_kg: totW,
    total_weight_tons: totW / 1000.0,
    summary_specs: specs,
    stations_headers: ['زاوية المحيط', 'المسافة على الإفراد (مم)', 'ارتفاع الطرفية (مم)', 'ارتفاع الوسطى (مم)'],
    stations_rows: stationsRows,
    mesh_3d: mesh3d,
  };
}

export function buildBranchTee(params: {
  dMainMm: number;
  dBranchMm: number;
  branchLengthMm: number;
  angleDeg: number;
  tMm: number;
  densityKgM3: number;
  quantity?: number;
  dimRef?: string;
  arcSteps?: number;
}): FabricationResult {
  const {
    dMainMm,
    dBranchMm,
    branchLengthMm,
    angleDeg,
    tMm,
    densityKgM3,
    quantity = 1,
    dimRef = 'خارجي OD',
    arcSteps = 72,
  } = params;

  if (Math.min(dMainMm, dBranchMm, branchLengthMm, angleDeg, densityKgM3) <= 0 || tMm < 0 || quantity < 1) {
    return invalidFab('يرجى إدخال أقطار وطول وزاوية موجبة صحيحة.');
  }
  if (dBranchMm > dMainMm) {
    return invalidFab('قطر الماسورة الفرعية يجب أن يكون أصغر من أو يساوي قطر الماسورة الرئيسية.');
  }
  if (angleDeg < 15.0 || angleDeg > 90.0) {
    return invalidFab('زاوية التفريعة يجب أن تكون بين 15° و 90°.');
  }

  const dMainM = meanDiameter(dMainMm, tMm, dimRef);
  const dBranchM = meanDiameter(dBranchMm, tMm, dimRef);
  if (dMainM <= 0 || dBranchM <= 0) {
    return invalidFab('السمك أكبر من القطر المُدخل.');
  }

  const Rm = dMainM / 2.0;
  const rb = dBranchM / 2.0;
  const alpha = (angleDeg * Math.PI) / 180.0;
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);

  const sVals: number[] = [];
  const holePts: Point2D[] = [];
  for (let i = 0; i <= arcSteps; i++) {
    const th = (2.0 * Math.PI * i) / arcSteps;
    const y = rb * Math.sin(th);
    const inside = Math.max(0.0, Rm * Rm - y * y);
    const s = (Math.sqrt(inside) - rb * Math.cos(th) * cosA) / sinA;
    sVals.push(s);
    const xHole = s * cosA - rb * Math.cos(th) * sinA;
    const psi = Math.asin(Math.max(-1.0, Math.min(1.0, y / Rm)));
    holePts.push([xHole, Rm * psi]);
  }

  const sMax = Math.max(...sVals);
  const sMin = Math.min(...sVals);
  const sTop = Math.max(branchLengthMm + sMin, sMax + 20.0);
  const cutHeights = sVals.map((s) => sTop - s);

  const mainW = Math.max(dMainMm * 2.2, dBranchMm / sinA + dMainMm);
  const elevMain: Polyline2D = {
    points: [
      [-mainW / 2.0, -dMainMm / 2.0],
      [mainW / 2.0, -dMainMm / 2.0],
      [mainW / 2.0, dMainMm / 2.0],
      [-mainW / 2.0, dMainMm / 2.0],
    ],
    closed: true,
    layer: 'ELEVATION_OUTLINE',
    style: 'solid',
  };

  const saddleElev: Point2D[] = [];
  const halfSteps = Math.floor(arcSteps / 2);
  for (let i = 0; i <= halfSteps; i++) {
    const th = (Math.PI * i) / halfSteps;
    const s = sVals[i];
    const px = s * cosA - (dBranchMm / 2.0) * Math.cos(th) * sinA;
    const pz = s * sinA + (dBranchMm / 2.0) * Math.cos(th) * cosA;
    saddleElev.push([px, pz]);
  }
  const topL: Point2D = [sTop * cosA - (dBranchMm / 2.0) * sinA, sTop * sinA + (dBranchMm / 2.0) * cosA];
  const topR: Point2D = [sTop * cosA + (dBranchMm / 2.0) * sinA, sTop * sinA - (dBranchMm / 2.0) * cosA];
  const elevBranch: Polyline2D = {
    points: [topR, ...saddleElev, topL],
    closed: true,
    layer: 'ELEVATION_OUTLINE',
    style: 'solid',
  };
  const elevCl: Polyline2D = {
    points: [
      [0, 0],
      [sTop * cosA, sTop * sinA],
    ],
    closed: false,
    layer: 'CENTERLINES',
    style: 'center',
  };
  const elevDims: DimensionCallout[] = [
    { p1: [-mainW / 2.0, -dMainMm / 2.0], p2: [-mainW / 2.0, dMainMm / 2.0], offset: -25, text: `رئيسي Ø${formatCleanNumber(dMainMm)}` },
    { p1: topL, p2: topR, offset: 22, text: `فرعي Ø${formatCleanNumber(dBranchMm)} (${formatCleanNumber(angleDeg)}°)` },
  ];

  const circB = Math.PI * dBranchM;
  const branchFlatPts: Point2D[] = Array.from({ length: arcSteps + 1 }, (_, i) => [
    (circB * i) / arcSteps,
    cutHeights[i],
  ]);
  const branchPoly: Polyline2D = {
    points: [[0, 0], [circB, 0], ...[...branchFlatPts].reverse()],
    closed: true,
    layer: 'CUT_OUTER',
    style: 'solid',
  };

  const holeMinY = Math.min(...holePts.map((p) => p[1]));
  const holeMinX = Math.min(...holePts.map((p) => p[0]));
  const holeMaxX = Math.max(...holePts.map((p) => p[0]));
  const maxCutH = Math.max(...cutHeights);
  const holeOffsetY = maxCutH + Math.max(40.0, dBranchMm * 0.4) - holeMinY;
  const holeCx = circB / 2.0 - (holeMinX + holeMaxX) / 2.0;
  const holePoly: Polyline2D = {
    points: holePts.slice(0, -1).map((p) => [p[0] + holeCx, p[1] + holeOffsetY]),
    closed: true,
    layer: 'CUT_OUTER',
    style: 'solid',
  };

  const flatNotes: TextNote2D[] = [
    { x: circB / 2.0, y: maxCutH * 0.35, text: 'إفراد فم الماسورة الفرعية (بق السمكة)' },
    { x: circB / 2.0, y: holeOffsetY, text: 'قالب ثقب الماسورة الرئيسية' },
  ];
  const norm = normalizeFlatGeometry(
    [branchPoly, holePoly],
    [{ p1: [0, 0], p2: [circB, 0], offset: -22, text: `محيط الفرع = ${circB.toFixed(1)} مم` }],
    flatNotes,
  );

  const avgCutLen = cutHeights.slice(0, -1).reduce((acc, v) => acc + v, 0) / arcSteps;
  const areaM2 = (circB * avgCutLen) / 1e6;
  const unitW = tMm > 0 ? areaM2 * (tMm / 1000.0) * densityKgM3 : 0.0;
  const totW = unitW * quantity;

  const stationsRows: string[][] = [];
  for (let k = 0; k <= 12; k++) {
    const idx = Math.floor((arcSteps * k) / 12);
    stationsRows.push([`${(k * 30).toFixed(0)}°`, ((circB * k) / 12.0).toFixed(1), cutHeights[idx].toFixed(2)]);
  }

  const specs: [string, string][] = [
    ['الشكل الهندسي', `تفريعة T / بق سمكة بزاوية ${formatCleanNumber(angleDeg)}°`],
    ['الرئيسي / الفرعي', `رئيسي Ø${formatCleanNumber(dMainMm)} مم  ←  فرعي Ø${formatCleanNumber(dBranchMm)} مم`],
    ['أقل / أقصى ارتفاع للفم', `${Math.min(...cutHeights).toFixed(1)} → ${maxCutH.toFixed(1)} مم`],
    ['محيط الفرع / أبعاد لوح القص', `C=${circB.toFixed(1)} مم  |  Blank: ${norm.width.toFixed(1)} × ${norm.height.toFixed(1)} مم`],
    ['مساحة خامة الفرع', `${areaM2.toFixed(4)} م²`],
    ['وزن الفرع / الإجمالي', `${unitW.toFixed(2)} كجم  |  إجمالي (${quantity}): ${totW.toFixed(2)} كجم`],
  ];

  const nC3 = 28;
  const roM = dMainMm * 0.5;
  const roB = dBranchMm * 0.5;
  const tVm = Math.min(roM * 0.35, Math.max(tMm, roM * 0.04));
  const tVb = Math.min(roB * 0.35, Math.max(tMm, roB * 0.04));
  const riM = Math.max(0.5, roM - tVm);
  const riB = Math.max(0.5, roB - tVb);

  const mainLO: Point3D[] = [];
  const mainRO: Point3D[] = [];
  const mainLI: Point3D[] = [];
  const mainRI: Point3D[] = [];
  for (let k = 0; k < nC3; k++) {
    const phi = (2 * Math.PI * k) / nC3;
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    mainLO.push([-mainW * 0.5, roM * s, roM * c]);
    mainRO.push([mainW * 0.5, roM * s, roM * c]);
    mainLI.push([-mainW * 0.5, riM * s, riM * c]);
    mainRI.push([mainW * 0.5, riM * s, riM * c]);
  }
  const { faces: mFaces, edges: mEdges } = buildLoftedShell3D({
    outerRings: [mainLO, mainRO],
    innerRings: [mainLI, mainRI],
    outerRole: 'outer',
    weldRingIndices: [0, 1],
  });

  const brBotO: Point3D[] = [];
  const brTopO: Point3D[] = [];
  const brBotI: Point3D[] = [];
  const brTopI: Point3D[] = [];
  for (let k = 0; k < nC3; k++) {
    const th = (2.0 * Math.PI * k) / nC3;
    const ybO = roB * Math.sin(th);
    const ybI = riB * Math.sin(th);
    const sO = (Math.sqrt(Math.max(0, roM * roM - ybO * ybO)) - roB * Math.cos(th) * cosA) / sinA;
    const sI = (Math.sqrt(Math.max(0, riM * riM - ybI * ybI)) - riB * Math.cos(th) * cosA) / sinA;
    brBotO.push([sO * cosA - roB * Math.cos(th) * sinA, ybO, sO * sinA + roB * Math.cos(th) * cosA]);
    brTopO.push([sTop * cosA - roB * Math.cos(th) * sinA, ybO, sTop * sinA + roB * Math.cos(th) * cosA]);
    brBotI.push([sI * cosA - riB * Math.cos(th) * sinA, ybI, sI * sinA + riB * Math.cos(th) * cosA]);
    brTopI.push([sTop * cosA - riB * Math.cos(th) * sinA, ybI, sTop * sinA + riB * Math.cos(th) * cosA]);
  }
  const { faces: bFaces, edges: bEdges } = buildLoftedShell3D({
    outerRings: [brBotO, brTopO],
    innerRings: [brBotI, brTopI],
    outerRole: 'branch',
    weldRingIndices: [0, 1],
  });
  mFaces.push(...bFaces);
  mEdges.push(...bEdges);

  const dims3d: MeshDim3D[] = [
    { p1: [-mainW * 0.5, 0, -roM], p2: [-mainW * 0.5, 0, roM], offset_dir: [-1, 0, 0], text: `رئيسي Ø${formatCleanNumber(dMainMm)}` },
    {
      p1: [sTop * cosA - roB * sinA, 0, sTop * sinA + roB * cosA],
      p2: [sTop * cosA + roB * sinA, 0, sTop * sinA - roB * cosA],
      offset_dir: [0, 0, 1],
      text: `فرعي Ø${formatCleanNumber(dBranchMm)}`,
    },
  ];
  const mesh3d = finalizeMesh3D(mFaces, mEdges, dims3d);

  return {
    valid: true,
    error: '',
    shape_kind: 'تفريعة T / بق سمكة',
    title: `تفريعة Ø${formatCleanNumber(dBranchMm)} على Ø${formatCleanNumber(dMainMm)} بزاوية ${formatCleanNumber(angleDeg)}°`,
    elevation_lines: [elevMain, elevBranch, elevCl],
    elevation_dims: elevDims,
    flat_patterns: norm.polys,
    flat_dims: norm.dims,
    flat_notes: norm.notes,
    blank_width_mm: norm.width,
    blank_height_mm: norm.height,
    surface_area_m2: areaM2,
    unit_weight_kg: unitW,
    total_weight_kg: totW,
    total_weight_tons: totW / 1000.0,
    summary_specs: specs,
    stations_headers: ['زاوية المحيط', 'المسافة على المحيط (مم)', 'طول القص من القمة (مم)'],
    stations_rows: stationsRows,
    mesh_3d: mesh3d,
  };
}

export function buildObliquePipe(params: {
  dMm: number;
  lMm: number;
  angle1Deg: number;
  angle2Deg: number;
  tMm: number;
  densityKgM3: number;
  quantity?: number;
  dimRef?: string;
  seamMm?: number;
  arcSteps?: number;
}): FabricationResult {
  const {
    dMm,
    lMm,
    angle1Deg,
    angle2Deg,
    tMm,
    densityKgM3,
    quantity = 1,
    dimRef = 'خارجي OD',
    seamMm = 0,
    arcSteps = 72,
  } = params;

  if (Math.min(dMm, lMm, densityKgM3) <= 0 || tMm < 0 || quantity < 1 || seamMm < 0) {
    return invalidFab('يرجى إدخال قطر وطول وكثافة موجبة صحيحة.');
  }
  if (Math.abs(angle1Deg) >= 80.0 || Math.abs(angle2Deg) >= 80.0) {
    return invalidFab('زاوية الشطف يجب أن تكون أقل من 80 درجة.');
  }

  const dm = meanDiameter(dMm, tMm, dimRef);
  if (dm <= 0) return invalidFab('السمك أكبر من القطر المُدخل.');
  const rm = dm / 2.0;
  const rOut = dMm / 2.0;
  const t1 = Math.tan((angle1Deg * Math.PI) / 180.0);
  const t2 = Math.tan((angle2Deg * Math.PI) / 180.0);

  const botY = Array.from({ length: arcSteps + 1 }, (_, i) => rm * t1 * Math.cos((2.0 * Math.PI * i) / arcSteps));
  const topY = Array.from(
    { length: arcSteps + 1 },
    (_, i) => lMm + rm * t2 * Math.cos((2.0 * Math.PI * i) / arcSteps),
  );
  if (topY.some((ty, i) => ty <= botY[i] + 1.0)) {
    return invalidFab('طول الماسورة غير كافٍ مقارنة بزوايا الشطف المُدخلة.');
  }

  const elevOutline: Polyline2D = {
    points: [
      [-rOut, -rOut * t1],
      [rOut, rOut * t1],
      [rOut, lMm + rOut * t2],
      [-rOut, lMm - rOut * t2],
    ],
    closed: true,
    layer: 'ELEVATION_OUTLINE',
    style: 'solid',
  };
  const elevCl: Polyline2D = {
    points: [
      [0, Math.min(...botY) - 10],
      [0, Math.max(...topY) + 10],
    ],
    closed: false,
    layer: 'CENTERLINES',
    style: 'center',
  };
  const elevDims: DimensionCallout[] = [
    { p1: [-rOut, 0], p2: [rOut, 0], offset: -25, text: `Ø = ${formatCleanNumber(dMm)} مم` },
    { p1: [rOut, 0], p2: [rOut, lMm], offset: 26, text: `L محور = ${formatCleanNumber(lMm)} مم` },
  ];

  const circ = Math.PI * dm;
  const botPts: Point2D[] = Array.from({ length: arcSteps + 1 }, (_, i) => [(circ * i) / arcSteps, botY[i]]);
  const topPts: Point2D[] = Array.from({ length: arcSteps + 1 }, (_, i) => [(circ * i) / arcSteps, topY[i]]);
  const [bExt, tExt] = applyEndSeamAllowance(botPts, topPts, seamMm);
  const flatPolys: Polyline2D[] = [
    { points: [...bExt, ...[...tExt].reverse()], closed: true, layer: 'CUT_OUTER', style: 'solid' },
  ];
  if (seamMm > 0) {
    flatPolys.push({ points: [botPts[0], topPts[0]], closed: false, layer: 'BEND_LINES', style: 'dashed' });
    flatPolys.push({
      points: [botPts[botPts.length - 1], topPts[topPts.length - 1]],
      closed: false,
      layer: 'BEND_LINES',
      style: 'dashed',
    });
  }

  const minBotY = Math.min(...botY);
  const norm = normalizeFlatGeometry(
    flatPolys,
    [{ p1: [0, minBotY], p2: [circ, minBotY], offset: -22, text: `المحيط = ${circ.toFixed(1)} مم` }],
    [{ x: circ / 2.0, y: lMm / 2.0, text: `شطف ${formatCleanNumber(angle1Deg)}° / ${formatCleanNumber(angle2Deg)}°` }],
  );

  const areaM2 = (circ * lMm) / 1e6;
  const unitW = tMm > 0 ? areaM2 * (tMm / 1000.0) * densityKgM3 : 0.0;
  const totW = unitW * quantity;

  const stationsRows: string[][] = [];
  for (let k = 0; k <= 12; k++) {
    const idx = Math.floor((arcSteps * k) / 12);
    stationsRows.push([
      `${k * 30}°`,
      ((circ * k) / 12.0).toFixed(1),
      botY[idx].toFixed(2),
      topY[idx].toFixed(2),
      (topY[idx] - botY[idx]).toFixed(2),
    ]);
  }

  const specs: [string, string][] = [
    ['الشكل الهندسي', 'ماسورة / اسطوانة مشطوفة الطرفين'],
    ['القطر والطول المحوري', `Ø=${formatCleanNumber(dMm)} مم  |  L=${formatCleanNumber(lMm)} مم`],
    ['زوايا الشطف', `أسفل ${formatCleanNumber(angle1Deg)}°  |  أعلى ${formatCleanNumber(angle2Deg)}°`],
    ['أبعاد لوح القص (Blank)', `${norm.width.toFixed(1)} × ${norm.height.toFixed(1)} مم`],
    ['المساحة السطحية للقطعة', `${areaM2.toFixed(4)} م²`],
    ['وزن القطعة / الإجمالي', `${unitW.toFixed(2)} كجم  |  إجمالي (${quantity}): ${totW.toFixed(2)} كجم`],
  ];

  const nC3 = 36;
  const tVis = Math.min(rOut * 0.4, Math.max(tMm, rOut * 0.04));
  const rIn = Math.max(0.5, rOut - tVis);
  const pBotO: Point3D[] = [];
  const pTopO: Point3D[] = [];
  const pBotI: Point3D[] = [];
  const pTopI: Point3D[] = [];
  for (let k = 0; k < nC3; k++) {
    const phi = (2 * Math.PI * k) / nC3;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    pBotO.push([rOut * c, rOut * s, rOut * t1 * c]);
    pTopO.push([rOut * c, rOut * s, lMm + rOut * t2 * c]);
    pBotI.push([rIn * c, rIn * s, rIn * t1 * c]);
    pTopI.push([rIn * c, rIn * s, lMm + rIn * t2 * c]);
  }
  const { faces: mFaces, edges: mEdges } = buildLoftedShell3D({
    outerRings: [pBotO, pTopO],
    innerRings: [pBotI, pTopI],
    outerRole: 'outer',
    splitIndices: [0],
    weldRingIndices: [0, 1],
  });
  const dims3d: MeshDim3D[] = [
    { p1: [-rOut, 0, 0], p2: [rOut, 0, 0], offset_dir: [0, -1, -0.3], text: `Ø = ${formatCleanNumber(dMm)} مم` },
    { p1: [rOut, 0, rOut * t1], p2: [rOut, 0, lMm + rOut * t2], offset_dir: [1, 0, 0], text: `L = ${formatCleanNumber(lMm)} مم` },
  ];
  const mesh3d = finalizeMesh3D(mFaces, mEdges, dims3d);

  return {
    valid: true,
    error: '',
    shape_kind: 'ماسورة مشطوفة',
    title: `ماسورة مشطوفة Ø${formatCleanNumber(dMm)} × L${formatCleanNumber(lMm)} (${formatCleanNumber(angle1Deg)}°/${formatCleanNumber(angle2Deg)}°)`,
    elevation_lines: [elevOutline, elevCl],
    elevation_dims: elevDims,
    flat_patterns: norm.polys,
    flat_dims: norm.dims,
    flat_notes: norm.notes,
    blank_width_mm: norm.width,
    blank_height_mm: norm.height,
    surface_area_m2: areaM2,
    unit_weight_kg: unitW,
    total_weight_kg: totW,
    total_weight_tons: totW / 1000.0,
    summary_specs: specs,
    stations_headers: ['الزاوية', 'المحيط (مم)', 'الطرف السفلي', 'الطرف العلوي', 'الارتفاع الصافي'],
    stations_rows: stationsRows,
    mesh_3d: mesh3d,
  };
}

function pointInPolygon(pt: Point2D, pts: Point2D[]): boolean {
  const [x, y] = pt;
  let inside = false;
  const n = pts.length;
  if (n < 3) return false;
  let j = n - 1;
  for (let i = 0; i < n; i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) {
      inside = !inside;
    }
    j = i;
  }
  return inside;
}

function safeInteriorPointForPts(pts: Point2D[]): Point2D {
  if (pts.length < 3) return [0, 0];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumX += x;
    sumY += y;
  }
  const w = Math.max(1e-3, maxX - minX);
  const h = Math.max(1e-3, maxY - minY);
  const n = pts.length;
  const candidates: Point2D[] = [
    [(pts[0][0] + pts[Math.floor(n / 2)][0]) * 0.5, (pts[0][1] + pts[Math.floor(n / 2)][1]) * 0.5],
    [
      (pts[Math.floor(n / 4)][0] + pts[Math.floor((3 * n) / 4)][0]) * 0.5,
      (pts[Math.floor(n / 4)][1] + pts[Math.floor((3 * n) / 4)][1]) * 0.5,
    ],
    [sumX / n, sumY / n],
    [minX + w * 0.5, minY + h * 0.5],
  ];
  for (const fx of [0.5, 0.35, 0.65, 0.25, 0.75]) {
    for (const fy of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      candidates.push([minX + w * fx, minY + h * fy]);
    }
  }
  for (const c of candidates) {
    if (pointInPolygon(c, pts)) return c;
  }
  return [minX + w * 0.5, minY + h * 0.5];
}

export function buildBatchLayout(
  designs: BatchDesignItem[],
  gapMm = 20.0,
  maxSheetWidthMm = 0.0,
): BatchLayoutResult {
  const emptyFail = (error: string): BatchLayoutResult => ({
    valid: false,
    error,
    designs: [],
    placed_pieces: [],
    flat_patterns: [],
    flat_dims: [],
    flat_notes: [],
    total_width_mm: 0,
    total_height_mm: 0,
    gap_mm: gapMm,
    total_pieces: 0,
    total_surface_area_m2: 0,
    total_weight_kg: 0,
    total_weight_tons: 0,
    title: '',
  });

  if (designs.length === 0) return emptyFail('لا توجد تصميمات مضافة للتجميع أو التصدير.');
  if (gapMm < 0) return emptyFail('مسافة الأمان بين القطع يجب أن تكون 0 مم أو أكبر.');

  const validDesigns: BatchDesignItem[] = [];
  let totalPieces = 0;
  for (const d of designs) {
    if (!d.fab.valid) return emptyFail(d.fab.error || 'أحد التصميمات يحتوي على أبعاد غير صالحة.');
    if (d.quantity < 1) return emptyFail('كمية كل تصميم يجب أن تكون 1 على الأقل.');
    validDesigns.push(d);
    totalPieces += d.quantity;
  }

  const maxSingleW = Math.max(...validDesigns.map((d) => d.fab.blank_width_mm));
  let targetW = maxSingleW;
  if (maxSheetWidthMm > 0) {
    targetW = Math.max(maxSingleW, maxSheetWidthMm);
  } else if (validDesigns.length === 1) {
    const d0 = validDesigns[0];
    const w0 = Math.max(1.0, d0.fab.blank_width_mm);
    const h0 = Math.max(1.0, d0.fab.blank_height_mm);
    const cols = Math.max(1, Math.min(totalPieces, Math.ceil(Math.sqrt(totalPieces * (h0 / w0)))));
    targetW = cols * w0 + Math.max(0, cols - 1) * gapMm + 0.5;
  } else {
    const totalBboxArea = validDesigns.reduce(
      (acc, d) => acc + d.quantity * (d.fab.blank_width_mm + gapMm) * (d.fab.blank_height_mm + gapMm),
      0,
    );
    targetW = Math.max(maxSingleW, Math.min(3200.0, Math.sqrt(totalBboxArea) * 1.35));
  }

  const expanded: { dIdx: number; cIdx: number; d: BatchDesignItem }[] = [];
  validDesigns.forEach((d, i) => {
    for (let cIdx = 1; cIdx <= d.quantity; cIdx++) {
      expanded.push({ dIdx: i + 1, cIdx, d });
    }
  });
  expanded.sort((a, b) => {
    const hDiff = Math.round(b.d.fab.blank_height_mm * 1000) - Math.round(a.d.fab.blank_height_mm * 1000);
    if (hDiff !== 0) return hDiff;
    if (a.dIdx !== b.dIdx) return a.dIdx - b.dIdx;
    return a.cIdx - b.cIdx;
  });

  const placed: PlacedPiece[] = [];
  const flatPolys: Polyline2D[] = [];
  const flatNotes: TextNote2D[] = [];

  let cursorX = 0;
  let cursorY = 0;
  let shelfH = 0;
  let totalW = 0;
  let totalH = 0;
  const multiDesign = validDesigns.length > 1;
  const interiorCache = new Map<FabricationResult, Point2D[]>();

  expanded.forEach(({ dIdx, cIdx, d }, i) => {
    const gIdx = i + 1;
    const bw = d.fab.blank_width_mm;
    const bh = d.fab.blank_height_mm;
    if (cursorX > 0 && cursorX + bw > targetW) {
      cursorX = 0;
      cursorY += shelfH + gapMm;
      shelfH = 0;
    }

    const ox = cursorX;
    const oy = cursorY;
    cursorX += bw + gapMm;
    shelfH = Math.max(shelfH, bh);
    totalW = Math.max(totalW, ox + bw);
    totalH = Math.max(totalH, oy + bh);

    let ptsRel = interiorCache.get(d.fab);
    if (!ptsRel) {
      const outers = d.fab.flat_patterns.filter((pl) => pl.layer === 'CUT_OUTER' && pl.points.length >= 3);
      ptsRel = outers.length > 0 ? outers.map((op) => safeInteriorPointForPts(op.points)) : [[bw * 0.5, bh * 0.5]];
      interiorCache.set(d.fab, ptsRel);
    }

    const lx = ox + ptsRel[0][0];
    const ly = oy + ptsRel[0][1];
    const lbl = multiDesign ? `#${gIdx} (D${dIdx}: ${cIdx}/${d.quantity})` : `#${gIdx}/${d.quantity}`;

    for (const pl of d.fab.flat_patterns) {
      flatPolys.push({
        ...pl,
        points: pl.points.map((pt) => [pt[0] + ox, pt[1] + oy]),
      });
    }

    const noteH = Math.max(10.0, Math.min(28.0, Math.min(bw, bh) * 0.08));
    if (ptsRel.length > 1 && d.fab.shape_kind.startsWith('مسلوب')) {
      ptsRel.forEach(([rx, ry], partI) => {
        flatNotes.push({ x: ox + rx, y: oy + ry, text: `${lbl} [${partI + 1}/${ptsRel!.length}]`, height: noteH });
      });
    } else {
      flatNotes.push({ x: lx, y: ly, text: lbl, height: noteH });
    }

    placed.push({
      global_index: gIdx,
      design_index: dIdx,
      copy_index: cIdx,
      design_quantity: d.quantity,
      label: lbl,
      origin_x: ox,
      origin_y: oy,
      width_mm: bw,
      height_mm: bh,
      label_x: lx,
      label_y: ly,
      fab: d.fab,
    });
  });

  const totAreaM2 = validDesigns.reduce((acc, d) => acc + d.fab.surface_area_m2 * d.quantity, 0);
  const totWKg = validDesigns.reduce((acc, d) => acc + d.fab.unit_weight_kg * d.quantity, 0);

  const flatDims: DimensionCallout[] = [
    { p1: [0, 0], p2: [totalW, 0], offset: 32, text: `إجمالي العرض = ${totalW.toFixed(1)} مم` },
    { p1: [totalW, 0], p2: [totalW, totalH], offset: 32, text: `إجمالي الارتفاع = ${totalH.toFixed(1)} مم` },
  ];
  const title = multiDesign
    ? `دفعة تصنيع (${validDesigns.length} تصميمات — إجمالي ${totalPieces} قطعة)`
    : `${validDesigns[0].fab.title} — الكمية: ${totalPieces} قطعة`;

  return {
    valid: true,
    error: '',
    designs: validDesigns,
    placed_pieces: placed,
    flat_patterns: flatPolys,
    flat_dims: flatDims,
    flat_notes: flatNotes,
    total_width_mm: totalW,
    total_height_mm: totalH,
    gap_mm: gapMm,
    total_pieces: totalPieces,
    total_surface_area_m2: totAreaM2,
    total_weight_kg: totWKg,
    total_weight_tons: totWKg / 1000.0,
    title,
  };
}

function rectOverlapArea(
  r1: [number, number, number, number],
  r2: [number, number, number, number],
  pad = 0,
): number {
  const [x1, y1, w1, h1] = r1;
  const [x2, y2, w2, h2] = r2;
  const ax1 = x1 - pad;
  const ay1 = y1 - pad;
  const ax2 = x1 + w1 + pad;
  const ay2 = y1 + h1 + pad;
  const bx1 = x2;
  const by1 = y2;
  const bx2 = x2 + w2;
  const by2 = y2 + h2;
  const ox = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
  const oy = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1));
  return ox * oy;
}

export function computeNonOverlappingDimLayout(
  dims: DimensionCallout[],
  polys: Polyline2D[],
  toPxFn: (pt: Point2D) => Point2D,
  charWPx = 7.2,
  labelHPx = 24.0,
): PlacedDimension[] {
  if (dims.length === 0) return [];

  let outlinePolys = polys.filter(
    (pl) => (pl.layer === 'CUT_OUTER' || pl.layer === 'ELEVATION_OUTLINE') && pl.points.length >= 2,
  );
  if (outlinePolys.length === 0) {
    outlinePolys = polys.filter((pl) => pl.points.length >= 2);
  }

  const geomRects: [number, number, number, number][] = [];
  const allPx: Point2D[] = [];
  for (const pl of outlinePolys) {
    const ptsPx = pl.points.map(toPxFn);
    allPx.push(...ptsPx);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of ptsPx) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    geomRects.push([minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY)]);
  }

  let cxDraw = 0;
  let cyDraw = 0;
  if (allPx.length > 0) {
    const xs = allPx.map((p) => p[0]);
    const ys = allPx.map((p) => p[1]);
    cxDraw = (Math.min(...xs) + Math.max(...xs)) * 0.5;
    cyDraw = (Math.min(...ys) + Math.max(...ys)) * 0.5;
  }

  const placedRects: [number, number, number, number][] = [];
  const results: PlacedDimension[] = [];

  dims.forEach((d, dIdx) => {
    const [ax, ay] = toPxFn(d.p1);
    const [bx, by] = toPxFn(d.p2);
    const dx = bx - ax;
    const dy = by - ay;
    const segLen = Math.hypot(dx, dy);
    let ux = 1;
    let uy = 0;
    let nx = 0;
    let ny = -1;
    if (segLen >= 1e-6) {
      ux = dx / segLen;
      uy = dy / segLen;
      nx = -dy / segLen;
      ny = dx / segLen;
    }

    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const vcx = mx - cxDraw;
    const vcy = my - cyDraw;
    const dot = vcx * nx + vcy * ny;
    if (Math.abs(dot) > 4.0) {
      if (dot < 0) {
        nx = -nx;
        ny = -ny;
      }
    } else {
      if (nx < -1e-4 || (Math.abs(nx) <= 1e-4 && ny > 0)) {
        nx = -nx;
        ny = -ny;
      }
      if (d.offset < 0) {
        nx = -nx;
        ny = -ny;
      }
    }

    const lw = Math.max(86, Math.min(260, d.text.length * charWPx + 22));
    const lh = labelHPx;

    let chosenOff = 32;
    let chosenSlide = 0;
    if (d.manual_offset_px !== undefined && d.manual_offset_px !== null) {
      chosenOff = d.manual_offset_px;
      chosenSlide = d.manual_slide_px ?? 0;
    } else {
      const baseOff = Math.abs(d.offset) < 40 ? 32 : 58;
      let bestScore: number | null = null;
      chosenOff = baseOff;
      chosenSlide = 0;
      let foundClean = false;

      for (let step = 0; step < 9; step++) {
        const off = baseOff + step * 30;
        for (const slide of [0, 68, -68, 128, -128]) {
          const a2x = ax + nx * off;
          const a2y = ay + ny * off;
          const b2x = bx + nx * off;
          const b2y = by + ny * off;
          const lcx = (a2x + b2x) * 0.5 + ux * slide;
          const lcy = (a2y + b2y) * 0.5 + uy * slide;
          const rect: [number, number, number, number] = [lcx - lw * 0.5, lcy - lh * 0.5, lw, lh];

          let colArea = 0;
          for (const pr of placedRects) {
            colArea += rectOverlapArea(rect, pr, 6.0);
          }
          for (const gr of geomRects) {
            colArea += 4.0 * rectOverlapArea(rect, gr, 4.0);
          }

          const score = colArea * 1000.0 + Math.abs(off) + Math.abs(slide) * 0.35;
          if (colArea <= 1e-6) {
            chosenOff = off;
            chosenSlide = slide;
            foundClean = true;
            break;
          }
          if (bestScore === null || score < bestScore) {
            bestScore = score;
            chosenOff = off;
            chosenSlide = slide;
          }
        }
        if (foundClean) break;
      }
    }

    const a2Px: Point2D = [ax + nx * chosenOff, ay + ny * chosenOff];
    const b2Px: Point2D = [bx + nx * chosenOff, by + ny * chosenOff];
    const lcx = (a2Px[0] + b2Px[0]) * 0.5 + ux * chosenSlide;
    const lcy = (a2Px[1] + b2Px[1]) * 0.5 + uy * chosenSlide;
    const rect: [number, number, number, number] = [lcx - lw * 0.5, lcy - lh * 0.5, lw, lh];
    placedRects.push(rect);

    results.push({
      a_px: [ax, ay],
      b_px: [bx, by],
      a2_px: a2Px,
      b2_px: b2Px,
      label_rect: rect,
      label_cx: lcx,
      label_cy: lcy,
      nx,
      ny,
      ux,
      uy,
      offset_px: chosenOff,
      slide_px: chosenSlide,
      dim_index: dIdx,
      text: d.text,
    });
  });

  return results;
}
