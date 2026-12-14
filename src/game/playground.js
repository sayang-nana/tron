import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { ARENA_SIZE, HALF_ARENA } from './constants.js';

/**
 * Defines and renders the 3D Tron Playground:
 * - Dark reflective floor with glowing grid lines
 * - Perimeter energy walls
 * - Elevated sky-bridges with approach ramps
 * - Central stunt jump ramps
 * - Glowing neon pillars & speed boost pads
 */
export class Playground {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.ramps = [];
    this.platforms = [];
    this.pillars = [];
    this.boostPads = [];
    this.padMeshes = [];
    this.sweepers = [];
    this.recognizers = [];
    this.strikes = [];
    this.safeRadius = HALF_ARENA;
    this.ringActive = false;

    this._buildFloor();
    this._buildWalls();
    this._buildStructures();
    this._buildPillars();
    this._buildBoostPads();
    this._buildSweepers();
    this._buildRecognizers();
    this._buildEliminationRing();
    this._buildSkyline();

    scene.add(this.group);
  }

  _buildFloor() {
    // 1. Real-time planar mirror reflector underneath for Tron Legacy wet-obsidian reflections
    const mirrorGeo = new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE);
    const mirror = new Reflector(mirrorGeo, {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x09101c,
    });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = -0.02;
    this.group.add(mirror);

    // 2. Semi-transparent dark obsidian grid overlay (keeps reflections subtle)
    const texCanvas = document.createElement('canvas');
    texCanvas.width = 512;
    texCanvas.height = 512;
    const ctx = texCanvas.getContext('2d');
    ctx.fillStyle = 'rgba(3, 7, 17, 0.88)';
    ctx.fillRect(0, 0, 512, 512);

    // Minor grid lines
    ctx.strokeStyle = 'rgba(0, 140, 200, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Major glowing tile border
    ctx.strokeStyle = 'rgba(0, 220, 245, 0.34)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 512, 512);

    const gridTex = new THREE.CanvasTexture(texCanvas);
    gridTex.wrapS = THREE.RepeatWrapping;
    gridTex.wrapT = THREE.RepeatWrapping;
    gridTex.repeat.set(45, 45);
    gridTex.anisotropy = 8;

    const floorGeo = new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE);
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      transparent: true,
      roughness: 0.14,
      metalness: 0.85,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Outer danger border on floor
    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(ARENA_SIZE, 0.1, ARENA_SIZE));
    const borderMat = new THREE.LineBasicMaterial({ color: 0x00f3ff });
    const border = new THREE.LineSegments(borderGeo, borderMat);
    border.position.y = 0.05;
    this.group.add(border);
  }

  _buildWalls() {
    const wallHeight = 7;
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x06101f,
      emissive: 0x002640,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.65,
      roughness: 0.25,
      metalness: 0.8,
    });

    const trimMat = new THREE.MeshBasicMaterial({ color: 0x00f3ff });

    const configs = [
      { x: 0, z: -HALF_ARENA, w: ARENA_SIZE, d: 1.5 },
      { x: 0, z: HALF_ARENA, w: ARENA_SIZE, d: 1.5 },
      { x: -HALF_ARENA, z: 0, w: 1.5, d: ARENA_SIZE },
      { x: HALF_ARENA, z: 0, w: 1.5, d: ARENA_SIZE },
    ];

    for (const c of configs) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(c.w, wallHeight, c.d), wallMat);
      mesh.position.set(c.x, wallHeight / 2, c.z);
      this.group.add(mesh);

      const topTrim = new THREE.Mesh(
        new THREE.BoxGeometry(c.w, 0.25, c.d + 0.1),
        trimMat
      );
      topTrim.position.set(c.x, wallHeight, c.z);
      this.group.add(topTrim);
    }
  }

  _buildStructures() {
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x091326,
      roughness: 0.35,
      metalness: 0.75,
    });

    // 1. West Sky-Bridge (x = -76) with North & South ramps
    this._addPlatform(-76, 0, 16, 68, 6.2, 0x00f3ff, deckMat);
    this._addRamp(-76, -50, 16, 32, 0, 6.2, '+z', 0x00f3ff, deckMat);
    this._addRamp(-76, 50, 16, 32, 0, 6.2, '-z', 0x00f3ff, deckMat);

    // 2. East Sky-Bridge (x = 76) with North & South ramps
    this._addPlatform(76, 0, 16, 68, 6.2, 0xff00aa, deckMat);
    this._addRamp(76, -50, 16, 32, 0, 6.2, '+z', 0xff00aa, deckMat);
    this._addRamp(76, 50, 16, 32, 0, 6.2, '-z', 0xff00aa, deckMat);

    // 3. North & South Sky-Bridges (z = ±105, East-West)
    this._addPlatform(0, -105, 68, 16, 6.2, 0xa855f7, deckMat);
    this._addRamp(-50, -105, 32, 16, 0, 6.2, '+x', 0xa855f7, deckMat);
    this._addRamp(50, -105, 32, 16, 0, 6.2, '-x', 0xa855f7, deckMat);

    this._addPlatform(0, 105, 68, 16, 6.2, 0xffaa00, deckMat);
    this._addRamp(-50, 105, 32, 16, 0, 6.2, '+x', 0xffaa00, deckMat);
    this._addRamp(50, 105, 32, 16, 0, 6.2, '-x', 0xffaa00, deckMat);

    // 4. Central Stunt Jump Ramps (facing each other across center gap)
    this._addRamp(0, -28, 16, 22, 0, 5.5, '+z', 0x39ff14, deckMat);
    this._addRamp(0, 28, 16, 22, 0, 5.5, '-z', 0x39ff14, deckMat);

    // 5. Crazy Sky-High Mega-Ramps (launch to y = 13.5m across the arena!)
    this._addRamp(-118, -118, 18, 30, 0, 13.5, '+z', 0x00f3ff, deckMat);
    this._addRamp(118, 118, 18, 30, 0, 13.5, '-z', 0xff00aa, deckMat);
    this._addRamp(-118, 118, 30, 18, 0, 13.5, '+x', 0x39ff14, deckMat);
    this._addRamp(118, -118, 30, 18, 0, 13.5, '-x', 0xffaa00, deckMat);

    // 6. Center High-Deck Sky-Platform (land at y = 11m!)
    this._addPlatform(0, 0, 22, 22, 11.0, 0x39ff14, deckMat);
  }

  _addPlatform(x, z, w, d, y, glowColor, mat) {
    this.platforms.push({ x, z, w, d, y });

    const thickness = 0.7;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, thickness, d), mat);
    mesh.position.set(x, y - thickness / 2, z);
    this.group.add(mesh);

    // Neon edge rails
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.05, thickness + 0.05, d + 0.05));
    const edgeMat = new THREE.LineBasicMaterial({ color: glowColor });
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    edges.position.copy(mesh.position);
    this.group.add(edges);
  }

  _addRamp(x, z, w, d, yLow, yHigh, dir, glowColor, mat) {
    this.ramps.push({ x, z, w, d, yLow, yHigh, dir });

    const length = dir === '+z' || dir === '-z' ? d : w;
    const width = dir === '+z' || dir === '-z' ? w : d;
    const height = yHigh - yLow;
    const slopeLen = Math.hypot(length, height);
    const angle = Math.atan2(height, length);

    const thickness = 0.5;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, thickness, slopeLen), mat);
    mesh.position.set(x, (yLow + yHigh) / 2 - thickness / 2, z);

    if (dir === '+z') mesh.rotation.x = -angle;
    else if (dir === '-z') mesh.rotation.x = angle;
    else if (dir === '+x') {
      mesh.rotation.y = Math.PI / 2;
      mesh.rotation.x = -angle;
    } else if (dir === '-x') {
      mesh.rotation.y = Math.PI / 2;
      mesh.rotation.x = angle;
    }

    this.group.add(mesh);

    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(width + 0.04, thickness + 0.04, slopeLen));
    const edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: glowColor }));
    edges.position.copy(mesh.position);
    edges.rotation.copy(mesh.rotation);
    this.group.add(edges);
  }

  _buildPillars() {
    const pillarPositions = [
      { x: -36, z: -62, r: 3.5, h: 16, color: 0x00f3ff },
      { x: 36, z: -62, r: 3.5, h: 16, color: 0xff00aa },
      { x: -36, z: 62, r: 3.5, h: 16, color: 0xff00aa },
      { x: 36, z: 62, r: 3.5, h: 16, color: 0x00f3ff },
      { x: -132, z: -110, r: 4.0, h: 18, color: 0xa855f7 },
      { x: 132, z: -110, r: 4.0, h: 18, color: 0xa855f7 },
      { x: -132, z: 110, r: 4.0, h: 18, color: 0x39ff14 },
      { x: 132, z: 110, r: 4.0, h: 18, color: 0x39ff14 },
    ];

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x070d1c,
      roughness: 0.3,
      metalness: 0.85,
    });

    for (const p of pillarPositions) {
      this.pillars.push(p);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.h, 8), bodyMat);
      mesh.position.set(p.x, p.h / 2, p.z);
      this.group.add(mesh);

      // Glowing rings
      const ringMat = new THREE.MeshBasicMaterial({ color: p.color });
      for (const ry of [0.6, p.h * 0.5, p.h - 0.5]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(p.r + 0.12, 0.14, 8, 24), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(p.x, ry, p.z);
        this.group.add(ring);
      }
    }
  }

  _buildBoostPads() {
    const pads = [
      { x: 0, z: -56, y: 0, w: 7, d: 9 },
      { x: 0, z: 56, y: 0, w: 7, d: 9 },
      { x: -76, z: 0, y: 6.2, w: 7, d: 9 },
      { x: 76, z: 0, y: 6.2, w: 7, d: 9 },
      { x: 0, z: -105, y: 6.2, w: 9, d: 7 },
      { x: 0, z: 105, y: 6.2, w: 9, d: 7 },
      { x: -125, z: -55, y: 0, w: 8, d: 8 },
      { x: 125, z: 55, y: 0, w: 8, d: 8 },
      { x: -125, z: 55, y: 0, w: 8, d: 8 },
      { x: 125, z: -55, y: 0, w: 8, d: 8 },
    ];

    for (const pad of pads) {
      this.boostPads.push(pad);
      const geo = new THREE.PlaneGeometry(pad.w, pad.d);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x39ff14,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(pad.x, pad.y + 0.08, pad.z);
      this.group.add(mesh);
      this.padMeshes.push(mesh);
    }
  }

  _buildSweepers() {
    const configs = [
      { x: 0, z: -145, len: 32, speed: 1.05, phase: 0 },
      { x: 0, z: 145, len: 32, speed: -1.05, phase: Math.PI / 2 },
      { x: -135, z: 0, len: 32, speed: 1.15, phase: Math.PI / 4 },
      { x: 135, z: 0, len: 32, speed: -1.15, phase: (3 * Math.PI) / 4 },
    ];

    const hubMat = new THREE.MeshStandardMaterial({
      color: 0x12060c,
      roughness: 0.25,
      metalness: 0.85,
    });
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });

    for (const c of configs) {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 2.2, 12), hubMat);
      hub.position.set(c.x, 1.1, c.z);
      this.group.add(hub);

      const hubRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.14, 8, 20), laserMat);
      hubRing.rotation.x = Math.PI / 2;
      hubRing.position.set(c.x, 1.6, c.z);
      this.group.add(hubRing);

      // Rotating laser bar (spans -len/2 to +len/2 along local X)
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, c.len, 8), laserMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.set(c.x, 0.95, c.z);
      this.group.add(beam);

      this.sweepers.push({
        x: c.x,
        z: c.z,
        halfLen: c.len / 2,
        speed: c.speed,
        phase: c.phase,
        angle: c.phase,
        mesh: beam,
      });
    }
  }

  _buildRecognizers() {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x060b16,
      roughness: 0.3,
      metalness: 0.85,
    });
    const trimMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xff2a55,
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const configs = [
      { radius: 85, speed: 0.14, phase: 0 },
      { radius: 120, speed: -0.1, phase: Math.PI },
      { radius: 50, speed: 0.22, phase: Math.PI * 0.5 },
    ];

    for (const c of configs) {
      const grp = new THREE.Group();
      // Iconic U-shaped Recognizer silhouette
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(26, 3.5, 5), bodyMat);
      topBar.position.y = 11;
      grp.add(topBar);

      const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(4.5, 14, 5), bodyMat);
      leftLeg.position.set(-10.5, 4, 0);
      grp.add(leftLeg);

      const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(4.5, 14, 5), bodyMat);
      rightLeg.position.set(10.5, 4, 0);
      grp.add(rightLeg);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.7, 5.2), trimMat);
      visor.position.y = 11;
      grp.add(visor);

      const scanCone = new THREE.Mesh(new THREE.ConeGeometry(16, 40, 12, 1, true), beamMat);
      scanCone.position.y = -18;
      grp.add(scanCone);

      grp.position.set(Math.cos(c.phase) * c.radius, 42, Math.sin(c.phase) * c.radius);
      this.group.add(grp);
      this.recognizers.push({
        mesh: grp,
        radius: c.radius,
        speed: c.speed,
        phase: c.phase,
      });
    }
  }

  _buildEliminationRing() {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff1e4d,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    // Tall crimson energy cylinder that shrinks inward
    this.elimWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 24, 48, 1, true),
      ringMat
    );
    this.elimWall.position.y = 12;
    this.elimWall.scale.set(HALF_ARENA * 1.4, 1, HALF_ARENA * 1.4);
    this.group.add(this.elimWall);

    const floorRingMat = new THREE.MeshBasicMaterial({
      color: 0xff2a55,
      side: THREE.DoubleSide,
    });
    this.elimFloorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1.0, 64),
      floorRingMat
    );
    this.elimFloorRing.rotation.x = -Math.PI / 2;
    this.elimFloorRing.position.y = 0.12;
    this.elimFloorRing.scale.setScalar(HALF_ARENA * 1.4);
    this.group.add(this.elimFloorRing);
  }

  resetEliminationRing() {
    this.safeRadius = HALF_ARENA * 1.35;
    this.ringActive = false;
    this.elimWall.scale.set(this.safeRadius, 1, this.safeRadius);
    this.elimFloorRing.scale.setScalar(this.safeRadius);
  }

  shrinkEliminationRing(dt, elapsed) {
    // Starts closing after 14s, shrinks down to 52m radius
    if (elapsed > 14 && this.safeRadius > 52) {
      this.ringActive = true;
      this.safeRadius = Math.max(52, this.safeRadius - 2.6 * dt);
      this.elimWall.scale.set(this.safeRadius, 1, this.safeRadius);
      this.elimFloorRing.scale.setScalar(this.safeRadius);
    }
  }

  isOutsideSafeRing(x, z) {
    return Math.hypot(x, z) > this.safeRadius;
  }

  _buildSkyline() {
    // Starfield / digital particle sky dome
    const starCount = 700;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 340 + Math.random() * 80;
      starPos[i * 3 + 0] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 10;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x66ccff,
      size: 1.4,
      transparent: true,
      opacity: 0.65,
    });
    this.group.add(new THREE.Points(starGeo, starMat));

    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x050a16,
      roughness: 0.35,
      metalness: 0.85,
    });
    const stripColors = [0x00f3ff, 0xff00aa, 0x39ff14, 0xa855f7];

    for (let i = 0; i < 44; i++) {
      const angle = (i / 44) * Math.PI * 2;
      const dist = 225 + (i % 3) * 24;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const h = 34 + (i % 5) * 18;
      const w = 10 + (i % 3) * 5;

      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), towerMat);
      tower.position.set(x, h / 2 - 2, z);
      this.group.add(tower);

      const stripMat = new THREE.MeshBasicMaterial({
        color: stripColors[i % stripColors.length],
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.4, w + 0.2), stripMat);
      strip.position.set(x, h - 3, z);
      this.group.add(strip);
    }
  }

  update(time) {
    for (let i = 0; i < this.padMeshes.length; i++) {
      this.padMeshes[i].material.opacity = 0.45 + 0.35 * Math.sin(time * 6 + i);
    }
    for (const s of this.sweepers) {
      s.angle = s.phase + time * s.speed;
      s.mesh.rotation.y = s.angle;
    }
    for (const r of this.recognizers) {
      const a = r.phase + time * r.speed;
      r.mesh.position.x = Math.cos(a) * r.radius;
      r.mesh.position.z = Math.sin(a) * r.radius;
      r.mesh.rotation.y = -a;
    }

    // Animate active Recognizer orbital laser strikes
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const st = this.strikes[i];
      st.age += 0.016;
      const t = st.age / st.duration;
      if (t >= 1) {
        this.group.remove(st.group);
        st.mats.forEach((m) => m.dispose());
        this.strikes.splice(i, 1);
        continue;
      }
      const fade = 1 - t;
      st.coreMat.opacity = fade;
      st.outerMat.opacity = fade * 0.75;
      st.ringMat.opacity = fade * 0.9;
      const beamScale = 1 + (1 - fade) * 0.6;
      st.beamGroup.scale.set(beamScale, 1, beamScale);
      const ringScale = 1 + t * 18;
      st.ring.scale.set(ringScale, ringScale, 1);
    }
  }

  triggerRecognizerStrike(x, y, z) {
    const group = new THREE.Group();
    const beamGroup = new THREE.Group();

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff1e4d,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff2a55,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 55, 12), coreMat);
    core.position.set(x, y + 27.5, z);
    beamGroup.add(core);

    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.4, 55, 16), outerMat);
    outer.position.set(x, y + 27.5, z);
    beamGroup.add(outer);

    group.add(beamGroup);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.4, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.15, z);
    group.add(ring);

    this.group.add(group);
    this.strikes.push({
      group,
      beamGroup,
      ring,
      coreMat,
      outerMat,
      ringMat,
      mats: [coreMat, outerMat, ringMat],
      age: 0,
      duration: 0.9,
    });
  }

  /**
   * Returns the highest valid surface below (or slightly above for ramp climbing) currentY.
   */
  getGroundHeight(x, z, currentY) {
    let groundY = 0;

    for (const p of this.platforms) {
      if (
        Math.abs(x - p.x) <= p.w / 2 &&
        Math.abs(z - p.z) <= p.d / 2 &&
        currentY >= p.y - 1.2
      ) {
        if (p.y > groundY) groundY = p.y;
      }
    }

    for (const r of this.ramps) {
      if (Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2) {
        let t = 0;
        if (r.dir === '+z') t = (z - (r.z - r.d / 2)) / r.d;
        else if (r.dir === '-z') t = ((r.z + r.d / 2) - z) / r.d;
        else if (r.dir === '+x') t = (x - (r.x - r.w / 2)) / r.w;
        else if (r.dir === '-x') t = ((r.x + r.w / 2) - x) / r.w;

        t = Math.max(0, Math.min(1, t));
        const rampY = r.yLow + t * (r.yHigh - r.yLow);
        if (currentY >= rampY - 1.5 && rampY > groundY) {
          groundY = rampY;
        }
      }
    }

    return groundY;
  }

  checkObstacleCollision(x, z, y) {
    const margin = 1.2;
    if (
      x < -HALF_ARENA + margin ||
      x > HALF_ARENA - margin ||
      z < -HALF_ARENA + margin ||
      z > HALF_ARENA - margin
    ) {
      return 'ARENA BARRIER';
    }

    for (const p of this.pillars) {
      if (y < p.h) {
        const dist = Math.hypot(x - p.x, z - p.z);
        if (dist < p.r + 0.9) return 'NEON PILLAR';
      }
    }

    // Rotating laser sweepers (can be jumped over if y >= 1.65)
    if (y < 1.65) {
      for (const s of this.sweepers) {
        const dx = x - s.x;
        const dz = z - s.z;
        if (Math.hypot(dx, dz) < 2.2) return 'LASER HUB';
        // Project point onto laser line direction (cos(angle), -sin(angle))
        const dirX = Math.cos(s.angle);
        const dirZ = -Math.sin(s.angle);
        const along = dx * dirX + dz * dirZ;
        if (Math.abs(along) <= s.halfLen) {
          const perp = Math.abs(-dx * dirZ + dz * dirX);
          if (perp < 0.95) return 'LASER SWEEPER';
        }
      }
    }

    return null;
  }

  checkBoostPad(x, z, y) {
    for (const pad of this.boostPads) {
      if (
        Math.abs(y - pad.y) < 1.2 &&
        Math.abs(x - pad.x) <= pad.w / 2 &&
        Math.abs(z - pad.z) <= pad.d / 2
      ) {
        return true;
      }
    }
    return false;
  }

  isInsideScanBeam(x, z) {
    for (const r of this.recognizers) {
      const dist = Math.hypot(x - r.mesh.position.x, z - r.mesh.position.z);
      if (dist < 16) return true;
    }
    return false;
  }
}
