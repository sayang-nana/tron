export const GRID_SIZE = 180;
export const CELL_SIZE = 2;
export const ARENA_SIZE = GRID_SIZE * CELL_SIZE; // 360
export const HALF_ARENA = ARENA_SIZE / 2; // 180

export const BASE_SPEED = 18;
export const BOOST_SPEED = 28;
export const PAD_BOOST_SPEED = 33;
export const TURN_SPEED = 2.7; // radians per second
export const GRAVITY = 42;
export const JUMP_VELOCITY = 19;
export const TRAIL_HEIGHT = 2.1;
export const TRAIL_SAMPLE_DIST = 0.75;

export const NEON_PALETTE = [
  { name: 'CYAN', hex: '#00f3ff', num: 0x00f3ff },
  { name: 'MAGENTA', hex: '#ff00aa', num: 0xff00aa },
  { name: 'HYPER LIME', hex: '#39ff14', num: 0x39ff14 },
  { name: 'SOLAR AMBER', hex: '#ffaa00', num: 0xffaa00 },
  { name: 'VIOLET', hex: '#a855f7', num: 0xa855f7 },
  { name: 'CRIMSON', hex: '#ff2a55', num: 0xff2a55 },
];

export const BOT_NAMES = [
  'CLU-7',
  'RINZLER',
  'QUORRA',
  'SARK',
  'FLYNN',
  'YORI',
  'VECTOR',
  'NEXUS',
  'TRON',
  'GEM',
  'CASTOR',
];
