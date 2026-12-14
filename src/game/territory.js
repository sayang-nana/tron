import * as THREE from 'three';
import { ARENA_SIZE, CELL_SIZE, GRID_SIZE, HALF_ARENA } from './constants.js';

/**
 * Manages the 100x100 Paper.io territory grid and renders it as a glowing
 * neon texture overlay on the arena floor.
 */
export class TerritoryManager {
  constructor(scene) {
    this.grid = new Int16Array(GRID_SIZE * GRID_SIZE);
    this.counts = new Map(); // playerId -> cell count
    this.colors = new Map(); // playerId -> hex string

    // 500x500 canvas (5px per cell) for crisp neon borders
    this.pxPerCell = 5;
    this.canvas = document.createElement('canvas');
    this.canvas.width = GRID_SIZE * this.pxPerCell;
    this.canvas.height = GRID_SIZE * this.pxPerCell;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.LinearFilter;

    const geo = new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE);
    const mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.04;
    scene.add(this.mesh);

    this.dirty = true;
  }

  registerPlayer(id, hexColor) {
    this.colors.set(id, hexColor);
    if (!this.counts.has(id)) this.counts.set(id, 0);
  }

  worldToGrid(x, z) {
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor((x + HALF_ARENA) / CELL_SIZE)));
    const gz = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor((z + HALF_ARENA) / CELL_SIZE)));
    return { gx, gz };
  }

  getOwnerAtWorld(x, z) {
    const { gx, gz } = this.worldToGrid(x, z);
    return this.grid[gz * GRID_SIZE + gx];
  }

  seedTerritory(id, centerX, centerZ, radiusCells = 3) {
    const { gx, gz } = this.worldToGrid(centerX, centerZ);
    for (let dz = -radiusCells; dz <= radiusCells; dz++) {
      for (let dx = -radiusCells; dx <= radiusCells; dx++) {
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx >= 0 && nx < GRID_SIZE && nz >= 0 && nz < GRID_SIZE) {
          this._setCell(nx, nz, id);
        }
      }
    }
    this.dirty = true;
  }

  clearPlayer(id) {
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] === id) {
        this.grid[i] = 0;
      }
    }
    this.counts.set(id, 0);
    this.dirty = true;
  }

  _setCell(gx, gz, newId) {
    const idx = gz * GRID_SIZE + gx;
    const oldId = this.grid[idx];
    if (oldId === newId) return;
    if (oldId !== 0) {
      this.counts.set(oldId, Math.max(0, (this.counts.get(oldId) || 0) - 1));
    }
    this.grid[idx] = newId;
    if (newId !== 0) {
      this.counts.set(newId, (this.counts.get(newId) || 0) + 1);
    }
  }

  /**
   * Claims the player's trail cells and flood-fills any enclosed region.
   * Returns number of newly claimed cells.
   */
  claimTrailAndEnclosed(id, trailCells) {
    if (trailCells.length === 0) return 0;

    const beforeCount = this.counts.get(id) || 0;

    // 1. Paint trail cells (and fill 4-connected steps to avoid diagonal leaks)
    let prev = null;
    for (const cell of trailCells) {
      if (prev) {
        const dx = cell.gx - prev.gx;
        const dz = cell.gz - prev.gz;
        if (Math.abs(dx) === 1 && Math.abs(dz) === 1) {
          this._setCell(prev.gx + dx, prev.gz, id);
        }
      }
      this._setCell(cell.gx, cell.gz, id);
      prev = cell;
    }

    // 2. Find bounding box of all cells owned by `id`
    let minX = GRID_SIZE;
    let maxX = -1;
    let minZ = GRID_SIZE;
    let maxZ = -1;

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      const rowOffset = gz * GRID_SIZE;
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        if (this.grid[rowOffset + gx] === id) {
          if (gx < minX) minX = gx;
          if (gx > maxX) maxX = gx;
          if (gz < minZ) minZ = gz;
          if (gz > maxZ) maxZ = gz;
        }
      }
    }

    if (maxX < minX) return 0;

    // Pad bounding box by 1 cell on all sides so exterior BFS can always flow around
    const pMinX = minX - 1;
    const pMaxX = maxX + 1;
    const pMinZ = minZ - 1;
    const pMaxZ = maxZ + 1;
    const w = pMaxX - pMinX + 1;
    const h = pMaxZ - pMinZ + 1;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    // Start BFS at top-left corner of padded box (guaranteed outside `id` territory)
    visited[0] = 1;
    queue[tail++] = 0;

    const dirs = [1, -1, w, -w];

    while (head < tail) {
      const cur = queue[head++];
      const lx = cur % w;
      const lz = (cur - lx) / w;

      for (let d = 0; d < 4; d++) {
        let nx = lx;
        let nz = lz;
        if (d === 0) nx++;
        else if (d === 1) nx--;
        else if (d === 2) nz++;
        else nz--;

        if (nx < 0 || nx >= w || nz < 0 || nz >= h) continue;
        const nIdx = nz * w + nx;
        if (visited[nIdx]) continue;

        const gx = pMinX + nx;
        const gz = pMinZ + nz;

        // Out of grid bounds is always passable exterior
        if (gx >= 0 && gx < GRID_SIZE && gz >= 0 && gz < GRID_SIZE) {
          if (this.grid[gz * GRID_SIZE + gx] === id) continue;
        }

        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }

    // Any unvisited cell inside the real grid is enclosed -> claim it!
    for (let lz = 1; lz < h - 1; lz++) {
      const gz = pMinZ + lz;
      if (gz < 0 || gz >= GRID_SIZE) continue;
      for (let lx = 1; lx < w - 1; lx++) {
        const gx = pMinX + lx;
        if (gx < 0 || gx >= GRID_SIZE) continue;
        if (!visited[lz * w + lx]) {
          this._setCell(gx, gz, id);
        }
      }
    }

    this.dirty = true;
    return Math.max(0, (this.counts.get(id) || 0) - beforeCount);
  }

  getPercent(id) {
    const c = this.counts.get(id) || 0;
    return (c / (GRID_SIZE * GRID_SIZE)) * 100;
  }

  updateTexture() {
    if (!this.dirty) return;
    this.dirty = false;

    const ctx = this.ctx;
    const p = this.pxPerCell;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      const rowOffset = gz * GRID_SIZE;
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const id = this.grid[rowOffset + gx];
        if (id === 0) continue;
        const hex = this.colors.get(id) || '#00f3ff';
        ctx.fillStyle = hex;
        ctx.globalAlpha = 0.34;
        ctx.fillRect(gx * p, gz * p, p, p);

        // Brighter edge highlight if adjacent cell is not owned by same id
        const top = gz > 0 ? this.grid[(gz - 1) * GRID_SIZE + gx] : 0;
        const bot = gz < GRID_SIZE - 1 ? this.grid[(gz + 1) * GRID_SIZE + gx] : 0;
        const left = gx > 0 ? this.grid[rowOffset + gx - 1] : 0;
        const right = gx < GRID_SIZE - 1 ? this.grid[rowOffset + gx + 1] : 0;

        if (top !== id || bot !== id || left !== id || right !== id) {
          ctx.globalAlpha = 0.85;
          if (top !== id) ctx.fillRect(gx * p, gz * p, p, 1.5);
          if (bot !== id) ctx.fillRect(gx * p, gz * p + p - 1.5, p, 1.5);
          if (left !== id) ctx.fillRect(gx * p, gz * p, 1.5, p);
          if (right !== id) ctx.fillRect(gx * p + p - 1.5, gz * p, 1.5, p);
        }
      }
    }
    ctx.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }
}
