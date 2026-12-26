import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CameraPreset, Handedness, NoteTech, RightHandStyle, SolvedSlice, TonePreset } from '../types/guitar';
import { GuitarHandsRig } from './HandRig';

type GuitarModelKey = 'acoustic' | 'nylon' | 'clean' | 'jazz' | 'crunch' | 'rock' | 'bass';

function toneToModelKey(tone: TonePreset): GuitarModelKey {
  switch (tone) {
    case 'acoustic':
    case 'harp':
    case 'piano':
    case 'strings':
      return 'acoustic';
    case 'nylon':
      return 'nylon';
    case 'clean':
      return 'clean';
    case 'jazz':
    case 'saxophone':
    case 'epiano':
      return 'jazz';
    case 'crunch':
      return 'crunch';
    case 'rock':
      return 'rock';
    case 'bass':
      return 'bass';
    default:
      return 'nylon';
  }
}

interface StringMeshData {
  mesh: THREE.Mesh;
  geo: THREE.TubeGeometry;
  rest: Float32Array;
  mat: THREE.MeshStandardMaterial;
  x0: number;
  x1: number;
}

interface FretMarker {
  group: THREE.Group;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
}

const FINGER_COLORS = [0xffffff, 0x2dd4bf, 0x34d399, 0xf59e0b, 0xf472b6];
const BADGE_HEX = ['#ffffff', '#2dd4bf', '#34d399', '#f59e0b', '#f472b6'];

export class GuitarScene {
  private container: HTMLElement;
  private onFretClick: (stringIdx: number, fret: number) => void;
  private onActiveFingersChange?: (fingers: Set<number>) => void;
  private onContextLostChange?: (lost: boolean) => void;

  public readonly SCALE_LENGTH = 26.0;
  public readonly NUT_X = -12.8;
  public readonly NUM_FRETS = 22;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envRT: THREE.WebGLRenderTarget;

  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private warmUnderLight!: THREE.PointLight;
  private shadowMat!: THREE.MeshBasicMaterial;

  private guitarGroup!: THREE.Group;
  private bodyVariantGroup!: THREE.Group;
  private headMat!: THREE.MeshPhysicalMaterial;
  private tunerPegMats: THREE.MeshStandardMaterial[] = [];
  private activeModelKey: GuitarModelKey | '' = '';
  private lastAspect = 1.6;
  private stringMeshes: StringMeshData[] = [];
  private activeMarkers: FretMarker[] = [];
  private fingerBadgeTextures: THREE.CanvasTexture[] = [];
  private hitPlane!: THREE.Mesh;

  private handsRig!: GuitarHandsRig;
  private capoGroup!: THREE.Group;
  private capoBar!: THREE.Mesh;
  private capoPad!: THREE.Mesh;
  private capoBodyMat!: THREE.MeshStandardMaterial;
  private capoBackClip!: THREE.Mesh;
  private capoFret = 0;
  private stringCount: 4 | 6 = 6;
  private lastSliceSolved: SolvedSlice | null = null;
  private lastNextSliceSolved: SolvedSlice | null = null;
  private lastNextBlend = 0;

  private stringVibrations = new Float32Array(6);
  private stringFreqs = new Float32Array(6).fill(18);
  private stringPressFretX = new Float32Array(6).fill(-999);
  private stringBendTargetZ = new Float32Array(6);
  private stringBendZ = new Float32Array(6);

  private camTransitioning = false;
  private camGoalPos = new THREE.Vector3();
  private camGoalTarget = new THREE.Vector3();
  private currentPreset: CameraPreset = 'angle';
  private handedness: Handedness = 'right';

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private downPos = { x: 0, y: 0 };
  private localHitTmp = new THREE.Vector3();

  private destroyed = false;

  constructor(
    container: HTMLElement,
    onFretClick: (stringIdx: number, fret: number) => void,
    onActiveFingersChange?: (fingers: Set<number>) => void,
    onContextLostChange?: (lost: boolean) => void
  ) {
    this.container = container;
    this.onFretClick = onFretClick;
    this.onActiveFingersChange = onActiveFingersChange;
    this.onContextLostChange = onContextLostChange;

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080a0f);
    this.scene.fog = new THREE.FogExp2(0x080a0f, 0.012);

    const initAspect = w / h;
    this.lastAspect = initAspect;
    this.camera = new THREE.PerspectiveCamera(34, initAspect, 0.1, 140);
    // Calibrated Studio Angle framing both left & right hands + guitar neck/body
    const initScale = this.getAspectDistanceScale(initAspect);
    const initTarget = new THREE.Vector3(-0.6, -0.35, 0.25);
    const initOffset = new THREE.Vector3(1.0, 4.95, 15.35).multiplyScalar(initScale);
    this.camera.position.copy(initTarget).add(initOffset);

    const glInit = this.createHealthyRenderer();
    this.renderer = glInit.renderer;
    this.isSoftwareGl = glInit.isSoftware;
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.cursor = 'grab';
    container.appendChild(canvas);

    // Studio environment reflection via RoomEnvironment (metallic/lacquer PBR)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(initTarget);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 44;
    this.controls.maxPolarAngle = Math.PI * 0.72;
    this.controls.addEventListener('start', () => {
      this.camTransitioning = false;
    });

    this.setupLighting();
    this.buildGuitar();

    const bridgeX = this.NUT_X + this.SCALE_LENGTH;
    // Mount hands inside guitarGroup so ergonomic guitar tilt & hands stay 100% locked
    this.handsRig = new GuitarHandsRig(
      this.guitarGroup,
      bridgeX,
      (s, x) => this.getStringZ(s, x),
      (f) => this.getFretCenterX(f)
    );

