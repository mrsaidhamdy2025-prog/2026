import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Box, Grid, Layers, RotateCcw } from 'lucide-react';
import type { Mesh3DData, MeshFace3D, Point3D } from '@/src/types/engineering';

export interface Viewer3DProps {
  mesh3d: Mesh3DData | null;
  materialName?: string;
  title?: string;
  heightClass?: string;
}

type CameraPreset = 'iso' | 'front' | 'side' | 'top';

function getMetalColors(materialName: string): {
  outer: number;
  branch: number;
  metalness: number;
  roughness: number;
} {
  const m = materialName.toLowerCase();
  if (m.includes('أصفر') || m.includes('brass')) {
    return { outer: 0xd4af3e, branch: 0xb88f28, metalness: 0.72, roughness: 0.3 };
  }
  if (m.includes('نحاس') || m.includes('copper')) {
    return { outer: 0xc47648, branch: 0xa65c34, metalness: 0.72, roughness: 0.32 };
  }
  if (m.includes('ألومنيوم') || m.includes('aluminum')) {
    return { outer: 0xcad4e0, branch: 0xb6c3d1, metalness: 0.65, roughness: 0.34 };
  }
  if (m.includes('استانلس') || m.includes('stainless')) {
    return { outer: 0xbcc8d6, branch: 0x9aa8ba, metalness: 0.8, roughness: 0.25 };
  }
  if (m.includes('مجلفن') || m.includes('galvanized')) {
    return { outer: 0xa8b8c8, branch: 0x8e9fb2, metalness: 0.58, roughness: 0.42 };
  }
  return { outer: 0x8a9eb8, branch: 0x7689a3, metalness: 0.62, roughness: 0.38 };
}

