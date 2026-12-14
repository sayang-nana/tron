import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import {
  ARENA_SIZE,
  BOT_NAMES,
  HALF_ARENA,
  NEON_PALETTE,
  TRAIL_HEIGHT,
} from './constants.js';
import { Playground } from './playground.js';
import { OrbManager } from './orbs.js';
import { LightCycle } from './bike.js';
import { BotController } from './botAI.js';
import { ParticleSystem } from './particles.js';
import { SoundEngine } from './audio.js';
import { NetworkClient } from './net.js';
import { DiscManager } from './disc.js';

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.hud = document.getElementById('hud');
    this.overlay = document.getElementById('overlay');
    this.playBtn = document.getElementById('play-btn');
    this.joinBtn = document.getElementById('join-btn');
    this.hudInviteBtn = document.getElementById('hud-invite-btn');
    this.nameInput = document.getElementById('player-name-input');
    this.roomInput = document.getElementById('room-code-input');
    this.mpError = document.getElementById('mp-error');
    this.deathStats = document.getElementById('death-stats');
    this.killFeed = document.getElementById('kill-feed');
    this.statusBanner = document.getElementById('status-banner');
    this.skullConfirm = document.getElementById('skull-confirm');
    this.skullLabel = document.getElementById('skull-label');
    this.discCard = document.getElementById('disc-card');
    this.discStatus = document.getElementById('disc-status');
    this.minimap = document.getElementById('minimap');
    this.minimapCtx = this.minimap.getContext('2d');

    this.selectedColorIdx = 0;
    this._setupColorPicker();
    this._setupScene();
    this._setupInput();

    this.playground = new Playground(this.scene);
    this.orbs = new OrbManager(this.scene, this.playground);
    this.discs = new DiscManager(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.sound = new SoundEngine();

    this.bikes = [];
    this.bots = [];
    this.remoteBikes = new Map();
    this.player = null;
    this.isMultiplayer = false;
    this.netSendAccum = 0;
    this.running = false;
    this.derezCamTimer = 0;
    this.pendingDeathReason = '';
    this.survivalTime = 0;
    this.leapCooldown = 0;
    this.wasGrounded = true;
    this.streakTimer = 0;
    this.streakCount = 0;
    this.bannerTimer = 0;
    this.discCooldown = 0;
    this.slowMoTimer = 0;
    this.scanLockTimer = 0;
    this.shakeTimer = 0;
    this.outRingTimer = 0;
    this.hudAccum = 0;
    this.survivalTime = 0;
    this.leapCooldown = 0;
    this.wasGrounded = true;
    this.streakTimer = 0;
    this.streakCount = 0;
    this.bannerTimer = 0;
    this.discCooldown = 0;
    this.slowMoTimer = 0;
    this.scanLockTimer = 0;
    this.shakeTimer = 0;
    this.outRingTimer = 0;
    this.clock = new THREE.Clock();

    this.net = new NetworkClient({
      onMessage: (msg) => this._onNetMessage(msg),
      onDisconnect: () => this._onNetDisconnect(),
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('room')) {
      this.roomInput.value = params.get('room').toUpperCase();
    }

    this.playBtn.addEventListener('click', () => this.startGame('solo'));
    this.joinBtn.addEventListener('click', () => this.startGame('multi'));
    this.hudInviteBtn.addEventListener('click', () => this._copyInviteLink());

    this._initDemoBackdrop();
    this._animate();
  }

  _copyInviteLink() {
    const code = (this.net.room || this.roomInput.value || 'GRID').toUpperCase();
    const url = `${window.location.origin}/?room=${encodeURIComponent(code)}`;
    navigator.clipboard?.writeText(url);
    const prev = this.hudInviteBtn.textContent;
    this.hudInviteBtn.textContent = 'LINK COPIED!';
    setTimeout(() => {
      this.hudInviteBtn.textContent = prev;
    }, 1800);
  }

  _setupColorPicker() {
    const container = document.getElementById('color-options');
    NEON_PALETTE.forEach((c, idx) => {
      const btn = document.createElement('button');
      btn.className = 'color-swatch' + (idx === 0 ? ' active' : '');
      btn.style.background = c.hex;
      btn.style.boxShadow = `0 0 14px ${c.hex}`;
      btn.title = c.name;
      btn.addEventListener('click', () => {
        this.selectedColorIdx = idx;
        container.querySelectorAll('.color-swatch').forEach((el, i) => {
          el.classList.toggle('active', i === idx);
        });
      });
      container.appendChild(btn);
    });
  }

  _setupScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03060f);
    this.scene.fog = new THREE.FogExp2(0x03060f, 0.0032);

    this.camera = new THREE.PerspectiveCamera(
      68,
      window.innerWidth / window.innerHeight,
      0.1,
      650
    );
    this.camera.position.set(0, 35, 70);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Post-processing Neon Bloom (balanced so dark grid stays crisp)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.42, // strength
      0.32, // radius
      0.46 // threshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Lighting
    const hemi = new THREE.HemisphereLight(0x3a6fa8, 0x060b16, 1.35);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0x99d6ff, 2.0);
    dirLight.position.set(70, 120, 60);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(512, 512);
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 360;
    const d = 180;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    this.scene.add(dirLight);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _setupInput() {
    this.keys = {};
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
    window.addEventListener('contextmenu', (e) => {
      if (this.running) {
        e.preventDefault();
        this._tryThrowDisc();
      }
    });
  }

  _tryThrowDisc() {
    if (!this.running || !this.player || !this.player.alive) return;
    if (this.discCooldown > 0) return;
    this.discCooldown = 3.0;
    this.discs.throwDisc(this.player);
    this.sound.playDiscThrow();
  }

  _initDemoBackdrop() {
    this.camera.position.set(0, 48, 88);
    this.camera.lookAt(0, 0, 0);
  }

  _clearEntities() {
    for (const b of this.bikes) {
      this.scene.remove(b.mesh);
      this.scene.remove(b.trailMesh);
      if (b.trailCoreMesh) this.scene.remove(b.trailCoreMesh);
    }
    this.bikes = [];
    this.bots = [];
    this.remoteBikes.clear();
    this.discs.clearAll();
    this.orbs.clearAll();
    this.playground.resetEliminationRing();
  }

  async startGame(mode = 'solo') {
    this.sound.init();
    this.mpError.classList.add('hidden');

    if (mode === 'multi') {
      const roomCode = (this.roomInput.value || 'GRID').trim().toUpperCase();
      const playerName = (this.nameInput.value || 'RUNNER').trim().toUpperCase();

      if (this.net.connected && this.net.room === roomCode && this.player) {
        // Respawn in existing room
        this.overlay.classList.add('hidden');
        this.hud.classList.remove('hidden');
        this.deathStats.classList.add('hidden');
        this.running = true;
        this.derezCamTimer = 0;
        this.survivalTime = 0;
        this._spawnBikeSafe(this.player);
        this.net.send({ type: 'respawn' });
        return;
      }

      this.net.disconnect();
      this._clearEntities();
      this.joinBtn.disabled = true;
      this.joinBtn.textContent = 'CONNECTING...';

      try {
        const welcome = await this.net.connect(roomCode, playerName, this.selectedColorIdx);
        this.isMultiplayer = true;
        this.orbs.syncServerOrbs(welcome.orbs);

        const playerColor = NEON_PALETTE[this.selectedColorIdx];
        this.player = new LightCycle(this.scene, welcome.playerId, playerName, playerColor, true);
        this.bikes.push(this.player);
        this._spawnBikeSafe(this.player);

        for (const rp of welcome.players) {
          this._spawnRemotePlayer(rp);
        }

        this.hudInviteBtn.classList.remove('hidden');
        this.hudInviteBtn.textContent = `ROOM: ${welcome.room} (COPY LINK)`;
        this._pushKillFeed(`Joined room ${welcome.room}`, '#00f3ff');
      } catch (err) {
        this.mpError.textContent = `${err.message}. Start server with "npm run server".`;
        this.mpError.classList.remove('hidden');
        this.joinBtn.disabled = false;
        this.joinBtn.textContent = 'JOIN ROOM';
        return;
      }

      this.joinBtn.disabled = false;
      this.joinBtn.textContent = 'JOIN ROOM';
    } else {
      this.net.disconnect();
      this.isMultiplayer = false;
      this.hudInviteBtn.classList.add('hidden');
      this._clearEntities();

      const playerName = (this.nameInput.value || 'YOU').trim().toUpperCase();
      const playerColor = NEON_PALETTE[this.selectedColorIdx];
      this.player = new LightCycle(this.scene, 1, playerName, playerColor, true);
      this.bikes.push(this.player);
      this._spawnBikeSafe(this.player);

      const botColors = NEON_PALETTE.filter((_, i) => i !== this.selectedColorIdx);
      for (let i = 0; i < 11; i++) {
        const id = i + 2;
        const color = botColors[i % botColors.length];
        const botBike = new LightCycle(this.scene, id, BOT_NAMES[i], color, false);
        this.bikes.push(botBike);
        this._spawnBikeSafe(botBike);
        this.bots.push({
          bike: botBike,
          ai: new BotController(botBike),
          respawnTimer: 0,
        });
      }
    }

    this.overlay.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.deathStats.classList.add('hidden');
    this.killFeed.innerHTML = '';

    this.running = true;
    this.derezCamTimer = 0;
    this.pendingDeathReason = '';
    this.statusBanner.classList.add('hidden');
    this.statusBanner.classList.remove('derez');
    this.survivalTime = 0;
  }

  _spawnRemotePlayer(rp) {
    if (this.remoteBikes.has(rp.id)) return;
    const color = NEON_PALETTE[(rp.colorIdx || 0) % NEON_PALETTE.length];
    const bike = new LightCycle(this.scene, rp.id, rp.name, color, false);
    bike.applyRemoteState(rp);
    this.bikes.push(bike);
    this.remoteBikes.set(rp.id, bike);
  }

  _onNetMessage(msg) {
    if (msg.type === 'player_join') {
      this._spawnRemotePlayer(msg.player);
      this._pushKillFeed(`${msg.player.name} entered the Grid`, '#39ff14');
    } else if (msg.type === 'player_state') {
      const bike = this.remoteBikes.get(msg.id);
      if (bike) bike.applyRemoteState(msg);
    } else if (msg.type === 'player_leave') {
      const bike = this.remoteBikes.get(msg.id);
      if (bike) {
        this._pushKillFeed(`${bike.name} disconnected`, bike.colorHex);
        this.scene.remove(bike.mesh);
        this.scene.remove(bike.trailMesh);
        if (bike.trailCoreMesh) this.scene.remove(bike.trailCoreMesh);
        this.remoteBikes.delete(msg.id);
        this.bikes = this.bikes.filter((b) => b.id !== msg.id);
      }
    } else if (msg.type === 'orb_sync') {
      this.orbs.removeById(msg.removedId);
      for (const o of msg.added || []) this.orbs.addServerOrb(o);
    } else if (msg.type === 'derez') {
      const victim = this.bikes.find((b) => b.id === msg.victimId);
      const killer = msg.killerId ? this.bikes.find((b) => b.id === msg.killerId) : null;
      if (victim && !victim.isPlayer && victim.alive) {
        this.particles.spawnExplosion(victim.x, victim.y, victim.z, victim.colorNum, 32);
    this.particles.spawnSkullHologram(victim.x, victim.y, victim.z, victim.colorNum);
        victim.derez();
        if (killer) {
          killer.kills += 1;
          this._pushKillFeed(`${killer.name} derezzed ${victim.name}`, killer.colorHex);
        } else {
          this._pushKillFeed(`${victim.name} hit ${msg.reason}`, victim.colorHex);
        }
      }
      for (const o of msg.megaOrbs || []) this.orbs.addServerOrb(o);
    } else if (msg.type === 'player_respawn') {
      const bike = this.remoteBikes.get(msg.id);
      if (bike) {
        bike.alive = true;
        bike.mesh.visible = true;
      }
    }
  }

  _onNetDisconnect() {
    if (this.isMultiplayer && this.running) {
      this._pushKillFeed('Disconnected from room server', '#ff2a55');
    }
  }

  _spawnBikeSafe(bike) {
    let sx = 0;
    let sz = 0;
    for (let attempt = 0; attempt < 25; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 50 + Math.random() * 105;
      sx = Math.max(-HALF_ARENA + 16, Math.min(HALF_ARENA - 16, Math.cos(angle) * radius));
      sz = Math.max(-HALF_ARENA + 16, Math.min(HALF_ARENA - 16, Math.sin(angle) * radius));

      if (this.playground.checkObstacleCollision(sx, sz, 0)) continue;
      if (this.player && this.player.alive && bike.id !== this.player.id) {
        if (Math.hypot(sx - this.player.x, sz - this.player.z) < 28) continue;
      }
      break;
    }

    const facing = Math.atan2(-sx, -sz); // face roughly inward
    bike.spawn(sx, sz, facing);
  }

  _getPlayerInput() {
    let steer = 0;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) steer += 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) steer -= 1;
    const boost = Boolean(
      this.keys['ShiftLeft'] ||
      this.keys['ShiftRight'] ||
      this.keys['KeyW'] ||
      this.keys['ArrowUp']
    );
    const jump = Boolean(this.keys['Space']);
    return { steer, boost, jump };
  }

  _handleDerez(victim, killer, reason) {
    if (!victim.alive) return;
    if (this.isMultiplayer && !victim.isPlayer) return;

    this.particles.spawnExplosion(victim.x, victim.y, victim.z, victim.colorNum, 32);
    this.particles.spawnSkullHologram(victim.x, victim.y, victim.z, victim.colorNum);
    if (this.isMultiplayer && victim.isPlayer) {
      this.net.send({
        type: 'derez',
        killerId: killer ? killer.id : null,
        reason,
        colorNum: victim.colorNum,
      });
    } else {
      this.orbs.spawnDropTrail(victim.trailPoints, victim.colorNum);
    }
    victim.derez();

    if (killer && killer.id !== victim.id) {
      killer.kills += 1;
      killer.grow(10);
      killer.boostEnergy = Math.min(100, killer.boostEnergy + 50);
      if (killer.isPlayer) {
        this.slowMoTimer = 0.28;
        this.streakCount = this.streakTimer > 0 ? this.streakCount + 1 : 1;
        this.streakTimer = 9.0;
        this.sound.playReward();
        this._showSkullConfirm(victim.name);

        let label = `DEREZZED ${victim.name}! +8m`;
        if (this.streakCount === 2) {
          killer.grow(4);
          killer.boostEnergy = 100;
          this.discCooldown = 0;
          label = `2x DOUBLE DEREZ! +10m & DISC READY`;
        } else if (this.streakCount === 3) {
          killer.grow(10);
          killer.boostEnergy = 100;
          killer.padBoostTimer = Math.max(killer.padBoostTimer, 2.5);
          this.discCooldown = 0;
          label = `3x KILLING SPREE! +15m & OVERDRIVE`;
        } else if (this.streakCount >= 4) {
          killer.grow(16);
          killer.boostEnergy = 100;
          killer.padBoostTimer = Math.max(killer.padBoostTimer, 4.0);
          this.discCooldown = 0;
          this.orbs.spawnSingleApex(killer.x, killer.y, killer.z);
          label = `${this.streakCount}x UNSTOPPABLE! +20m & APEX ORB`;
        }
        this._showRewardBanner(label);
      }
      this._pushKillFeed(`${killer.name} derezzed ${victim.name}`, killer.colorHex);
    } else {
      this._pushKillFeed(`${victim.name} hit ${reason}`, victim.colorHex);
    }

    if (victim.isPlayer) {
      this.sound.playDerez();
      this.sound.updateEngine(false, false, 0);
      this.running = false;
      this.derezCamTimer = 1.45;
      this.pendingDeathReason = killer
        ? `HIT ${killer.name}'S LIGHT-RIBBON`
        : `CRASHED INTO ${reason}`;
      this.statusBanner.textContent = `DEREZZED: ${this.pendingDeathReason}`;
      this.statusBanner.classList.remove('hidden');
      this.statusBanner.classList.add('derez');
    }
  }

  _showSkullConfirm(name) {
    this.skullLabel.textContent = `ELIMINATED ${name}`;
    this.skullConfirm.classList.remove('hidden');
    clearTimeout(this._skullTimeout);
    this._skullTimeout = setTimeout(() => {
      this.skullConfirm.classList.add('hidden');
    }, 1200);
  }

  _showRewardBanner(text) {
    if (!this.running) return;
    this.statusBanner.textContent = text;
    this.statusBanner.classList.remove('hidden', 'derez');
    this.bannerTimer = 1.6;
  }

  _pushKillFeed(text, colorHex) {
    const el = document.createElement('div');
    el.className = 'kill-msg';
    el.style.borderLeftColor = colorHex;
    el.textContent = text;
    this.killFeed.prepend(el);
    setTimeout(() => el.remove(), 3500);
  }

  _showGameOver(reason) {
    this.hud.classList.add('hidden');
    this.overlay.classList.remove('hidden');
    this.deathStats.classList.remove('hidden');
    document.getElementById('death-reason').textContent = reason;
    document.getElementById('final-territory').textContent = `${this.player.peakLength}m`;
    document.getElementById('final-kills').textContent = String(this.player.kills);
    document.getElementById('final-time').textContent = `${Math.floor(this.survivalTime)}s`;
    this.playBtn.textContent = 'RE-ENTER THE GRID';
  }

  _checkTrailCollisions() {
    for (const bike of this.bikes) {
      if (!bike.alive) continue;

      for (const other of this.bikes) {
        // Crossing your own light-ribbon is safe; hitting an opponent's derezzes YOU (Tron + Snake.io)
        if (bike.id === other.id) continue;
        if (!other.alive || other.trailPoints.length < 2) continue;

        for (let i = 0; i < other.trailPoints.length; i++) {
          const pt = other.trailPoints[i];
          const dist = Math.hypot(bike.x - pt.x, bike.z - pt.z);
          if (dist < 1.35) {
            // Vertical check: jumping over a trail on a ramp/air is safe AND rewards Trail Leap!
            if (bike.y > pt.y + TRAIL_HEIGHT + 0.25) {
              if (bike.isPlayer && this.leapCooldown <= 0) {
                this.leapCooldown = 1.1;
                bike.grow(6);
                bike.boostEnergy = Math.min(100, bike.boostEnergy + 30);
                this.sound.playReward();
                this._showRewardBanner('TRAIL LEAP! +5m & TURBO');
              }
              continue;
            }
            if (bike.y + 0.9 < pt.y) continue;
            this._handleDerez(bike, other, 'LIGHT-RIBBON');
            break;
          }
        }
      }
    }
  }

  _updateCamera(dt) {
    if (!this.player || !this.player.alive) return;

    const p = this.player;
    const distBack = p.isBoosting ? 16.5 : 14.5;
    const heightUp = 8.4;

    const targetX = p.x - Math.sin(p.angle) * distBack;
    const targetZ = p.z - Math.cos(p.angle) * distBack;
    const targetY = p.y + heightUp;

    const lerp = Math.min(1, dt * 8.5);
    this.camera.position.x += (targetX - this.camera.position.x) * lerp;
    this.camera.position.y += (targetY - this.camera.position.y) * lerp;
    this.camera.position.z += (targetZ - this.camera.position.z) * lerp;

    const lookAheadX = p.x + Math.sin(p.angle) * 10;
    const lookAheadZ = p.z + Math.cos(p.angle) * 10;
    this.camera.lookAt(lookAheadX, p.y + 1.2, lookAheadZ);

    // Dynamic FOV kick + subtle boost vibration
    const targetFov = p.isBoosting ? 82 : 68;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 7);
      this.camera.updateProjectionMatrix();
    }
    if (p.isBoosting) {
      this.camera.position.x += (Math.random() - 0.5) * 0.14;
      this.camera.position.y += (Math.random() - 0.5) * 0.14;
    }
  }

  _updateHUD() {
    if (!this.player) return;

    const len = this.player.getLengthMeters();
    document.getElementById('stat-territory').textContent = `${len}m`;
    document.getElementById('stat-kills').textContent = String(this.player.kills);
    document.getElementById('stat-altitude').textContent = `${Math.round(this.player.y)}m`;
    document.getElementById('boost-bar-fill').style.width = `${this.player.boostEnergy}%`;

    const discReady = this.discCooldown <= 0;
    this.discCard.classList.toggle('ready', discReady);
    this.discStatus.textContent = discReady ? 'READY' : `${this.discCooldown.toFixed(1)}s`;
    if (this.player.backDisc) {
      this.player.backDisc.visible = discReady;
    }

    // Leaderboard
    const sorted = [...this.bikes]
      .filter((b) => b.alive)
      .map((b) => ({
        name: b.name,
        color: b.colorHex,
        len: b.getLengthMeters(),
      }))
      .sort((a, b) => b.len - a.len);

    const lb = document.getElementById('leaderboard-list');
    lb.innerHTML = sorted
      .map(
        (item) => `
        <div class="lb-row">
          <div class="lb-name">
            <span class="lb-dot" style="background:${item.color};color:${item.color}"></span>
            <span>${item.name}</span>
          </div>
          <span>${item.len}m</span>
        </div>`
      )
      .join('');

    // Minimap
    const ctx = this.minimapCtx;
    const size = this.minimap.width;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(4, 10, 22, 0.92)';
    ctx.fillRect(0, 0, size, size);

    // Draw orbs as tiny dots
    ctx.fillStyle = 'rgba(0, 243, 255, 0.45)';
    for (const orb of this.orbs.orbs) {
      const ox = ((orb.x + HALF_ARENA) / ARENA_SIZE) * size;
      const oz = ((orb.z + HALF_ARENA) / ARENA_SIZE) * size;
      ctx.fillRect(ox - 1, oz - 1, orb.isMega ? 3 : 1.5, orb.isMega ? 3 : 1.5);
    }

    // Draw shrinking Elimination Ring on minimap
    if (this.playground.safeRadius < HALF_ARENA * 1.3) {
      ctx.strokeStyle = '#ff2a55';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(
        size / 2,
        size / 2,
        (this.playground.safeRadius / ARENA_SIZE) * size,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    // Draw bike trails & dots
    for (const b of this.bikes) {
      if (!b.alive) continue;
      if (b.trailPoints.length > 1) {
        ctx.strokeStyle = b.colorHex;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < b.trailPoints.length; i += 2) {
          const pt = b.trailPoints[i];
          const tx = ((pt.x + HALF_ARENA) / ARENA_SIZE) * size;
          const tz = ((pt.z + HALF_ARENA) / ARENA_SIZE) * size;
          if (i === 0) ctx.moveTo(tx, tz);
          else ctx.lineTo(tx, tz);
        }
        ctx.stroke();
      }
      const mx = ((b.x + HALF_ARENA) / ARENA_SIZE) * size;
      const mz = ((b.z + HALF_ARENA) / ARENA_SIZE) * size;
      ctx.fillStyle = b.isPlayer ? '#ffffff' : b.colorHex;
      ctx.beginPath();
      ctx.arc(mx, mz, b.isPlayer ? 4 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const rawDt = Math.min(this.clock.getDelta(), 0.05);
    const timeScale = this.slowMoTimer > 0 ? 0.3 : 1.0;
    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
    const dt = rawDt * timeScale;
    const elapsed = this.clock.elapsedTime;

    this.playground.update(elapsed);
    this.particles.update(dt);

    if (this.running) {
      this.survivalTime += dt;
      this.playground.shrinkEliminationRing(dt, this.survivalTime);
      if (this.discCooldown > 0) this.discCooldown = Math.max(0, this.discCooldown - rawDt);
      if (this.leapCooldown > 0) this.leapCooldown -= dt;
      if (this.streakTimer > 0) this.streakTimer -= dt;
      if (this.bannerTimer > 0) {
        this.bannerTimer -= rawDt;
        if (this.bannerTimer <= 0 && this.running) {
          this.statusBanner.classList.add('hidden');
        }
      }

      // Player update
      if (this.player.alive) {
        const input = this._getPlayerInput();
        if (this.keys['KeyE']) {
          this._tryThrowDisc();
        }
        if (input.jump) {
          this.player.jump(input.steer);
        }
        const wasAir = !this.wasGrounded;
        const res = this.player.update(
          dt,
          input.steer,
          input.boost,
          this.playground,
          input.jump
        );
        if (wasAir && this.player.grounded && this.player.isBoosting) {
          this.player.grow(2);
        }
        if (this.player.isDrifting && Math.random() < 0.45) {
          this.particles.spawnExplosion(
            this.player.x,
            this.player.y + 0.1,
            this.player.z,
            0xffaa00,
            1
          );
        }
        this.wasGrounded = this.player.grounded;
        if (res?.obstacleHit) {
          this._handleDerez(this.player, null, res.obstacleHit);
        } else if (this.playground.isOutsideSafeRing(this.player.x, this.player.z)) {
          this.outRingTimer += dt;
          const rem = Math.max(0, 1.4 - this.outRingTimer).toFixed(1);
          this.statusBanner.textContent = `OUTSIDE SAFE ZONE: ${rem}s — GET IN!`;
          this.statusBanner.classList.remove('hidden');
          this.statusBanner.classList.add('derez');
          this.bannerTimer = 0.2;
          if (this.outRingTimer >= 1.4) {
            this.outRingTimer = 0;
            this._handleDerez(this.player, null, 'ELIMINATION ZONE');
          }
        } else {
          this.outRingTimer = 0;
        }
        if (this.player.alive && this.playground.isInsideScanBeam(this.player.x, this.player.z)) {
          this.scanLockTimer += dt;
          this.player.boostEnergy = Math.max(0, this.player.boostEnergy - 18 * dt);
          const rem = Math.max(0, 1.0 - this.scanLockTimer).toFixed(1);
          this.statusBanner.textContent = `RECOGNIZER LOCK-ON: ${rem}s — BOOST OUT!`;
          this.statusBanner.classList.remove('hidden');
          this.statusBanner.classList.add('derez');
          this.bannerTimer = 0.2;
          if (this.scanLockTimer >= 1.0) {
            this.scanLockTimer = 0;
            this.playground.triggerRecognizerStrike(
              this.player.x,
              this.player.y,
              this.player.z
            );
            this.sound.playLaserStrike();
            this.shakeTimer = 0.55;
            this.particles.spawnExplosion(
              this.player.x,
              this.player.y,
              this.player.z,
              0xff2a55,
              48
            );
            this._handleDerez(this.player, null, 'RECOGNIZER STRIKE');
          }
        } else if (this.scanLockTimer > 0) {
          if (this.scanLockTimer >= 0.45) {
            this.discCooldown = 0;
            this.orbs.spawnSingleApex(this.player.x, this.player.y, this.player.z);
            this.sound.playReward();
            this._showRewardBanner('SCAN EVADED! DISC CHARGED + APEX ORB');
          } else if (this.bannerTimer <= 0.2) {
            this.statusBanner.classList.add('hidden');
            this.statusBanner.classList.remove('derez');
          }
          this.scanLockTimer = 0;
        }
      }

      // Bots update & respawn (solo mode)
      if (!this.isMultiplayer) {
        for (const bot of this.bots) {
          if (!bot.bike.alive) {
            bot.respawnTimer += dt;
            if (bot.respawnTimer >= 2.5) {
              bot.respawnTimer = 0;
              this._spawnBikeSafe(bot.bike);
              bot.ai.resetHome();
            }
            continue;
          }
          const decision = bot.ai.decide(
            dt,
            this.playground,
            this.orbs.orbs,
            this.bikes
          );
          if (decision.jump) {
            bot.bike.jump(decision.steer);
          }
          if (decision.throwDisc) {
            this.discs.throwDisc(bot.bike);
          }
          const res = bot.bike.update(
            dt,
            decision.steer,
            decision.boost,
            this.playground
          );
          if (res?.obstacleHit) {
            this._handleDerez(bot.bike, null, res.obstacleHit);
          } else if (this.playground.isOutsideSafeRing(bot.bike.x, bot.bike.z)) {
            this._handleDerez(bot.bike, null, 'ELIMINATION ZONE');
          }
        }
      }

      this.orbs.update(
        dt,
        elapsed,
        this.bikes,
        (isMega, orbId, isApex) => {
          if (isApex) {
            this.sound.playReward();
            this._showRewardBanner('APEX ORB! +12m & FULL TURBO');
          } else {
            this.sound.playOrb(isMega);
          }
          if (this.isMultiplayer && orbId != null) {
            this.net.send({ type: 'orb_pickup', orbId });
          }
        },
        this.isMultiplayer
      );
      this._checkTrailCollisions();
      this.discs.update(
        dt,
        this.bikes,
        this.orbs.orbs,
        (victim, owner) => {
          this._handleDerez(victim, owner, 'IDENTITY DISC');
        },
        (orb, idx, owner) => {
          owner.grow(orb.value * 4);
          owner.boostEnergy = Math.min(
            100,
            owner.boostEnergy + (orb.isApex ? 100 : orb.isMega ? 25 : 10)
          );
          if (owner.isPlayer) this.sound.playOrb(orb.isMega);
          this.orbs._disposeOrb(orb);
          this.orbs.orbs.splice(idx, 1);
        }
      );

      // Send local player state at ~25Hz in multiplayer
      if (this.isMultiplayer && this.player.alive) {
        this.netSendAccum += dt;
        if (this.netSendAccum >= 0.04) {
          this.netSendAccum = 0;
          this.net.send({
            type: 'state',
            x: this.player.x,
            y: this.player.y,
            z: this.player.z,
            angle: this.player.angle,
            isBoosting: this.player.isBoosting,
            stuntType: this.player.stuntType,
            stuntDir: this.player.stuntDir,
            stuntAngle: this.player.stuntAngle,
            grounded: this.player.grounded,
            maxTrailPoints: this.player.maxTrailPoints,
            trailPoints: this.player.trailPoints,
            alive: this.player.alive,
            kills: this.player.kills,
          });
        }
      }
      this._updateCamera(dt);
      this.hudAccum += dt;
      if (this.hudAccum >= 0.1) {
        this.hudAccum = 0;
        this._updateHUD();
      }
      this.sound.updateEngine(this.player.alive, this.player.isBoosting, this.player.y / 6, dt);
    } else if (this.derezCamTimer > 0) {
      this.derezCamTimer -= dt;
      // Pull camera back gently over the crash site so player sees what happened
      this.camera.position.y += 6 * dt;
      this.camera.lookAt(this.player.x, this.player.y + 0.5, this.player.z);
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const mag = this.shakeTimer * 1.4;
        this.camera.position.x += (Math.random() - 0.5) * mag;
        this.camera.position.y += (Math.random() - 0.5) * mag;
        this.camera.position.z += (Math.random() - 0.5) * mag;
      }
      if (this.derezCamTimer <= 0) {
        this.statusBanner.classList.add('hidden');
        this.statusBanner.classList.remove('derez');
        this._showGameOver(this.pendingDeathReason);
      }
    } else {
      // Gentle orbit camera on menu
      this.camera.position.x = Math.sin(elapsed * 0.12) * 95;
      this.camera.position.z = Math.cos(elapsed * 0.12) * 95;
      this.camera.position.y = 42;
      this.camera.lookAt(0, 2, 0);
    }

    this.composer.render();
  }
}

new Game();