    this.bindInteraction(canvas);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private isGlContextHealthy(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
    if (!gl) return false;
    try {
      if (gl.isContextLost()) return false;
      const vHigh = gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.HIGH_FLOAT);
      const vMed = gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.MEDIUM_FLOAT);
      const fHigh = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
      const fMed = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.MEDIUM_FLOAT);
      return Boolean((vHigh || vMed) && (fHigh || fMed));
    } catch {
      return false;
    }
  }

  private isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  private createHealthyRenderer(): { renderer: THREE.WebGLRenderer; isSoftware: boolean } {
    const attempts: Array<{
      kind: 'webgl2' | 'webgl';
      antialias: boolean;
      powerPreference: WebGLPowerPreference;
    }> = [
      { kind: 'webgl2', antialias: true, powerPreference: 'high-performance' },
      { kind: 'webgl2', antialias: false, powerPreference: 'default' },
      { kind: 'webgl', antialias: false, powerPreference: 'default' }
    ];

    let lastErr: unknown = null;
    for (const cfg of attempts) {
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext(cfg.kind, {
          antialias: cfg.antialias,
          alpha: false,
          depth: true,
          stencil: false,
          powerPreference: cfg.powerPreference,
          failIfMajorPerformanceCaveat: false
        }) as WebGLRenderingContext | WebGL2RenderingContext | null;
        if (!this.isGlContextHealthy(gl) || !gl) continue;

        const isSoftware = this.isSoftwareRenderer(gl);
        const renderer = new THREE.WebGLRenderer({
          canvas,
          context: gl,
          antialias: !isSoftware && cfg.antialias,
          powerPreference: cfg.powerPreference
        });
        return { renderer, isSoftware };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('WebGL context unavailable');
  }

  public getIsSoftwareGl(): boolean {
    return this.isSoftwareGl;
  }

  public getGlContext(): WebGL2RenderingContext {
    return this.renderer.getContext() as WebGL2RenderingContext;
  }

  public setTheme(isDark: boolean): void {
    const bgHex = isDark ? 0x080a0f : 0xedf1f7;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, isDark ? 0.012 : 0.008);

    if (this.hemiLight) {
      this.hemiLight.color.setHex(isDark ? 0xdbeafe : 0xffffff);
      this.hemiLight.groundColor.setHex(isDark ? 0x261f2c : 0xcbd5e1);
      this.hemiLight.intensity = isDark ? 0.88 : 1.08;
    }
    if (this.keyLight) {
      this.keyLight.intensity = isDark ? 2.15 : 1.85;
    }
    if (this.rimLight) {
      this.rimLight.color.setHex(isDark ? 0x93c5fd : 0xe0f2fe);
      this.rimLight.intensity = isDark ? 0.95 : 0.65;
    }
    if (this.warmUnderLight) {
      this.warmUnderLight.intensity = isDark ? 4.0 : 2.2;
    }
    if (this.shadowMat) {
      this.shadowMat.opacity = isDark ? 0.62 : 0.34;
    }
    if (this.capoBodyMat) {
      this.capoBodyMat.color.setHex(isDark ? 0x94a3b8 : 0x334155);
    }
    this.renderer.toneMappingExposure = isDark ? 1.15 : 1.06;
  }

  public getFretWireX(fret: number): number {
    if (fret <= 0) return this.NUT_X;
    return this.NUT_X + this.SCALE_LENGTH * (1 - Math.pow(2, -fret / 12));
  }

  public getFretCenterX(fret: number): number {
    if (fret <= 0) return this.NUT_X - 0.35;
    const xPrev = this.getFretWireX(fret - 1);
    const xCurr = this.getFretWireX(fret);
    return xPrev + (xCurr - xPrev) * 0.62;
  }

  public getNeckHalfWidthAtX(x: number): number {
    const t = Math.max(0, Math.min(1, (x - this.NUT_X) / 19.5));
    return 1.02 + t * 0.24;
  }

  public getStringZ(stringIdx: number, x = 0): number {
    const halfW = this.getNeckHalfWidthAtX(x) * 0.80;
    const norm = (2.5 - stringIdx) / 2.5;
    return norm * halfW;
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x261f2c, 0.88);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e6, 2.15);
    this.keyLight.position.set(-3.0, 12.5, 9.5);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 38;
    this.keyLight.shadow.camera.left = -18;
    this.keyLight.shadow.camera.right = 18;
    this.keyLight.shadow.camera.top = 10;
    this.keyLight.shadow.camera.bottom = -10;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
    this.rimLight.position.set(-10, 6.5, -9.5);
    this.scene.add(this.rimLight);

    this.warmUnderLight = new THREE.PointLight(0xfde68a, 4.0, 18, 1.8);
    this.warmUnderLight.position.set(-5.5, -3.2, 4.5);
    this.scene.add(this.warmUnderLight);
  }

  private createRosewoodTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#29150e';
    ctx.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 480; i++) {
      ctx.strokeStyle =
        i % 3 === 0 ? 'rgba(12, 5, 2, 0.48)' : 'rgba(92, 50, 30, 0.28)';
      ctx.lineWidth = 0.8 + Math.random() * 2.4;
      ctx.beginPath();
      const y = Math.random() * c.height;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        300,
        y + (Math.random() - 0.5) * 12,
        700,
        y + (Math.random() - 0.5) * 12,
        c.width,
        y + (Math.random() - 0.5) * 8
      );
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  private createMapleTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#d3a574';
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle roasted flame maple bands
    for (let i = 0; i < 36; i++) {
      const x = (i / 36) * c.width;
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, 'rgba(140, 88, 42, 0.0)');
      g.addColorStop(0.5, 'rgba(140, 88, 42, 0.14)');
      g.addColorStop(1, 'rgba(140, 88, 42, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, c.height);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Builds a precision C-profile maple neck back strictly tucked underneath
   * the rosewood fingerboard (y <= -0.21, |z| <= getNeckHalfWidthAtX(x)).
   * Zero geometry can ever protrude above the fretboard.
   */
  private createMapleNeckBackGeometry(startX: number, endX: number): THREE.BufferGeometry {
    const xSteps = 28;
    const arcSteps = 18;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let ix = 0; ix <= xSteps; ix++) {
      const u = ix / xSteps;
      const x = startX + u * (endX - startX);
      const hw = this.getNeckHalfWidthAtX(x) * 0.988;
      // C-profile belly depth gently thickens toward neck heel
      const depth = 0.56 + u * 0.16;

      for (let ia = 0; ia <= arcSteps; ia++) {
        const v = ia / arcSteps;
        const theta = v * Math.PI; // 0 (+Z treble edge) -> PI (-Z bass edge)
        const z = Math.cos(theta) * hw;
        const y = -0.21 - Math.sin(theta) * depth;
        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }

    const rowStride = arcSteps + 1;
    for (let ix = 0; ix < xSteps; ix++) {
      for (let ia = 0; ia < arcSteps; ia++) {
        const a = ix * rowStride + ia;
        const b = (ix + 1) * rowStride + ia;
        const c = (ix + 1) * rowStride + (ia + 1);
        const d = ix * rowStride + (ia + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private createFretNumberTexture(numStr: string, hexColor: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 9, 14, 0.90)';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = hexColor;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numStr, 64, 67);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(256, 128, 20, 256, 128, 250);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private getAspectDistanceScale(aspect: number): number {
    if (aspect < 0.85) return Math.min(2.25, 1.02 / Math.max(0.42, aspect));
    if (aspect < 1.15) return 1.24;
    return 1.0;
  }

  private createWoodTopTexture(
    baseHex: string,
    grainDark: string,
    grainLight: string,
    mode: 'spruce' | 'cedar' | 'sunburst' | 'flame'
  ): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, c.width, c.height);

    // Fine longitudinal wood grain running along X axis
    for (let i = 0; i < 360; i++) {
      const y = Math.random() * c.height;
      ctx.strokeStyle = i % 2 === 0 ? grainDark : grainLight;
      ctx.lineWidth = mode === 'cedar' ? 1.0 + Math.random() * 1.8 : 0.6 + Math.random() * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        170,
        y + (Math.random() - 0.5) * 8,
        340,
        y + (Math.random() - 0.5) * 8,
        c.width,
        y + (Math.random() - 0.5) * 6
      );
      ctx.stroke();
    }

    if (mode === 'flame') {
      // Bookmatched tiger-flame maple stripes
      for (let i = 0; i < 34; i++) {
        const x = (i / 34) * c.width;
        const g = ctx.createLinearGradient(x, 0, x + 16, 0);
        g.addColorStop(0, 'rgba(65, 18, 4, 0)');
        g.addColorStop(0.5, 'rgba(65, 18, 4, 0.24)');
        g.addColorStop(1, 'rgba(65, 18, 4, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 16, c.height);
      }
      const burst = ctx.createRadialGradient(240, 256, 30, 256, 256, 280);
      burst.addColorStop(0, 'rgba(255, 224, 150, 0.28)');
      burst.addColorStop(0.58, 'rgba(180, 72, 16, 0.14)');
      burst.addColorStop(1, 'rgba(64, 10, 6, 0.68)');
      ctx.fillStyle = burst;
      ctx.fillRect(0, 0, c.width, c.height);
    } else if (mode === 'sunburst') {
      const burst = ctx.createRadialGradient(245, 256, 36, 256, 256, 275);
      burst.addColorStop(0, 'rgba(251, 191, 90, 0.35)');
      burst.addColorStop(0.52, 'rgba(146, 64, 14, 0.38)');
      burst.addColorStop(1, 'rgba(20, 10, 6, 0.86)');
      ctx.fillStyle = burst;
      ctx.fillRect(0, 0, c.width, c.height);
    } else if (mode === 'spruce') {
      const warm = ctx.createRadialGradient(240, 256, 40, 256, 256, 280);
      warm.addColorStop(0, 'rgba(255, 244, 214, 0.22)');
      warm.addColorStop(1, 'rgba(130, 82, 34, 0.28)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, c.width, c.height);
    } else {
      const warm = ctx.createRadialGradient(240, 256, 30, 256, 256, 275);
      warm.addColorStop(0, 'rgba(244, 180, 106, 0.18)');
      warm.addColorStop(1, 'rgba(98, 42, 14, 0.32)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, c.width, c.height);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(0.068, 0.072);
    tex.offset.set(-0.27, 0.5);
    return tex;
  }

  private createRosetteTexture(isClassical: boolean): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const cx = 128;
    const cy = 128;
    ctx.clearRect(0, 0, 256, 256);

    const drawRing = (r: number, w: number, col: string) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.lineWidth = w;
      ctx.strokeStyle = col;
      ctx.stroke();
    };

    if (isClassical) {
      drawRing(104, 24, '#3d2214');
      drawRing(104, 16, '#c89b60');
      // Mosaic diamond ticks
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const rx = cx + Math.cos(a) * 104;
        const ry = cy + Math.sin(a) * 104;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(a);
        ctx.fillStyle = i % 3 === 0 ? '#991b1b' : i % 3 === 1 ? '#fef3c7' : '#0f766e';
        ctx.fillRect(-5, -4, 10, 8);
        ctx.restore();
      }
      drawRing(94, 2.5, '#fef3c7');
      drawRing(114, 2.5, '#fef3c7');
      drawRing(90, 2, '#1c100a');
      drawRing(118, 2, '#1c100a');
    } else {
      drawRing(102, 16, '#271a12');
      drawRing(102, 9, '#a7f3d0');
      drawRing(102, 4, '#5eead4');
      drawRing(94, 2.2, '#f8fafc');
      drawRing(110, 2.2, '#f8fafc');
      drawRing(115, 2, '#1f130d');
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createTortoiseTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#2d120a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(185, 75, 20, 0.55)'
          : i % 3 === 1
            ? 'rgba(120, 32, 12, 0.6)'
            : 'rgba(220, 126, 36, 0.35)';
      ctx.beginPath();
      ctx.ellipse(
        Math.random() * 256,
        Math.random() * 256,
        6 + Math.random() * 18,
        4 + Math.random() * 12,
        Math.random() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.22, 0.22);
    return tex;
  }

  private buildGuitar(): void {
    this.guitarGroup = new THREE.Group();
    // Ergonomic player/studio tilt so fretboard, inlays, left palm & right hand frame harmoniously
    this.guitarGroup.rotation.set(0.24, 0.0, 0.02);
    this.guitarGroup.position.set(0, 0.15, 0);
    this.scene.add(this.guitarGroup);

    // Subtle grounded contact shadow beneath the guitar
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.62
    });
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(38, 16), this.shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(1.5, -2.15, 0.2);
    this.guitarGroup.add(shadowPlane);

    const lastFretX = this.getFretWireX(this.NUM_FRETS) + 0.65;

    // Rosewood Fretboard
    const woodTex = this.createRosewoodTexture();
    const fbMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.42,
      metalness: 0.04
    });

    const w0 = this.getNeckHalfWidthAtX(this.NUT_X);
    const w1 = this.getNeckHalfWidthAtX(lastFretX);
    const shape = new THREE.Shape();
    shape.moveTo(this.NUT_X, -w0);
    shape.lineTo(lastFretX, -w1);
    shape.lineTo(lastFretX, w1);
    shape.lineTo(this.NUT_X, w0);
    shape.closePath();

    const fbGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2
    });
    fbGeo.rotateX(Math.PI / 2);
    const fbMesh = new THREE.Mesh(fbGeo, fbMat);
    fbMesh.receiveShadow = true;
    this.guitarGroup.add(fbMesh);

    // Precision Lofted Satin Roasted-Maple Neck Back (strictly below fretboard)
    const mapleMat = new THREE.MeshStandardMaterial({
      map: this.createMapleTexture(),
      roughness: 0.36,
      metalness: 0.03,
      side: THREE.DoubleSide
    });
    const backGeo = this.createMapleNeckBackGeometry(this.NUT_X, lastFretX);
    const backMesh = new THREE.Mesh(backGeo, mapleMat);
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    this.guitarGroup.add(backMesh);

    // Clean Angled Headstock (tucked cleanly below nut level y = -0.02)
    const headShape = new THREE.Shape();
    headShape.moveTo(0, -w0 * 0.96);
    headShape.lineTo(-4.4, -1.42);
    headShape.quadraticCurveTo(-5.0, 0, -4.4, 1.42);
    headShape.lineTo(0, w0 * 0.96);
    headShape.closePath();
    const headGeo = new THREE.ExtrudeGeometry(headShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035
    });
    headGeo.rotateX(Math.PI / 2);
    this.headMat = new THREE.MeshPhysicalMaterial({
      color: 0x131722,
      roughness: 0.22,
      metalness: 0.14,
      clearcoat: 0.85
    });
    const headMesh = new THREE.Mesh(headGeo, this.headMat);
    headMesh.position.set(this.NUT_X - 0.05, -0.04, 0);
    headMesh.rotation.z = 0.16;
    headMesh.castShadow = true;
    this.guitarGroup.add(headMesh);

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.15,
      metalness: 0.94
    });
    this.tunerPegMats = [];
    for (let s = 0; s < 6; s++) {
      const side = s < 3 ? 1 : -1;
      const idx = s < 3 ? s : 5 - s;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.44, 14), chromeMat);
      const px = this.NUT_X - 1.28 - idx * 1.12;
      const pz = side * (0.72 + idx * 0.12);
      post.position.set(px, 0.04 - (this.NUT_X - px) * 0.16, pz);
      this.guitarGroup.add(post);

      const pegMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.18,
        metalness: 0.85
      });
      this.tunerPegMats.push(pegMat);
      const peg = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.12, 0.40), pegMat);
      peg.position.set(px, post.position.y - 0.24, pz + side * 0.54);
      this.guitarGroup.add(peg);
    }

    // Swappable 3D guitar body & hardware group (preserves neck, capo, markers & hands coordinates)
    this.bodyVariantGroup = new THREE.Group();
    this.guitarGroup.add(this.bodyVariantGroup);

    const nut = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.14, w0 * 2.02),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 })
    );
    nut.position.set(this.NUT_X, 0.04, 0);
    this.guitarGroup.add(nut);

    // Crowned frets + pearl inlays + side fret dots
    const fretMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.14,
      metalness: 0.95
    });
    const inlayMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.08,
      roughness: 0.18,
      metalness: 0.25
    });
    const dotFrets = [3, 5, 7, 9, 12, 15, 17, 19, 21];

    for (let f = 1; f <= this.NUM_FRETS; f++) {
      const fx = this.getFretWireX(f);
      const hw = this.getNeckHalfWidthAtX(fx);
      const fretMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, hw * 2.0, 10),
        fretMat
      );
      fretMesh.rotation.x = Math.PI / 2;
      fretMesh.position.set(fx, 0.025, 0);
      this.guitarGroup.add(fretMesh);

      if (dotFrets.includes(f)) {
        const cx = (this.getFretWireX(f - 1) + fx) / 2;
        if (f === 12) {
          [-0.45, 0.45].forEach((dz) => {
            const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 20), inlayMat);
            dot.position.set(cx, 0.012, dz);
            this.guitarGroup.add(dot);
          });
        } else {
          const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 20), inlayMat);
          dot.position.set(cx, 0.012, 0);
          this.guitarGroup.add(dot);
        }

        // Side dot on treble edge (+Z)
        const sideDot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), inlayMat);
        sideDot.position.set(cx, -0.09, this.getNeckHalfWidthAtX(cx) + 0.01);
        this.guitarGroup.add(sideDot);
      }
    }

    // Build initial dynamic strings + body model (default Nylon Classical)
    this.setInstrumentModel('nylon');

    this.fingerBadgeTextures = BADGE_HEX.map((col, idx) =>
      this.createFretNumberTexture(String(idx), col)
    );

    for (let s = 0; s < 6; s++) {
      const group = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.24, 24),
        new THREE.MeshBasicMaterial({
          color: 0x2dd4bf,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95
        })
      );
      ring.rotation.x = -Math.PI / 2;

      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.16, 20),
        new THREE.MeshBasicMaterial({
          map: this.fingerBadgeTextures[0],
          transparent: true,
          opacity: 0.95
        })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.005;

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.14, 0.56, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x2dd4bf,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      beam.position.y = 0.28;

      group.add(ring, disc, beam);
      group.visible = false;
      this.guitarGroup.add(group);
      this.activeMarkers.push({ group, ring, disc, beam });
    }

    this.hitPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(this.SCALE_LENGTH + 2, 3.2),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitPlane.rotation.x = -Math.PI / 2;
    this.hitPlane.position.set(this.NUT_X + this.SCALE_LENGTH / 2, 0.1, 0);
    this.guitarGroup.add(this.hitPlane);

    // Sculpted brushed-metal trigger Capo (shown when capoFret > 0)
    this.capoGroup = new THREE.Group();
    this.capoGroup.visible = false;

    this.capoBodyMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.24,
      metalness: 0.88
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.86,
      metalness: 0.08
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      roughness: 0.3,
      metalness: 0.55
    });

    // Dark rubber fret pad clamping directly across all 6 strings
    this.capoPad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 2.2), rubberMat);
    this.capoPad.position.set(0, 0.095, 0);
    this.capoPad.castShadow = true;
    this.capoGroup.add(this.capoPad);

    // Brushed metallic clamp beam across top of neck
    this.capoBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 2.48), this.capoBodyMat);
    this.capoBar.position.set(0, 0.21, -0.02);
    this.capoBar.castShadow = true;
    this.capoGroup.add(this.capoBar);

    // Slim teal studio accent stripe along top bevel
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.025, 1.9), accentMat);
    stripe.position.set(0, 0.295, -0.02);
    this.capoGroup.add(stripe);

    // Side hinge & trigger handle on upper (bass) side of neck (-Z)
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.34, 18), this.capoBodyMat);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(0, 0.04, -1.26);
    hinge.castShadow = true;
    this.capoGroup.add(hinge);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.92), this.capoBodyMat);
    handle.position.set(-0.22, -0.14, -1.58);
    handle.rotation.set(0.22, 0.25, 0.48);
    handle.castShadow = true;
    this.capoGroup.add(handle);

    const handleGrip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.54), rubberMat);
    handleGrip.position.set(-0.34, -0.22, -1.72);
    handleGrip.rotation.set(0.22, 0.25, 0.48);
    this.capoGroup.add(handleGrip);

    // Contoured rear clamping spine hugging the back of the neck
    this.capoBackClip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 1.9), rubberMat);
    this.capoBackClip.position.set(0, -0.58, -0.15);
    this.capoGroup.add(this.capoBackClip);

    const neckHook = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.16), this.capoBodyMat);
    neckHook.position.set(0, -0.24, -1.16);
    this.capoGroup.add(neckHook);

    this.guitarGroup.add(this.capoGroup);
  }

  private disposeObjectTree(group: THREE.Group): void {
    const disposedMats = new Set<THREE.Material>();
    const disposedTex = new Set<THREE.Texture>();
    const disposedGeo = new Set<THREE.BufferGeometry>();

    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry && !disposedGeo.has(m.geometry)) {
          disposedGeo.add(m.geometry);
          m.geometry.dispose();
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!mat || disposedMats.has(mat)) continue;
          disposedMats.add(mat);
          const std = mat as THREE.MeshStandardMaterial;
          if (std.map && !disposedTex.has(std.map)) {
            disposedTex.add(std.map);
            std.map.dispose();
          }
          mat.dispose();
        }
      }
    });
    group.clear();
  }

  private rebuildStringsForModel(modelKey: GuitarModelKey): void {
    for (const s of this.stringMeshes) {
      this.guitarGroup.remove(s.mesh);
      s.geo.dispose();
      s.mat.dispose();
    }
    this.stringMeshes = [];

    const bridgeX = this.NUT_X + this.SCALE_LENGTH;
    let stringColors: number[];
    let stringWidths: number[];
    let roughness = 0.22;
    let metalness = 0.88;
    let trebleOpacity = 1.0;

    if (modelKey === 'nylon') {
      stringColors = [0xf8f3e6, 0xf5efe0, 0xf2ead7, 0xd8dee6, 0xcad2dd, 0xbec7d4];
      stringWidths = [0.017, 0.021, 0.026, 0.030, 0.036, 0.043];
      roughness = 0.34;
      metalness = 0.32;
      trebleOpacity = 0.92;
    } else if (modelKey === 'acoustic') {
      stringColors = [0xe2e8f0, 0xdbeafe, 0xd4a373, 0xc89050, 0xb87e40, 0xa86e30];
      stringWidths = [0.015, 0.019, 0.024, 0.030, 0.037, 0.045];
      roughness = 0.24;
      metalness = 0.86;
    } else if (modelKey === 'bass') {
      stringColors = [0xcbd5e1, 0xb8c4d4, 0xa8b6c7, 0x9aa9bc, 0x8d9db2, 0x8090a6];
      stringWidths = [0.032, 0.039, 0.047, 0.055, 0.064, 0.072];
      roughness = 0.28;
      metalness = 0.92;
    } else if (modelKey === 'rock') {
      stringColors = [0xcbd5e1, 0xcbd5e1, 0xb8c4d4, 0xa3b2c6, 0x94a3b8, 0x8494aa];
      stringWidths = [0.013, 0.017, 0.022, 0.028, 0.035, 0.044];
      roughness = 0.16;
      metalness = 0.96;
    } else {
      stringColors = [0xe2e8f0, 0xe2e8f0, 0xd8e0ec, 0xc4cedc, 0xb2becf, 0xa3b0c4];
      stringWidths = [0.014, 0.018, 0.023, 0.028, 0.034, 0.042];
      roughness = 0.18;
      metalness = 0.92;
    }

    for (let s = 0; s < 6; s++) {
      const x0 = this.NUT_X;
      const x1 = bridgeX;
      const z0 = this.getStringZ(s, x0);
      const z1 = this.getStringZ(s, x1);
      const curve = new THREE.LineCurve3(
        new THREE.Vector3(x0, 0.11, z0),
        new THREE.Vector3(x1, 0.11, z1)
      );
      const tubeGeo = new THREE.TubeGeometry(curve, 56, stringWidths[s], 6, false);
      const isNylonTreble = modelKey === 'nylon' && s < 3;
      const mat = new THREE.MeshStandardMaterial({
        color: stringColors[s],
        roughness: isNylonTreble ? 0.36 : modelKey === 'nylon' ? 0.26 : roughness,
        metalness: isNylonTreble ? 0.08 : modelKey === 'nylon' ? 0.78 : metalness,
        transparent: isNylonTreble,
        opacity: isNylonTreble ? trebleOpacity : 1.0,
        emissive: 0x000000
      });
      const mesh = new THREE.Mesh(tubeGeo, mat);
      mesh.castShadow = true;
      mesh.visible = this.stringCount === 6 || s >= 2;
      this.guitarGroup.add(mesh);

      const posAttr = tubeGeo.attributes.position;
      const rest = new Float32Array(posAttr.array.length);
      rest.set(posAttr.array);
      this.stringMeshes.push({ mesh, geo: tubeGeo, rest, mat, x0, x1 });
    }
  }

  public setInstrumentModel(tone: TonePreset): void {
    const modelKey = toneToModelKey(tone);
    if (this.activeModelKey === modelKey) return;
    this.activeModelKey = modelKey;

    this.disposeObjectTree(this.bodyVariantGroup);
    this.rebuildStringsForModel(modelKey);

    const g = this.bodyVariantGroup;
    const bridgeX = this.NUT_X + this.SCALE_LENGTH; // 13.2

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.15,
      metalness: 0.94
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.24,
      metalness: 0.88
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd9b15f,
      roughness: 0.2,
      metalness: 0.94
    });
    const rosewoodMat = new THREE.MeshStandardMaterial({
      color: 0x2b1710,
      roughness: 0.48,
      metalness: 0.05
    });
    const ivoryMat = new THREE.MeshStandardMaterial({
      color: 0xf8f3e3,
      roughness: 0.3,
      metalness: 0.04
    });
    const cavityMat = new THREE.MeshBasicMaterial({ color: 0x070403 });

    // Update headstock finish & tuning peg buttons to match guitar family
    if (modelKey === 'acoustic') {
      this.headMat.color.setHex(0x331c12);
      this.headMat.roughness = 0.36;
      this.headMat.clearcoat = 0.45;
      this.tunerPegMats.forEach((m) => {
        m.color.setHex(0xd6d3d1);
        m.metalness = 0.72;
        m.roughness = 0.24;
      });
    } else if (modelKey === 'nylon') {
      this.headMat.color.setHex(0x472617);
      this.headMat.roughness = 0.4;
      this.headMat.clearcoat = 0.35;
      this.tunerPegMats.forEach((m) => {
        m.color.setHex(0xf3ead6);
        m.metalness = 0.06;
        m.roughness = 0.32;
      });
    } else if (modelKey === 'clean') {
      this.headMat.color.setHex(0xc9a06b);
      this.headMat.roughness = 0.28;
      this.headMat.clearcoat = 0.72;
      this.tunerPegMats.forEach((m) => {
        m.color.setHex(0xe2e8f0);
        m.metalness = 0.92;
        m.roughness = 0.16;
      });
    } else if (modelKey === 'jazz') {
      this.headMat.color.setHex(0x1f110b);
      this.headMat.roughness = 0.18;
      this.headMat.clearcoat = 0.92;
      this.tunerPegMats.forEach((m) => {
        m.color.setHex(0xe6c373);
        m.metalness = 0.88;
        m.roughness = 0.22;
      });
    } else if (modelKey === 'crunch') {
      this.headMat.color.setHex(0x181312);
      this.headMat.roughness = 0.18;
      this.headMat.clearcoat = 0.92;
      this.tunerPegMats.forEach((m) => {
        m.color.setHex(0xefe6cf);
        m.metalness = 0.12;
        m.roughness = 0.3;
      });
    } else if (modelKey === 'rock') {
      this.headMat.color.setHex(0x0d121c);
      this.headMat.roughness = 0.18;
      this.headMat.clearcoat = 0.9;
      this.tunerPegMats.forEach((m) => {
        m.color.setHex(0x475569);
        m.metalness = 0.9;
        m.roughness = 0.22;
      });
    } else {
      // bass
      this.headMat.color.setHex(0x152540);
      this.headMat.roughness = 0.2;
      this.headMat.clearcoat = 0.88;
      this.tunerPegMats.forEach((m) => {
        m.color.setHex(0xe2e8f0);
        m.metalness = 0.94;
        m.roughness = 0.14;
      });
    }

    const addBodyExtrusion = (
      shape: THREE.Shape,
      depth: number,
      bevelThickness: number,
      bevelSize: number,
      topMat: THREE.Material,
      sideMat?: THREE.Material
    ) => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness,
        bevelSize,
        bevelSegments: 4
      });
      geo.rotateX(Math.PI / 2);
      const mesh = new THREE.Mesh(geo, sideMat ? [topMat, sideMat] : topMat);
      // Top surface cleanly sits around y = -0.025 (well below strings at y = 0.11)
      mesh.position.set(0, -0.025 - bevelThickness, 0);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      g.add(mesh);
      return mesh;
    };

    if (modelKey === 'acoustic' || modelKey === 'nylon') {
      const isClassical = modelKey === 'nylon';
      const bodyShape = new THREE.Shape();
      if (isClassical) {
        // Traditional symmetrical Spanish classical body
        bodyShape.moveTo(4.2, -3.5);
        bodyShape.bezierCurveTo(6.4, -5.0, 9.2, -4.4, 10.6, -3.1);
        bodyShape.bezierCurveTo(12.2, -5.3, 15.6, -5.5, 17.6, -3.2);
        bodyShape.bezierCurveTo(18.6, -1.6, 18.6, 1.6, 17.6, 3.2);
        bodyShape.bezierCurveTo(15.6, 5.5, 12.2, 5.3, 10.6, 3.1);
        bodyShape.bezierCurveTo(9.2, 4.4, 6.4, 5.0, 4.2, 3.5);
        bodyShape.quadraticCurveTo(3.8, 1.5, 3.8, -1.5);
        bodyShape.lineTo(4.2, -3.5);
      } else {
        // Dreadnought acoustic with subtle cutaway
        bodyShape.moveTo(4.0, -3.7);
        bodyShape.bezierCurveTo(6.8, -5.7, 13.8, -6.0, 17.2, -4.0);
        bodyShape.bezierCurveTo(18.6, -2.0, 18.6, 2.0, 17.2, 4.0);
        bodyShape.bezierCurveTo(13.8, 6.0, 7.2, 5.4, 5.2, 2.9);
        bodyShape.quadraticCurveTo(4.5, 1.6, 5.5, 1.15);
        bodyShape.lineTo(4.0, -3.7);
      }

      const topTex = isClassical
        ? this.createWoodTopTexture('#c98d52', 'rgba(110, 52, 18, 0.25)', 'rgba(232, 176, 114, 0.22)', 'cedar')
        : this.createWoodTopTexture('#e3ba82', 'rgba(145, 95, 42, 0.22)', 'rgba(255, 232, 190, 0.24)', 'spruce');
      const topMat = new THREE.MeshPhysicalMaterial({
        map: topTex,
        roughness: isClassical ? 0.34 : 0.26,
        metalness: 0.02,
        clearcoat: isClassical ? 0.42 : 0.65,
        clearcoatRoughness: 0.16
      });
      const sideWoodMat = new THREE.MeshStandardMaterial({
        color: isClassical ? 0x452216 : 0x5c2e19,
        roughness: 0.38,
        metalness: 0.04
      });
      addBodyExtrusion(bodyShape, 2.05, 0.09, 0.11, topMat, sideWoodMat);

      // Circular Soundhole + Concentric Rosette
      const holeX = 8.75;
      const holeMesh = new THREE.Mesh(new THREE.CircleGeometry(1.62, 40), cavityMat);
      holeMesh.rotation.x = -Math.PI / 2;
      holeMesh.position.set(holeX, -0.018, 0);
      g.add(holeMesh);

      const rosetteTex = this.createRosetteTexture(isClassical);
      const rosette = new THREE.Mesh(
        new THREE.RingGeometry(1.56, 2.15, 48),
        new THREE.MeshBasicMaterial({ map: rosetteTex, transparent: true })
      );
      rosette.rotation.x = -Math.PI / 2;
      rosette.position.set(holeX, -0.014, 0);
      g.add(rosette);

      // Acoustic tortoise pickguard (no pickguard on classical nylon)
      if (!isClassical) {
        const pgShape = new THREE.Shape();
        pgShape.moveTo(8.1, 1.9);
        pgShape.quadraticCurveTo(9.8, 1.4, 10.6, 2.5);
        pgShape.bezierCurveTo(11.6, 3.8, 10.4, 4.9, 8.8, 4.4);
        pgShape.bezierCurveTo(7.4, 4.0, 6.9, 2.7, 8.1, 1.9);
        const pgGeo = new THREE.ShapeGeometry(pgShape, 24);
        pgGeo.rotateX(Math.PI / 2);
        const pgMesh = new THREE.Mesh(
          pgGeo,
          new THREE.MeshPhysicalMaterial({
            map: this.createTortoiseTexture(),
            roughness: 0.2,
            clearcoat: 0.85
          })
        );
        pgMesh.position.set(0, -0.012, 0);
        g.add(pgMesh);
      }

      // Rosewood Acoustic / Classical Bridge + Ivory Saddle
      const bridgeW = isClassical ? 1.05 : 1.15;
      const bridgeL = isClassical ? 4.4 : 4.2;
      const bridgeBase = new THREE.Mesh(
        new THREE.BoxGeometry(bridgeW, 0.14, bridgeL),
        rosewoodMat
      );
      bridgeBase.position.set(bridgeX + 0.12, -0.01, 0);
      bridgeBase.castShadow = true;
      g.add(bridgeBase);

      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 2.65), ivoryMat);
      saddle.position.set(bridgeX, 0.04, 0);
      g.add(saddle);

      if (!isClassical) {
        for (let s = 0; s < 6; s++) {
          const pin = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), ivoryMat);
          pin.position.set(bridgeX + 0.42, 0.06, this.getStringZ(s, bridgeX));
          g.add(pin);
        }
      } else {
        const tieBlock = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 2.78), rosewoodMat);
        tieBlock.position.set(bridgeX + 0.48, 0.02, 0);
        g.add(tieBlock);
      }
      return;
    }

    if (modelKey === 'clean') {
      // Iconic double-cut S-style gloss Olympic Ice-Blue body
      const sShape = new THREE.Shape();
      sShape.moveTo(4.0, -3.3);
      sShape.bezierCurveTo(6.2, -5.0, 9.5, -4.4, 11.2, -3.4);
      sShape.bezierCurveTo(13.8, -5.2, 16.9, -4.3, 17.5, -1.6);
      sShape.bezierCurveTo(18.0, 1.0, 16.8, 3.8, 14.4, 4.9);
      sShape.bezierCurveTo(11.6, 5.8, 8.6, 4.6, 6.2, 3.8);
      sShape.quadraticCurveTo(4.4, 3.0, 5.1, 1.7);
      sShape.quadraticCurveTo(6.1, 1.05, 5.0, 0.3);
      sShape.lineTo(4.0, -3.3);

      const sBodyMat = new THREE.MeshPhysicalMaterial({
        color: 0xc2dced,
        roughness: 0.16,
        metalness: 0.18,
        clearcoat: 0.96,
        clearcoatRoughness: 0.06
      });
      addBodyExtrusion(sShape, 1.35, 0.15, 0.15, sBodyMat);

      // White pearloid pickguard
      const pg = new THREE.Shape();
      pg.moveTo(6.0, -2.5);
      pg.bezierCurveTo(8.5, -3.4, 11.5, -2.7, 13.8, -1.4);
      pg.lineTo(14.0, 1.8);
      pg.bezierCurveTo(12.2, 4.2, 8.6, 4.4, 6.8, 2.8);
      pg.quadraticCurveTo(5.9, 1.5, 6.0, -2.5);
      const pgGeo = new THREE.ShapeGeometry(pg, 24);
      pgGeo.rotateX(Math.PI / 2);
      const pgMesh = new THREE.Mesh(
        pgGeo,
        new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          roughness: 0.18,
          clearcoat: 0.7
        })
      );
      pgMesh.position.set(0, -0.015, 0);
      g.add(pgMesh);

      // 3 Single-coil pickups (bridge slightly slanted)
      [
        { x: bridgeX - 5.2, rot: 0 },
        { x: bridgeX - 3.3, rot: 0 },
        { x: bridgeX - 1.45, rot: -0.18 }
      ].forEach((pu) => {
        const grp = new THREE.Group();
        const cover = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.15, 2.55), ivoryMat);
        grp.add(cover);
        for (let s = 0; s < 6; s++) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), chromeMat);
          pole.position.set(0, 0.075, this.getStringZ(s, pu.x));
          grp.add(pole);
        }
        grp.position.set(pu.x, 0.01, 0);
        grp.rotation.y = pu.rot;
        g.add(grp);
      });

      // Chrome Tremolo bridge + subtle bar
      const trem = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 2.75), chromeMat);
      trem.position.set(bridgeX + 0.15, 0.0, 0);
      g.add(trem);

      // 3 Strat knobs + 5-way switch
      [
        [bridgeX - 2.3, 2.75],
        [bridgeX - 0.9, 3.35],
        [bridgeX + 0.5, 3.55]
      ].forEach(([kx, kz]) => {
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.24, 20), ivoryMat);
        knob.position.set(kx, 0.01, kz);
        g.add(knob);
      });
      const swSlot = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.05, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x0f172a })
      );
      swSlot.position.set(bridgeX + 0.1, -0.005, 2.45);
      swSlot.rotation.y = -0.35;
      g.add(swSlot);
      const swTip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.14), ivoryMat);
      swTip.position.set(bridgeX - 0.22, 0.12, 2.55);
      swTip.rotation.z = -0.3;
      g.add(swTip);
      return;
    }

    if (modelKey === 'jazz') {
      // Archtop Hollowbody with Tobacco Sunburst, twin f-holes & trapeze tailpiece
      const archShape = new THREE.Shape();
      archShape.moveTo(4.0, -3.9);
      archShape.bezierCurveTo(6.8, -5.5, 9.6, -4.9, 10.9, -3.4);
      archShape.bezierCurveTo(12.6, -5.7, 16.0, -5.7, 17.8, -3.1);
      archShape.bezierCurveTo(18.9, -1.2, 18.9, 1.2, 17.8, 3.1);
      archShape.bezierCurveTo(16.0, 5.7, 12.6, 5.7, 10.9, 3.4);
      archShape.bezierCurveTo(9.2, 4.9, 6.9, 4.6, 5.5, 2.8);
      archShape.quadraticCurveTo(4.6, 1.6, 5.9, 1.15);
      archShape.lineTo(4.0, -3.9);

      const burstTex = this.createWoodTopTexture(
        '#9c511d',
        'rgba(38, 16, 4, 0.3)',
        'rgba(245, 178, 86, 0.24)',
        'sunburst'
      );
      const archTopMat = new THREE.MeshPhysicalMaterial({
        map: burstTex,
        roughness: 0.18,
        metalness: 0.08,
        clearcoat: 0.94,
        clearcoatRoughness: 0.08
      });
      const creamBindMat = new THREE.MeshStandardMaterial({
        color: 0xf4e8c9,
        roughness: 0.32
      });
      addBodyExtrusion(archShape, 1.85, 0.14, 0.14, archTopMat, creamBindMat);

      // Twin classic f-holes on upper & lower bouts
      [-1, 1].forEach((side) => {
        const fh = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 0.04, 0.26),
          cavityMat
        );
        fh.position.set(bridgeX - 1.35, -0.015, side * 2.55);
        fh.rotation.y = side * 0.28;
        g.add(fh);
        const fEnd1 = new THREE.Mesh(new THREE.CircleGeometry(0.22, 14), cavityMat);
        fEnd1.rotation.x = -Math.PI / 2;
        fEnd1.position.set(bridgeX - 2.5, -0.014, side * 2.25);
        g.add(fEnd1);
        const fEnd2 = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), cavityMat);
        fEnd2.rotation.x = -Math.PI / 2;
        fEnd2.position.set(bridgeX - 0.15, -0.014, side * 2.86);
        g.add(fEnd2);
      });

      // Gold neck humbucker
      const ring = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 2.85), creamBindMat);
      ring.position.set(bridgeX - 4.7, -0.01, 0);
      g.add(ring);
      const neckPu = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.18, 2.54), goldMat);
      neckPu.position.set(bridgeX - 4.7, 0.02, 0);
      g.add(neckPu);

      // Elevated tortoise pickguard
      const pgShape = new THREE.Shape();
      pgShape.moveTo(8.3, 1.7);
      pgShape.lineTo(13.6, 1.55);
      pgShape.quadraticCurveTo(14.0, 2.8, 12.6, 3.6);
      pgShape.lineTo(8.8, 3.15);
      pgShape.closePath();
      const pgGeo = new THREE.ShapeGeometry(pgShape, 12);
      pgGeo.rotateX(Math.PI / 2);
      const pgMesh = new THREE.Mesh(
        pgGeo,
        new THREE.MeshPhysicalMaterial({
          map: this.createTortoiseTexture(),
          roughness: 0.18,
          clearcoat: 0.85
        })
      );
      pgMesh.position.set(0, 0.09, 0);
      g.add(pgMesh);

      // Floating rosewood/gold archtop bridge + trapeze tailpiece
      const archBridge = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.24, 3.3), rosewoodMat);
      archBridge.position.set(bridgeX, 0.0, 0);
      g.add(archBridge);
      const bridgeTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 2.6), goldMat);
      bridgeTop.position.set(bridgeX, 0.09, 0);
      g.add(bridgeTop);

      [-0.85, 0.85].forEach((zOff) => {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.2, 10), goldMat);
        rod.rotation.z = Math.PI / 2;
        rod.position.set(bridgeX + 2.9, 0.04, zOff);
        g.add(rod);
      });
      const trapBar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 2.45), goldMat);
      trapBar.position.set(bridgeX + 1.55, 0.04, 0);
      g.add(trapBar);

      // 4 Amber knobs
      const amberMat = new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.18,
        clearcoat: 0.9
      });
      [
        [bridgeX - 0.8, 3.5],
        [bridgeX + 0.9, 3.9],
        [bridgeX + 1.8, 2.9],
        [bridgeX + 3.0, 3.4]
      ].forEach(([kx, kz]) => {
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.24, 18), amberMat);
        k.position.set(kx, 0.0, kz);
        g.add(k);
      });
      return;
    }

    if (modelKey === 'crunch') {
      // Single-cut Flame Amber Burst LP body with cream binding & covered humbuckers
      const lpShape = new THREE.Shape();
      lpShape.moveTo(4.0, -3.5);
      lpShape.bezierCurveTo(6.6, -5.0, 9.2, -4.2, 10.6, -2.9);
      lpShape.bezierCurveTo(12.2, -5.1, 15.8, -5.2, 17.5, -2.8);
      lpShape.bezierCurveTo(18.5, -1.0, 18.5, 1.0, 17.5, 2.8);
      lpShape.bezierCurveTo(15.6, 5.2, 12.0, 5.1, 10.4, 3.0);
      lpShape.bezierCurveTo(8.8, 4.4, 6.4, 4.2, 5.2, 2.4);
      lpShape.quadraticCurveTo(4.6, 1.4, 6.0, 1.1);
      lpShape.lineTo(4.0, -3.5);

      const flameTex = this.createWoodTopTexture(
        '#d97724',
        'rgba(105, 28, 4, 0.28)',
        'rgba(255, 210, 125, 0.22)',
        'flame'
      );
      const lpTopMat = new THREE.MeshPhysicalMaterial({
        map: flameTex,
        roughness: 0.14,
        metalness: 0.12,
        clearcoat: 0.96,
        clearcoatRoughness: 0.06
      });
      const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4e8c9, roughness: 0.34 });
      addBodyExtrusion(lpShape, 1.55, 0.18, 0.16, lpTopMat, creamMat);

      // Dual covered chrome humbuckers in cream rings
      [bridgeX - 4.0, bridgeX - 1.45].forEach((px) => {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 2.92), creamMat);
        ring.position.set(px, -0.01, 0);
        g.add(ring);
        const pu = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.18, 2.58), chromeMat);
        pu.position.set(px, 0.02, 0);
        g.add(pu);
      });

      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 2.86), chromeMat);
      bridge.position.set(bridgeX, 0.01, 0);
      g.add(bridge);
      const tailpiece = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.75, 16), chromeMat);
      tailpiece.rotation.x = Math.PI / 2;
      tailpiece.position.set(bridgeX + 1.55, -0.02, 0);
      g.add(tailpiece);

      // 4 Amber speed knobs + upper-bout toggle switch
      const speedKnobMat = new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.16,
        clearcoat: 0.9
      });
      [
        [bridgeX - 0.8, 3.05],
        [bridgeX + 0.8, 3.55],
        [bridgeX + 1.65, 2.3],
        [bridgeX + 2.8, 2.8]
      ].forEach(([kx, kz]) => {
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.24, 18), speedKnobMat);
        k.position.set(kx, -0.01, kz);
        g.add(k);
      });
      const toggleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), creamMat);
      toggleBase.position.set(7.1, -0.01, -3.2);
      g.add(toggleBase);
      const toggleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.34, 10), chromeMat);
      toggleTip.position.set(7.1, 0.14, -3.2);
      g.add(toggleTip);
      return;
    }

    if (modelKey === 'rock') {
      // Sleek Obsidian metallic double-cut modern superstrat with subtle teal accents
      const rShape = new THREE.Shape();
      rShape.moveTo(4.0, -3.65);
      rShape.lineTo(6.0, -4.5);
      rShape.bezierCurveTo(8.5, -5.2, 11.2, -4.0, 12.6, -3.4);
      rShape.lineTo(16.6, -3.8);
      rShape.bezierCurveTo(18.0, -2.0, 18.0, 2.0, 16.6, 3.8);
      rShape.lineTo(12.2, 4.6);
      rShape.bezierCurveTo(8.6, 5.2, 5.6, 4.2, 4.8, 2.4);
      rShape.quadraticCurveTo(4.3, 1.35, 5.8, 1.05);
      rShape.lineTo(4.0, -3.65);

      const rockBodyMat = new THREE.MeshPhysicalMaterial({
        color: 0x0e131e,
        roughness: 0.16,
        metalness: 0.52,
        clearcoat: 0.94,
        clearcoatRoughness: 0.08
      });
      const tealAccentMat = new THREE.MeshStandardMaterial({
        color: 0x14b8a6,
        roughness: 0.28,
        metalness: 0.65,
        emissive: 0x0d9488,
        emissiveIntensity: 0.18
      });
      addBodyExtrusion(rShape, 1.35, 0.15, 0.16, rockBodyMat, tealAccentMat);

      // Dual exposed dark active humbuckers
      const darkPuMat = new THREE.MeshStandardMaterial({
        color: 0x181c26,
        roughness: 0.34,
        metalness: 0.4
      });
      [bridgeX - 3.8, bridgeX - 1.35].forEach((px) => {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.07, 2.86), gunmetalMat);
        ring.position.set(px, -0.02, 0);
        g.add(ring);
        const pu = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.16, 2.58), darkPuMat);
        pu.position.set(px, 0.01, 0);
        g.add(pu);
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 2.38), tealAccentMat);
        b1.position.set(px - 0.28, 0.095, 0);
        g.add(b1);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 2.38), gunmetalMat);
        b2.position.set(px + 0.28, 0.095, 0);
        g.add(b2);
      });

      // Gunmetal Hardtail Locking Bridge
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 3.05), gunmetalMat);
      bridge.position.set(bridgeX + 0.15, 0.0, 0);
      g.add(bridge);

      // 2 Knurled Gunmetal Knobs
      [
        [bridgeX - 0.7, 2.95],
        [bridgeX + 0.9, 3.25]
      ].forEach(([kx, kz]) => {
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.28, 16), gunmetalMat);
        k.position.set(kx, -0.01, kz);
        g.add(k);
      });
      return;
    }

    // modelKey === 'bass': Deep Cobalt Metallic Offset P/J Bass with heavy steel bridge
    const bShape = new THREE.Shape();
    bShape.moveTo(4.0, -3.5);
    bShape.bezierCurveTo(6.4, -5.6, 10.6, -4.7, 12.2, -3.7);
    bShape.bezierCurveTo(15.2, -5.8, 18.2, -4.2, 18.8, -1.2);
    bShape.bezierCurveTo(19.2, 1.8, 17.8, 4.7, 14.8, 5.4);
    bShape.bezierCurveTo(11.6, 6.0, 8.2, 4.6, 6.2, 3.9);
    bShape.quadraticCurveTo(4.6, 3.1, 5.1, 1.8);
    bShape.quadraticCurveTo(6.0, 1.1, 4.9, 0.3);
    bShape.lineTo(4.0, -3.5);

    const bassBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3a5f,
      roughness: 0.18,
      metalness: 0.36,
      clearcoat: 0.94,
      clearcoatRoughness: 0.08
    });
    addBodyExtrusion(bShape, 1.55, 0.16, 0.16, bassBodyMat);

    // Matte black bass pickguard
    const bPg = new THREE.Shape();
    bPg.moveTo(6.1, -2.5);
    bPg.bezierCurveTo(8.8, -3.5, 11.8, -2.8, 14.3, -1.2);
    bPg.lineTo(14.5, 2.2);
    bPg.bezierCurveTo(12.2, 4.6, 8.6, 4.4, 6.6, 2.8);
    bPg.closePath();
    const bPgGeo = new THREE.ShapeGeometry(bPg, 20);
    bPgGeo.rotateX(Math.PI / 2);
    const bPgMesh = new THREE.Mesh(
      bPgGeo,
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.42 })
    );
    bPgMesh.position.set(0, -0.014, 0);
    g.add(bPgMesh);

    // Split P-bass + Bridge J-bass pickups
    const puMat = new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.42 });
    const pTop = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 1.35), puMat);
    pTop.position.set(bridgeX - 4.4, 0.02, -0.78);
    g.add(pTop);
    const pBot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 1.35), puMat);
    pBot.position.set(bridgeX - 3.7, 0.02, 0.78);
    g.add(pBot);
    const jPu = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 2.7), puMat);
    jPu.position.set(bridgeX - 1.5, 0.02, 0);
    g.add(jPu);

    // High-mass steel bass bridge
    const bBridge = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 3.25), chromeMat);
    bBridge.position.set(bridgeX + 0.2, 0.01, 0);
    g.add(bBridge);

    // 3 Chrome dome knobs
    [
      [bridgeX - 1.8, 3.0],
      [bridgeX - 0.3, 3.45],
      [bridgeX + 1.15, 3.65]
    ].forEach(([kx, kz]) => {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.28, 20), chromeMat);
      k.position.set(kx, 0.0, kz);
      g.add(k);
    });
  }

  private mapToPhysicalStringIdx(stringIdx: number): number {
    if (this.stringCount === 4) {
      return Math.min(5, Math.max(2, stringIdx + 2));
    }
    return Math.min(5, Math.max(0, stringIdx));
  }

  public setStringCount(count: 4 | 6): void {
    if (this.stringCount === count) return;
    this.stringCount = count;
    this.stringMeshes.forEach((s, idx) => {
      s.mesh.visible = count === 6 || idx >= 2;
    });
    if (this.lastSliceSolved) {
      this.setTargetPose(this.lastSliceSolved, this.lastNextSliceSolved, this.lastNextBlend);
    }
  }

  public setCapo(fret: number): void {
    const clamped = Math.max(0, Math.min(9, Math.round(fret)));
    this.capoFret = clamped;
    if (clamped === 0) {
      this.capoGroup.visible = false;
    } else {
      const fx = this.getFretWireX(clamped);
      const cx = fx - 0.15;
      const hw = this.getNeckHalfWidthAtX(cx);
      const widthScale = hw / 1.02;
      this.capoGroup.position.set(cx, 0, 0);
      this.capoPad.scale.z = widthScale;
      this.capoBar.scale.z = widthScale;
      this.capoBackClip.scale.z = widthScale;
      this.capoGroup.visible = true;
    }
    if (this.lastSliceSolved) {
      this.setTargetPose(this.lastSliceSolved, this.lastNextSliceSolved, this.lastNextBlend);
    }
  }

  public setRightHandStyle(style: RightHandStyle): void {
    this.handsRig.setRightHandStyle(style);
  }

  public setHandedness(mode: Handedness): void {
    this.handedness = mode;
    const sign = mode === 'left' ? -1 : 1;
    this.guitarGroup.scale.x = sign;
    // Keep fret number badge textures readable (un-mirrored)
    this.activeMarkers.forEach((m) => {
      m.disc.scale.x = sign;
    });
    this.setCameraPreset(this.currentPreset);
  }

  private remapSliceForPhysicalNeck(slice: SolvedSlice, offset: number): SolvedSlice {
    return {
      ...slice,
      handBaseFret:
        offset > 0
          ? Math.min(this.NUM_FRETS - 2, Math.max(1, slice.handBaseFret + offset))
          : slice.handBaseFret,
      assignments: slice.assignments.map((assign) => ({
        ...assign,
        note: {
          ...assign.note,
          stringIdx: this.mapToPhysicalStringIdx(assign.note.stringIdx),
          fret: assign.note.fret === 0 ? 0 : Math.min(this.NUM_FRETS, assign.note.fret + offset)
        }
      }))
    };
  }

  public setTargetPose(
    sliceSolved: SolvedSlice | null,
    nextSliceSolved: SolvedSlice | null = null,
    nextBlend = 0
  ): void {
    this.lastSliceSolved = sliceSolved;
    this.lastNextSliceSolved = nextSliceSolved;
    this.lastNextBlend = nextBlend;
    this.stringPressFretX.fill(-999);
    this.stringBendTargetZ.fill(0);
    const activeFingers = new Set<number>();

    const offset = this.capoFret;
    const remappedNext =
      nextSliceSolved && (offset > 0 || this.stringCount === 4)
        ? this.remapSliceForPhysicalNeck(nextSliceSolved, offset)
        : nextSliceSolved;

    if (!sliceSolved) {
      this.activeMarkers.forEach((m) => (m.group.visible = false));
      this.handsRig.setTargetPose(null, remappedNext, nextBlend);
      this.onActiveFingersChange?.(activeFingers);
      return;
    }

    this.activeMarkers.forEach((m) => (m.group.visible = false));
    const capoWireX = offset > 0 ? this.getFretWireX(offset) : this.NUT_X;

    const notesToShow = sliceSolved.displayNotes || sliceSolved.notes || [];
    for (const note of notesToShow) {
      const physIdx = this.mapToPhysicalStringIdx(note.stringIdx);
      const m = this.activeMarkers[physIdx];
      const worldFret = note.fret === 0 ? 0 : Math.min(this.NUM_FRETS, note.fret + offset);
      const fx = this.getFretCenterX(worldFret);
      const fz = this.getStringZ(physIdx, note.fret === 0 ? capoWireX : fx);
      m.group.position.set(note.fret === 0 ? capoWireX + 0.14 : fx, 0.03, fz);
      m.ring.material.color.setHex(0xffffff);
      m.beam.material.color.setHex(0xffffff);
      m.disc.material.map = this.fingerBadgeTextures[0];
      m.group.visible = true;
      if (note.fret === 0) activeFingers.add(0);

      if (note.tech === 'bend' || note.tech === 'preBend') {
        const semis = note.bendSemitones ?? 2;
        const bendSign = physIdx <= 2 ? -1 : 1;
        const deflection = bendSign * THREE.MathUtils.clamp(semis * 0.085, 0.08, 0.28);
        this.stringBendTargetZ[physIdx] = deflection;
        if (note.tech === 'preBend') this.stringBendZ[physIdx] = deflection;
      }
    }

    for (const assign of sliceSolved.assignments) {
      const physIdx = this.mapToPhysicalStringIdx(assign.note.stringIdx);
      const worldFret = Math.min(this.NUM_FRETS, assign.note.fret + offset);
      const fx = this.getFretCenterX(worldFret);
      const fz = this.getStringZ(physIdx, fx);
      this.stringPressFretX[physIdx] = fx;

      const m = this.activeMarkers[physIdx];
      const fHex = FINGER_COLORS[assign.finger];
      m.ring.material.color.setHex(fHex);
      m.beam.material.color.setHex(fHex);
      m.disc.material.map = this.fingerBadgeTextures[assign.finger];
      m.group.position.set(fx, 0.032, fz);
      m.group.visible = true;
      activeFingers.add(assign.finger);

      if (assign.note.tech === 'bend' || assign.note.tech === 'preBend') {
        const semis = assign.note.bendSemitones ?? 2;
        const bendSign = physIdx <= 2 ? -1 : 1;
        const deflection = bendSign * THREE.MathUtils.clamp(semis * 0.085, 0.08, 0.28);
        this.stringBendTargetZ[physIdx] = deflection;
        if (assign.note.tech === 'preBend') this.stringBendZ[physIdx] = deflection;
      }
    }

    const poseForHand =
      offset > 0 || this.stringCount === 4
        ? this.remapSliceForPhysicalNeck(sliceSolved, offset)
        : sliceSolved;

    this.handsRig.setTargetPose(poseForHand, remappedNext, nextBlend);
    this.onActiveFingersChange?.(activeFingers);
  }

  public triggerString(
    stringIdx: number,
    fret = 0,
    strumDir: 'D' | 'U' | null = null,
    tech: NoteTech = 'pick',
    velocity = 0.72
  ): void {
    const physIdx = this.mapToPhysicalStringIdx(stringIdx);
    const ampBoost =
      tech === 'hammer' || tech === 'pull' || tech === 'tap'
        ? 0.068
        : tech === 'palmMute'
          ? 0.042
          : tech === 'harmonic'
            ? 0.062
            : 0.088;
    this.stringVibrations[physIdx] = ampBoost * (0.72 + Math.min(1, velocity) * 0.42);
    this.stringFreqs[physIdx] = 28 + (5 - physIdx) * 8 + fret * 1.5;
    this.handsRig.triggerString(physIdx, strumDir, tech, velocity);
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.currentPreset = preset;
    const sign = this.handedness === 'left' ? -1 : 1;
    const handX = this.handsRig.getCurrentHandX() * sign;
    const pos = new THREE.Vector3();
    const tgt = new THREE.Vector3();
    if (preset === 'angle') {
      pos.set(0.4 * sign, 4.6, 15.6);
      tgt.set(-0.6 * sign, -0.35, 0.25);
    } else if (preset === 'closeup') {
      pos.set(handX + 1.2 * sign, 2.8, 7.8);
      tgt.set(handX - 0.1 * sign, -0.2, 0.45);
    } else if (preset === 'both') {
      pos.set(1.2 * sign, 5.8, 19.2);
      tgt.set(-0.2 * sign, -0.2, 0.2);
    } else if (preset === 'front') {
      pos.set(-2.5 * sign, 11.4, 5.6);
      tgt.set(-2.6 * sign, 0, 0.2);
    } else if (preset === 'player') {
      pos.set(-2.2 * sign, 5.8, -9.8);
      tgt.set(-1.5 * sign, -0.2, 0.4);
    }

    const scale = this.getAspectDistanceScale(this.camera.aspect || 1.6);
    if (scale !== 1.0) {
      const offset = pos.clone().sub(tgt).multiplyScalar(scale);
      pos.copy(tgt).add(offset);
    }
    this.camGoalPos.copy(pos);
    this.camGoalTarget.copy(tgt);
    this.camTransitioning = true;
  }

  private bindInteraction(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.downPos = { x: e.clientX, y: e.clientY };
    });

    canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y) > 6) return;
      const rect = canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.hitPlane);
      if (hits.length > 0) {
        // Transform hit point from world space to guitarGroup local space
        this.guitarGroup.updateMatrixWorld(true);
        const pt = this.guitarGroup.worldToLocal(this.localHitTmp.copy(hits[0].point));
        const startS = this.stringCount === 4 ? 2 : 0;
        let bestS = startS;
        let bestDz = Infinity;
        for (let s = startS; s < 6; s++) {
          const dz = Math.abs(pt.z - this.getStringZ(s, pt.x));
          if (dz < bestDz) {
            bestDz = dz;
            bestS = s;
          }
        }
        let bestF = 0;
        if (pt.x > this.NUT_X) {
          for (let f = 1; f <= this.NUM_FRETS; f++) {
            if (pt.x <= this.getFretWireX(f)) {
              bestF = f;
              break;
            }
            bestF = this.NUM_FRETS;
          }
        }
        // Return fret relative to active Capo so open strings ring cleanly from the Capo
        const relFret = Math.max(0, bestF - this.capoFret);
        const tabStringIdx = this.stringCount === 4 ? bestS - 2 : bestS;
        this.onFretClick(tabStringIdx, relFret);
      }
    });

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLostChange?.(true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.onContextLostChange?.(false);
    });
  }

  public resize(): void {
    if (this.destroyed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    const nextAspect = w / h;
    const aspectChanged = Math.abs(nextAspect - this.lastAspect) > 0.12;
    this.camera.aspect = nextAspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (aspectChanged) {
      this.lastAspect = nextAspect;
      this.setCameraPreset(this.currentPreset);
    }
  }

  public update(dt: number, elapsed: number): void {
    if (this.destroyed) return;

    if (this.camTransitioning) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camGoalPos.x, 7, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camGoalPos.y, 7, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camGoalPos.z, 7, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camGoalTarget.x, 7, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camGoalTarget.y, 7, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camGoalTarget.z, 7, dt);
      if (this.camera.position.distanceToSquared(this.camGoalPos) < 0.002) {
        this.camTransitioning = false;
      }
    }

    this.handsRig.update(dt, elapsed);
    const liveHandBends = this.handsRig.getActiveStringBends();

    // String vibration, fret depression & bend deflection (100% locked to live finger bend/release!)
    const bendSmooth = 1 - Math.exp(-24 * dt);
    for (let s = 0; s < 6; s++) {
      const amp = this.stringVibrations[s];
      const pressX = this.stringPressFretX[s];
      this.stringBendZ[s] += (liveHandBends[s] - this.stringBendZ[s]) * bendSmooth;
      const bendZ = this.stringBendZ[s];
      const hasBend = Math.abs(bendZ) > 0.002;
      const st = this.stringMeshes[s];
      const pos = st.geo.attributes.position.array as Float32Array;
      const rest = st.rest;

      if (amp > 0.0008 || pressX > -900 || hasBend) {
        const wavePhase = elapsed * this.stringFreqs[s] * Math.PI * 2;
        const capoStartX = this.capoFret > 0 ? this.getFretWireX(this.capoFret) : st.x0;
        const activeStart = pressX > -900 ? Math.max(capoStartX, pressX) : capoStartX;

        for (let k = 0; k < pos.length; k += 3) {
          const x = rest[k];
          let pressDrop = 0;
          if (pressX > -900) {
            const dx = Math.abs(x - pressX);
            if (dx < 0.75) pressDrop = -0.065 * Math.cos((dx / 0.75) * (Math.PI / 2));
          }
          let disp = 0;
          if (amp > 0.0008 && x >= activeStart) {
            const u = Math.max(
              0,
              Math.min(1, (x - activeStart) / Math.max(0.5, st.x1 - activeStart))
            );
            disp = Math.sin(wavePhase) * amp * Math.sin(Math.PI * u);
          }
          let bendOffset = 0;
          if (hasBend && pressX > -900) {
            if (x <= pressX) {
              const frac = Math.max(0, (x - capoStartX) / Math.max(0.25, pressX - capoStartX));
              bendOffset = bendZ * frac;
            } else {
              const frac = Math.max(0, (st.x1 - x) / Math.max(0.25, st.x1 - pressX));
              bendOffset = bendZ * frac;
            }
          }
          pos[k + 1] = rest[k + 1] + pressDrop + disp * 0.4;
          pos[k + 2] = rest[k + 2] + disp + bendOffset;
        }
        st.geo.attributes.position.needsUpdate = true;

        if (amp > 0.0008) {
          st.mat.emissive.setHex(0x14b8a6);
          st.mat.emissiveIntensity = Math.min(0.65, amp * 8);
          this.stringVibrations[s] *= Math.exp(-2.1 * dt);
        } else {
          this.stringVibrations[s] = 0;
          st.mat.emissiveIntensity = 0;
        }
      } else if (st.mat.emissiveIntensity > 0) {
        pos.set(rest);
        st.geo.attributes.position.needsUpdate = true;
        st.mat.emissiveIntensity = 0;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.destroyed = true;
    this.controls.dispose();
    this.handsRig.dispose();
    this.fingerBadgeTextures.forEach((t) => t.dispose());
    this.envRT.dispose();

    this.disposeObjectTree(this.bodyVariantGroup);
    this.guitarGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material.dispose();
        }
      }
    });

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }
}
