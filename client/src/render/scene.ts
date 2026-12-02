import * as THREE from 'three';
import { AVATAR_COLORS, LANE_SPACING } from '../../../shared/constants.js';
import type { GameSnapshot, ObstacleKind, PlayerInfo } from '../../../shared/protocol.js';

interface DinoMesh {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  ring: THREE.Mesh;
  targetY: number;
  currentY: number;
  alive: boolean;
}

export class DinoScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private dinos = new Map<number, DinoMesh>();
  private obstacles = new Map<number, THREE.Group>();
  private trackStripes: THREE.Mesh[] = [];
  private clouds: THREE.Group[] = [];
  private currentSpeed = 11;
  private animTime = 0;
  private isPlaying = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9be2ff);
    this.scene.fog = new THREE.Fog(0x9be2ff, 35, 85);

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 150);
    this.frameCamera();

    this.buildLights();
    this.buildEnvironment();

    window.addEventListener('resize', this.onResize);
  }

  private disposeGroup(group: THREE.Group): void {
    const materials = new Set<THREE.Material>();
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((material) => materials.add(material));
      }
    });
    materials.forEach((material) => material.dispose());
    this.scene.remove(group);
  }

  setPlaying(playing: boolean): void {
    this.isPlaying = playing;
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.frameCamera();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private frameCamera(): void {
    if (this.camera.aspect < 0.85) {
      this.camera.position.set(2, 6, -12);
      this.camera.lookAt(0, 1, 4);
    } else {
      this.camera.position.set(6.5, 4.8, -8.5);
      this.camera.lookAt(0, 1, 8);
    }
  }

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xfde68a, 0.85);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.15);
    dir.position.set(12, 22, -10);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 60;
    dir.shadow.camera.left = -16;
    dir.shadow.camera.right = 16;
    dir.shadow.camera.top = 20;
    dir.shadow.camera.bottom = -16;
    this.scene.add(dir);
  }

  private buildEnvironment(): void {
    // Desert sand floor
    const sandGeo = new THREE.PlaneGeometry(200, 200);
    const sandMat = new THREE.MeshLambertMaterial({ color: 0xf6d58e });
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, -0.02, 30);
    sand.receiveShadow = true;
    this.scene.add(sand);

    // Racing track strip
    const trackGeo = new THREE.PlaneGeometry(11, 120);
    const trackMat = new THREE.MeshLambertMaterial({ color: 0xe2b866 });
    const track = new THREE.Mesh(trackGeo, trackMat);
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, -0.005, 30);
    track.receiveShadow = true;
    this.scene.add(track);

    // Scrolling dashed lane markers
    const stripeGeo = new THREE.BoxGeometry(0.18, 0.02, 2.2);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    for (let z = -6; z < 66; z += 6) {
      const m = new THREE.Mesh(stripeGeo, stripeMat);
      m.position.set(0, 0.005, z);
      this.scene.add(m);
      this.trackStripes.push(m);
    }

    // Distant low-poly desert hills
    const hillMat = new THREE.MeshLambertMaterial({ color: 0xd99b52 });
    for (let i = 0; i < 6; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(5 + (i % 3) * 2, 4 + (i % 2) * 3, 5), hillMat);
      cone.position.set(i % 2 === 0 ? -18 - i * 3 : 18 + i * 3, 1.8, 25 + i * 8);
      this.scene.add(cone);
    }

    // Fluffy clouds
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    for (let i = 0; i < 7; i++) {
      const cg = new THREE.Group();
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.4), cloudMat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 1.1), cloudMat);
      b2.position.set(0.6, 0.5, 0);
      cg.add(b1, b2);
      cg.position.set(-16 + i * 6, 9 + (i % 3) * 1.5, 18 + (i % 4) * 12);
      this.scene.add(cg);
      this.clouds.push(cg);
    }
  }

  private createDinoMesh(colorHex: string, isLocal: boolean): DinoMesh {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: colorHex });
    const bellyMat = new THREE.MeshLambertMaterial({ color: 0xfef9c3 });
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyePupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    // Torso
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.65, 0.8), bodyMat);
    body.position.set(0, 0.62, 0);
    body.castShadow = true;
    group.add(body);

    // Belly
    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.45, 0.1), bellyMat);
    belly.position.set(0, 0.56, 0.38);
    group.add(belly);

    // Tail
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.55), bodyMat);
    tail.position.set(0, 0.52, -0.55);
    tail.rotation.x = 0.2;
    tail.castShadow = true;
    group.add(tail);

    // Head + Snout
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.46, 0.56), bodyMat);
    head.position.set(0, 1.12, 0.25);
    head.castShadow = true;
    group.add(head);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.32), bodyMat);
    snout.position.set(0, 1.04, 0.58);
    snout.castShadow = true;
    group.add(snout);

    // Eyes
    for (const side of [-1, 1]) {
      const ew = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.12), eyeWhiteMat);
      ew.position.set(side * 0.26, 1.18, 0.34);
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.06), eyePupilMat);
      ep.position.set(side * 0.265, 1.18, 0.36);
      group.add(ew, ep);
    }

    // Little arms
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.28), bodyMat);
      arm.position.set(side * 0.35, 0.68, 0.35);
      group.add(arm);
    }

    // Legs
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.35, 0.22), bodyMat);
    leftLeg.position.set(-0.17, 0.18, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.35, 0.22), bodyMat);
    rightLeg.position.set(0.17, 0.18, 0);
    rightLeg.castShadow = true;
    group.add(leftLeg, rightLeg);

    // Highlight ring for local player
    const ringGeo = new THREE.RingGeometry(0.5, 0.65, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: isLocal ? 0xfacc15 : 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isLocal ? 0.9 : 0.0,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    group.add(ring);

    this.scene.add(group);
    return { group, leftLeg, rightLeg, ring, targetY: 0, currentY: 0, alive: true };
  }

  private createObstacleMesh(kind: ObstacleKind, trackWidth: number): THREE.Group {
    const group = new THREE.Group();
    const cactusMat = new THREE.MeshLambertMaterial({ color: 0x16a34a });
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x64748b });

    // Place a barrier across the lanes so all dinos jump the same obstacle
    const laneCount = Math.max(1, Math.round(trackWidth / LANE_SPACING));
    const startX = -((laneCount - 1) * LANE_SPACING) / 2;

    for (let i = 0; i < laneCount; i++) {
      const lx = startX + i * LANE_SPACING;
      if (kind === 'rock') {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), rockMat);
        rock.position.set(lx, 0.38, 0);
        rock.scale.set(1.0, 0.85, 0.95);
        rock.castShadow = true;
        group.add(rock);
      } else {
        const h = kind === 'cactus_tall' ? 1.45 : kind === 'cactus_double' ? 1.05 : 0.95;
        const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.42, h, 0.42), cactusMat);
        trunk.position.set(lx, h / 2, 0);
        trunk.castShadow = true;
        group.add(trunk);

        // Cactus arms
        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.35, 0.24), cactusMat);
        armL.position.set(lx - 0.3, h * 0.58, 0);
        const armR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), cactusMat);
        armR.position.set(lx + 0.3, h * 0.48, 0);
        group.add(armL, armR);

        if (kind === 'cactus_double') {
          const trunk2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.8, 0.36), cactusMat);
          trunk2.position.set(lx, 0.4, 0.48);
          trunk2.castShadow = true;
          group.add(trunk2);
        }
      }
    }

    this.scene.add(group);
    return group;
  }

  syncPlayers(players: PlayerInfo[], localId: number): void {
    const activeIds = new Set(players.map((p) => p.id));
    for (const [id, mesh] of this.dinos.entries()) {
      if (!activeIds.has(id)) {
        this.disposeGroup(mesh.group);
        this.dinos.delete(id);
      }
    }

    const total = players.length;
    players.forEach((p, idx) => {
      const laneX = (idx - (total - 1) / 2) * LANE_SPACING;
      let dino = this.dinos.get(p.id);
      if (!dino) {
        const color = AVATAR_COLORS[p.avatar % AVATAR_COLORS.length] ?? '#22c55e';
        dino = this.createDinoMesh(color, p.id === localId);
        this.dinos.set(p.id, dino);
      }
      dino.group.position.x = laneX;
    });
  }

  applySnapshot(snap: GameSnapshot, playerCount: number, immediate = false): void {
    this.isPlaying = true;
    this.currentSpeed = snap.speed;

    for (const d of snap.dinos) {
      const mesh = this.dinos.get(d.id);
      if (mesh) {
        mesh.targetY = d.y;
        if (immediate) mesh.currentY = d.y;
        mesh.alive = d.alive;
      }
    }

    const seenObs = new Set<number>();
    const trackWidth = Math.max(1, playerCount) * LANE_SPACING;
    for (const obs of snap.obstacles) {
      seenObs.add(obs.id);
      let mesh = this.obstacles.get(obs.id);
      if (!mesh) {
        mesh = this.createObstacleMesh(obs.k, trackWidth);
        this.obstacles.set(obs.id, mesh);
      }
      mesh.position.z = obs.z;
    }

    for (const [id, mesh] of this.obstacles.entries()) {
      if (!seenObs.has(id)) {
        this.disposeGroup(mesh);
        this.obstacles.delete(id);
      }
    }
  }

  resetMatch(): void {
    this.isPlaying = false;
    this.currentSpeed = 11;
    for (const mesh of this.obstacles.values()) {
      this.disposeGroup(mesh);
    }
    this.obstacles.clear();
    for (const dino of this.dinos.values()) {
      dino.targetY = 0;
      dino.currentY = 0;
      dino.alive = true;
      dino.group.position.y = 0;
      dino.group.rotation.z = 0;
    }
  }

  render(dt: number): void {
    this.animTime += dt;

    if (this.isPlaying) {
      for (const s of this.trackStripes) {
        s.position.z -= this.currentSpeed * dt;
        if (s.position.z < -8) {
          s.position.z += 72;
        }
      }
    }

    for (const c of this.clouds) {
      c.position.z -= (this.isPlaying ? 1.8 : 0.6) * dt;
      if (c.position.z < -10) {
        c.position.z = 65;
      }
    }

    for (const dino of this.dinos.values()) {
      dino.currentY += (dino.targetY - dino.currentY) * Math.min(1, dt * 22);
      dino.group.position.y = dino.currentY;
      dino.ring.position.y = 0.02 - dino.currentY;

      if (!dino.alive) {
        dino.group.rotation.z += (Math.PI / 2 - dino.group.rotation.z) * Math.min(1, dt * 10);
      } else {
        dino.group.rotation.z = 0;
        if (dino.currentY > 0.08) {
          dino.leftLeg.rotation.x = 0.4;
          dino.rightLeg.rotation.x = -0.3;
        } else if (this.isPlaying) {
          const swing = Math.sin(this.animTime * 18) * 0.65;
          dino.leftLeg.rotation.x = swing;
          dino.rightLeg.rotation.x = -swing;
        } else {
          dino.leftLeg.rotation.x = 0;
          dino.rightLeg.rotation.x = 0;
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
