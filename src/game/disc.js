import * as THREE from 'three';
import { HALF_ARENA } from './constants.js';

/**
 * Manages throwable Tron Identity Discs that fly forward, bounce off
 * arena walls, derez rival bikes, and boomerang back to the thrower.
 */
export class DiscManager {
  constructor(scene) {
    this.scene = scene;
    this.discs = [];
    this.outerGeo = new THREE.TorusGeometry(0.85, 0.14, 8, 24);
    this.innerGeo = new THREE.TorusGeometry(0.55, 0.08, 6, 20);
  }

  throwDisc(owner) {
    const group = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({ color: owner.colorNum });
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const outer = new THREE.Mesh(this.outerGeo, outerMat);
    outer.rotation.x = Math.PI / 2;
    group.add(outer);

    const inner = new THREE.Mesh(this.innerGeo, innerMat);
    inner.rotation.x = Math.PI / 2;
    group.add(inner);

    const x = owner.x + Math.sin(owner.angle) * 2.2;
    const y = owner.y + 0.9;
    const z = owner.z + Math.cos(owner.angle) * 2.2;
    group.position.set(x, y, z);
    this.scene.add(group);

    this.discs.push({
      owner,
      mesh: group,
      outerMat,
      innerMat,
      x,
      y,
      z,
      vx: Math.sin(owner.angle) * 62,
      vz: Math.cos(owner.angle) * 62,
      age: 0,
      returning: false,
    });
  }

  update(dt, bikes, orbs, onHit, onOrbCollect) {
    for (let i = this.discs.length - 1; i >= 0; i--) {
      const d = this.discs[i];
      if (!d.owner.alive) {
        this._remove(i);
        continue;
      }
      d.age += dt;
      d.mesh.rotation.y += 20 * dt;

      if (d.age > 0.95) {
        d.returning = true;
      }

      if (d.returning && d.owner.alive) {
        const dx = d.owner.x - d.x;
        const dy = d.owner.y + 0.9 - d.y;
        const dz = d.owner.z - d.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.4 || d.age > 2.8) {
          this._remove(i);
          continue;
        }
        d.vx = (dx / dist) * 70;
        d.vz = (dz / dist) * 70;
        d.y += dy * Math.min(1, dt * 8);
      } else {
        if (d.age > 2.4) {
          this._remove(i);
          continue;
        }
        // Soft-homing toward nearest rival within 36 units
        let bestTarget = null;
        let bestDist = 36;
        for (const b of bikes) {
          if (!b.alive || b.id === d.owner.id) continue;
          const dist = Math.hypot(b.x - d.x, b.z - d.z);
          if (dist < bestDist) {
            bestDist = dist;
            bestTarget = b;
          }
        }
        if (bestTarget) {
          const tx = bestTarget.x - d.x;
          const tz = bestTarget.z - d.z;
          const len = Math.hypot(tx, tz) || 1;
          const desiredVx = (tx / len) * 64;
          const desiredVz = (tz / len) * 64;
          d.vx += (desiredVx - d.vx) * Math.min(1, dt * 4.5);
          d.vz += (desiredVz - d.vz) * Math.min(1, dt * 4.5);
        }
      }

      d.x += d.vx * dt;
      d.z += d.vz * dt;

      // Ricochet off arena walls
      if (d.x < -HALF_ARENA + 2 || d.x > HALF_ARENA - 2) {
        d.vx *= -1;
        d.x = Math.max(-HALF_ARENA + 2, Math.min(HALF_ARENA - 2, d.x));
      }
      if (d.z < -HALF_ARENA + 2 || d.z > HALF_ARENA - 2) {
        d.vz *= -1;
        d.z = Math.max(-HALF_ARENA + 2, Math.min(HALF_ARENA - 2, d.z));
      }

      d.mesh.position.set(d.x, d.y, d.z);

      // Collect orbs along disc path
      if (orbs && onOrbCollect) {
        for (let k = orbs.length - 1; k >= 0; k--) {
          const orb = orbs[k];
          if (Math.hypot(orb.x - d.x, orb.z - d.z) < 3.4) {
            onOrbCollect(orb, k, d.owner);
          }
        }
      }

      // Hit rival bikes OR slice rival light-ribbons
      for (const b of bikes) {
        if (!b.alive || b.id === d.owner.id) continue;
        if (Math.abs(b.y + 0.8 - d.y) > 2.6) continue;
        if (Math.hypot(b.x - d.x, b.z - d.z) < 3.2) {
          onHit(b, d.owner);
          d.returning = true;
          break;
        }
        // Slice rival's light-ribbon if disc passes through it
        if (!d.returning && b.trailPoints.length > 6) {
          for (let t = 0; t < b.trailPoints.length; t += 2) {
            const pt = b.trailPoints[t];
            if (Math.hypot(pt.x - d.x, pt.z - d.z) < 2.2) {
              b.maxTrailPoints = Math.max(12, b.maxTrailPoints - 6);
              while (b.trailPoints.length > b.maxTrailPoints) b.trailPoints.shift();
              b._rebuildTrailGeometry();
              d.owner.grow(4);
              break;
            }
          }
        }
      }
    }
  }

  _remove(idx) {
    const d = this.discs[idx];
    this.scene.remove(d.mesh);
    d.outerMat.dispose();
    d.innerMat.dispose();
    this.discs.splice(idx, 1);
  }

  clearAll() {
    for (let i = this.discs.length - 1; i >= 0; i--) {
      this._remove(i);
    }
  }
}
