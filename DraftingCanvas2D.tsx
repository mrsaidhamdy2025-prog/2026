import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Eraser,
  Eye,
  Maximize2,
  RotateCcw,
  Ruler,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatCleanNumber } from '@/src/engine/calculator';
import { computeNonOverlappingDimLayout } from '@/src/engine/fabricationEngine';
import type {
  DimensionCallout,
  PlacedDimension,
  PlacedPiece,
  Point2D,
  Polyline2D,
  TextNote2D,
} from '@/src/types/engineering';

interface CustomMeasurement {
  id: number;
  p1: Point2D;
  p2: Point2D;
  distMm: number;
}

export interface DraftingCanvas2DProps {
  title: string;
  polys: Polyline2D[];
  dims: DimensionCallout[];
  notes?: TextNote2D[];
  placedPieces?: PlacedPiece[];
  heightClass?: string;
}

export const DraftingCanvas2D: React.FC<DraftingCanvas2DProps> = ({
  title,
  polys,
  dims,
  notes = [],
  placedPieces = [],
  heightClass = 'h-[360px] md:h-[440px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [showDims, setShowDims] = useState(true);
  const [showBends, setShowBends] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);

  // Per-dim manual drag overrides & deleted indices (reset when geometry key changes)
  const [dimOverrides, setDimOverrides] = useState<
    Record<number, { offset: number; slide: number }>
  >({});
  const [deletedDimIndices, setDeletedDimIndices] = useState<number[]>([]);
  const [measurements, setMeasurements] = useState<CustomMeasurement[]>([]);
  const [pendingMeasureStart, setPendingMeasureStart] = useState<Point2D | null>(null);
  const [hoverSnapPx, setHoverSnapPx] = useState<{ px: Point2D; snapped: boolean } | null>(null);
  const nextMeasIdRef = useRef(1);

  // View transform in logical CSS pixels: pxX = modelX * scale + panX, pxY = -modelY * scale + panY
  const viewRef = useRef<{ scale: number; panX: number; panY: number }>({
    scale: 1,
    panX: 100,
    panY: 100,
  });
  const baseFitScaleRef = useRef<number>(1);
  const placedDimsRef = useRef<PlacedDimension[]>([]);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  const dragStateRef = useRef<
    | { type: 'pan'; lastX: number; lastY: number; moved: boolean }
    | {
        type: 'dim';
        dimIndex: number;
        startX: number;
        startY: number;
        origOffset: number;
        origSlide: number;
        nx: number;
        ny: number;
        ux: number;
        uy: number;
      }
    | null
  >(null);

  const geometryKey = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let count = 0;
    for (const pl of polys) {
      for (const [x, y] of pl.points) {
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return `${polys.length}:${count}:${minX.toFixed(1)}:${maxX.toFixed(1)}:${minY.toFixed(1)}:${maxY.toFixed(1)}`;
  }, [polys]);

  const effectiveDims = useMemo(() => {
    const delSet = new Set(deletedDimIndices);
    return dims
      .map((d, originalIdx) => ({ d, originalIdx }))
      .filter(({ originalIdx }) => !delSet.has(originalIdx))
      .map(({ d, originalIdx }) => {
        const ov = dimOverrides[originalIdx];
        if (ov) {
          return {
            ...d,
            manual_offset_px: ov.offset,
            manual_slide_px: ov.slide,
            _origIdx: originalIdx,
          };
        }
        return { ...d, _origIdx: originalIdx };
      });
  }, [dims, deletedDimIndices, dimOverrides]);

  // Reset overrides when geometry fundamentally changes
  useEffect(() => {
    setDimOverrides({});
    setDeletedDimIndices([]);
    setMeasurements([]);
    setPendingMeasureStart(null);
  }, [geometryKey]);

  const allVertices = useMemo(() => {
    const pts: Point2D[] = [];
    for (const pl of polys) {
      for (const p of pl.points) pts.push(p);
    }
    return pts;
  }, [polys]);

  const fitView = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const w = Math.max(200, rect.width);
    const h = Math.max(200, rect.height);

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
      viewRef.current = { scale: 1, panX: w * 0.5, panY: h * 0.5 };
      baseFitScaleRef.current = 1;
      setZoomPct(100);
      return;
    }

    const spanX = Math.max(10, maxX - minX);
    const spanY = Math.max(10, maxY - minY);
    const padX = w < 480 ? 48 : 82;
    const padY = h < 340 ? 48 : 74;
    const availW = Math.max(80, w - padX * 2);
    const availH = Math.max(80, h - padY * 2);
    const scale = Math.min(availW / spanX, availH / spanY);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;

    viewRef.current = {
      scale,
      panX: w * 0.5 - midX * scale,
      panY: h * 0.5 + midY * scale,
    };
    baseFitScaleRef.current = scale;
    setZoomPct(100);
  }, [polys]);

  const toPx = useCallback((pt: Point2D): Point2D => {
    const v = viewRef.current;
    return [pt[0] * v.scale + v.panX, -pt[1] * v.scale + v.panY];
  }, []);

  const toModel = useCallback((px: number, py: number): Point2D => {
    const v = viewRef.current;
    const s = v.scale || 1;
    return [(px - v.panX) / s, -(py - v.panY) / s];
  }, []);

  const drawScene = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const w = Math.max(100, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // CAD Blueprint Dark Steel Background
    ctx.fillStyle = '#09111f';
    ctx.fillRect(0, 0, w, h);

    // Subtle engineering grid
    const v = viewRef.current;
    let stepMm = 100;
    const rawStepPx = stepMm * v.scale;
    if (rawStepPx < 16) stepMm = 500;
    else if (rawStepPx < 30) stepMm = 200;
    else if (rawStepPx > 140) stepMm = 50;
    else if (rawStepPx > 280) stepMm = 20;

    const stepPx = stepMm * v.scale;
    if (stepPx >= 12) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      const startX = ((v.panX % stepPx) + stepPx) % stepPx;
      const startY = ((v.panY % stepPx) + stepPx) % stepPx;
      ctx.beginPath();
      for (let gx = startX; gx < w; gx += stepPx) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
      }
      for (let gy = startY; gy < h; gy += stepPx) {
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();
    }

    // Draw Polylines
    for (const pl of polys) {
      if (pl.points.length < 2) continue;
      if (!showBends && pl.layer === 'BEND_LINES') continue;

      ctx.save();
      if (pl.layer === 'CUT_OUTER' || pl.layer === 'ELEVATION_OUTLINE') {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2.0;
        ctx.setLineDash([]);
      } else if (pl.layer === 'BEND_LINES') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([7, 5]);
      } else if (pl.layer === 'CENTERLINES') {
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 1.1;
        ctx.setLineDash([12, 4, 2, 4]);
      } else {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.1;
      }

      ctx.beginPath();
      const [sx, sy] = toPx(pl.points[0]);
      ctx.moveTo(sx, sy);
      for (let i = 1; i < pl.points.length; i++) {
        const [px, py] = toPx(pl.points[i]);
        ctx.lineTo(px, py);
      }
      if (pl.closed) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Placed batch labels
    for (const piece of placedPieces) {
      const [lx, ly] = toPx([piece.label_x, piece.label_y]);
      ctx.save();
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(piece.label, lx, ly);
      ctx.restore();
    }

    // Text Notes
    for (const note of notes) {
      const [nx, ny] = toPx([note.x, note.y]);
      ctx.save();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(note.text, nx, ny);
      ctx.restore();
    }

    // Dimensions
    if (showDims && effectiveDims.length > 0) {
      const placed = computeNonOverlappingDimLayout(effectiveDims, polys, toPx, 6.4, 20);
      placedDimsRef.current = placed.map((pd, i) => ({
        ...pd,
        dim_index: effectiveDims[i]?._origIdx ?? pd.dim_index,
      }));

      for (const pd of placedDimsRef.current) {
        const [ax, ay] = pd.a_px;
        const [bx, by] = pd.b_px;
        const [a2x, a2y] = pd.a2_px;
        const [b2x, b2y] = pd.b2_px;

        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 0.9;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(a2x, a2y);
        ctx.moveTo(bx, by);
        ctx.lineTo(b2x, b2y);
        ctx.stroke();

        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(a2x, a2y);
        ctx.lineTo(b2x, b2y);
        ctx.stroke();

        const midX = (a2x + b2x) * 0.5;
        const midY = (a2y + b2y) * 0.5;
        if (Math.hypot(pd.label_cx - midX, pd.label_cy - midY) > 10) {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(midX, midY);
          ctx.lineTo(pd.label_cx, pd.label_cy);
          ctx.stroke();
        }

        const [rx, ry, rw, rh] = pd.label_rect;
        ctx.fillStyle = deleteMode ? 'rgba(127, 29, 29, 0.92)' : 'rgba(15, 23, 42, 0.94)';
        ctx.strokeStyle = deleteMode ? '#f87171' : '#f59e0b';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = deleteMode ? '#fecaca' : '#fef3c7';
        ctx.font = 'bold 11px "IBM Plex Mono", Cairo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.fillText(pd.text, pd.label_cx, pd.label_cy, Math.max(30, rw - 6));
        ctx.restore();
      }
    } else {
      placedDimsRef.current = [];
    }

    // Custom 2-pt Measurements
    for (const m of measurements) {
      const [p1x, p1y] = toPx(m.p1);
      const [p2x, p2y] = toPx(m.p2);
      ctx.save();
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.stroke();

      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(p1x, p1y, 4, 0, Math.PI * 2);
      ctx.arc(p2x, p2y, 4, 0, Math.PI * 2);
      ctx.fill();

      const mx = (p1x + p2x) * 0.5;
      const my = (p1y + p2y) * 0.5;
      const label = `${formatCleanNumber(m.distMm, 1)} mm`;
      const bw = Math.max(76, label.length * 7 + 16);
      ctx.fillStyle = deleteMode ? '#7f1d1d' : '#064e3b';
      ctx.strokeStyle = deleteMode ? '#f87171' : '#34d399';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(mx - bw * 0.5, my - 11, bw, 22, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ecfdf5';
      ctx.font = 'bold 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
      ctx.restore();
    }

    // Pending measurement preview & snap ring
    if (measureMode && pendingMeasureStart && hoverSnapPx) {
      const [sx, sy] = toPx(pendingMeasureStart);
      const [hx, hy] = hoverSnapPx.px;
      ctx.save();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      const mm = toModel(hx, hy);
      const liveDist = Math.hypot(mm[0] - pendingMeasureStart[0], mm[1] - pendingMeasureStart[1]);
      ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
      ctx.beginPath();
      ctx.roundRect(hx + 10, hy - 22, 86, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#a7f3d0';
      ctx.font = 'bold 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${formatCleanNumber(liveDist, 1)} mm`, hx + 53, hy - 12);
      ctx.restore();
    }

    if (measureMode && hoverSnapPx?.snapped) {
      const [hx, hy] = hoverSnapPx.px;
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [
    polys,
    placedPieces,
    notes,
    showBends,
    showDims,
    effectiveDims,
    deleteMode,
    measurements,
    measureMode,
    pendingMeasureStart,
    hoverSnapPx,
    toPx,
    toModel,
  ]);

  useEffect(() => {
    fitView();
  }, [fitView]);

  useEffect(() => {
    const id = requestAnimationFrame(drawScene);
    return () => cancelAnimationFrame(id);
  }, [drawScene]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      requestAnimationFrame(drawScene);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawScene]);

  const snapModelPoint = useCallback(
    (px: number, py: number, isTouch: boolean): { pt: Point2D; px: Point2D; snapped: boolean } => {
      const thresh = isTouch ? 20 : 14;
      let bestDist = thresh;
      let bestPt: Point2D | null = null;
      let bestPx: Point2D | null = null;
      for (const v of allVertices) {
        const vp = toPx(v);
        const d = Math.hypot(vp[0] - px, vp[1] - py);
        if (d <= bestDist) {
          bestDist = d;
          bestPt = v;
          bestPx = vp;
        }
      }
      if (bestPt && bestPx) {
        return { pt: bestPt, px: bestPx, snapped: true };
      }
      return { pt: toModel(px, py), px: [px, py], snapped: false };
    },
    [allVertices, toPx, toModel],
  );

  const zoomAt = useCallback(
    (factor: number, centerX?: number, centerY?: number) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const cx = centerX ?? rect.width * 0.5;
      const cy = centerY ?? rect.height * 0.5;

      const v = viewRef.current;
      const newScale = Math.max(0.01, Math.min(40, v.scale * factor));
      const actualFactor = newScale / v.scale;
      viewRef.current = {
        scale: newScale,
        panX: cx - (cx - v.panX) * actualFactor,
        panY: cy - (cy - v.panY) * actualFactor,
      };
      setZoomPct(Math.round((newScale / (baseFitScaleRef.current || 1)) * 100));
      requestAnimationFrame(drawScene);
    },
    [drawScene],
  );

  const findHitDim = (px: number, py: number): PlacedDimension | null => {
    for (let i = placedDimsRef.current.length - 1; i >= 0; i--) {
      const pd = placedDimsRef.current[i];
      const [rx, ry, rw, rh] = pd.label_rect;
      if (px >= rx - 6 && px <= rx + rw + 6 && py >= ry - 6 && py <= ry + rh + 6) {
        return pd;
      }
    }
    return null;
  };

  const findHitMeasurement = (px: number, py: number): CustomMeasurement | null => {
    for (let i = measurements.length - 1; i >= 0; i--) {
      const m = measurements[i];
      const [p1x, p1y] = toPx(m.p1);
      const [p2x, p2y] = toPx(m.p2);
      const mx = (p1x + p2x) * 0.5;
      const my = (p1y + p2y) * 0.5;
      if (Math.hypot(px - mx, py - my) <= 44) return m;
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const isTouch = e.pointerType === 'touch';

    activePointersRef.current.set(e.pointerId, { x: px, y: py });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchStateRef.current = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        cx: (pts[0].x + pts[1].x) * 0.5,
        cy: (pts[0].y + pts[1].y) * 0.5,
      };
      dragStateRef.current = null;
      return;
    }

    if (deleteMode) {
      const hitDim = findHitDim(px, py);
      if (hitDim) {
        setDeletedDimIndices((prev) => [...prev, hitDim.dim_index]);
        return;
      }
      const hitMeas = findHitMeasurement(px, py);
      if (hitMeas) {
        setMeasurements((prev) => prev.filter((m) => m.id !== hitMeas.id));
        return;
      }
    }

    if (measureMode) {
      const snap = snapModelPoint(px, py, isTouch);
      setHoverSnapPx({ px: snap.px, snapped: snap.snapped });
      if (!pendingMeasureStart) {
        setPendingMeasureStart(snap.pt);
      } else {
        const distMm = Math.hypot(
          snap.pt[0] - pendingMeasureStart[0],
          snap.pt[1] - pendingMeasureStart[1],
        );
        if (distMm > 0.05) {
          const id = nextMeasIdRef.current++;
          setMeasurements((prev) => [
            ...prev,
            { id, p1: pendingMeasureStart, p2: snap.pt, distMm },
          ]);
        }
        setPendingMeasureStart(null);
      }
      return;
    }

    // Check if grabbing a dimension label to reposition
    const hitDim = findHitDim(px, py);
    if (hitDim && !isTouch) {
      dragStateRef.current = {
        type: 'dim',
        dimIndex: hitDim.dim_index,
        startX: px,
        startY: py,
        origOffset: hitDim.offset_px,
        origSlide: hitDim.slide_px,
        nx: hitDim.nx,
        ny: hitDim.ny,
        ux: hitDim.ux,
        uy: hitDim.uy,
      };
      return;
    }

    dragStateRef.current = { type: 'pan', lastX: px, lastY: py, moved: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const isTouch = e.pointerType === 'touch';

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: px, y: py });
    }

    // 2-finger pinch zoom & pan
    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const newCx = (pts[0].x + pts[1].x) * 0.5;
      const newCy = (pts[0].y + pts[1].y) * 0.5;
      const old = pinchStateRef.current;
      if (old.dist > 5 && newDist > 5) {
        viewRef.current.panX += newCx - old.cx;
        viewRef.current.panY += newCy - old.cy;
        zoomAt(newDist / old.dist, newCx, newCy);
      }
      pinchStateRef.current = { dist: newDist, cx: newCx, cy: newCy };
      return;
    }

    if (measureMode) {
      const snap = snapModelPoint(px, py, isTouch);
      setHoverSnapPx({ px: snap.px, snapped: snap.snapped });
      return;
    }

    const drag = dragStateRef.current;
    if (!drag) return;
    if (drag.type === 'pan') {
      const dx = px - drag.lastX;
      const dy = py - drag.lastY;
      if (Math.hypot(dx, dy) > 2) drag.moved = true;
      viewRef.current.panX += dx;
      viewRef.current.panY += dy;
      drag.lastX = px;
      drag.lastY = py;
      requestAnimationFrame(drawScene);
    } else if (drag.type === 'dim') {
      const dx = px - drag.startX;
      const dy = py - drag.startY;
      const dOff = dx * drag.nx + dy * drag.ny;
      const dSlide = dx * drag.ux + dy * drag.uy;
      setDimOverrides((prev) => ({
        ...prev,
        [drag.dimIndex]: {
          offset: drag.origOffset + dOff,
          slide: drag.origSlide + dSlide,
        },
      }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    dragStateRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hitDim = findHitDim(px, py);
    if (hitDim) {
      setDeletedDimIndices((prev) => [...prev, hitDim.dim_index]);
      return;
    }
    const hitMeas = findHitMeasurement(px, py);
    if (hitMeas) {
      setMeasurements((prev) => prev.filter((m) => m.id !== hitMeas.id));
    }
  };

  return (
    <div className="rounded-xl border border-slate-700/80 bg-[#0b1322] overflow-hidden flex flex-col">
      {/* Header & Compact CAD Toolbar */}
      <div className="px-3 py-2 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs md:text-sm font-bold text-slate-100 truncate">{title}</div>
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => zoomAt(1.22)}
            title="تكبير"
            className="min-h-[38px] min-w-[38px] px-2 flex items-center justify-center rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => zoomAt(1 / 1.22)}
            title="تصغير"
            className="min-h-[38px] min-w-[38px] px-2 flex items-center justify-center rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              fitView();
              requestAnimationFrame(drawScene);
            }}
            title="احتواء الرسم"
            className="min-h-[38px] px-2.5 flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>احتواء</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBends((s) => !s)}
            className={`min-h-[38px] px-2.5 flex items-center gap-1 rounded-md border text-xs whitespace-nowrap shrink-0 transition ${
              showBends
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-slate-700 bg-slate-800 text-slate-400'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>خطوط الثني</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDims((s) => !s)}
            className={`min-h-[38px] px-2.5 flex items-center gap-1 rounded-md border text-xs whitespace-nowrap shrink-0 transition ${
              showDims
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-800 text-slate-400'
            }`}
          >
            <span>الأبعاد</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMeasureMode((m) => !m);
              setDeleteMode(false);
              setPendingMeasureStart(null);
            }}
            className={`min-h-[38px] px-2.5 flex items-center gap-1 rounded-md border text-xs whitespace-nowrap shrink-0 transition ${
              measureMode
                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>قياس</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDeleteMode((d) => !d);
              setMeasureMode(false);
              setPendingMeasureStart(null);
            }}
            className={`min-h-[38px] px-2.5 flex items-center gap-1 rounded-md border text-xs whitespace-nowrap shrink-0 transition ${
              deleteMode
                ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>حذف بُعد</span>
          </button>
          {(Object.keys(dimOverrides).length > 0 || deletedDimIndices.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setDimOverrides({});
                setDeletedDimIndices([]);
              }}
              title="إعادة ضبط الأبعاد"
              className="min-h-[38px] px-2 flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 text-slate-300 text-xs whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {measurements.length > 0 && (
            <button
              type="button"
              onClick={() => setMeasurements([])}
              title="مسح القياسات"
              className="min-h-[38px] px-2 flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 text-rose-300 text-xs whitespace-nowrap shrink-0"
            >
              <Eraser className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Canvas Viewport */}
      <div ref={containerRef} className={`relative w-full ${heightClass} touch-none select-none`}>
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          onContextMenu={handleContextMenu}
          className={`w-full h-full block ${
            measureMode
              ? 'cursor-crosshair'
              : deleteMode
                ? 'cursor-pointer'
                : 'cursor-grab active:cursor-grabbing'
          }`}
        />
        {measureMode && (
          <div className="pointer-events-none absolute top-2 right-2 rounded-md border border-emerald-500/40 bg-slate-950/90 px-2.5 py-1 text-[11px] text-emerald-300 flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5" />
            <span>
              {pendingMeasureStart
                ? 'اضغط لتحديد النقطة الثانية (التقاط تلقائي للزوايا)'
                : 'اضغط لتحديد نقطة البداية'}
            </span>
          </div>
        )}
      </div>

      {/* Status Footer */}
      <div className="px-3 py-1.5 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between text-[11px] text-slate-400">
        <span>سحب بإصبع للتنقل · إصبعان للتكبير · سحب البُعد بالماوس</span>
        <span className="font-mono tabular-nums text-amber-300">{zoomPct}%</span>
      </div>
    </div>
  );
};