function buildBufferGeometryFromFaces(faces: MeshFace3D[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const pushTri = (a: Point3D, b: Point3D, c: Point3D) => {
    positions.push(a[0], a[2], a[1], b[0], b[2], b[1], c[0], c[2], c[1]);
  };
  for (const f of faces) {
    if (f.verts.length === 3) {
      pushTri(f.verts[0], f.verts[1], f.verts[2]);
    } else if (f.verts.length >= 4) {
      pushTri(f.verts[0], f.verts[1], f.verts[2]);
      pushTri(f.verts[0], f.verts[2], f.verts[3]);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

export const Viewer3D: React.FC<Viewer3DProps> = ({
  mesh3d,
  materialName = 'صلب كربوني',
  title = 'المجسم ثلاثي الأبعاد (3D CAD)',
  heightClass = 'h-[360px] md:h-[460px]',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [showDims3d, setShowDims3d] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  const presetRef = useRef<(preset: CameraPreset) => void>(() => {});
  const wireframeRef = useRef(wireframe);
  const showDimsRef = useRef(showDims3d);
  const showGridRef = useRef(showGrid);
  const meshMaterialsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);

  useEffect(() => {
    wireframeRef.current = wireframe;
    for (const mat of meshMaterialsRef.current) {
      mat.wireframe = wireframe;
      mat.needsUpdate = true;
    }
  }, [wireframe]);

  useEffect(() => {
    showDimsRef.current = showDims3d;
    if (overlayRef.current) {
      overlayRef.current.style.display = showDims3d ? 'block' : 'none';
    }
  }, [showDims3d]);

  useEffect(() => {
    showGridRef.current = showGrid;
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = showGrid;
    }
  }, [showGrid]);

  useEffect(() => {
    const container = mountRef.current;
    const overlay = overlayRef.current;
    if (!container || !mesh3d || mesh3d.faces.length === 0) return;

    setWebglError(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('تعذر تشغيل محرك العرض ثلاثي الأبعاد WebGL على هذا المتصفح.');
      return;
    }

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1322);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const span = Math.max(40, mesh3d.bbox_size);
    const camera = new THREE.PerspectiveCamera(40, width / height, span * 0.01, span * 60);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    const centerWorld = new THREE.Vector3(
      mesh3d.center[0],
      mesh3d.center[2],
      mesh3d.center[1],
    );
    controls.target.copy(centerWorld);

    const applyPreset = (preset: CameraPreset) => {
      const dist = span * 1.95;
      if (preset === 'front') {
        camera.position.set(centerWorld.x, centerWorld.y + span * 0.08, centerWorld.z + dist);
      } else if (preset === 'side') {
        camera.position.set(centerWorld.x + dist, centerWorld.y + span * 0.08, centerWorld.z);
      } else if (preset === 'top') {
        camera.position.set(centerWorld.x, centerWorld.y + dist * 1.1, centerWorld.z + 0.01);
      } else {
        camera.position.set(
          centerWorld.x + dist * 0.72,
          centerWorld.y + dist * 0.56,
          centerWorld.z + dist * 0.72,
        );
      }
      controls.target.copy(centerWorld);
      controls.update();
    };
    presetRef.current = applyPreset;
    applyPreset('iso');

    // Lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.9);
    scene.add(hemi);
    const dirKey = new THREE.DirectionalLight(0xffffff, 1.8);
    dirKey.position.set(centerWorld.x + span * 1.4, centerWorld.y + span * 2.0, centerWorld.z + span);
    scene.add(dirKey);
    const dirFill = new THREE.DirectionalLight(0x93c5fd, 0.8);
    dirFill.position.set(centerWorld.x - span * 1.5, centerWorld.y + span * 0.5, centerWorld.z - span);
    scene.add(dirFill);

    // Group faces by role
    const byRole: Record<'outer' | 'inner' | 'rim' | 'branch', MeshFace3D[]> = {
      outer: [],
      inner: [],
      rim: [],
      branch: [],
    };
    for (const f of mesh3d.faces) {
      byRole[f.role].push(f);
    }

    const metalPalette = getMetalColors(materialName);
    const createdGeoms: THREE.BufferGeometry[] = [];
    const createdMats: THREE.Material[] = [];
    meshMaterialsRef.current = [];

    const roleMaterials: Record<'outer' | 'inner' | 'rim' | 'branch', THREE.MeshStandardMaterial> = {
      outer: new THREE.MeshStandardMaterial({
        color: metalPalette.outer,
        metalness: metalPalette.metalness,
        roughness: metalPalette.roughness,
        side: THREE.DoubleSide,
        wireframe: wireframeRef.current,
      }),
      branch: new THREE.MeshStandardMaterial({
        color: metalPalette.branch,
        metalness: metalPalette.metalness,
        roughness: metalPalette.roughness,
        side: THREE.DoubleSide,
        wireframe: wireframeRef.current,
      }),
      inner: new THREE.MeshStandardMaterial({
        color: 0x364152,
        metalness: 0.45,
        roughness: 0.55,
        side: THREE.DoubleSide,
        wireframe: wireframeRef.current,
      }),
      rim: new THREE.MeshStandardMaterial({
        color: 0xdee5ee,
        metalness: 0.65,
        roughness: 0.35,
        side: THREE.DoubleSide,
        wireframe: wireframeRef.current,
      }),
    };

    (['outer', 'branch', 'inner', 'rim'] as const).forEach((role) => {
      if (byRole[role].length === 0) return;
      const geom = buildBufferGeometryFromFaces(byRole[role]);
      const mat = roleMaterials[role];
      createdGeoms.push(geom);
      createdMats.push(mat);
      meshMaterialsRef.current.push(mat);
      const mesh = new THREE.Mesh(geom, mat);
      scene.add(mesh);
    });

    // Group edges by role
    const edgeGroups: Record<'split' | 'weld' | 'centerline', number[]> = {
      split: [],
      weld: [],
      centerline: [],
    };
    for (const edge of mesh3d.edges) {
      edgeGroups[edge.role].push(
        edge.p1[0],
        edge.p1[2],
        edge.p1[1],
        edge.p2[0],
        edge.p2[2],
        edge.p2[1],
      );
    }

    const edgeColors: Record<'split' | 'weld' | 'centerline', number> = {
      split: 0xffd859,
      weld: 0xcbd5e1,
      centerline: 0xf87171,
    };
    (['split', 'weld', 'centerline'] as const).forEach((role) => {
      const pts = edgeGroups[role];
      if (pts.length === 0) return;
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({ color: edgeColors[role] });
      createdGeoms.push(geom);
      createdMats.push(mat);
      scene.add(new THREE.LineSegments(geom, mat));
    });

    // Floor Grid
    const gridSize = Math.ceil((span * 2.2) / 50) * 50;
    const grid = new THREE.GridHelper(gridSize, 16, 0x334155, 0x1e293b);
    grid.position.set(centerWorld.x, centerWorld.y - span * 0.56, centerWorld.z);
    grid.visible = showGridRef.current;
    gridHelperRef.current = grid;
    scene.add(grid);

    // 3D Dim Overlay DOM Elements
    const dimLabelNodes: { el: HTMLDivElement; worldPos: THREE.Vector3 }[] = [];
    if (overlay) {
      overlay.innerHTML = '';
      overlay.style.display = showDimsRef.current ? 'block' : 'none';
      for (const dim of mesh3d.dims3d) {
        const div = document.createElement('div');
        div.textContent = dim.text;
        div.style.position = 'absolute';
        div.style.transform = 'translate(-50%, -50%)';
        div.style.padding = '2px 7px';
        div.style.borderRadius = '4px';
        div.style.fontSize = '11px';
        div.style.fontWeight = '700';
        div.style.fontFamily = '"IBM Plex Mono", Cairo, monospace';
        div.style.direction = 'ltr';
        div.style.whiteSpace = 'nowrap';
        div.style.color = '#fef3c7';
        div.style.background = 'rgba(15, 23, 42, 0.88)';
        div.style.border = '1px solid rgba(245, 158, 11, 0.65)';
        overlay.appendChild(div);

        const mid: Point3D = [
          (dim.p1[0] + dim.p2[0]) * 0.5 + dim.offset_dir[0],
          (dim.p1[1] + dim.p2[1]) * 0.5 + dim.offset_dir[1],
          (dim.p1[2] + dim.p2[2]) * 0.5 + dim.offset_dir[2],
        ];
        dimLabelNodes.push({
          el: div,
          worldPos: new THREE.Vector3(mid[0], mid[2], mid[1]),
        });
      }
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('فقد سياق العرض ثلاثي الأبعاد مؤقتاً — جاري الاستعادة...');
    };
    const onContextRestored = () => setWebglError(null);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(200, container.clientWidth);
      const nh = Math.max(200, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let rafId = 0;
    const tmpVec = new THREE.Vector3();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);

      if (overlay && showDimsRef.current && dimLabelNodes.length > 0) {
        const cw = container.clientWidth;
        const ch = container.clientHeight;
        for (const item of dimLabelNodes) {
          tmpVec.copy(item.worldPos).project(camera);
          if (tmpVec.z > 1) {
            item.el.style.opacity = '0';
          } else {
            item.el.style.opacity = '1';
            item.el.style.left = `${(tmpVec.x * 0.5 + 0.5) * cw}px`;
            item.el.style.top = `${(-tmpVec.y * 0.5 + 0.5) * ch}px`;
          }
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      for (const g of createdGeoms) g.dispose();
      for (const m of createdMats) m.dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      envTarget.dispose();
      renderer.dispose();
      meshMaterialsRef.current = [];
      gridHelperRef.current = null;
    };
  }, [mesh3d, materialName]);

  return (
    <div className="rounded-xl border border-slate-700/80 bg-[#0b1322] overflow-hidden flex flex-col">
      <div className="px-3 py-2 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs md:text-sm font-bold text-slate-100 flex items-center gap-1.5">
          <Box className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 flex-wrap">
          {(['iso', 'front', 'side', 'top'] as const).map((preset) => {
            const labels: Record<CameraPreset, string> = {
              iso: 'منظور',
              front: 'أمامي',
              side: 'جانبي',
              top: 'علوي',
            };
            return (
              <button
                key={preset}
                type="button"
                onClick={() => presetRef.current(preset)}
                className="min-h-[38px] px-2.5 rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs whitespace-nowrap shrink-0"
              >
                {labels[preset]}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`min-h-[38px] px-2.5 flex items-center gap-1 rounded-md border text-xs whitespace-nowrap shrink-0 ${
              wireframe
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>شبكي</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className={`min-h-[38px] px-2.5 flex items-center gap-1 rounded-md border text-xs whitespace-nowrap shrink-0 ${
              showGrid
                ? 'border-slate-600 bg-slate-800 text-slate-200'
                : 'border-slate-800 bg-slate-900 text-slate-500'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>شبكة</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDims3d((d) => !d)}
            className={`min-h-[38px] px-2.5 rounded-md border text-xs whitespace-nowrap shrink-0 ${
              showDims3d
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-800 text-slate-400'
            }`}
          >
            أبعاد 3D
          </button>
          <button
            type="button"
            onClick={() => presetRef.current('iso')}
            title="إعادة ضبط الزاوية"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className={`relative w-full ${heightClass} overflow-hidden`}>
        <div ref={mountRef} className="w-full h-full touch-none" />
        <div ref={overlayRef} className="pointer-events-none absolute inset-0 overflow-hidden" />
        {(!mesh3d || mesh3d.faces.length === 0) && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            أدخل أبعاداً صحيحة لعرض المجسم ثلاثي الأبعاد.
          </div>
        )}
        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-4 text-center text-sm text-amber-300">
            {webglError}
          </div>
        )}
      </div>

      <div className="px-3 py-1.5 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between text-[11px] text-slate-400">
        <span>تدوير بإصبع واحد · تكبير وتحريك بإصبعين</span>
        <span className="text-slate-300">{materialName}</span>
      </div>
    </div>
  );
};
