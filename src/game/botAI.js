import { HALF_ARENA, TRAIL_HEIGHT } from './constants.js';

/**
 * Competitive Hunter AI for Tron + Snake.io light-cycles.
 * Respects the shrinking Elimination Ring, predicts & chases the player,
 * jumps over hazards/trails, and throws Identity Discs.
 */
export class BotController {
  constructor(bike) {
    this.bike = bike;
    this.targetAngle = bike.angle;
    this.decisionTimer = 0;
    this.discCooldown = 3 + Math.random() * 4;
  }

  resetHome() {
    this.decisionTimer = 0;
    this.discCooldown = 3 + Math.random() * 4;
  }

  decide(dt, playground, orbs, allBikes) {
    const b = this.bike;
    if (!b.alive) return { steer: 0, boost: false, jump: false, throwDisc: false };

    this.decisionTimer -= dt;
    this.discCooldown = Math.max(0, this.discCooldown - dt);

    // 1. Stay inside shrinking Elimination Ring
    const safeLim = Math.min(HALF_ARENA - 11, (playground.safeRadius || HALF_ARENA) - 10);
    const lookDist = 15;
    const aheadX = b.x + Math.sin(b.angle) * lookDist;
    const aheadZ = b.z + Math.cos(b.angle) * lookDist;

    if (Math.hypot(aheadX, aheadZ) > safeLim) {
      const toCenter = Math.atan2(-b.x, -b.z);
      return {
        steer: this._steerToward(b.angle, toCenter),
        boost: Math.hypot(b.x, b.z) > safeLim - 4,
        jump: false,
        throwDisc: false,
      };
    }

    // 2. Wall, pillar & laser sweeper avoidance
    const obsAhead = playground.checkObstacleCollision(aheadX, aheadZ, b.y);
    if (obsAhead === 'LASER SWEEPER' && b.grounded && b.jumpCooldown <= 0) {
      return { steer: 0, boost: true, jump: true, throwDisc: false };
    }
    if (
      aheadX < -HALF_ARENA + 11 ||
      aheadX > HALF_ARENA - 11 ||
      aheadZ < -HALF_ARENA + 11 ||
      aheadZ > HALF_ARENA - 11 ||
      obsAhead
    ) {
      const toCenter = Math.atan2(-b.x, -b.z);
      return {
        steer: this._steerToward(b.angle, toCenter),
        boost: false,
        jump: false,
        throwDisc: false,
      };
    }

    // 3. Avoid or jump over rival light-ribbons ahead
    for (const other of allBikes) {
      if (other.id === b.id || !other.alive) continue;
      for (let i = 0; i < other.trailPoints.length; i += 2) {
        const pt = other.trailPoints[i];
        if (Math.abs(pt.y - b.y) > TRAIL_HEIGHT + 0.5) continue;
        const distSelf = Math.hypot(b.x - pt.x, b.z - pt.z);
        if (distSelf < 9.5 && b.grounded && b.jumpCooldown <= 0) {
          return { steer: 0, boost: true, jump: true, throwDisc: false };
        }
        if (Math.hypot(aheadX - pt.x, aheadZ - pt.z) < 7.0) {
          const away = Math.atan2(b.x - pt.x, b.z - pt.z);
          return {
            steer: this._steerToward(b.angle, away),
            boost: false,
            jump: false,
            throwDisc: false,
          };
        }
      }
    }

    // 4. Smart Hunter Chase: actively intercept the player or nearest rival!
    let prey = allBikes.find((o) => o.isPlayer && o.alive);
    if (!prey || Math.hypot(prey.x - b.x, prey.z - b.z) > 65) {
      let minD = 48;
      for (const other of allBikes) {
        if (other.id === b.id || !other.alive) continue;
        const d = Math.hypot(other.x - b.x, other.z - b.z);
        if (d < minD) {
          minD = d;
          prey = other;
        }
      }
    }

    if (prey) {
      const distToPrey = Math.hypot(prey.x - b.x, prey.z - b.z);
      const interceptX = prey.x + Math.sin(prey.angle) * 14;
      const interceptZ = prey.z + Math.cos(prey.angle) * 14;
      const toIntercept = Math.atan2(interceptX - b.x, interceptZ - b.z);
      const aimDiff = Math.abs(this._angleDiff(b.angle, toIntercept));

      // Throw Identity Disc if lined up!
      const canDisc = this.discCooldown <= 0 && distToPrey < 36 && aimDiff < 0.32;
      if (canDisc) this.discCooldown = 6.5 + Math.random() * 4;

      if (distToPrey < 52) {
        return {
          steer: this._steerToward(b.angle, toIntercept),
          boost: b.boostEnergy > 30 && distToPrey < 38,
          jump: false,
          throwDisc: canDisc,
        };
      }
    }

    // 5. Seek nearest Energy Orb (prefer apex & mega orbs)
    let bestOrb = null;
    let bestScore = Infinity;
    for (const orb of orbs) {
      if (Math.abs(orb.baseY - (b.y + 0.6)) > 2.4) continue;
      const dist = Math.hypot(orb.x - b.x, orb.z - b.z);
      const score = orb.isApex ? dist * 0.25 : orb.isMega ? dist * 0.45 : dist;
      if (dist < 48 && score < bestScore) {
        bestScore = score;
        bestOrb = orb;
      }
    }

    if (bestOrb) {
      const toOrb = Math.atan2(bestOrb.x - b.x, bestOrb.z - b.z);
      return {
        steer: this._steerToward(b.angle, toOrb),
        boost: bestOrb.isMega && b.boostEnergy > 45,
        jump: false,
        throwDisc: false,
      };
    }

    // 6. Smooth roaming + occasional ramp stunt
    if (this.decisionTimer <= 0) {
      this.decisionTimer = 0.5 + Math.random() * 0.8;
      this.targetAngle = b.angle + (Math.random() - 0.5) * 1.5;
    }

    return {
      steer: this._steerToward(b.angle, this.targetAngle),
      boost: false,
      jump: b.grounded && Math.random() < 0.008,
      throwDisc: false,
    };
  }

  _angleDiff(current, target) {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }

  _steerToward(current, target) {
    const diff = this._angleDiff(current, target);
    if (Math.abs(diff) < 0.08) return 0;
    return diff > 0 ? 1 : -1;
  }
}
