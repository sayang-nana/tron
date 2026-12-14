import * as THREE from 'three';
import { HALF_ARENA } from './constants.js';

/**
 * Spawns and animates collectible neon Energy Orbs across the 3D playground
 * (floor, sky-bridges, and jump arcs) plus dropped Mega Orbs from derezzed bikes.
 */
export class OrbManager {
  constructor(scene, playground) {
    this.scene = scene;
    this.playground = playground;
    this.orbs = [];

    this.baseGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.megaGeo = new THREE.OctahedronGeometry(0.7, 0);
    this.apexGeo = new THREE.OctahedronGeometry(0.92, 0);

    this.baseCageGeo = new THREE.IcosahedronGeometry(0.75, 0);
    this.megaCageGeo = new THREE.IcosahedronGeometry(1.15, 0);
    this.apexCageGeo = new THREE.IcosahedronGeometry(1.5, 0);

    // Pre-seed 75 arena orbs + 5 Golden Apex Orbs
    for (let i = 0; i < 75; i++) {
      this._spawnRandomOrb();
    }
    this._spawnApexOrbs();
  }

  _spawnApexOrbs() {
    const spots = [
      { x: -76, y: 6.2, z: 0 },
      { x: 76, y: 6.2, z: 0 },
      { x: 0, y: 6.2, z: -105 },
      { x: 0, y: 6.2, z: 105 },
      { x: 0, y: 11.0, z: 0 },
    ];
    for (const s of spots) {
      if (!this.orbs.some((o) => o.isApex && Math.hypot(o.x - s.x, o.z - s.z) < 2)) {
        this._createOrb(s.x, s.y, s.z, 0xffd700, 4, true, null, true);
      }
    }
  }

  spawnSingleApex(x, y, z) {
    this._createOrb(x, y, z, 0xffd700, 4, true, null, true);
  }

  _spawnRandomOrb() {
    let x = 0;
    let z = 0;
    for (let attempt = 0; attempt < 15; attempt++) {
      x = (Math.random() * 2 - 1) * (HALF_ARENA - 10);
      z = (Math.random() * 2 - 1) * (HALF_ARENA - 10);
      if (!this.playground.checkObstacleCollision(x, z, 0)) break;
    }

    // Check if there's an elevated platform/ramp here to place some orbs up high!
    const highY = this.playground.getGroundHeight(x, z, 10);
    const y = highY > 0.5 && Math.random() < 0.7 ? highY : 0;

    const colors = [0x00f3ff, 0x39ff14, 0xff00aa, 0xffaa00];
    const color = colors[Math.floor(Math.random() * colors.length)];
    this._createOrb(x, y, z, color, 1, false);
  }

  _createOrb(x, y, z, colorNum, value, isMega, serverId = null, isApex = false) {
    const group = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const coreGeo = isApex ? this.apexGeo : isMega ? this.megaGeo : this.baseGeo;
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    const cageMat = new THREE.MeshBasicMaterial({
      color: colorNum,
      wireframe: true,
      transparent: true,
      opacity: 0.85,
    });
    const cageGeo = isApex ? this.apexCageGeo : isMega ? this.megaCageGeo : this.baseCageGeo;
    const cage = new THREE.Mesh(cageGeo, cageMat);
    group.add(cage);

    group.position.set(x, y + 0.95, z);
    this.scene.add(group);

    this.orbs.push({
      id: serverId,
      mesh: group,
      coreMat,
      cageMat,
      x,
      baseY: y + 0.95,
      z,
      value,
      isMega,
      isApex,
      phase: Math.random() * Math.PI * 2,
      ttl: isApex ? 22 : isMega ? 12 : 18,
    });
  }

  _disposeOrb(orb) {
    this.scene.remove(orb.mesh);
    orb.coreMat?.dispose();
    orb.cageMat?.dispose();
  }

  syncServerOrbs(serverOrbs) {
    for (const orb of this.orbs) {
      this._disposeOrb(orb);
    }
    this.orbs = [];
    for (const o of serverOrbs) {
      this._createOrb(o.x, o.y, o.z, o.color, o.value, o.isMega, o.id);
    }
  }

  addServerOrb(o) {
    if (this.orbs.some((existing) => existing.id === o.id)) return;
    this._createOrb(o.x, o.y, o.z, o.color, o.value, o.isMega, o.id);
  }

  removeById(id) {
    const idx = this.orbs.findIndex((o) => o.id === id);
    if (idx === -1) return;
    this._disposeOrb(this.orbs[idx]);
    this.orbs.splice(idx, 1);
  }

  spawnDropTrail(points, colorNum) {
    // Drop mega orbs along a derezzed bike's ribbon (every 4th point, capped to prevent clutter)
    for (let i = 0; i < points.length; i += 4) {
      if (this.orbs.length >= 90) {
        const oldestIdx = this.orbs.findIndex((o) => o.isMega && !o.isApex);
        if (oldestIdx !== -1) {
          this._disposeOrb(this.orbs[oldestIdx]);
          this.orbs.splice(oldestIdx, 1);
        } else {
          break;
        }
      }
      const p = points[i];
      this._createOrb(p.x, p.y, p.z, colorNum, 3, true);
    }
  }

  update(dt, time, bikes, onPlayerPickup = null, isMultiplayer = false) {
    // Update orb animation & expire uncollected orbs
    let ambientCount = 0;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      orb.ttl -= dt;
      if (orb.ttl <= 0) {
        this._disposeOrb(orb);
        this.orbs.splice(i, 1);
        continue;
      }
      if (!orb.isMega && !orb.isApex) ambientCount++;
      orb.mesh.rotation.y += 2.4 * dt;
      orb.mesh.position.y = orb.baseY + Math.sin(time * 3.5 + orb.phase) * 0.28;
      // Blink in final 3 seconds before disappearing
      orb.mesh.visible = orb.ttl > 3 ? true : Math.sin(time * 24) > 0;
    }
    if (!isMultiplayer) {
      while (ambientCount < 75) {
        this._spawnRandomOrb();
        ambientCount++;
      }
      if (Math.random() < 0.02) {
        this._spawnApexOrbs();
      }
    }

    // Check bike pickups
    for (const bike of bikes) {
      if (!bike.alive) continue;
      if (isMultiplayer && !bike.isPlayer) continue;
      for (let i = this.orbs.length - 1; i >= 0; i--) {
        const orb = this.orbs[i];
        if (Math.abs(bike.y + 0.6 - orb.baseY) > 2.4) continue;
        const dist = Math.hypot(bike.x - orb.x, bike.z - orb.z);
        if (dist < 2.3) {
          bike.grow(orb.value * 4);
          bike.boostEnergy = Math.min(
            100,
            bike.boostEnergy + (orb.isApex ? 100 : orb.isMega ? 25 : 10)
          );
          if (bike.isPlayer && onPlayerPickup) onPlayerPickup(orb.isMega, orb.id, orb.isApex);
          this._disposeOrb(orb);
          this.orbs.splice(i, 1);
        }
      }
    }
  }

  clearAll() {
    for (const orb of this.orbs) {
      this._disposeOrb(orb);
    }
    this.orbs = [];
    for (let i = 0; i < 75; i++) {
      this._spawnRandomOrb();
    }
    this._spawnApexOrbs();
  }
}
