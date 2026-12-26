import * as THREE from 'three';
import { NoteTech, RightHandStyle, SolvedSlice } from '../types/guitar';

export interface SkinMaterials {
  skinMat: THREE.MeshPhysicalMaterial;
  knuckleMat: THREE.MeshPhysicalMaterial;
  creaseMat: THREE.MeshPhysicalMaterial;
  nailMat: THREE.MeshPhysicalMaterial;
}

interface FingerSpec {
  l1: number;
  l2: number;
  l3: number;
  r0: number;
  r1: number;
  r2: number;
  r3: number;
  localMcp: THREE.Vector3;
  approachPress: number;
  approachRelax: number;
}

interface FingerVisual {
  spec: FingerSpec;
  seg1: THREE.Mesh;
  seg2: THREE.Mesh;
  seg3: THREE.Mesh;
  mcp: THREE.Mesh;
  pip: THREE.Mesh;
  dip: THREE.Mesh;
  tip: THREE.Mesh;
  nail: THREE.Mesh;
  wMcp: THREE.Vector3;
  wPip: THREE.Vector3;
  wDip: THREE.Vector3;
  wTip: THREE.Vector3;
  pressWeight: number;
  barreWeight: number;
  pluckPulse: number;
  bendProgress: number;
  // Per-note articulation animation state
  artTech: NoteTech;
  artAge: number;
  artActive: boolean;
  artFromX: number;
  artToX: number;
  artBendSemis: number;
  artBendRelease: boolean;
  artHasVibrato: boolean;
  artVel: number;
  artStringIdx: number;
  // Bracing support weight when helping an adjacent finger bend
  braceWeight: number;
  braceX: number;
  braceZ: number;
  // Subtle micro-recoil for hammer-on / pull-off / tap
  impactLift: number;
  pullFlickZ: number;
}

interface LeftFingerTarget {
  active: boolean;
  x: number;
  z: number;
  minZ: number;
  maxZ: number;
  count: number;
  barre: boolean;
  stringIdx: number;
  tech: NoteTech;
  fromMidi?: number;
  midi?: number;
  fret: number;
  bendSemitones: number;
  bendRelease: boolean;
  hasVibrato: boolean;
  vel: number;
}

// Pre-allocated scratch math objects (zero GC in render loop)
const _toTip = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _backDir = new THREE.Vector3();
const _chord = new THREE.Vector3();
const _bDir = new THREE.Vector3();
const _bPerp = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _side = new THREE.Vector3();
const _dorsal = new THREE.Vector3();
const _boneMat4 = new THREE.Matrix4();
const _localMcpTmp = new THREE.Vector3();
const _tipTargetTmp = new THREE.Vector3();
const _archTmp = new THREE.Vector3();
const _palmDorsal = new THREE.Vector3();
const _lateralTmp = new THREE.Vector3();
const _nailUp = new THREE.Vector3();
const _nailSide = new THREE.Vector3();
const _nailMat4 = new THREE.Matrix4();
const _tCmcTarget = new THREE.Vector3();
const _tMidTarget = new THREE.Vector3();
const _tTipTarget = new THREE.Vector3();
const _tArch = new THREE.Vector3();
const _tLat = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _palmUpRef = new THREE.Vector3(0, 1, 0);
const _clampedTip = new THREE.Vector3();

function createSkinMaps(): {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cAlb = document.createElement('canvas');
  cAlb.width = size;
  cAlb.height = size;
  const aCtx = cAlb.getContext('2d')!;

  const cRgh = document.createElement('canvas');
  cRgh.width = size;
  cRgh.height = size;
  const rCtx = cRgh.getContext('2d')!;

  const cBmp = document.createElement('canvas');
  cBmp.width = size;
  cBmp.height = size;
  const bCtx = cBmp.getContext('2d')!;

  // Warm natural skin tone with subtle subsurface peach & olive undertone
  const grad = aCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#edd0ba');
  grad.addColorStop(0.32, '#e7c0a3');
  grad.addColorStop(0.7, '#deb090');
  grad.addColorStop(1.0, '#d4a180');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  // Subtle palmar / knuckle vascular warmth bands
  const blush = aCtx.createRadialGradient(
    size * 0.5,
    size * 0.85,
    18,
    size * 0.5,
    size * 0.85,
    size * 0.48
  );
  blush.addColorStop(0, 'rgba(216, 122, 102, 0.14)');
  blush.addColorStop(1, 'rgba(216, 122, 102, 0.0)');
  aCtx.fillStyle = blush;
  aCtx.fillRect(0, 0, size, size);

  const knuckleWarm = aCtx.createRadialGradient(
    size * 0.5,
    size * 0.16,
    16,
    size * 0.5,
    size * 0.16,
    size * 0.38
  );
  knuckleWarm.addColorStop(0, 'rgba(205, 118, 96, 0.11)');
  knuckleWarm.addColorStop(1, 'rgba(205, 118, 96, 0.0)');
  aCtx.fillStyle = knuckleWarm;
  aCtx.fillRect(0, 0, size, size);

  // Subtle bluish dorsal vein whispers (soft & organic)
  aCtx.strokeStyle = 'rgba(110, 128, 138, 0.045)';
  aCtx.lineWidth = 4;
  for (let v = 0; v < 4; v++) {
    const startX = size * (0.2 + v * 0.2);
    aCtx.beginPath();
    aCtx.moveTo(startX, size * 0.92);
    aCtx.bezierCurveTo(
      startX + (v % 2 === 0 ? 18 : -18),
      size * 0.65,
      startX + (v % 2 === 0 ? -12 : 12),
      size * 0.42,
      startX + 4,
      size * 0.22
    );
    aCtx.stroke();
  }

  rCtx.fillStyle = '#8b8b8b';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine pore & melanin grain
  for (let i = 0; i < 2800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.4 + Math.random() * 1.4;
    aCtx.fillStyle =
      i % 3 === 0
        ? 'rgba(255, 240, 226, 0.045)'
        : i % 3 === 1
          ? 'rgba(176, 108, 78, 0.036)'
          : 'rgba(205, 130, 105, 0.032)';
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    bCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.055)';
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    bCtx.fill();

    rCtx.fillStyle = i % 2 === 0 ? 'rgba(182,182,182,0.08)' : 'rgba(112,112,112,0.08)';
    rCtx.beginPath();
    rCtx.arc(x, y, r * 1.2, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine horizontal skin crease striations around joints
  for (let row = 0; row < 32; row++) {
    const y = 24 + row * 15 + (Math.random() - 0.5) * 3;
    bCtx.strokeStyle = 'rgba(20, 20, 20, 0.08)';
    bCtx.lineWidth = 0.9 + Math.random() * 0.8;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(
      size * 0.33,
      y + (Math.random() - 0.5) * 4,
      size * 0.66,
      y + (Math.random() - 0.5) * 4,
      size,
      y
    );
    bCtx.stroke();

    aCtx.strokeStyle = 'rgba(145, 86, 62, 0.042)';
    aCtx.lineWidth = 1.0;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y + (Math.random() - 0.5) * 2.5);
    aCtx.stroke();
  }

  const albedoMap = new THREE.CanvasTexture(cAlb);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;

  const roughnessMap = new THREE.CanvasTexture(cRgh);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  const bumpMap = new THREE.CanvasTexture(cBmp);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;

  return { albedoMap, roughnessMap, bumpMap };
}

function createNailTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0.0, '#d99f87');
  grad.addColorStop(0.16, '#e8b9a3');
  grad.addColorStop(0.72, '#efcab9');
  grad.addColorStop(0.84, '#f8ede4');
  grad.addColorStop(1.0, '#f4e8dd');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle curved lunula
  ctx.fillStyle = 'rgba(255, 248, 242, 0.62)';
  ctx.beginPath();
  ctx.ellipse(128, 242, 74, 42, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Soft lateral nail fold shading
  const sideGrad = ctx.createLinearGradient(0, 0, 256, 0);
  sideGrad.addColorStop(0.0, 'rgba(135, 72, 52, 0.24)');
  sideGrad.addColorStop(0.18, 'rgba(135, 72, 52, 0.0)');
  sideGrad.addColorStop(0.82, 'rgba(135, 72, 52, 0.0)');
  sideGrad.addColorStop(1.0, 'rgba(135, 72, 52, 0.24)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an anatomically sculpted phalanx whose end caps seamlessly match
 * joint sphere radii, with a fuller palmar pad and flatter dorsal plane.
 */
function createPhalanxGeo(
  rBase: number,
  rTip: number,
  length: number,
  isDistal = false,
  isProximal = false
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const half = length * 0.5;
  const capSteps = 7;

  // Base cap slightly fuller on proximal bone so it seats smoothly into the palm socket
  const baseScale = isProximal ? 1.07 : 1.0;
  for (let i = 0; i <= capSteps; i++) {
    const a = -Math.PI / 2 + (i / capSteps) * (Math.PI / 2);
    const r = Math.max(0.004, Math.cos(a) * rBase * baseScale);
    const y = -half + Math.sin(a) * rBase * (isProximal ? 1.04 : 0.96);
    pts.push(new THREE.Vector2(r, y));
  }

  const shaftSteps = 14;
  for (let i = 1; i < shaftSteps; i++) {
    const t = i / shaftSteps;
    const y = -half + t * length;
    const rBaseLerp = rBase * baseScale * (1 - t) + rTip * t;
    const belly = Math.sin(t * Math.PI) * 0.055 * rBase;
    const midContour = isDistal
      ? Math.sin(t * Math.PI * 1.08) * 0.068 * rTip
      : -Math.sin(t * Math.PI * 2) * 0.012 * rBase;
    // Slight flare at proximal root so finger merges into web fold naturally
    const rootFlare = isProximal ? Math.pow(Math.max(0, 1 - t * 2.8), 2) * 0.095 * rBase : 0;
    pts.push(new THREE.Vector2(rBaseLerp + belly + midContour + rootFlare, y));
  }

  for (let i = 0; i <= capSteps; i++) {
    const a = (i / capSteps) * (Math.PI / 2);
    const r = Math.max(0.004, Math.cos(a) * rTip * 1.0);
    const y = half + Math.sin(a) * rTip * (isDistal ? 1.08 : 0.96);
    pts.push(new THREE.Vector2(r, y));
  }

  const radialSegs = 24;
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const tNorm = THREE.MathUtils.clamp((y + half) / Math.max(0.05, length), 0, 1);
    // Align cross-section consistently: X = lateral width, Z = dorsal (+Z) / palmar (-Z)
    const padBulge = isDistal && tNorm > 0.25 && z < 0 ? 1.16 : 1.0;
    const dorsalFlat = z > 0 ? 0.88 : 0.92;
    pos.setXYZ(i, x * 1.04, y, z * dorsalFlat * padBulge);
  }
  geo.computeVertexNormals();
  return geo;
}

function createAnatomicalNailGeo(width: number, length: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.5, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const taper = y > 0 ? 1 - y * 0.16 : 1 + y * 0.14;
    pos.setXYZ(i, x * width * taper, y * length, z * (width * 0.22));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates ONE continuous, watertight lofted mesh from tapered forearm -> carpal wrist
 * -> palmar/thenar arch -> full-thickness MCP knuckle crest.
 * Triangle winding is verified mathematically against the outward radial vector so
 * neither left nor right hand can ever have backface-culled holes or wrist seams.
 */
function createContinuousHandAndWristGeo(
  isLeftHand: boolean,
  localMcps: THREE.Vector3[],
  localThumbCmc: THREE.Vector3
): THREE.BufferGeometry {
  const dirSign = isLeftHand ? -1 : 1;
  const rows = 34;
  const radial = 36;

  const minX = localMcps[0].x - 0.26;
  const maxX = localMcps[3].x + 0.26;
  const zForearm = -dirSign * 4.05;
  const zWristStart = -dirSign * 1.48;

  const positions: number[] = [];
  const uvs: number[] = [];
  const rowCenters: THREE.Vector3[] = [];
  const indices: number[] = [];

  const sampleMcpArch = (sNorm: number, out: THREE.Vector3) => {
    const t = THREE.MathUtils.clamp(
      (sNorm + 1) * 0.5 * (localMcps.length - 1),
      0,
      localMcps.length - 1
    );
    const i0 = Math.floor(t);
    const i1 = Math.min(localMcps.length - 1, i0 + 1);
    const f = t - i0;
    out.lerpVectors(localMcps[i0], localMcps[i1], f);
  };

  const mcpPt = new THREE.Vector3();
  // Continuous parameter v in [0..1]:
  //   0.00 -> 0.44 : tapered forearm smoothly narrowing into the carpal wrist
  //   0.44 -> 1.00 : wrist seamlessly flaring into palm arch & full-thickness MCP crest
  const wristV = 0.44;

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const isPalm = v >= wristV;
    const pT = isPalm ? (v - wristV) / (1 - wristV) : 0; // 0 at wrist, 1 at MCP crest
    const wT = isPalm ? 0 : 1 - v / wristV; // 1 at forearm end, 0 at wrist

    // Soft end caps without pinching down to a razor seam at wrist OR knuckles
    const forearmCap =
      v < 0.05 ? 0.16 + 0.84 * Math.sin((v / 0.05) * (Math.PI / 2)) : 1.0;
    const knuckleCap =
      v > 0.93 ? 0.72 + 0.28 * Math.cos(((v - 0.93) / 0.07) * (Math.PI / 2)) : 1.0;

    // Anatomical width profile across forearm -> wrist -> palm -> MCP line
    const wristHalfW = 0.72;
    const forearmHalfW = 0.92;
    let xLeft: number;
    let xRight: number;
    let baseThick: number;
    let centerShiftX = 0;
    let centerDropY = 0;

    if (!isPalm) {
      const fEase = Math.pow(wT, 0.82);
      const halfW = THREE.MathUtils.lerp(wristHalfW, forearmHalfW, fEase) * forearmCap;
      centerShiftX = (isLeftHand ? 0.24 : 0.34) * wT;
      centerDropY = -(isLeftHand ? 0.54 : 0.22) * wT - 0.035;
      xLeft = centerShiftX - halfW;
      xRight = centerShiftX + halfW;
      baseThick = THREE.MathUtils.lerp(0.30, 0.42, fEase) * forearmCap;
    } else {
      const midThumbFlare = Math.sin(Math.pow(pT, 0.72) * Math.PI) * 0.28;
      xLeft =
        THREE.MathUtils.lerp(-wristHalfW, minX, Math.pow(pT, 0.74)) -
        (pT > 0.12 && pT < 0.78 ? midThumbFlare * 0.42 : 0);
      xRight = THREE.MathUtils.lerp(wristHalfW, maxX, Math.pow(pT, 0.84));
      centerShiftX = (xLeft + xRight) * 0.5;
      centerDropY = -(1 - pT) * 0.035;
      baseThick = (0.30 + Math.sin(pT * Math.PI) * 0.085) * knuckleCap;
    }

    const rowCenterZ = isPalm
      ? THREE.MathUtils.lerp(zWristStart, (localMcps[1].z + dirSign * 0.14), pT)
      : THREE.MathUtils.lerp(zWristStart, zForearm, wT);
    rowCenters.push(new THREE.Vector3(centerShiftX, centerDropY, rowCenterZ));

    for (let c = 0; c <= radial; c++) {
      const u = c / radial;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const xMid = (xLeft + xRight) * 0.5;
      const xHalf = (xRight - xLeft) * 0.5;
      const x = xMid + cosT * xHalf;

      if (!isPalm) {
        const z = THREE.MathUtils.lerp(zWristStart, zForearm, wT);
        // Subtle forearm extensor/flexor rounding
        const y = centerDropY + sinT * baseThick;
        positions.push(x, y, z);
      } else {
        const sNorm = cosT;
        sampleMcpArch(sNorm, mcpPt);

        const targetZ = mcpPt.z + dirSign * 0.15;
        const z = THREE.MathUtils.lerp(zWristStart, targetZ, pT);

        const dorsalArch = (1 - sNorm * sNorm) * 0.095 * Math.sin(pT * Math.PI);
        const mcpBridgeY = mcpPt.y * Math.pow(pT, 1.15);

        const palmarHollow =
          sinT < 0 && pT > 0.34 && pT < 0.88
            ? Math.max(0, 1 - sNorm * sNorm * 2.1) *
              0.085 *
              Math.sin(((pT - 0.34) / 0.54) * Math.PI)
            : 0;
        const thenarPad =
          sinT < 0.22 && sNorm < -0.2 && pT > 0.10 && pT < 0.78
            ? Math.exp(
                -Math.pow((sNorm + 0.72) * 2.2, 2) - Math.pow((pT - 0.42) * 3.1, 2)
              ) * 0.18
            : 0;
        const hypoPad =
          sinT < 0.12 && sNorm > 0.28 && pT > 0.12 && pT < 0.78
            ? Math.exp(
                -Math.pow((sNorm - 0.76) * 2.7, 2) - Math.pow((pT - 0.42) * 3.2, 2)
              ) * 0.10
            : 0;
        const tendonRidge =
          sinT > 0.2 && pT > 0.28
            ? (Math.cos(sNorm * Math.PI * 3.0) * 0.5 + 0.5) * 0.028 * ((pT - 0.28) / 0.72)
            : 0;

        const cmcDist = Math.hypot(x - localThumbCmc.x, z - localThumbCmc.z);
        const cmcBlend = cmcDist < 0.72 && sinT < 0.25 ? (1 - cmcDist / 0.72) * 0.075 : 0;

        const y =
          mcpBridgeY +
          dorsalArch +
          sinT * baseThick +
          tendonRidge +
          centerDropY +
          (sinT < 0 ? palmarHollow - thenarPad - hypoPad - cmcBlend : 0);

        positions.push(x, y, z);
      }

      uvs.push(u, v);
    }
  }

  // Determine exact winding so triangle normals ALWAYS point outward on BOTH left & right hands
  const midR = Math.floor(rows * 0.5);
  const midC = Math.floor(radial * 0.25); // +Y dorsal side
  const idxA = midR * (radial + 1) + midC;
  const idxB = (midR + 1) * (radial + 1) + midC;
  const idxD = idxA + 1;
  const pA = new THREE.Vector3(positions[idxA * 3], positions[idxA * 3 + 1], positions[idxA * 3 + 2]);
  const pB = new THREE.Vector3(positions[idxB * 3], positions[idxB * 3 + 1], positions[idxB * 3 + 2]);
  const pD = new THREE.Vector3(positions[idxD * 3], positions[idxD * 3 + 1], positions[idxD * 3 + 2]);
  const triN = new THREE.Vector3().subVectors(pB, pA).cross(new THREE.Vector3().subVectors(pD, pA));
  const radialOut = new THREE.Vector3().subVectors(pA, rowCenters[midR]);
  const flipWinding = triN.dot(radialOut) < 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < radial; c++) {
      const a = r * (radial + 1) + c;
      const b = a + radial + 1;
      const d = a + 1;
      const e = b + 1;
      if (flipWinding) {
        indices.push(a, d, b);
        indices.push(d, e, b);
      } else {
        indices.push(a, b, d);
        indices.push(d, b, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function solve3BoneFingerIK(
  mcp: THREE.Vector3,
  tip: THREE.Vector3,
  L1: number,
  L2: number,
  L3: number,
  archNormal: THREE.Vector3,
  approachAngle: number,
  isBarre: boolean,
  outPip: THREE.Vector3,
  outDip: THREE.Vector3,
  outLateral: THREE.Vector3,
  outClampedTip: THREE.Vector3
): void {
  _toTip.subVectors(tip, mcp);
  let dist = _toTip.length();
  const maxReach = L1 + L2 + L3 - 0.03;

  if (dist < 0.05) {
    outPip.copy(mcp).addScaledVector(archNormal, L1);
    outDip.copy(outPip).addScaledVector(archNormal, L2);
    outClampedTip.copy(outDip).addScaledVector(archNormal, L3 * 0.92);
    outLateral.set(1, 0, 0);
    return;
  }
  if (dist > maxReach) {
    dist = maxReach;
    _u.copy(_toTip).normalize();
    outClampedTip.copy(mcp).addScaledVector(_u, maxReach);
  } else {
    _u.copy(_toTip).divideScalar(dist);
    outClampedTip.copy(tip);
  }

  const dot = archNormal.dot(_u);
  _v.copy(archNormal).addScaledVector(_u, -dot);
  if (_v.lengthSq() < 1e-5) {
    _v.set(0, 1, 0).addScaledVector(_u, -_u.y);
  }
  _v.normalize();

  outLateral.crossVectors(_u, _v).normalize();

  let alpha = isBarre ? 0.08 : approachAngle;

  const minB = Math.abs(L1 - L2) + 0.04;
  const maxB = L1 + L2 - 0.03;

  for (let iter = 0; iter < 8; iter++) {
    _backDir
      .copy(_u)
      .multiplyScalar(-Math.cos(alpha))
      .addScaledVector(_v, Math.sin(alpha));
    outDip.copy(outClampedTip).addScaledVector(_backDir, L3);
    _chord.subVectors(outDip, mcp);
    const B = _chord.length();
    if (B > maxB) {
      alpha = Math.max(0.04, alpha - 0.18);
    } else if (B < minB) {
      alpha = Math.min(1.48, alpha + 0.18);
    } else {
      break;
    }
  }

  const B = Math.max(0.04, _chord.length());
  _bDir.copy(_chord).divideScalar(B);
  _bPerp.copy(_v).addScaledVector(_bDir, -_v.dot(_bDir));
  if (_bPerp.lengthSq() < 1e-5) {
    _bPerp.set(0, 1, 0);
  }
  _bPerp.normalize();

  const cosBeta = THREE.MathUtils.clamp((L1 * L1 + B * B - L2 * L2) / (2 * L1 * B), -1, 1);
  const sinBeta = Math.sqrt(Math.max(0, 1 - cosBeta * cosBeta));

  outPip
    .copy(mcp)
    .addScaledVector(_bDir, L1 * cosBeta)
    .addScaledVector(_bPerp, L1 * sinBeta);
}

function solve2BoneIK(
  root: THREE.Vector3,
  tip: THREE.Vector3,
  L1: number,
  L2: number,
  bendNormal: THREE.Vector3,
  outJoint: THREE.Vector3,
  outLateral: THREE.Vector3,
  outClampedTip: THREE.Vector3
): void {
  _chord.subVectors(tip, root);
  let B = _chord.length();
  const minB = Math.abs(L1 - L2) + 0.04;
  const maxB = L1 + L2 - 0.03;

  if (B < 0.001) {
    _bDir.set(0, 1, 0);
    B = minB;
  } else {
    _bDir.copy(_chord).divideScalar(B);
  }

  const clampedB = THREE.MathUtils.clamp(B, minB, maxB);
  outClampedTip.copy(root).addScaledVector(_bDir, clampedB);

  _bPerp.copy(bendNormal).addScaledVector(_bDir, -bendNormal.dot(_bDir));
  if (_bPerp.lengthSq() < 1e-5) _bPerp.set(0, 1, 0);
  _bPerp.normalize();

  outLateral.crossVectors(_bDir, _bPerp).normalize();

  const cosBeta = THREE.MathUtils.clamp(
    (L1 * L1 + clampedB * clampedB - L2 * L2) / (2 * L1 * clampedB),
    -1,
    1
  );
  const sinBeta = Math.sqrt(Math.max(0, 1 - cosBeta * cosBeta));

  outJoint
    .copy(root)
    .addScaledVector(_bDir, L1 * cosBeta)
    .addScaledVector(_bPerp, L1 * sinBeta);
}

/**
 * Aligns a phalanx bone between pA and pB while locking its oval cross-section
 * to the anatomical flexion plane (`flexLateral`) so bones NEVER twist or show seams.
 */
function alignBoneFramed(
  mesh: THREE.Object3D,
  pA: THREE.Vector3,
  pB: THREE.Vector3,
  flexLateral: THREE.Vector3,
  invertDorsal = false
): void {
  _mid.addVectors(pA, pB).multiplyScalar(0.5);
  _dir.subVectors(pB, pA);
  const len = _dir.length();
  if (len <= 0.0001) return;
  _dir.divideScalar(len);

  if (invertDorsal) {
    _dorsal.crossVectors(_dir, flexLateral);
  } else {
    _dorsal.crossVectors(flexLateral, _dir);
  }
  if (_dorsal.lengthSq() < 1e-5) _dorsal.set(0, 0, 1);
  _dorsal.normalize();
  _side.crossVectors(_dir, _dorsal).normalize();
  _dorsal.crossVectors(_side, _dir).normalize();

  _boneMat4.makeBasis(_side, _dir, _dorsal);
  mesh.quaternion.setFromRotationMatrix(_boneMat4);
  mesh.position.copy(_mid);
}

function alignJoint(
  mesh: THREE.Object3D,
  pos: THREE.Vector3,
  dirRef: THREE.Vector3,
  flexLateral: THREE.Vector3,
  invertDorsal = false
): void {
  _dir.copy(dirRef);
  if (_dir.lengthSq() < 1e-5) _dir.set(0, 1, 0);
  _dir.normalize();
  if (invertDorsal) {
    _dorsal.crossVectors(_dir, flexLateral);
  } else {
    _dorsal.crossVectors(flexLateral, _dir);
  }
  if (_dorsal.lengthSq() < 1e-5) _dorsal.set(0, 0, 1);
  _dorsal.normalize();
  _side.crossVectors(_dir, _dorsal).normalize();
  _dorsal.crossVectors(_side, _dir).normalize();
  _boneMat4.makeBasis(_side, _dir, _dorsal);
  mesh.quaternion.setFromRotationMatrix(_boneMat4);
  mesh.position.copy(pos);
}

function alignNail(
  nail: THREE.Object3D,
  dip: THREE.Vector3,
  tip: THREE.Vector3,
  flexLateral: THREE.Vector3,
  rTip: number,
  l3: number,
  invertDorsal = false
): void {
  _dir.subVectors(tip, dip);
  if (_dir.lengthSq() < 1e-5) return;
  _dir.normalize();
  if (invertDorsal) {
    _nailUp.crossVectors(_dir, flexLateral);
  } else {
    _nailUp.crossVectors(flexLateral, _dir);
  }
  if (_nailUp.lengthSq() < 1e-5) _nailUp.set(0, 1, 0);
  _nailUp.normalize();
  _nailSide.crossVectors(_dir, _nailUp).normalize();
  _nailUp.crossVectors(_nailSide, _dir).normalize();

  _nailMat4.makeBasis(_nailSide, _dir, _nailUp);
  nail.quaternion.setFromRotationMatrix(_nailMat4);
  nail.position
    .copy(tip)
    .addScaledVector(_dir, -l3 * 0.14)
    .addScaledVector(_nailUp, rTip * 0.78);
}

function buildSculptedPalm(
  isLeftHand: boolean,
  mats: SkinMaterials,
  localMcps: THREE.Vector3[],
  localThumbCmc: THREE.Vector3
): THREE.Group {
  const palmGroup = new THREE.Group();
  const { skinMat, knuckleMat } = mats;
  const dirSign = isLeftHand ? -1 : 1;

  // 1. Single continuous watertight lofted forearm -> wrist -> palm -> MCP knuckle crest
  const handWristGeo = createContinuousHandAndWristGeo(isLeftHand, localMcps, localThumbCmc);
  const handWristMesh = new THREE.Mesh(handWristGeo, skinMat);
  handWristMesh.castShadow = true;
  handWristMesh.receiveShadow = true;
  palmGroup.add(handWristMesh);

  // 3. Soft MCP knuckle socket collars + interdigital webbing fusing palm -> finger roots seamlessly
  const mcpRadii = [0.228, 0.238, 0.224, 0.198];
  const collarGeo = new THREE.SphereGeometry(1, 18, 14);
  for (let i = 0; i < localMcps.length; i++) {
    const r = mcpRadii[i];
    const m = localMcps[i];
    const collar = new THREE.Mesh(collarGeo, knuckleMat);
    collar.scale.set(r * 1.18, r * 0.96, r * 1.32);
    collar.position.set(m.x, m.y + 0.015, m.z - dirSign * 0.06);
    collar.castShadow = true;
    collar.receiveShadow = true;
    palmGroup.add(collar);

    // Interdigital webbing skin bridge between adjacent fingers
    if (i < localMcps.length - 1) {
      const n = localMcps[i + 1];
      const web = new THREE.Mesh(collarGeo, skinMat);
      const midX = (m.x + n.x) * 0.5;
      const midY = (m.y + n.y) * 0.5 - 0.025;
      const midZ = (m.z + n.z) * 0.5 - dirSign * 0.02;
      const gap = Math.abs(n.x - m.x);
      web.scale.set(gap * 0.48, 0.155, 0.28);
      web.position.set(midX, midY, midZ);
      web.castShadow = true;
      palmGroup.add(web);
    }
  }

  // 4. Continuous thenar/thumb metacarpal saddle bridge fusing palm smoothly into thumb CMC
  const thumbCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, isLeftHand ? -0.05 : -0.06, -dirSign * 0.92),
    new THREE.Vector3(-0.88, isLeftHand ? -0.02 : -0.04, -dirSign * 0.40),
    new THREE.Vector3(localThumbCmc.x + 0.06, localThumbCmc.y, localThumbCmc.z)
  ]);
  const thenarTube = new THREE.Mesh(new THREE.TubeGeometry(thumbCurve, 14, 0.28, 16, false), skinMat);
  thenarTube.scale.set(1.02, 0.84, 1.0);
  thenarTube.castShadow = true;
  thenarTube.receiveShadow = true;
  palmGroup.add(thenarTube);

  const thenarCushion = new THREE.Mesh(collarGeo, skinMat);
  thenarCushion.scale.set(0.36, 0.26, 0.48);
  thenarCushion.position
    .copy(localThumbCmc)
    .add(new THREE.Vector3(0.18, isLeftHand ? -0.02 : -0.05, -dirSign * 0.18));
  thenarCushion.rotation.y = dirSign * 0.28;
  thenarCushion.castShadow = true;
  palmGroup.add(thenarCushion);

  return palmGroup;
}

export class GuitarHandsRig {
  private parentGroup: THREE.Group;
  private mats: SkinMaterials;

  // Left Fretting Hand
  public leftPalm: THREE.Group;
  private leftFingers: FingerVisual[] = [];
  private leftLocalMcps: THREE.Vector3[];
  private leftLocalThumbCmc: THREE.Vector3;
  private leftThumbParts: {
    seg1: THREE.Mesh;
    seg2: THREE.Mesh;
    cmc: THREE.Mesh;
    joint: THREE.Mesh;
    tip: THREE.Mesh;
    nail: THREE.Mesh;
    wCmc: THREE.Vector3;
    wMid: THREE.Vector3;
    wTip: THREE.Vector3;
  };

  private currentHandX: number;
  private targetHandX: number;
  private currentHandZOffset = 0;
  private targetHandZOffset = 0;
  private handTiltAngle = 0;
  private targetHandTilt = 0;
  private barreHandFactor = 0;
  private targetBarreFactor = 0;
  private hasActiveNotes = false;
  private lastSliceRef: SolvedSlice | null = null;

  // Expressive emotional state
  private bendEffort = 0;
  private bendEffortSign = -1;
  private vibratoEffort = 0;
  private slideMomentum = 0;
  private palmMuteFactor = 0;
  private harmonicFactor = 0;
  private energyPulse = 0;
  private phrasePhase = 0;
  private activeStringBends = new Float32Array(6);

  private leftFingerTargets: LeftFingerTarget[] = [0, 1, 2, 3].map(() => ({
    active: false,
    x: 0,
    z: 0,
    minZ: Infinity,
    maxZ: -Infinity,
    count: 0,
    barre: false,
    stringIdx: 0,
    tech: 'pick',
    fret: 0,
    bendSemitones: 0,
    bendRelease: false,
    hasVibrato: false,
    vel: 0.72
  }));

  // Right Picking/Strumming Hand
  public rightPalm: THREE.Group;
  private rightFingers: FingerVisual[] = [];
  private rightLocalMcps: THREE.Vector3[];
  private rightLocalThumbCmc: THREE.Vector3;
  private rightThumbParts: {
    seg1: THREE.Mesh;
    seg2: THREE.Mesh;
    cmc: THREE.Mesh;
    joint: THREE.Mesh;
    tip: THREE.Mesh;
    nail: THREE.Mesh;
    wCmc: THREE.Vector3;
    wMid: THREE.Vector3;
    wTip: THREE.Vector3;
  };
  private pickMesh: THREE.Mesh;

  private rightStyle: RightHandStyle = 'fingerstyle';
  private rightTargetZ = 0;
  private rightCurrentZ = 0;
  private rightStrumSwing = 0;
  private rightTargetSwing = 0;
  private rightThumbPulse = 0;
  private altPickDir: 1 | -1 = 1;
  private rightPickRecoil = 0;
  private rightLastEnergy = 0.72;

  private bridgeX: number;
  private getStringZFn: (stringIdx: number, x?: number) => number;
  private getFretCenterXFn: (fret: number) => number;

  constructor(
    parentGroup: THREE.Group,
    bridgeX: number,
    getStringZFn: (stringIdx: number, x?: number) => number,
    getFretCenterXFn: (fret: number) => number
  ) {
    this.parentGroup = parentGroup;
    this.bridgeX = bridgeX;
    this.getStringZFn = getStringZFn;
    this.getFretCenterXFn = getFretCenterXFn;

    this.currentHandX = getFretCenterXFn(2);
    this.targetHandX = this.currentHandX;

    const { albedoMap, roughnessMap, bumpMap } = createSkinMaps();
    const nailTex = createNailTexture();

    this.mats = {
      skinMat: new THREE.MeshPhysicalMaterial({
        map: albedoMap,
        roughnessMap,
        bumpMap,
        bumpScale: 0.006,
        color: 0xf7d9c4,
        roughness: 0.50,
        metalness: 0.0,
        sheen: 0.52,
        sheenRoughness: 0.52,
        sheenColor: new THREE.Color(0xffd2ba),
        emissive: new THREE.Color(0x3a130a),
        emissiveIntensity: 0.048,
        clearcoat: 0.05,
        clearcoatRoughness: 0.62
      }),
      knuckleMat: new THREE.MeshPhysicalMaterial({
        map: albedoMap,
        roughnessMap,
        bumpMap,
        bumpScale: 0.007,
        color: 0xf2ccb4,
        roughness: 0.54,
        metalness: 0.0,
        sheen: 0.48,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color(0xffccb2),
        emissive: new THREE.Color(0x3c1208),
        emissiveIntensity: 0.052
      }),
      creaseMat: new THREE.MeshPhysicalMaterial({
        map: albedoMap,
        roughnessMap,
        bumpMap,
        bumpScale: 0.0075,
        color: 0xefc7ad,
        roughness: 0.56,
        metalness: 0.0,
        sheen: 0.42,
        sheenRoughness: 0.58,
        sheenColor: new THREE.Color(0xffc9b0),
        emissive: new THREE.Color(0x361008),
        emissiveIntensity: 0.045
      }),
      nailMat: new THREE.MeshPhysicalMaterial({
        map: nailTex,
        color: 0xfae7dc,
        roughness: 0.19,
        metalness: 0.0,
        clearcoat: 0.65,
        clearcoatRoughness: 0.14
      })
    };

    // ---- Build Left Fretting Hand (wrist +Z, knuckles -Z, thumb -X) ----
    this.leftLocalMcps = [
      new THREE.Vector3(-1.02, 0.06, -0.92), // Index
      new THREE.Vector3(-0.34, 0.12, -1.00), // Middle
      new THREE.Vector3(0.34, 0.08, -0.96),  // Ring
      new THREE.Vector3(0.96, -0.04, -0.82)  // Pinky
    ];
    this.leftLocalThumbCmc = new THREE.Vector3(-1.06, 0.02, 0.16);

    this.leftPalm = buildSculptedPalm(true, this.mats, this.leftLocalMcps, this.leftLocalThumbCmc);
    this.parentGroup.add(this.leftPalm);

    const leftSpecs: FingerSpec[] = [
      {
        l1: 1.66, l2: 1.04, l3: 0.76,
        r0: 0.218, r1: 0.184, r2: 0.158, r3: 0.138,
        localMcp: this.leftLocalMcps[0],
        approachPress: 1.16, approachRelax: 0.84
      },
      {
        l1: 1.82, l2: 1.14, l3: 0.82,
        r0: 0.228, r1: 0.192, r2: 0.166, r3: 0.144,
        localMcp: this.leftLocalMcps[1],
        approachPress: 1.18, approachRelax: 0.86
      },
      {
        l1: 1.68, l2: 1.08, l3: 0.78,
        r0: 0.214, r1: 0.180, r2: 0.156, r3: 0.136,
        localMcp: this.leftLocalMcps[2],
        approachPress: 1.15, approachRelax: 0.86
      },
      {
        l1: 1.34, l2: 0.86, l3: 0.65,
        r0: 0.188, r1: 0.158, r2: 0.138, r3: 0.120,
        localMcp: this.leftLocalMcps[3],
        approachPress: 1.08, approachRelax: 0.88
      }
    ];

    this.leftFingers = leftSpecs.map((sp) => this.createFingerVisual(sp));
    this.leftThumbParts = this.createThumbVisual(0.248, 0.198, 0.168, 1.26, 0.96);

    // ---- Build Right Picking/Strumming Hand ----
    this.rightLocalMcps = [
      new THREE.Vector3(-0.98, 0.05, 0.90),
      new THREE.Vector3(-0.32, 0.11, 0.98),
      new THREE.Vector3(0.34, 0.07, 0.94),
      new THREE.Vector3(0.94, -0.04, 0.80)
    ];
    this.rightLocalThumbCmc = new THREE.Vector3(-1.02, -0.02, -0.16);

    this.rightPalm = buildSculptedPalm(false, this.mats, this.rightLocalMcps, this.rightLocalThumbCmc);
    this.parentGroup.add(this.rightPalm);

    const rightSpecs: FingerSpec[] = [
      {
        l1: 1.54, l2: 0.96, l3: 0.72,
        r0: 0.212, r1: 0.178, r2: 0.154, r3: 0.136,
        localMcp: this.rightLocalMcps[0],
        approachPress: 1.18, approachRelax: 0.95
      },
      {
        l1: 1.68, l2: 1.06, l3: 0.76,
        r0: 0.222, r1: 0.186, r2: 0.162, r3: 0.142,
        localMcp: this.rightLocalMcps[1],
        approachPress: 1.18, approachRelax: 0.98
      },
      {
        l1: 1.56, l2: 1.00, l3: 0.72,
        r0: 0.208, r1: 0.174, r2: 0.152, r3: 0.134,
        localMcp: this.rightLocalMcps[2],
        approachPress: 1.16, approachRelax: 1.02
      },
      {
        l1: 1.24, l2: 0.80, l3: 0.62,
        r0: 0.184, r1: 0.154, r2: 0.134, r3: 0.118,
        localMcp: this.rightLocalMcps[3],
        approachPress: 1.12, approachRelax: 1.08
      }
    ];

    this.rightFingers = rightSpecs.map((sp) => this.createFingerVisual(sp));
    this.rightThumbParts = this.createThumbVisual(0.244, 0.194, 0.164, 1.22, 0.94);

    // Sculpted beveled teardrop guitar pick
    const pickShape = new THREE.Shape();
    pickShape.moveTo(0, -0.32);
    pickShape.quadraticCurveTo(0.23, 0.08, 0.17, 0.22);
    pickShape.quadraticCurveTo(0, 0.31, -0.17, 0.22);
    pickShape.quadraticCurveTo(-0.23, 0.08, 0, -0.32);
    const pickGeo = new THREE.ExtrudeGeometry(pickShape, {
      depth: 0.030,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2
    });
    pickGeo.center();
    this.pickMesh = new THREE.Mesh(
      pickGeo,
      new THREE.MeshPhysicalMaterial({
        color: 0x14b8a6,
        roughness: 0.20,
        metalness: 0.08,
        clearcoat: 0.82,
        clearcoatRoughness: 0.12
      })
    );
    this.pickMesh.castShadow = true;
    this.parentGroup.add(this.pickMesh);

    this.snapInitialPoses();
  }

  private createFingerVisual(sp: FingerSpec): FingerVisual {
    const { skinMat, knuckleMat, creaseMat, nailMat } = this.mats;

    const seg1 = new THREE.Mesh(createPhalanxGeo(sp.r0, sp.r1, sp.l1, false, true), skinMat);
    const seg2 = new THREE.Mesh(createPhalanxGeo(sp.r1, sp.r2, sp.l2, false, false), skinMat);
    const seg3 = new THREE.Mesh(createPhalanxGeo(sp.r2, sp.r3, sp.l3, true, false), skinMat);

    // Anatomically matched joint knuckles seamlessly closing flexion gaps
    const mcp = new THREE.Mesh(new THREE.SphereGeometry(sp.r0 * 1.07, 18, 14), knuckleMat);
    mcp.scale.set(1.06, 0.96, 0.94);
    const pip = new THREE.Mesh(new THREE.SphereGeometry(sp.r1 * 1.02, 18, 14), creaseMat);
    pip.scale.set(1.05, 0.96, 0.94);
    const dip = new THREE.Mesh(new THREE.SphereGeometry(sp.r2 * 1.02, 18, 14), creaseMat);
    dip.scale.set(1.04, 0.96, 0.92);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(sp.r3 * 1.03, 18, 14), skinMat);
    tip.scale.set(1.04, 1.02, 0.94);

    const nail = new THREE.Mesh(createAnatomicalNailGeo(sp.r3 * 1.48, sp.l3 * 0.46), nailMat);

    [seg1, seg2, seg3, mcp, pip, dip, tip, nail].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      this.parentGroup.add(m);
    });

    return {
      spec: sp,
      seg1,
      seg2,
      seg3,
      mcp,
      pip,
      dip,
      tip,
      nail,
      wMcp: new THREE.Vector3(),
      wPip: new THREE.Vector3(),
      wDip: new THREE.Vector3(),
      wTip: new THREE.Vector3(),
      pressWeight: 0,
      barreWeight: 0,
      pluckPulse: 0,
      bendProgress: 0,
      artTech: 'pick',
      artAge: 10,
      artActive: false,
      artFromX: 0,
      artToX: 0,
      artBendSemis: 0,
      artBendRelease: false,
      artHasVibrato: false,
      artVel: 0.72,
      artStringIdx: 0,
      braceWeight: 0,
      braceX: 0,
      braceZ: 0,
      impactLift: 0,
      pullFlickZ: 0
    };
  }

  private createThumbVisual(r0: number, r1: number, r2: number, l1: number, l2: number) {
    const { skinMat, knuckleMat, creaseMat, nailMat } = this.mats;
    const seg1 = new THREE.Mesh(createPhalanxGeo(r0, r1, l1, false, true), skinMat);
    const seg2 = new THREE.Mesh(createPhalanxGeo(r1, r2, l2, true, false), skinMat);
    const cmc = new THREE.Mesh(new THREE.SphereGeometry(r0 * 1.08, 18, 14), knuckleMat);
    cmc.scale.set(1.06, 0.98, 0.96);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(r1 * 1.02, 18, 14), creaseMat);
    joint.scale.set(1.05, 0.96, 0.94);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(r2 * 1.03, 18, 14), skinMat);
    tip.scale.set(1.04, 1.0, 0.94);
    const nail = new THREE.Mesh(createAnatomicalNailGeo(r2 * 1.44, l2 * 0.42), nailMat);

    [seg1, seg2, cmc, joint, tip, nail].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      this.parentGroup.add(m);
    });

    return {
      seg1,
      seg2,
      cmc,
      joint,
      tip,
      nail,
      wCmc: new THREE.Vector3(),
      wMid: new THREE.Vector3(),
      wTip: new THREE.Vector3()
    };
  }

  private palmPointToParent(
    palm: THREE.Group,
    localPt: THREE.Vector3,
    out: THREE.Vector3
  ): THREE.Vector3 {
    palm.updateMatrix();
    return out.copy(localPt).applyMatrix4(palm.matrix);
  }

  private snapInitialPoses(): void {
    this.leftPalm.position.set(this.currentHandX + 0.1, -0.66, 2.02);
    this.leftPalm.rotation.set(0.54, -0.10, 0.12);
    this.leftPalm.updateMatrix();
    this.leftFingers.forEach((f, i) => {
      this.palmPointToParent(this.leftPalm, f.spec.localMcp, f.wMcp);
      f.wTip.set(this.currentHandX - 0.75 + i * 0.52, 0.34, 0.24 - i * 0.08);
    });

    const pickAreaX = this.bridgeX - 3.35;
    this.rightPalm.position.set(pickAreaX + 0.58, 1.46, -0.82);
    this.rightPalm.rotation.set(-0.24, -0.32, -0.18);
    this.rightPalm.updateMatrix();
    this.palmPointToParent(this.rightPalm, this.rightLocalThumbCmc, this.rightThumbParts.wCmc);
    this.rightThumbParts.wTip.set(pickAreaX - 0.75, 0.34, -0.52);
    this.rightFingers.forEach((f, i) => {
      this.palmPointToParent(this.rightPalm, f.spec.localMcp, f.wMcp);
      f.wTip.set(pickAreaX - 0.26 + i * 0.24, 0.32, -0.05 + i * 0.26);
    });
  }

  public setRightHandStyle(style: RightHandStyle): void {
    this.rightStyle = style;
  }

  public getActiveStringBends(): Float32Array {
    return this.activeStringBends;
  }

  public setTargetPose(
    sliceSolved: SolvedSlice | null,
    nextSliceSolved?: SolvedSlice | null,
    nextBlend = 0
  ): void {
    // Only trigger new per-finger articulation envelopes when a genuinely NEW slice starts
    // (anticipation calls pass the same sliceSolved repeatedly with increasing nextBlend).
    const isNewSlice = sliceSolved !== this.lastSliceRef;
    this.lastSliceRef = sliceSolved;

    for (let i = 0; i < 4; i++) {
      this.leftFingerTargets[i].active = false;
      this.leftFingerTargets[i].barre = false;
      this.leftFingerTargets[i].count = 0;
      this.leftFingerTargets[i].minZ = Infinity;
      this.leftFingerTargets[i].maxZ = -Infinity;
      this.leftFingerTargets[i].tech = 'pick';
      this.leftFingerTargets[i].fromMidi = undefined;
      this.leftFingerTargets[i].midi = undefined;
      this.leftFingerTargets[i].fret = 0;
      this.leftFingerTargets[i].bendSemitones = 0;
      this.leftFingerTargets[i].bendRelease = false;
      this.leftFingerTargets[i].hasVibrato = false;
      this.leftFingerTargets[i].vel = 0.72;
      if (isNewSlice) {
        this.leftFingers[i].braceWeight = 0;
      }
    }

    if (!sliceSolved) {
      this.hasActiveNotes = false;
      if (nextSliceSolved && nextBlend > 0.05) {
        const nextBaseFret = nextSliceSolved.handBaseFret || 1;
        this.targetHandX = THREE.MathUtils.lerp(
          this.targetHandX,
          this.getFretCenterXFn(Math.min(20, nextBaseFret + 1)),
          nextBlend * 0.45
        );
      }
      this.targetHandZOffset = 0;
      this.targetHandTilt = 0;
      this.targetBarreFactor = 0;
      if (isNewSlice) {
        for (let i = 0; i < 4; i++) this.leftFingers[i].artActive = false;
      }
      return;
    }

    const baseFret = sliceSolved.handBaseFret || 1;
    let sumX = 0;
    let sumZ = 0;
    let count = 0;
    let tiltSum = 0;
    let hasBarre = false;
    let anyPalmMute = false;
    let anyHarmonic = false;
    let maxEnergy = 0.55;

    for (const assign of sliceSolved.assignments) {
      const fIdx = assign.finger - 1;
      if (fIdx < 0 || fIdx > 3) continue;
      const fx = this.getFretCenterXFn(assign.note.fret);
      const fz = this.getStringZFn(assign.note.stringIdx, fx);

      const t = this.leftFingerTargets[fIdx];
      const noteTech = assign.note.tech;
      const isBend = noteTech === 'bend' || noteTech === 'preBend';
      const noteSemis = assign.note.bendSemitones ?? (isBend ? 2 : 0);
      const noteVib = noteTech === 'vibrato' || Boolean(assign.note.hasVibrato);
      const noteVel = assign.note.vel ?? 0.72;
      maxEnergy = Math.max(maxEnergy, noteVel);
      if (noteTech === 'palmMute') anyPalmMute = true;
      if (noteTech === 'harmonic') anyHarmonic = true;

      if (!t.active) {
        t.active = true;
        t.x = fx;
        t.z = fz;
        t.minZ = fz;
        t.maxZ = fz;
        t.count = 1;
        t.barre = assign.barre;
        t.stringIdx = assign.note.stringIdx;
        t.tech = noteTech;
        t.fromMidi = assign.note.fromMidi;
        t.midi = assign.note.midi;
        t.fret = assign.note.fret;
        t.bendSemitones = noteSemis;
        t.bendRelease = Boolean(assign.note.bendRelease);
        t.hasVibrato = noteVib;
        t.vel = noteVel;
      } else {
        t.x = (t.x * t.count + fx) / (t.count + 1);
        t.z = (t.z * t.count + fz) / (t.count + 1);
        t.minZ = Math.min(t.minZ, fz);
        t.maxZ = Math.max(t.maxZ, fz);
        t.count++;
        t.barre = t.barre || assign.barre;
        if (isBend) {
          t.tech = noteTech;
          t.bendSemitones = Math.max(t.bendSemitones, noteSemis);
          t.bendRelease = t.bendRelease || Boolean(assign.note.bendRelease);
        }
        t.hasVibrato = t.hasVibrato || noteVib;
        t.vel = Math.max(t.vel, noteVel);
      }

      sumX += fx;
      sumZ += fz;
      tiltSum += fz * (fIdx - 1.5) * 0.055;
      if (assign.barre) hasBarre = true;
      count++;
    }

    // Trigger crisp articulation animation envelopes on every newly arriving slice
    if (isNewSlice) {
      this.energyPulse = Math.max(this.energyPulse, maxEnergy * 0.85);
      this.palmMuteFactor = anyPalmMute ? 1 : 0;
      this.harmonicFactor = anyHarmonic ? 1 : 0;

      for (let i = 0; i < 4; i++) {
        const f = this.leftFingers[i];
        const t = this.leftFingerTargets[i];
        if (!t.active) {
          f.artActive = false;
          continue;
        }

        // Compute true fret-to-fret slide origin X when fromMidi/slide tech is present
        let fromX = t.x;
        if (
          t.tech === 'slideUp' ||
          t.tech === 'slideDown' ||
          t.tech === 'slideFromBelow'
        ) {
          if (t.fromMidi !== undefined && t.midi !== undefined && t.fromMidi !== t.midi) {
            const fromFret = Math.max(
              0,
              Math.min(24, Math.round(t.fret + (t.fromMidi - t.midi)))
            );
            fromX = this.getFretCenterXFn(fromFret);
          } else {
            const delta = t.tech === 'slideDown' ? 2 : -2;
            const fromFret = Math.max(0, Math.min(24, t.fret + delta));
            fromX = this.getFretCenterXFn(fromFret);
          }
          // Kick hand anticipation slightly toward slide direction
          this.slideMomentum = THREE.MathUtils.clamp((t.x - fromX) * 0.25, -0.35, 0.35);
        } else if (t.tech === 'slideUpOut' || t.tech === 'slideDownOut') {
          const outFret = Math.max(
            0,
            Math.min(24, t.fret + (t.tech === 'slideUpOut' ? 3 : -3))
          );
          fromX = t.x;
          t.x = t.x; // hold origin at start; updateLeftHand slides out to artToX
          f.artToX = this.getFretCenterXFn(outFret);
        }

        f.artActive = true;
        f.artTech = t.tech;
        f.artAge = 0;
        f.artFromX = fromX;
        if (t.tech !== 'slideUpOut' && t.tech !== 'slideDownOut') {
          f.artToX = t.x;
        }
        f.artBendSemis = t.bendSemitones;
        f.artBendRelease = t.bendRelease;
        f.artHasVibrato = t.hasVibrato || t.tech === 'vibrato';
        f.artVel = t.vel;
        f.artStringIdx = t.stringIdx;

        // Instant wind-up lift / pull-off flick cues for crisp articulation readability
        if (t.tech === 'hammer') {
          f.impactLift = 0.38;
        } else if (t.tech === 'tap') {
          f.impactLift = 0.48;
        } else if (t.tech === 'pull') {
          const pullSign = t.stringIdx <= 2 ? 1 : -1;
          f.pullFlickZ = pullSign * 0.14;
          f.impactLift = 0.24;
        }

        // Authentic bend bracing: idle neighboring lower finger(s) tuck behind the bending finger!
        if ((t.tech === 'bend' || t.tech === 'preBend') && !t.barre && i >= 1) {
          const prevF = this.leftFingers[i - 1];
          if (!this.leftFingerTargets[i - 1].active) {
            const braceFret = Math.max(0, t.fret - 1);
            prevF.braceWeight = 1.0;
            prevF.braceX = this.getFretCenterXFn(braceFret);
            prevF.braceZ = t.z;
          }
          if (i >= 2 && !this.leftFingerTargets[i - 2].active) {
            const braceFret2 = Math.max(0, t.fret - 2);
            const prevF2 = this.leftFingers[i - 2];
            prevF2.braceWeight = 0.85;
            prevF2.braceX = this.getFretCenterXFn(braceFret2);
            prevF2.braceZ = t.z;
          }
        }
      }
    }

    this.hasActiveNotes = count > 0;

    if (count > 0) {
      const baseCenterX = this.getFretCenterXFn(Math.min(20, baseFret + 1));
      const noteAvgX = sumX / count;
      let goalX = THREE.MathUtils.lerp(baseCenterX, noteAvgX, 0.54);
      if (nextSliceSolved && nextBlend > 0.05) {
        const nextBaseX = this.getFretCenterXFn(
          Math.min(20, (nextSliceSolved.handBaseFret || 1) + 1)
        );
        goalX = THREE.MathUtils.lerp(goalX, nextBaseX, nextBlend * 0.22);
      }
      this.targetHandX = goalX;
      const avgZ = sumZ / count;
      this.targetHandZOffset = THREE.MathUtils.clamp((avgZ - 0.08) * 0.28, -0.34, 0.20);
      this.targetHandTilt = THREE.MathUtils.clamp(tiltSum / count, -0.22, 0.22);
      this.targetBarreFactor = hasBarre ? 1 : 0;
    } else {
      let goalX = this.getFretCenterXFn(Math.min(20, baseFret + 1));
      if (nextSliceSolved && nextBlend > 0.05) {
        const nextBaseX = this.getFretCenterXFn(
          Math.min(20, (nextSliceSolved.handBaseFret || 1) + 1)
        );
        goalX = THREE.MathUtils.lerp(goalX, nextBaseX, nextBlend * 0.35);
      }
      this.targetHandX = goalX;
      this.targetHandZOffset = 0;
      this.targetHandTilt = 0;
      this.targetBarreFactor = 0;
    }
  }

  public triggerString(
    stringIdx: number,
    strumDir: 'D' | 'U' | null = null,
    tech: NoteTech = 'pick',
    velocity = 0.72
  ): void {
    this.rightLastEnergy = THREE.MathUtils.clamp(velocity, 0.35, 1.0);
    this.energyPulse = Math.max(this.energyPulse, velocity * 0.9);
    const pickAreaX = this.bridgeX - 3.35;
    const sZ = this.getStringZFn(stringIdx, pickAreaX);

    // Hammer-ons, pull-offs, and left-hand taps still keep the right hand poised right over the active string
    const isLeftHandOnly = tech === 'hammer' || tech === 'pull' || tech === 'tap';
    if (isLeftHandOnly && !strumDir) {
      this.rightTargetZ = sZ * 0.80;
      this.rightPickRecoil = Math.max(this.rightPickRecoil, 0.25);
      return;
    }

    if (this.rightStyle === 'fingerstyle' && !strumDir) {
      this.rightTargetZ = sZ * 0.62;
      if (stringIdx >= 3) {
        this.rightThumbPulse = 1.0;
        this.rightTargetSwing = 0.16 * (0.75 + velocity * 0.4);
      } else if (stringIdx === 2) {
        this.rightFingers[0].pluckPulse = 1.0;
        this.rightTargetSwing = -0.10 * (0.75 + velocity * 0.35);
      } else if (stringIdx === 1) {
        this.rightFingers[1].pluckPulse = 1.0;
        this.rightTargetSwing = -0.12 * (0.75 + velocity * 0.35);
      } else {
        this.rightFingers[2].pluckPulse = 1.0;
        this.rightTargetSwing = -0.14 * (0.75 + velocity * 0.35);
      }
      return;
    }

    if (strumDir === 'D') {
      this.rightTargetZ = 0.98;
      this.rightTargetSwing = 0.46 * (0.78 + velocity * 0.42);
      this.rightPickRecoil = 1.0;
    } else if (strumDir === 'U') {
      this.rightTargetZ = -0.98;
      this.rightTargetSwing = -0.46 * (0.78 + velocity * 0.42);
      this.rightPickRecoil = 1.0;
    } else {
      // Clear, unmistakable alternate picking down/up stroke across the active string!
      this.altPickDir = this.altPickDir === 1 ? -1 : 1;
      const strokeAmp = tech === 'bend' || tech === 'preBend' ? 0.34 : 0.26;
      this.rightTargetZ = sZ * 0.90 + this.altPickDir * 0.28;
      this.rightTargetSwing = this.altPickDir * strokeAmp * (0.78 + velocity * 0.4);
      this.rightPickRecoil = tech === 'palmMute' ? 0.55 : 1.0;
    }
  }

  public getCurrentHandX(): number {
    return this.currentHandX;
  }

  public update(dt: number, elapsed: number): void {
    this.phrasePhase += dt;
    const handSmooth = 1 - Math.exp(-15 * dt);
    const pressSmooth = 1 - Math.exp(-28 * dt);
    const relaxSmooth = 1 - Math.exp(-13 * dt);

    this.energyPulse *= Math.exp(-4.5 * dt);
    this.slideMomentum *= Math.exp(-8 * dt);

    this.updateLeftHand(dt, elapsed, handSmooth, pressSmooth, relaxSmooth);
    this.updateRightHand(dt, elapsed, handSmooth);
  }

  private evaluateBendEnvelope(
    tech: NoteTech,
    age: number,
    semis: number,
    hasRelease: boolean
  ): number {
    const peak = THREE.MathUtils.clamp(semis * 0.095, 0.09, 0.30);
    if (tech === 'preBend') {
      if (hasRelease) {
        if (age < 0.055) return peak;
        const relT = THREE.MathUtils.clamp((age - 0.055) / 0.135, 0, 1);
        return peak * (1 - relT * relT * (3 - 2 * relT));
      }
      return peak;
    }
    if (tech === 'bend') {
      // Matches KarplusStrongEngine bend timing: 0.01s onset -> 0.06..0.145s rise -> 0.065s hold -> 0.105s release
      const riseDur = Math.max(0.06, Math.min(0.145, 0.048 + semis * 0.036));
      if (age < 0.01) return 0;
      if (age < 0.01 + riseDur) {
        const u = (age - 0.01) / riseDur;
        return peak * (u * u * (3 - 2 * u));
      }
      if (hasRelease) {
        const holdEnd = 0.01 + riseDur + 0.065;
        if (age < holdEnd) return peak;
        const relT = THREE.MathUtils.clamp((age - holdEnd) / 0.105, 0, 1);
        return peak * (1 - relT * relT * (3 - 2 * relT));
      }
      return peak;
    }
    return 0;
  }

  private updateLeftHand(
    dt: number,
    elapsed: number,
    handSmooth: number,
    pressSmooth: number,
    relaxSmooth: number
  ): void {
    this.activeStringBends.fill(0);

    // Pre-scan active articulation effort so the palm/wrist/thumb react emotionally in sync!
    let targetBendEffort = 0;
    let targetBendSign = -1;
    let targetVibEffort = 0;
    for (let i = 0; i < 4; i++) {
      const f = this.leftFingers[i];
      if (!f.artActive) continue;
      f.artAge += dt;
      if (f.artTech === 'bend' || f.artTech === 'preBend') {
        const env = this.evaluateBendEnvelope(
          f.artTech,
          f.artAge,
          f.artBendSemis,
          f.artBendRelease
        );
        if (env > targetBendEffort) {
          targetBendEffort = env;
          targetBendSign = f.artStringIdx <= 2 ? -1 : 1;
        }
      }
      if (f.artHasVibrato) {
        const vibBloom = THREE.MathUtils.clamp((f.artAge - 0.06) / 0.10, 0, 1);
        targetVibEffort = Math.max(targetVibEffort, vibBloom);
      }
    }

    this.bendEffort += (targetBendEffort - this.bendEffort) * (1 - Math.exp(-16 * dt));
    this.bendEffortSign = targetBendSign;
    this.vibratoEffort += (targetVibEffort - this.vibratoEffort) * (1 - Math.exp(-12 * dt));

    this.currentHandX +=
      (this.targetHandX + this.slideMomentum - this.currentHandX) * handSmooth;
    this.currentHandZOffset += (this.targetHandZOffset - this.currentHandZOffset) * handSmooth;
    this.handTiltAngle += (this.targetHandTilt - this.handTiltAngle) * handSmooth;
    this.barreHandFactor += (this.targetBarreFactor - this.barreHandFactor) * handSmooth;

    // Emotional wrist motion: phrase breathing, bend leverage torque, and wrist-rocking vibrato
    const breathY = Math.sin(elapsed * 2.15) * 0.014;
    const grooveRoll = Math.sin(elapsed * 3.1) * 0.016 * (0.25 + this.energyPulse * 0.75);
    const vibRock =
      this.vibratoEffort > 0.01 ? Math.sin(elapsed * 35.0) * 0.055 * this.vibratoEffort : 0;
    const bendTorque = this.bendEffort * 1.45 * this.bendEffortSign;
    const bendLift = Math.abs(this.bendEffort) * 0.42;

    const palmY =
      -0.66 +
      this.barreHandFactor * 0.18 -
      this.currentHandZOffset * 0.22 +
      bendLift +
      breathY;
    const palmZ =
      2.02 +
      this.currentHandZOffset -
      this.barreHandFactor * 0.14 +
      this.bendEffort * this.bendEffortSign * 0.35;

    this.leftPalm.position.set(this.currentHandX + 0.08 + vibRock * 0.16, palmY, palmZ);
    this.leftPalm.rotation.set(
      0.54 - this.currentHandZOffset * 0.22 + Math.abs(this.bendEffort) * 0.28,
      -0.10 + this.handTiltAngle - bendTorque * 0.24 + vibRock * 0.42,
      0.12 - this.barreHandFactor * 0.08 + bendTorque * 0.32 + grooveRoll + vibRock * 0.55
    );
    this.leftPalm.updateMatrix();

    // Actual palm dorsal normal drives natural anatomical finger arching!
    _palmDorsal.copy(_palmUpRef).applyQuaternion(this.leftPalm.quaternion).normalize();

    // Thumb: CMC fused into palm; hooks higher over neck for leverage on bends/vibrato, drops flat on barres
    this.palmPointToParent(this.leftPalm, this.leftLocalThumbCmc, _tCmcTarget);
    this.leftThumbParts.wCmc.copy(_tCmcTarget);

    const thumbHookOver = THREE.MathUtils.clamp(
      this.bendEffort * 2.2 + this.vibratoEffort * 0.25 - this.barreHandFactor * 0.4,
      0,
      0.55
    );
    _tTipTarget.set(
      this.currentHandX - 0.42 + this.barreHandFactor * 0.18 + vibRock * 0.08,
      -0.64 + thumbHookOver * 0.72,
      -0.14 + this.currentHandZOffset * 0.30 - thumbHookOver * 0.28
    );
    this.leftThumbParts.wTip.lerp(_tTipTarget, handSmooth);
    _tArch.set(0, -1, 0.28).normalize();
    solve2BoneIK(
      this.leftThumbParts.wCmc,
      this.leftThumbParts.wTip,
      1.26,
      0.96,
      _tArch,
      this.leftThumbParts.wMid,
      _tLat,
      _clampedTip
    );
    this.leftThumbParts.wTip.copy(_clampedTip);

    this.leftThumbParts.cmc.position.copy(this.leftThumbParts.wCmc);
    this.leftThumbParts.joint.position.copy(this.leftThumbParts.wMid);
    this.leftThumbParts.tip.position.copy(this.leftThumbParts.wTip);
    alignBoneFramed(
      this.leftThumbParts.seg1,
      this.leftThumbParts.wCmc,
      this.leftThumbParts.wMid,
      _tLat,
      false
    );
    alignBoneFramed(
      this.leftThumbParts.seg2,
      this.leftThumbParts.wMid,
      this.leftThumbParts.wTip,
      _tLat,
      false
    );
    alignNail(
      this.leftThumbParts.nail,
      this.leftThumbParts.wMid,
      this.leftThumbParts.wTip,
      _tLat,
      0.168,
      0.96,
      false
    );

    for (let i = 0; i < 4; i++) {
      const f = this.leftFingers[i];
      const sp = f.spec;
      const tgt = this.leftFingerTargets[i];

      // Decay crisp hammer-on/pull-off micro cues
      f.impactLift *= Math.exp(-26 * dt);
      f.pullFlickZ *= Math.exp(-22 * dt);

      this.palmPointToParent(this.leftPalm, sp.localMcp, _localMcpTmp);
      f.wMcp.copy(_localMcpTmp);

      if (tgt.active) {
        let targetX = tgt.x;
        let targetZ = tgt.z;
        let targetY = 0.058 + sp.r3 * 0.80;
        let slideLift = 0;
        let bendZ = 0;

        // 1. Live bend + bend-and-release synced cleanly to audio curve & 3D guitar string!
        if (f.artActive && (f.artTech === 'bend' || f.artTech === 'preBend')) {
          const bendVal = this.evaluateBendEnvelope(
            f.artTech,
            f.artAge,
            f.artBendSemis,
            f.artBendRelease
          );
          f.bendProgress = bendVal;
          const bSign = f.artStringIdx <= 2 ? -1 : 1;
          bendZ = bSign * bendVal;
          if (f.artStringIdx >= 0 && f.artStringIdx < 6) {
            this.activeStringBends[f.artStringIdx] = bendZ;
          }
          targetY -= 0.015; // press firmly into the bent string
        } else {
          f.bendProgress += (0 - f.bendProgress) * relaxSmooth;
        }

        // 2. Real fret-to-fret slide path along the string
        if (
          f.artActive &&
          (f.artTech === 'slideUp' ||
            f.artTech === 'slideDown' ||
            f.artTech === 'slideFromBelow')
        ) {
          const sDur = 0.12;
          const u = THREE.MathUtils.clamp(f.artAge / sDur, 0, 1);
          const eased = u * u * (3 - 2 * u);
          targetX = THREE.MathUtils.lerp(f.artFromX, f.artToX, eased);
          slideLift = Math.sin(u * Math.PI) * 0.032; // slight pressure relief while gliding
          targetZ = this.getStringZFn(tgt.stringIdx, targetX);
        } else if (
          f.artActive &&
          (f.artTech === 'slideUpOut' || f.artTech === 'slideDownOut')
        ) {
          if (f.artAge > 0.038) {
            const u = THREE.MathUtils.clamp((f.artAge - 0.038) / 0.18, 0, 1);
            const eased = u * u * (3 - 2 * u);
            targetX = THREE.MathUtils.lerp(f.artFromX, f.artToX, eased);
            slideLift = u * 0.09; // lift off slightly at end of slide-out
            targetZ = this.getStringZFn(tgt.stringIdx, targetX);
          }
        }

        // 3. Delayed-bloom vibrato locked to wrist rock
        let vibX = 0;
        let vibZ = 0;
        if (!tgt.barre && f.artActive && f.artHasVibrato) {
          const vBloom = THREE.MathUtils.clamp((f.artAge - 0.06) / 0.10, 0, 1);
          const vWave = Math.sin(elapsed * 35.0 + i * 0.25) * vBloom;
          vibX = vWave * 0.034;
          vibZ = vWave * 0.022 * (tgt.stringIdx <= 2 ? -1 : 1);
        }

        // 4. Harmonic light touch vs full fret press
        const isHarm = tgt.tech === 'harmonic';
        if (isHarm) {
          targetY += 0.055;
        }

        if (tgt.barre) {
          const barreTipZ = tgt.minZ - 0.12;
          _tipTargetTmp.set(targetX, targetY, barreTipZ);
          f.barreWeight += (1.0 - f.barreWeight) * pressSmooth;
        } else {
          _tipTargetTmp.set(
            targetX + vibX,
            targetY + slideLift + f.impactLift * 0.45,
            targetZ + bendZ + vibZ + f.pullFlickZ
          );
          f.barreWeight += (0.0 - f.barreWeight) * relaxSmooth;
        }
        f.pressWeight += (1.0 - f.pressWeight) * pressSmooth;

        // Snappier tracking during slides & bends so tip matches string precisely
        const lerpRate =
          f.artTech === 'slideUp' ||
          f.artTech === 'slideDown' ||
          f.artTech === 'slideFromBelow' ||
          f.artTech === 'bend' ||
          f.artTech === 'preBend'
            ? 1 - Math.exp(-42 * dt)
            : pressSmooth;
        f.wTip.lerp(_tipTargetTmp, lerpRate);
      } else if (f.braceWeight > 0.05) {
        // Brace behind an adjacent bending finger!
        const bSign = this.bendEffortSign;
        _tipTargetTmp.set(
          f.braceX,
          0.072 + sp.r3 * 0.80,
          f.braceZ + bSign * this.bendEffort * 0.85
        );
        f.pressWeight += (0.85 - f.pressWeight) * pressSmooth;
        f.barreWeight += (0.0 - f.barreWeight) * relaxSmooth;
        f.braceWeight *= Math.exp(-1.8 * dt);
        f.wTip.lerp(_tipTargetTmp, pressSmooth);
      } else {
        f.bendProgress += (0 - f.bendProgress) * relaxSmooth;
        const idleBreath = Math.sin(elapsed * 2.25 + i * 0.65) * 0.024;
        const hoverX = f.wMcp.x - 0.10 + i * 0.06;
        const hoverY =
          (this.hasActiveNotes ? 0.40 : 0.32) - (i === 3 ? 0.07 : 0) + idleBreath;
        const hoverZ = 0.24 - i * 0.10;
        _tipTargetTmp.set(hoverX, hoverY, hoverZ);
        f.pressWeight += (0.0 - f.pressWeight) * relaxSmooth;
        f.barreWeight += (0.0 - f.barreWeight) * relaxSmooth;
        f.wTip.lerp(_tipTargetTmp, relaxSmooth);
      }

      // Blend palm dorsal arch normal with fretboard-up so fingers always flex anatomically
      _archTmp
        .set(-0.05 + i * 0.025, 1.0, 0.24)
        .normalize()
        .lerp(_palmDorsal, 0.38)
        .normalize();

      const approach = THREE.MathUtils.lerp(
        sp.approachRelax,
        this.harmonicFactor > 0.5 ? 0.62 : sp.approachPress,
        f.pressWeight
      );

      solve3BoneFingerIK(
        f.wMcp,
        f.wTip,
        sp.l1,
        sp.l2,
        sp.l3,
        _archTmp,
        approach,
        f.barreWeight > 0.45,
        f.wPip,
        f.wDip,
        _lateralTmp,
        _clampedTip
      );
      // Lock rendered tip directly to IK end-effector so phalanges NEVER detach on wide stretches!
      f.wTip.copy(_clampedTip);

      f.mcp.position.copy(f.wMcp);
      alignJoint(f.pip, f.wPip, _dir.subVectors(f.wDip, f.wMcp), _lateralTmp, false);
      alignJoint(f.dip, f.wDip, _dir.subVectors(f.wTip, f.wPip), _lateralTmp, false);
      alignJoint(f.tip, f.wTip, _dir.subVectors(f.wTip, f.wDip), _lateralTmp, false);

      alignBoneFramed(f.seg1, f.wMcp, f.wPip, _lateralTmp, false);
      alignBoneFramed(f.seg2, f.wPip, f.wDip, _lateralTmp, false);
      alignBoneFramed(f.seg3, f.wDip, f.wTip, _lateralTmp, false);
      alignNail(f.nail, f.wDip, f.wTip, _lateralTmp, sp.r3, sp.l3, false);
    }
  }

  private updateRightHand(dt: number, elapsed: number, handSmooth: number): void {
    const isFingerstyle = this.rightStyle === 'fingerstyle';
    const pickAreaX = this.bridgeX - 3.35;

    this.rightCurrentZ += (this.rightTargetZ - this.rightCurrentZ) * (1 - Math.exp(-16 * dt));
    this.rightStrumSwing +=
      (this.rightTargetSwing - this.rightStrumSwing) * (1 - Math.exp(-18 * dt));
    // Slower, unmistakably readable arc decay so plucks & strums read clearly at 60fps AND low fps
    this.rightTargetSwing *= Math.exp(-5.8 * dt);
    this.rightPickRecoil *= Math.exp(-7.5 * dt);

    if (this.rightThumbPulse > 0.001) {
      this.rightThumbPulse *= Math.exp(-6.8 * dt);
    } else {
      this.rightThumbPulse = 0;
    }

    // Palm-mute shifts the heel of the picking hand subtly back onto the bridge saddles
    const pmShiftX = this.palmMuteFactor * 0.72;
    const pmDropY = this.palmMuteFactor * -0.26;
    const breathY = Math.sin(elapsed * 2.0 + 0.8) * 0.018;
    const emoRock = Math.sin(elapsed * 2.9 + 0.4) * 0.025 * (0.25 + this.energyPulse * 0.75);

    const basePalmY =
      (isFingerstyle ? 1.44 : 1.38) +
      breathY +
      pmDropY -
      Math.abs(this.rightStrumSwing) * 0.24 -
      this.rightThumbPulse * 0.08;
    const basePalmZ = (isFingerstyle ? -0.84 : -0.78) + this.rightCurrentZ * 0.56;
    this.rightPalm.position.set(pickAreaX + 0.56 + pmShiftX, basePalmY, basePalmZ);
    this.rightPalm.rotation.set(
      (isFingerstyle ? -0.26 : -0.20) - this.rightStrumSwing * 0.54,
      isFingerstyle ? -0.30 : -0.36 - this.palmMuteFactor * 0.08,
      -0.18 + this.rightStrumSwing * 0.42 + emoRock
    );
    this.rightPalm.updateMatrix();

    _palmDorsal.copy(_palmUpRef).applyQuaternion(this.rightPalm.quaternion).normalize();

    this.palmPointToParent(this.rightPalm, this.rightLocalThumbCmc, _tCmcTarget);
    this.rightThumbParts.wCmc.copy(_tCmcTarget);

    const pickX = pickAreaX - 0.58 + pmShiftX;
    const pickY = 0.24 + pmDropY * 0.35 - Math.abs(this.rightStrumSwing) * 0.18;
    const pickZ = this.rightCurrentZ * 0.94;

    if (isFingerstyle) {
      this.pickMesh.visible = false;

      const thumbFlick = this.rightThumbPulse;
      _tTipTarget.set(
        pickAreaX - 0.86 + pmShiftX + thumbFlick * 0.18,
        0.34 - thumbFlick * 0.26,
        -0.54 + this.rightCurrentZ * 0.55 + thumbFlick * 0.44
      );
      this.rightThumbParts.wTip.lerp(_tTipTarget, handSmooth);
      _tArch.set(-0.18, 0.86, -0.46).normalize();
      solve2BoneIK(
        this.rightThumbParts.wCmc,
        this.rightThumbParts.wTip,
        1.22,
        0.94,
        _tArch,
        this.rightThumbParts.wMid,
        _tLat,
        _clampedTip
      );
      this.rightThumbParts.wTip.copy(_clampedTip);
    } else {
      this.pickMesh.visible = true;

      _tTipTarget.set(pickX + 0.04, pickY + 0.16, pickZ - 0.06);
      this.rightThumbParts.wTip.lerp(_tTipTarget, handSmooth);
      _tArch.set(-0.12, 0.88, -0.44).normalize();
      solve2BoneIK(
        this.rightThumbParts.wCmc,
        this.rightThumbParts.wTip,
        1.22,
        0.94,
        _tArch,
        this.rightThumbParts.wMid,
        _tLat,
        _clampedTip
      );
      this.rightThumbParts.wTip.copy(_clampedTip);

      const pickAngle =
        0.18 + this.rightStrumSwing * 0.82 + this.rightPickRecoil * 0.14 * this.rightLastEnergy;
      this.pickMesh.position.set(pickX, pickY, pickZ);
      this.pickMesh.rotation.set(pickAngle, Math.PI / 2, 0.14);
    }

    this.rightThumbParts.cmc.position.copy(this.rightThumbParts.wCmc);
    this.rightThumbParts.joint.position.copy(this.rightThumbParts.wMid);
    this.rightThumbParts.tip.position.copy(this.rightThumbParts.wTip);
    alignBoneFramed(
      this.rightThumbParts.seg1,
      this.rightThumbParts.wCmc,
      this.rightThumbParts.wMid,
      _tLat,
      true
    );
    alignBoneFramed(
      this.rightThumbParts.seg2,
      this.rightThumbParts.wMid,
      this.rightThumbParts.wTip,
      _tLat,
      true
    );
    alignNail(
      this.rightThumbParts.nail,
      this.rightThumbParts.wMid,
      this.rightThumbParts.wTip,
      _tLat,
      0.164,
      0.94,
      true
    );

    for (let i = 0; i < 4; i++) {
      const f = this.rightFingers[i];
      const sp = f.spec;

      if (f.pluckPulse > 0.001) {
        f.pluckPulse *= Math.exp(-6.8 * dt);
      } else {
        f.pluckPulse = 0;
      }

      this.palmPointToParent(this.rightPalm, sp.localMcp, _localMcpTmp);
      f.wMcp.copy(_localMcpTmp);

      if (isFingerstyle) {
        const targetString = Math.max(0, 2 - i);
        const sZ = this.getStringZFn(targetString, pickAreaX);
        const flick = f.pluckPulse;
        if (i < 3) {
          _tipTargetTmp.set(
            pickAreaX - 0.36 + pmShiftX + i * 0.28 + flick * 0.22,
            0.25 + flick * 0.56,
            sZ + 0.08 - flick * 0.42
          );
        } else {
          _tipTargetTmp.set(
            pickAreaX + 0.48 + pmShiftX,
            0.46 + Math.sin(elapsed * 2.2) * 0.025,
            sZ + 0.24
          );
        }
      } else {
        if (i === 0) {
          _tipTargetTmp.set(pickX - 0.02, pickY + 0.03, pickZ + 0.07);
        } else {
          const wave = Math.sin(elapsed * 2.4 + i * 0.6) * 0.022;
          _tipTargetTmp.set(
            pickAreaX - 0.08 + pmShiftX + i * 0.30,
            0.46 + i * 0.06 - Math.abs(this.rightStrumSwing) * 0.22 + wave + pmDropY * 0.4,
            pickZ + 0.22 + i * 0.12
          );
        }
      }

      f.wTip.lerp(_tipTargetTmp, 1 - Math.exp(-22 * dt));
      _archTmp
        .set(0.05 + i * 0.04, 1.0, 0.24)
        .normalize()
        .lerp(_palmDorsal, 0.30)
        .normalize();

      solve3BoneFingerIK(
        f.wMcp,
        f.wTip,
        sp.l1,
        sp.l2,
        sp.l3,
        _archTmp,
        isFingerstyle ? 1.24 : i === 0 ? 1.28 : 1.18,
        false,
        f.wPip,
        f.wDip,
        _lateralTmp,
        _clampedTip
      );
      f.wTip.copy(_clampedTip);

      f.mcp.position.copy(f.wMcp);
      alignJoint(f.pip, f.wPip, _dir.subVectors(f.wDip, f.wMcp), _lateralTmp, false);
      alignJoint(f.dip, f.wDip, _dir.subVectors(f.wTip, f.wPip), _lateralTmp, false);
      alignJoint(f.tip, f.wTip, _dir.subVectors(f.wTip, f.wDip), _lateralTmp, false);

      alignBoneFramed(f.seg1, f.wMcp, f.wPip, _lateralTmp, false);
      alignBoneFramed(f.seg2, f.wPip, f.wDip, _lateralTmp, false);
      alignBoneFramed(f.seg3, f.wDip, f.wTip, _lateralTmp, false);
      alignNail(f.nail, f.wDip, f.wTip, _lateralTmp, sp.r3, sp.l3, false);
    }

    // Smoothly decay palm-mute / harmonic pose cues slightly so quick switches stay expressive
    this.palmMuteFactor *= Math.exp(-0.9 * dt);
    this.harmonicFactor *= Math.exp(-1.1 * dt);
    void _worldUp;
  }

  public dispose(): void {
    const disposeGroup = (grp: THREE.Object3D) => {
      const seen = new Set<THREE.BufferGeometry>();
      grp.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (!seen.has(m.geometry)) {
            seen.add(m.geometry);
            m.geometry.dispose();
          }
        }
      });
    };
    disposeGroup(this.leftPalm);
    disposeGroup(this.rightPalm);
    this.leftFingers.forEach((f) => {
      [f.seg1, f.seg2, f.seg3, f.mcp, f.pip, f.dip, f.tip, f.nail].forEach((m) =>
        m.geometry.dispose()
      );
    });
    this.rightFingers.forEach((f) => {
      [f.seg1, f.seg2, f.seg3, f.mcp, f.pip, f.dip, f.tip, f.nail].forEach((m) =>
        m.geometry.dispose()
      );
    });
    [
      this.leftThumbParts.seg1,
      this.leftThumbParts.seg2,
      this.leftThumbParts.cmc,
      this.leftThumbParts.joint,
      this.leftThumbParts.tip,
      this.leftThumbParts.nail,
      this.rightThumbParts.seg1,
      this.rightThumbParts.seg2,
      this.rightThumbParts.cmc,
      this.rightThumbParts.joint,
      this.rightThumbParts.tip,
      this.rightThumbParts.nail,
      this.pickMesh
    ].forEach((m) => m.geometry.dispose());

    this.mats.skinMat.map?.dispose();
    this.mats.skinMat.roughnessMap?.dispose();
    this.mats.skinMat.bumpMap?.dispose();
    this.mats.nailMat.map?.dispose();
    this.mats.skinMat.dispose();
    this.mats.knuckleMat.dispose();
    this.mats.creaseMat.dispose();
    this.mats.nailMat.dispose();
  }
}
