import * as THREE from 'three';

/**
 * Handles neon shard explosions and holographic neon skull popups
 * when a light-cycle derezzes.
 */
export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.holograms = [];
    this.geo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
    this.skullTex = this._createNeonSkullTexture();
  }

  _createNeonSkullTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');

    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 14;

    // Stylized geometric neon skull
    ctx.beginPath();
    ctx.arc(64, 52, 32, Math.PI * 0.82, Math.PI * 0.18, false);
    ctx.lineTo(86, 86);
    ctx.lineTo(78, 104);
    ctx.lineTo(50, 104);
    ctx.lineTo(42, 86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing eye sockets
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(50, 56, 7.5, 0, Math.PI * 2);
    ctx.arc(78, 56, 7.5, 0, Math.PI * 2);
    ctx.fill();

    // Nose & teeth slits
    ctx.beginPath();
    ctx.moveTo(64, 66);
    ctx.lineTo(59, 76);
    ctx.lineTo(69, 76);
    ctx.closePath();
    ctx.fill();

    ctx.lineWidth = 4;
    for (const tx of [55, 64, 73]) {
      ctx.beginPath();
      ctx.moveTo(tx, 90);
      ctx.lineTo(tx, 104);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  spawnExplosion(x, y, z, colorNum, count = 28) {
    const mat = new THREE.MeshBasicMaterial({ color: colorNum });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.position.set(x, y + 0.6, z);
      const speed = 8 + Math.random() * 18;
      const theta = Math.random() * Math.PI * 2;
      const up = 4 + Math.random() * 14;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(theta) * speed,
        vy: up,
        vz: Math.sin(theta) * speed,
        life: 0.7 + Math.random() * 0.5,
        maxLife: 1.2,
      });
    }
  }

  spawnSkullHologram(x, y, z, colorNum) {
    const mat = new THREE.SpriteMaterial({
      map: this.skullTex,
      color: colorNum,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y + 2.2, z);
    sprite.scale.set(3.5, 3.5, 1);
    this.scene.add(sprite);
    this.holograms.push({
      sprite,
      mat,
      life: 1.15,
      maxLife: 1.15,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 28 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.2, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 8 * dt;
      p.mesh.rotation.y += 6 * dt;
      const s = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
    }

    for (let i = this.holograms.length - 1; i >= 0; i--) {
      const h = this.holograms[i];
      h.life -= dt;
      if (h.life <= 0) {
        this.scene.remove(h.sprite);
        h.mat.dispose();
        this.holograms.splice(i, 1);
        continue;
      }
      const t = 1 - h.life / h.maxLife;
      h.sprite.position.y += 6.5 * dt;
      const pop = 3.5 + Math.sin(Math.min(1, t * 3) * Math.PI * 0.5) * 3.0;
      h.sprite.scale.set(pop, pop, 1);
      h.mat.opacity = Math.max(0, 1 - t * t);
    }
  }
}
