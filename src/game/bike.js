import * as THREE from 'three';
import {
  BASE_SPEED,
  BOOST_SPEED,
  GRAVITY,
  JUMP_VELOCITY,
  PAD_BOOST_SPEED,
  TRAIL_HEIGHT,
  TRAIL_SAMPLE_DIST,
  TURN_SPEED,
} from './constants.js';

/**
 * Represents a 3D Tron Light-Cycle with dynamic 3D light-ribbon trail,
 * ramp/jump physics, and boost energy.
 */
export class LightCycle {
  constructor(scene, id, name, colorObj, isPlayer = false) {
    this.scene = scene;
    this.id = id;
    this.name = name;
    this.colorHex = colorObj.hex;
    this.colorNum = colorObj.num;
    this.isPlayer = isPlayer;

    this.alive = false;
    this.kills = 0;
    this.maxTrailPoints = 24;
    this.peakLength = 18;

    // Physics state
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vy = 0;
    this.angle = 0; // 0 = +Z, or let's use sin(angle), cos(angle)
    this.grounded = true;

    // Boost & Jump state
    this.boostEnergy = 100;
    this.padBoostTimer = 0;
    this.isBoosting = false;
    this.jumpCooldown = 0;
    this.flyBoostTimer = 0;
    this.isFlyBoosting = false;
    this.driftCharge = 0;
    this.driftDir = 0;
    this.isDrifting = false;
    this.driftSlip = 0;
    this.stuntType = null; // 'roll' | 'flip' | null
    this.stuntDir = 1;
    this.stuntAngle = 0;

    // Light-ribbon trail state (finite Snake.io-style length)
    this.trailPoints = []; // [{ x, y, z }] for 3D ribbon & collision
    this.maxTrailPoints = 24;

    this.mesh = this._createBikeMesh();
    this.scene.add(this.mesh);

    this.trailMesh = this._createTrailMesh();
    this.scene.add(this.trailMesh);

    this.trailCoreMesh = this._createTrailCoreMesh();
    this.scene.add(this.trailCoreMesh);
  }

