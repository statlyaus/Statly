import {
  ACESFilmicToneMapping,
  AmbientLight,
  BackSide,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  WebGLRenderer,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

import type { TradeYearSummary } from '@/components/aflTradeStory/tradesListQuery';

import {
  createAlcoveTexture,
  createDomeTexture,
  createMarbleFloorTexture,
  createSherrinBallTexture,
} from './trophyRoomTextures';

/**
 * Real-time Three.js 3D architectural Trophy Room for the home page's "Season by season" module:
 * a curved dark-walnut rotunda with backlit limestone (and projected cobalt) season alcoves, a
 * real-time reflective dark marble floor, and a sculpted metallic Statly ball trophy inside a
 * central glass vitrine.
 */

export interface TrophyRoomController {
  /** Syncs the 3D spotlight and gentle camera aim with an externally hovered/focused season. */
  setFocusedIndex: (index: number | null) => void;
  /** Cleans up GPU resources, observers, and event listeners. */
  dispose: () => void;
}

interface TrophyRoomOptions {
  readonly container: HTMLElement;
  readonly seasons: readonly TradeYearSummary[];
  readonly initialIndex: number;
  readonly reducedMotion: boolean;
  readonly onFocusChange: (index: number) => void;
  readonly onSelectSeason: (index: number) => void;
}

const ROTUNDA_RADIUS = 5.25;
const WALL_HEIGHT = 3.55;
const ALCOVE_WIDTH = 1.24;
const ALCOVE_HEIGHT = 2.44;
const ALCOVE_CENTER_Y = 1.6;
/** Total concave sweep across all seasons so the rotunda wraps closely around the viewer. */
const ARC_SPAN = Math.PI * 0.72;
/** Statly's signature −14° ball tilt (style guide, "Logo"). */
const STATLY_TILT = (-14 * Math.PI) / 180;

/** Builds the sculpted brushed-silver & brass Statly Sherrin ball trophy on a museum cradle. */
function createStatlyBallTrophy(disposables: {
  geometries: { dispose: () => void }[];
  materials: Material[];
  textures: Texture[];
}): Group {
  const trophy = new Group();
  const { map, bumpMap } = createSherrinBallTexture();
  disposables.textures.push(map, bumpMap);

  const silverMat = new MeshStandardMaterial({
    color: 0xf4ecd8,
    map,
    bumpMap,
    bumpScale: 0.014,
    metalness: 0.9,
    roughness: 0.22,
  });
  const brassMat = new MeshStandardMaterial({
    color: 0xd9b86c,
    metalness: 0.94,
    roughness: 0.2,
  });
  const bronzeMat = new MeshStandardMaterial({
    color: 0x261d14,
    metalness: 0.65,
    roughness: 0.38,
  });
  disposables.materials.push(silverMat, brassMat, bronzeMat);

  // Tiered award base inside the vitrine
  const plinthLowerGeo = new CylinderGeometry(0.24, 0.27, 0.09, 40);
  const plinthUpperGeo = new CylinderGeometry(0.19, 0.22, 0.06, 40);
  const collarRingGeo = new TorusGeometry(0.215, 0.012, 16, 48);
  const stemGeo = new CylinderGeometry(0.055, 0.095, 0.14, 32);
  const cradleRingGeo = new TorusGeometry(0.16, 0.014, 16, 48, Math.PI * 0.85);
  disposables.geometries.push(
    plinthLowerGeo,
    plinthUpperGeo,
    collarRingGeo,
    stemGeo,
    cradleRingGeo
  );

  const plinthLower = new Mesh(plinthLowerGeo, bronzeMat);
  plinthLower.position.y = 0.045;
  trophy.add(plinthLower);

  const plinthUpper = new Mesh(plinthUpperGeo, bronzeMat);
  plinthUpper.position.y = 0.12;
  trophy.add(plinthUpper);

  const collarRing = new Mesh(collarRingGeo, brassMat);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 0.09;
  trophy.add(collarRing);

  const stem = new Mesh(stemGeo, brassMat);
  stem.position.y = 0.22;
  trophy.add(stem);

  // Sculpted twin curved trophy cradle cradling the Sherrin
  const cradleA = new Mesh(cradleRingGeo, brassMat);
  cradleA.position.y = 0.36;
  cradleA.rotation.z = Math.PI * 1.075;
  trophy.add(cradleA);

  const cradleB = new Mesh(cradleRingGeo, brassMat);
  cradleB.position.y = 0.36;
  cradleB.rotation.y = Math.PI / 2;
  cradleB.rotation.z = Math.PI * 1.075;
  trophy.add(cradleB);

  // Authentic AFL Sherrin prolate spheroid via LatheGeometry (pointed oval silhouette)
  const profile: Vector2[] = [];
  const halfLen = 0.27;
  const maxRad = 0.165;
  const steps = 36;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps; // 0 = bottom tip, 1 = top tip
    const u = t * 2 - 1; // -1..1
    const y = u * halfLen;
    // Slightly pointed AFL football curve (cos^0.86)
    const r = Math.max(0.002, maxRad * Math.pow(Math.max(0, 1 - u * u), 0.62));
    profile.push(new Vector2(r, y));
  }
  const ballGeo = new LatheGeometry(profile, 48);
  disposables.geometries.push(ballGeo);

  const ballGroup = new Group();
  ballGroup.position.y = 0.49;
  // Lay the football horizontally, then apply Statly's −14° tilt
  ballGroup.rotation.z = Math.PI / 2 + STATLY_TILT;

  const ballMesh = new Mesh(ballGeo, silverMat);
  ballGroup.add(ballMesh);

  // Sculpted 3D raised brass laces along the ball's front face (+Z faces viewer)
  const laceSpineGeo = new BoxGeometry(0.018, 0.16, 0.02);
  const crossLaceGeo = new BoxGeometry(0.068, 0.014, 0.018);
  const studGeo = new CylinderGeometry(0.012, 0.012, 0.016, 16);
  disposables.geometries.push(laceSpineGeo, crossLaceGeo, studGeo);

  const laceSpine = new Mesh(laceSpineGeo, brassMat);
  laceSpine.position.set(0.01, 0, maxRad - 0.002);
  ballGroup.add(laceSpine);

  for (const offsetY of [-0.052, -0.018, 0.018, 0.052]) {
    const cross = new Mesh(crossLaceGeo, brassMat);
    cross.position.set(0.01, offsetY, maxRad - 0.002);
    ballGroup.add(cross);
  }

  // Twin embossed Statly seam eyelets on the lower cheek of the ball
  for (const offsetY of [-0.04, 0.028]) {
    const stud = new Mesh(studGeo, brassMat);
    stud.rotation.x = Math.PI / 2;
    stud.position.set(-0.046, offsetY, maxRad * 0.94);
    ballGroup.add(stud);
  }

  trophy.add(ballGroup);
  return trophy;
}