  _createBikeMesh() {
    const outer = new THREE.Group();
    const group = new THREE.Group();
    this.visualGroup = group;
    outer.add(group);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x131e33,
      metalness: 0.78,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x05070c,
      roughness: 0.5,
      metalness: 0.65,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x0b0e14,
      roughness: 0.72,
      metalness: 0.25,
    });
    const neonMat = new THREE.MeshBasicMaterial({ color: this.colorNum });

    // 1. Sculpted curved Tron: Legacy side-profile fuselage (ExtrudeGeometry)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.45, 0.38);
    hullShape.quadraticCurveTo(-1.35, 1.02, -0.78, 0.96); // rear wheel arch
    hullShape.quadraticCurveTo(-0.32, 0.78, 0.08, 0.68); // rider saddle dip
    hullShape.quadraticCurveTo(0.55, 0.86, 0.92, 1.05); // sleek front windshield cowling
    hullShape.quadraticCurveTo(1.52, 1.02, 1.58, 0.42); // front wheel arch nose
    hullShape.lineTo(1.22, 0.24);
    hullShape.lineTo(-1.22, 0.24);
    hullShape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.58,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 4,
    });
    // Rotate so shape X -> +Z (forward) and depth Z -> centered along X
    hullGeo.center();
    hullGeo.rotateY(-Math.PI / 2);
    const hullMesh = new THREE.Mesh(hullGeo, bodyMat);
    hullMesh.position.set(0, 0.64, 0.05);
    hullMesh.castShadow = true;
    group.add(hullMesh);

    // 2. Glowing side intake ribs & aerodynamic trim strips
    for (const sx of [-0.39, 0.39]) {
      const sideStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 1.85), neonMat);
      sideStrip.position.set(sx, 0.56, 0.05);
      group.add(sideStrip);

      const archStrip = new THREE.Mesh(
        new THREE.TorusGeometry(0.52, 0.025, 6, 16, Math.PI * 0.75),
        neonMat
      );
      archStrip.rotation.y = Math.PI / 2;
      archStrip.rotation.z = 0.35;
      archStrip.position.set(sx * 0.92, 0.54, 1.15);
      group.add(archStrip);
    }

    // 3. Articulated futuristic rider leaning forward into the cockpit
    const riderGrp = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.48, 6, 12), carbonMat);
    torso.rotation.x = Math.PI / 2 - 0.42;
    torso.position.set(0, 0.98, -0.05);
    torso.castShadow = true;
    riderGrp.add(torso);

    // Glowing suit spine line
    const suitSpine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.52), neonMat);
    suitSpine.rotation.x = -0.42;
    suitSpine.position.set(0, 1.07, -0.06);
    riderGrp.add(suitSpine);

    // Sleek aerodynamic helmet + curved neon visor
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 16), bodyMat);
    helmet.scale.set(0.92, 0.95, 1.18);
    helmet.position.set(0, 1.24, 0.32);
    helmet.castShadow = true;
    riderGrp.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.028, 6, 16, Math.PI * 0.85),
      neonMat
    );
    visor.rotation.x = Math.PI / 2;
    visor.rotation.z = -Math.PI * 0.42;
    visor.position.set(0, 1.23, 0.36);
    riderGrp.add(visor);

    // Arms reaching forward to handlebars + legs tucked along hull
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.42, 4, 8), carbonMat);
      arm.rotation.x = Math.PI / 2 - 0.15;
      arm.rotation.z = sx * 0.22;
      arm.position.set(sx * 0.21, 1.0, 0.36);
      riderGrp.add(arm);

      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.46, 4, 8), carbonMat);
      leg.rotation.x = Math.PI / 2 + 0.35;
      leg.position.set(sx * 0.24, 0.66, -0.25);
      riderGrp.add(leg);
    }
    group.add(riderGrp);

    // Mounted Identity Disc on rider's back (visible when ready to throw)
    if (this.isPlayer) {
      this.backDisc = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 20), neonMat);
      this.backDisc.rotation.x = Math.PI / 2 - 0.42;
      this.backDisc.position.set(0, 1.12, -0.14);
      group.add(this.backDisc);
    }

    // 4. Realistic Hubless Light-Wheels (dark tire tread + neon inner rim + spinning spokes)
    this.wheels = [];
    const tireGeo = new THREE.TorusGeometry(0.52, 0.11, 12, 32);
    const neonRimGeo = new THREE.TorusGeometry(0.41, 0.045, 8, 28);
    const hubRingGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.28, 20, 1, true);
    const spokeGeo = new THREE.BoxGeometry(0.22, 0.06, 0.72);

    for (const wz of [1.18, -1.16]) {
      const wheelGrp = new THREE.Group();
      wheelGrp.position.set(0, 0.52, wz);

      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = true;
      wheelGrp.add(tire);

      for (const sideX of [-0.09, 0.09]) {
        const rim = new THREE.Mesh(neonRimGeo, neonMat);
        rim.rotation.y = Math.PI / 2;
        rim.position.x = sideX;
        wheelGrp.add(rim);
      }

      const hub = new THREE.Mesh(hubRingGeo, carbonMat);
      hub.rotation.z = Math.PI / 2;
      wheelGrp.add(hub);

      const spoke = new THREE.Mesh(spokeGeo, neonMat);
      wheelGrp.add(spoke);

      group.add(wheelGrp);
      this.wheels.push(wheelGrp);
    }

    // 5. Rear thruster glow (scales on boost)
    this.thruster = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.95, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    this.thruster.rotation.x = -Math.PI / 2;
    this.thruster.position.set(0, 0.52, -1.78);
    group.add(this.thruster);

    // Dynamic neon underglow light for the player bike
    if (this.isPlayer) {
      const light = new THREE.PointLight(this.colorNum, 3.2, 20, 1.5);
      light.position.set(0, 1.5, 0.2);
      group.add(light);
    } else {
      // Floating neon nameplate & chevron above rival bikes for effortless visibility
      const label = this._createLabelSprite(this.name, this.colorHex);
      label.position.set(0, 2.9, 0);
      outer.add(label);
    }

    return outer;
  }

  _createLabelSprite(text, colorHex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.font = 'bold 26px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 10;
    ctx.fillStyle = colorHex;
    ctx.fillText(text, 128, 24);

    // Downward pointer chevron
    ctx.beginPath();
    ctx.moveTo(118, 44);
    ctx.lineTo(138, 44);
    ctx.lineTo(128, 56);
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(7.5, 1.9, 1);
    return sprite;
  }

  _createTrailMesh() {
    const geo = new THREE.BufferGeometry();
    const mat = new THREE.MeshBasicMaterial({
      color: this.colorNum,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }

  _createTrailCoreMesh() {
    const geo = new THREE.BufferGeometry();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }

  spawn(x, z, angle) {
    this.x = x;
    this.y = 0;
    this.z = z;
    this.vy = 0;
    this.angle = angle;
    this.grounded = true;
    this.alive = true;
    this.boostEnergy = 100;
    this.padBoostTimer = 0;
    this.flyBoostTimer = 0;
    this.isFlyBoosting = false;
    this.driftCharge = 0;
    this.driftDir = 0;
    this.isDrifting = false;
    this.driftSlip = 0;
    this.maxTrailPoints = 24;
    this.peakLength = this.getLengthMeters();
    this.clearTrail();
    this.trailPoints.push({ x: this.x, y: this.y, z: this.z });

    this.mesh.visible = true;
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.set(0, this.angle, 0);
  }

  clearTrail() {
    this.trailPoints = [];
    this.trailMesh.geometry.dispose();
    this.trailMesh.geometry = new THREE.BufferGeometry();
    if (this.trailCoreMesh) {
      this.trailCoreMesh.geometry.dispose();
      this.trailCoreMesh.geometry = new THREE.BufferGeometry();
    }
  }

  grow(pointsAmount) {
    this.maxTrailPoints = Math.min(240, this.maxTrailPoints + pointsAmount);
    const len = this.getLengthMeters();
    if (len > this.peakLength) this.peakLength = len;
  }

  getLengthMeters() {
    return Math.round(this.maxTrailPoints * TRAIL_SAMPLE_DIST);
  }

  derez() {
    this.alive = false;
    this.mesh.visible = false;
    this.clearTrail();
  }

  jump(steerInput = 0) {
    if (!this.alive || !this.grounded || this.jumpCooldown > 0) return false;
    this.vy = JUMP_VELOCITY;
    this.grounded = false;
    this.jumpCooldown = 0.65;
    this.flyBoostTimer = 2.0; // up to 2s of mid-air fly boost while holding jump
    this.stuntAngle = 0;
    if (steerInput !== 0) {
      this.stuntType = 'roll';
      this.stuntDir = -Math.sign(steerInput);
    } else {
      this.stuntType = 'flip';
      this.stuntDir = -1; // backflip
    }
    return true;
  }

  update(dt, steerInput, wantBoost, playground, wantFlyBoost = false) {
    if (!this.alive) return null;

    if (this.jumpCooldown > 0) {
      this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    }

    // 1. Steering + Arcade Drift Physics & Mini-Turbo
    if (this.grounded && steerInput !== 0) {
      if (this.driftDir === Math.sign(steerInput)) {
        this.driftCharge = Math.min(1.2, this.driftCharge + dt);
      } else {
        this.driftDir = Math.sign(steerInput);
        this.driftCharge = dt;
      }
      this.isDrifting = this.driftCharge > 0.28;
    } else {
      if (this.grounded && this.driftCharge >= 0.55) {
        // Release drift -> Mini-Turbo burst!
        this.padBoostTimer = Math.max(this.padBoostTimer, 0.7);
        this.boostEnergy = Math.min(100, this.boostEnergy + 14);
      }
      this.driftCharge = 0;
      this.driftDir = 0;
      this.isDrifting = false;
    }

    const turnMult = this.isDrifting ? 1.24 : 1.0;
    this.angle += steerInput * TURN_SPEED * turnMult * dt;

    const targetSlip = this.isDrifting ? steerInput * 0.26 : 0;
    this.driftSlip += (targetSlip - this.driftSlip) * Math.min(1, dt * 10);

    // 2. Speed, Turbo Boost & 2s Mid-Air Fly Boost
    if (this.padBoostTimer > 0) {
      this.padBoostTimer = Math.max(0, this.padBoostTimer - dt);
    }

    this.isFlyBoosting =
      !this.grounded && wantFlyBoost && this.flyBoostTimer > 0 && this.vy < 11;
    if (this.isFlyBoosting) {
      this.flyBoostTimer = Math.max(0, this.flyBoostTimer - dt);
    }

    let speed = BASE_SPEED;
    this.isBoosting = false;

    if (this.padBoostTimer > 0 || this.isFlyBoosting) {
      speed = PAD_BOOST_SPEED;
      this.isBoosting = true;
    } else if (wantBoost && this.boostEnergy > 4) {
      speed = BOOST_SPEED;
      this.isBoosting = true;
      this.boostEnergy = Math.max(0, this.boostEnergy - 38 * dt);
    } else {
      this.boostEnergy = Math.min(100, this.boostEnergy + 18 * dt);
    }

    // 3. Horizontal movement
    const vx = Math.sin(this.angle) * speed;
    const vz = Math.cos(this.angle) * speed;
    this.x += vx * dt;
    this.z += vz * dt;

    // 4. Vertical / Ramp / Jump + Fly Boost physics
    const groundY = playground.getGroundHeight(this.x, this.z, this.y);
    if (this.y > groundY + 0.05 || this.vy > 0) {
      if (this.isFlyBoosting) {
        // Hover-glide thrust: counteracts gravity so bike soars forward for up to 2s
        this.vy = Math.min(4.5, this.vy + 18 * dt);
        if (this.vy < -0.5) this.vy = -0.5;
      } else {
        this.vy -= GRAVITY * dt;
      }
      this.y += this.vy * dt;
      if (this.y <= groundY) {
        this.y = groundY;
        this.vy = 0;
        this.grounded = true;
        this.isFlyBoosting = false;
        this.flyBoostTimer = 0;
        this.stuntType = null;
        this.stuntAngle = 0;
      } else {
        this.grounded = false;
      }
    } else {
      // Climbing ramp or staying on surface
      const prevY = this.y;
      this.y = groundY;
      this.grounded = true;
      // Launch upward slightly if coming off a rising ramp at high speed
      const slopeVy = (groundY - prevY) / Math.max(dt, 0.001);
      if (slopeVy > 1.5) {
        this._lastRampVy = Math.min(slopeVy * 0.85, 16);
      } else if (this._lastRampVy && groundY < prevY - 0.1) {
        this.vy = this._lastRampVy;
        this._lastRampVy = 0;
        this.grounded = false;
      } else {
        this._lastRampVy = 0;
      }
    }

    // Boost pad check
    if (playground.checkBoostPad(this.x, this.z, this.y)) {
      this.padBoostTimer = 1.25;
      this.boostEnergy = Math.min(100, this.boostEnergy + 35);
    }

    // 5. Update bike mesh transform + banking tilt + drift slip + mid-air stunts
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.angle + this.driftSlip;

    if (!this.grounded && this.stuntType) {
      this.stuntAngle += 7.2 * dt;
      if (this.stuntAngle >= Math.PI * 2) {
        this.stuntAngle = Math.PI * 2;
      }
      if (this.stuntType === 'roll') {
        this.visualGroup.rotation.z = this.stuntAngle * this.stuntDir;
        this.visualGroup.rotation.x = 0;
      } else {
        this.visualGroup.rotation.x = this.stuntAngle * this.stuntDir;
        this.visualGroup.rotation.z = 0;
      }
    } else {
      const targetBank = -steerInput * (this.isDrifting ? 0.62 : 0.4);
      this.visualGroup.rotation.z +=
        (targetBank - this.visualGroup.rotation.z) * Math.min(1, dt * 12);

      const targetPitch = !this.grounded
        ? Math.max(-0.45, Math.min(0.45, -this.vy * 0.028))
        : 0;
      this.visualGroup.rotation.x +=
        (targetPitch - this.visualGroup.rotation.x) * Math.min(1, dt * 10);
    }

    if (this.wheels) {
      for (const w of this.wheels) {
        w.rotation.x += speed * dt * 1.4;
      }
    }

    if (this.backDisc) {
      this.backDisc.rotation.z += 3.5 * dt;
    }

    if (this.thruster) {
      const targetScale = this.isBoosting ? 1.85 : 0.75;
      this.thruster.scale.set(
        this.isBoosting ? 1.25 : 0.85,
        targetScale,
        this.isBoosting ? 1.25 : 0.85
      );
    }

    // 6. Finite 3D Light-Ribbon Trail (Snake.io + Tron)
    if (this.trailPoints.length === 0) {
      this.trailPoints.push({ x: this.x, y: this.y, z: this.z });
    } else {
      const last = this.trailPoints[this.trailPoints.length - 1];
      const dist = Math.hypot(this.x - last.x, this.y - last.y, this.z - last.z);
      if (dist >= TRAIL_SAMPLE_DIST) {
        this.trailPoints.push({ x: this.x, y: this.y, z: this.z });
        while (this.trailPoints.length > this.maxTrailPoints) {
          this.trailPoints.shift();
        }
        this._rebuildTrailGeometry();
      }
    }

    const obs = playground.checkObstacleCollision(this.x, this.z, this.y);
    return { obstacleHit: obs };
  }

  _rebuildTrailGeometry() {
    const pts = this.trailPoints;
    if (pts.length < 2) return;

    const vertCount = pts.length * 2;
    const positions = new Float32Array(vertCount * 3);
    const indices = [];

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      // Bottom vertex
      positions[i * 6 + 0] = p.x;
      positions[i * 6 + 1] = p.y + 0.06;
      positions[i * 6 + 2] = p.z;
      // Top vertex
      positions[i * 6 + 3] = p.x;
      positions[i * 6 + 4] = p.y + TRAIL_HEIGHT;
      positions[i * 6 + 5] = p.z;

      if (i < pts.length - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.trailMesh.geometry.dispose();
    this.trailMesh.geometry = geo;

    // White-hot top edge ribbon core
    const corePos = new Float32Array(vertCount * 3);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      corePos[i * 6 + 0] = p.x;
      corePos[i * 6 + 1] = p.y + TRAIL_HEIGHT - 0.14;
      corePos[i * 6 + 2] = p.z;
      corePos[i * 6 + 3] = p.x;
      corePos[i * 6 + 4] = p.y + TRAIL_HEIGHT;
      corePos[i * 6 + 5] = p.z;
    }
    const coreGeo = new THREE.BufferGeometry();
    coreGeo.setAttribute('position', new THREE.BufferAttribute(corePos, 3));
    coreGeo.setIndex(indices);
    this.trailCoreMesh.geometry.dispose();
    this.trailCoreMesh.geometry = coreGeo;
  }

  applyRemoteState(s) {
    this.x = s.x;
    this.y = s.y;
    this.z = s.z;
    this.angle = s.angle;
    this.isBoosting = Boolean(s.isBoosting);
    this.grounded = Boolean(s.grounded);
    this.maxTrailPoints = s.maxTrailPoints || 24;
    this.alive = Boolean(s.alive);
    this.kills = s.kills || 0;
    this.mesh.visible = this.alive;

    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.angle;

    if (!this.grounded && s.stuntType) {
      if (s.stuntType === 'roll') {
        this.visualGroup.rotation.z = (s.stuntAngle || 0) * (s.stuntDir || 1);
        this.visualGroup.rotation.x = 0;
      } else {
        this.visualGroup.rotation.x = (s.stuntAngle || 0) * (s.stuntDir || -1);
        this.visualGroup.rotation.z = 0;
      }
    } else {
      this.visualGroup.rotation.x = 0;
      this.visualGroup.rotation.z = 0;
    }

    if (this.wheels) {
      for (const w of this.wheels) {
        w.rotation.x += speed * dt * 1.4;
      }
    }

    if (this.backDisc) {
      this.backDisc.rotation.z += 3.5 * dt;
    }

    if (this.thruster) {
      const targetScale = this.isBoosting ? 1.85 : 0.75;
      this.thruster.scale.set(
        this.isBoosting ? 1.25 : 0.85,
        targetScale,
        this.isBoosting ? 1.25 : 0.85
      );
    }

    if (Array.isArray(s.trailPoints)) {
      this.trailPoints = s.trailPoints;
      this._rebuildTrailGeometry();
    }
  }
}