export function createTrophyRoomScene({
  container,
  seasons,
  initialIndex,
  reducedMotion,
  onFocusChange,
  onSelectSeason,
}: TrophyRoomOptions): TrophyRoomController {
  const disposables: {
    geometries: { dispose: () => void }[];
    materials: Material[];
    textures: Texture[];
  } = {
    geometries: [],
    materials: [],
    textures: [],
  };

  const scene = new Scene();
  scene.background = new Color(0x0b0907);

  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 240);

  const camera = new PerspectiveCamera(46, width / height, 0.1, 40);
  camera.position.set(0, 1.62, 2.55);

  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.appendChild(renderer.domElement);

  // Subtle metallic studio environment for brushed silver & brass highlights
  const pmrem = new PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.65;
  roomEnv.dispose();
  pmrem.dispose();

  // Architectural gallery lighting
  const ambient = new AmbientLight(0xe9d8b5, 0.35);
  scene.add(ambient);

  const domeLight = new PointLight(0xffe7b8, 12, 16, 1.5);
  domeLight.position.set(0, 4.1, -1.2);
  scene.add(domeLight);

  const trophySpot = new PointLight(0xfff1cf, 5.5, 6, 1.6);
  trophySpot.position.set(0, 2.55, 0.85);
  scene.add(trophySpot);

  const accentGlow = new PointLight(0x3a64ff, 3.2, 9, 1.8);
  accentGlow.position.set(0, 3.7, -3.5);
  scene.add(accentGlow);

  // Shared architectural materials
  const walnutMat = new MeshStandardMaterial({
    color: 0x1e150e,
    roughness: 0.52,
    metalness: 0.08,
  });
  const darkWalnutMat = new MeshStandardMaterial({
    color: 0x130d09,
    roughness: 0.6,
    metalness: 0.06,
  });
  const brassMat = new MeshStandardMaterial({
    color: 0xc9a962,
    metalness: 0.9,
    roughness: 0.24,
  });
  const domeTex = createDomeTexture();
  disposables.textures.push(domeTex);
  const domeMat = new MeshStandardMaterial({
    map: domeTex,
    emissive: 0xffffff,
    emissiveMap: domeTex,
    emissiveIntensity: 0.52,
    roughness: 0.85,
    metalness: 0.05,
    side: BackSide,
  });
  const glassMat = new MeshPhysicalMaterial({
    color: 0xf7f2e4,
    transparent: true,
    opacity: 0.16,
    roughness: 0.08,
    metalness: 0.05,
    reflectivity: 0.9,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    depthWrite: false,
    side: DoubleSide,
  });
  disposables.materials.push(walnutMat, darkWalnutMat, brassMat, domeMat, glassMat);

  // Curved rotunda shell + cornice + overhead museum dome
  const shellGeo = new CylinderGeometry(
    ROTUNDA_RADIUS + 0.22,
    ROTUNDA_RADIUS + 0.22,
    WALL_HEIGHT,
    64,
    1,
    true
  );
  const corniceGeo = new TorusGeometry(ROTUNDA_RADIUS - 0.06, 0.12, 16, 80);
  const baseboardGeo = new TorusGeometry(ROTUNDA_RADIUS - 0.05, 0.09, 12, 80);
  const domeGeo = new SphereGeometry(
    ROTUNDA_RADIUS + 0.15,
    48,
    24,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.42
  );
  disposables.geometries.push(shellGeo, corniceGeo, baseboardGeo, domeGeo);

  const shellMat = new MeshStandardMaterial({
    color: 0x16100b,
    roughness: 0.58,
    metalness: 0.05,
    side: BackSide,
  });
  disposables.materials.push(shellMat);
  const shellMesh = new Mesh(shellGeo, shellMat);
  shellMesh.position.y = WALL_HEIGHT / 2;
  scene.add(shellMesh);

  const cornice = new Mesh(corniceGeo, walnutMat);
  cornice.rotation.x = Math.PI / 2;
  cornice.position.y = WALL_HEIGHT - 0.12;
  scene.add(cornice);

  const brassCove = new Mesh(new TorusGeometry(ROTUNDA_RADIUS - 0.14, 0.018, 12, 80), brassMat);
  disposables.geometries.push(brassCove.geometry);
  brassCove.rotation.x = Math.PI / 2;
  brassCove.position.y = WALL_HEIGHT - 0.24;
  scene.add(brassCove);

  const baseboard = new Mesh(baseboardGeo, walnutMat);
  baseboard.rotation.x = Math.PI / 2;
  baseboard.position.y = 0.09;
  scene.add(baseboard);

  const domeMesh = new Mesh(domeGeo, domeMat);
  domeMesh.position.y = WALL_HEIGHT - 0.9;
  scene.add(domeMesh);

  // Real-time reflective dark marble floor (Reflector mirror + translucent veined marble overlay)
  const floorGeo = new CircleGeometry(ROTUNDA_RADIUS + 0.4, 64);
  disposables.geometries.push(floorGeo);

  const reflector = new Reflector(floorGeo, {
    clipBias: 0.003,
    textureWidth: Math.min(1024, Math.floor(width * Math.min(window.devicePixelRatio || 1, 2))),
    textureHeight: Math.min(1024, Math.floor(height * Math.min(window.devicePixelRatio || 1, 2))),
    color: 0x58534b,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;
  scene.add(reflector);

  const marbleTex = createMarbleFloorTexture();
  disposables.textures.push(marbleTex);
  const marbleOverlayMat = new MeshStandardMaterial({
    map: marbleTex,
    transparent: true,
    opacity: 0.72,
    roughness: 0.22,
    metalness: 0.15,
  });
  disposables.materials.push(marbleOverlayMat);
  const marbleOverlay = new Mesh(floorGeo, marbleOverlayMat);
  marbleOverlay.rotation.x = -Math.PI / 2;
  marbleOverlay.position.y = 0.004;
  scene.add(marbleOverlay);

  // Curved gallery of recessed backlit season alcoves + sculpted walnut pilasters
  const count = seasons.length;
  const alcoveMeshes: Mesh[] = [];
  const alcoveMaterials: MeshStandardMaterial[] = [];
  const alcoveAngles: number[] = [];

  const alcoveGeo = new PlaneGeometry(ALCOVE_WIDTH, ALCOVE_HEIGHT);
  const pilasterGeo = new BoxGeometry(0.28, WALL_HEIGHT - 0.15, 0.34);
  const sillGeo = new BoxGeometry(ALCOVE_WIDTH + 0.06, 0.26, 0.26);
  const frameTopGeo = new BoxGeometry(ALCOVE_WIDTH + 0.18, 0.14, 0.28);
  disposables.geometries.push(alcoveGeo, pilasterGeo, sillGeo, frameTopGeo);

  const sillMat = new MeshStandardMaterial({ color: 0xb8a37a, roughness: 0.45, metalness: 0.08 });
  const projectedSillMat = new MeshStandardMaterial({
    color: 0x1e3570,
    roughness: 0.35,
    metalness: 0.2,
  });
  disposables.materials.push(sillMat, projectedSillMat);

  const stepAngle = count > 1 ? ARC_SPAN / (count - 1) : 0;
  const startAngle = -ARC_SPAN / 2;

  seasons.forEach((season, index) => {
    const angle = count === 1 ? 0 : startAngle + index * stepAngle;
    alcoveAngles.push(angle);
    const isProjected = season.biggest === null && season.projectedBiggest !== null;

    const group = new Group();
    // Place along the concave back half of the cylinder (-Z is straight ahead)
    const x = Math.sin(angle) * (ROTUNDA_RADIUS - 0.04);
    const z = -Math.cos(angle) * (ROTUNDA_RADIUS - 0.04);
    group.position.set(x, 0, z);
    group.rotation.y = -angle;

    const tex = createAlcoveTexture(season);
    disposables.textures.push(tex);
    const panelMat = new MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: index === initialIndex ? 0.88 : 0.58,
      roughness: isProjected ? 0.22 : 0.58,
      metalness: isProjected ? 0.15 : 0.04,
    });
    disposables.materials.push(panelMat);
    alcoveMaterials.push(panelMat);

    const panel = new Mesh(alcoveGeo, panelMat);
    panel.position.set(0, ALCOVE_CENTER_Y, 0);
    panel.userData = { seasonIndex: index };
    group.add(panel);
    alcoveMeshes.push(panel);

    // Top walnut lintel & sloped stone base sill framing the recessed niche
    const lintel = new Mesh(frameTopGeo, walnutMat);
    lintel.position.set(0, ALCOVE_CENTER_Y + ALCOVE_HEIGHT / 2 + 0.06, 0.1);
    group.add(lintel);

    const sill = new Mesh(sillGeo, isProjected ? projectedSillMat : sillMat);
    sill.position.set(0, ALCOVE_CENTER_Y - ALCOVE_HEIGHT / 2 - 0.12, 0.1);
    sill.rotation.x = 0.22;
    group.add(sill);

    scene.add(group);
  });

  // Sculpted walnut pilasters between every alcove (plus flanking end pillars)
  for (let i = 0; i <= count; i += 1) {
    const angle = startAngle - stepAngle / 2 + i * stepAngle;
    const pilaster = new Mesh(pilasterGeo, walnutMat);
    pilaster.position.set(
      Math.sin(angle) * (ROTUNDA_RADIUS - 0.16),
      WALL_HEIGHT / 2,
      -Math.cos(angle) * (ROTUNDA_RADIUS - 0.16)
    );
    pilaster.rotation.y = -angle;
    scene.add(pilaster);
  }

  // Centerpiece: cylindrical bronze pedestal, glass vitrine, Statly ball trophy, & curved rail
  const centerGroup = new Group();
  centerGroup.position.set(0, 0, -0.45);

  const pedGeo = new CylinderGeometry(0.46, 0.5, 0.48, 48);
  const pedTopRingGeo = new TorusGeometry(0.46, 0.016, 14, 56);
  const vitrineGeo = new CylinderGeometry(0.39, 0.39, 0.9, 48, 1, true);
  const vitrineCapGeo = new CircleGeometry(0.39, 48);
  const vitrineRingGeo = new TorusGeometry(0.39, 0.012, 12, 56);
  disposables.geometries.push(pedGeo, pedTopRingGeo, vitrineGeo, vitrineCapGeo, vitrineRingGeo);

  const pedMesh = new Mesh(pedGeo, darkWalnutMat);
  pedMesh.position.y = 0.24;
  centerGroup.add(pedMesh);

  const pedRing = new Mesh(pedTopRingGeo, brassMat);
  pedRing.rotation.x = Math.PI / 2;
  pedRing.position.y = 0.48;
  centerGroup.add(pedRing);

  const trophy = createStatlyBallTrophy(disposables);
  trophy.scale.setScalar(0.88);
  trophy.position.y = 0.49;
  centerGroup.add(trophy);

  const vitrine = new Mesh(vitrineGeo, glassMat);
  vitrine.position.y = 0.48 + 0.45;
  centerGroup.add(vitrine);

  const vitrineCap = new Mesh(vitrineCapGeo, glassMat);
  vitrineCap.rotation.x = -Math.PI / 2;
  vitrineCap.position.y = 0.48 + 0.9;
  centerGroup.add(vitrineCap);

  const vitrineTopRing = new Mesh(vitrineRingGeo, brassMat);
  vitrineTopRing.rotation.x = Math.PI / 2;
  vitrineTopRing.position.y = 0.48 + 0.9;
  centerGroup.add(vitrineTopRing);

  // Low circular glass-and-brass gallery rail around the pedestal
  const railRadius = 1.12;
  const railHeight = 0.34;
  const railGlassGeo = new CylinderGeometry(railRadius, railRadius, railHeight, 64, 1, true);
  const railTopGeo = new TorusGeometry(railRadius, 0.018, 14, 72);
  const postGeo = new CylinderGeometry(0.018, 0.022, railHeight + 0.03, 12);
  disposables.geometries.push(railGlassGeo, railTopGeo, postGeo);

  const railGlass = new Mesh(railGlassGeo, glassMat);
  railGlass.position.y = railHeight / 2;
  centerGroup.add(railGlass);

  const railTop = new Mesh(railTopGeo, brassMat);
  railTop.rotation.x = Math.PI / 2;
  railTop.position.y = railHeight;
  centerGroup.add(railTop);

  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const post = new Mesh(postGeo, brassMat);
    post.position.set(Math.sin(a) * railRadius, railHeight / 2, Math.cos(a) * railRadius);
    centerGroup.add(post);
  }

  scene.add(centerGroup);

  // Interactive state: hover raycasting, drag-to-pan, gentle mouse parallax
  const raycaster = new Raycaster();
  const pointerNdc = new Vector2(0, 0);
  let focusedIndex = Math.max(0, Math.min(count - 1, initialIndex));
  let hoveredIndex: number | null = null;
  let targetYaw = 0;
  let currentYaw = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let dragStartX: number | null = null;
  let dragLastX = 0;
  let dragDistance = 0;
  let visible = true;
  let rafId = 0;
  let disposed = false;

  const clampYaw = (v: number) => Math.max(-0.62, Math.min(0.62, v));

  const updateDomeTint = (index: number) => {
    const season = seasons[index];
    if (!season) return;
    const isProjected = season.biggest === null && season.projectedBiggest !== null;
    accentGlow.color.setHex(isProjected ? 0x2b5dff : 0xd8a855);
    accentGlow.intensity = isProjected ? 5.2 : 3.2;
  };
  updateDomeTint(focusedIndex);

  const pickAlcove = (clientX: number, clientY: number): number | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(alcoveMeshes, false);
    const hit = hits[0]?.object as Object3D | undefined;
    return typeof hit?.userData.seasonIndex === 'number' ? hit.userData.seasonIndex : null;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    dragStartX = event.clientX;
    dragLastX = event.clientX;
    dragDistance = 0;
  };

  const onPointerMove = (event: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      parallaxX = ((event.clientX - rect.left) / rect.width - 0.5) * 0.14;
      parallaxY = ((event.clientY - rect.top) / rect.height - 0.5) * 0.08;
    }

    if (dragStartX !== null) {
      const dx = event.clientX - dragLastX;
      dragLastX = event.clientX;
      dragDistance += Math.abs(dx);
      targetYaw = clampYaw(targetYaw - dx * 0.0026);
      renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    const hit = pickAlcove(event.clientX, event.clientY);
    hoveredIndex = hit;
    renderer.domElement.style.cursor = hit !== null ? 'pointer' : 'grab';
    if (hit !== null && hit !== focusedIndex) {
      focusedIndex = hit;
      updateDomeTint(hit);
      onFocusChange(hit);
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    const wasClick = dragStartX !== null && dragDistance < 6;
    dragStartX = null;
    if (wasClick) {
      const hit = pickAlcove(event.clientX, event.clientY);
      if (hit !== null) {
        onSelectSeason(hit);
      }
    }
    renderer.domElement.style.cursor = hoveredIndex !== null ? 'pointer' : 'grab';
  };

  const onPointerLeave = () => {
    dragStartX = null;
    hoveredIndex = null;
    parallaxX = 0;
    parallaxY = 0;
    renderer.domElement.style.cursor = 'default';
  };

  const canvasEl = renderer.domElement;
  canvasEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('pointerleave', onPointerLeave);

  const resizeObserver = new ResizeObserver(() => {
    if (disposed) return;
    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    },
    { threshold: 0.05 }
  );
  intersectionObserver.observe(container);

  const renderFrame = () => {
    if (disposed) return;
    rafId = window.requestAnimationFrame(renderFrame);
    if (!visible) return;

    const ease = reducedMotion ? 1 : 0.08;
    currentYaw += (targetYaw + (reducedMotion ? 0 : parallaxX) - currentYaw) * ease;

    camera.position.x = Math.sin(currentYaw) * 0.65;
    camera.position.y = 1.62 + (reducedMotion ? 0 : -parallaxY);
    camera.lookAt(Math.sin(currentYaw) * 4.4, 1.54, -Math.cos(currentYaw) * 4.4);

    // Smoothly brighten the focused/hovered alcove like a gallery spotlight
    for (let i = 0; i < alcoveMaterials.length; i += 1) {
      const mat = alcoveMaterials[i]!;
      const want = i === focusedIndex ? 0.92 : 0.56;
      mat.emissiveIntensity += (want - mat.emissiveIntensity) * (reducedMotion ? 1 : 0.12);
    }

    // Gentle museum turntable rotation for the sculpted Statly ball trophy
    if (!reducedMotion) {
      trophy.rotation.y += 0.0045;
    }

    renderer.render(scene, camera);
  };

  // Render initial frame immediately and start loop
  camera.lookAt(0, 1.54, -4.4);
  renderer.render(scene, camera);
  rafId = window.requestAnimationFrame(renderFrame);

  return {
    setFocusedIndex(index) {
      if (index === null || index < 0 || index >= count) return;
      focusedIndex = index;
      const angle = alcoveAngles[index] ?? 0;
      targetYaw = clampYaw(angle * 0.62);
      updateDomeTint(index);
      if (reducedMotion) renderer.render(scene, camera);
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('pointerleave', onPointerLeave);
      reflector.dispose();
      envTarget.dispose();
      for (const geo of disposables.geometries) geo.dispose();
      for (const mat of disposables.materials) mat.dispose();
      for (const tex of disposables.textures) tex.dispose();
      renderer.dispose();
      if (canvasEl.parentElement === container) container.removeChild(canvasEl);
    },
  };
}
