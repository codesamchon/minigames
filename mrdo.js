(function () {
  'use strict';

  /* =====================================================================
     1. WORLD, SNAKE PROGRESSION & GAME CONSTANTS
     ===================================================================== */
  const TILE = 32;
  const SEC_COLS = 12;
  const SEC_ROWS = 15;
  const WORLD_SECS_X = 10;
  const WORLD_SECS_Y = 10;
  const TOTAL_SECTORS = WORLD_SECS_X * WORLD_SECS_Y; // 100 stages
  const PLAYABLE_SECTORS = 60; // ST.1~60 active, ST.61~100 empty
  const APPLES_PER_SECTOR = 8; // Placed in top 20% rows (local row 0..2)

  function getRowQuota(sy) {
    if (sy === 0) return 3;
    if (sy === 1) return 4;
    return 5;
  }

  function getBoulderStageSpec(stageNum) {
    const specs = {
      41: { gems: 6,  rocks: 7,  enemies: 0 },
      42: { gems: 7,  rocks: 9,  enemies: 0 },
      43: { gems: 8,  rocks: 11, enemies: 0 },
      44: { gems: 8,  rocks: 12, enemies: 1 },
      45: { gems: 9,  rocks: 13, enemies: 2 },
      46: { gems: 9,  rocks: 14, enemies: 2 },
      47: { gems: 10, rocks: 15, enemies: 3 },
      48: { gems: 10, rocks: 16, enemies: 3 },
      49: { gems: 11, rocks: 17, enemies: 4 },
      50: { gems: 12, rocks: 18, enemies: 4 }
    };
    return specs[stageNum] || { gems: 8, rocks: 12, enemies: 0 };
  }

  function getStageEnemyQuota(sy, stageNum) {
    if (stageNum > PLAYABLE_SECTORS) return 0; // ST.61~100 empty
    if (stageNum >= 41 && stageNum <= 50) {
      return getBoulderStageSpec(stageNum).enemies;
    }
    return getRowQuota(sy);
  }

  const TOTAL_SPAWNER_ENEMIES = (function () {
    let sum = 0;
    for (let sy = 0; sy < WORLD_SECS_Y; sy++) {
      for (let sx = 0; sx < WORLD_SECS_X; sx++) {
        const st = (sy % 2 === 0)
          ? (sy * WORLD_SECS_X + sx + 1)
          : (sy * WORLD_SECS_X + (WORLD_SECS_X - 1 - sx) + 1);
        sum += getStageEnemyQuota(sy, st);
      }
    }
    return sum; // ST.1~40 (170) + ST.41~50 (19) + ST.51~60 (50) = 239
  })();

  const WORLD_COLS = SEC_COLS * WORLD_SECS_X; // 120 tiles
  const WORLD_ROWS = SEC_ROWS * WORLD_SECS_Y; // 150 tiles
  const WORLD_CELLS = WORLD_COLS * WORLD_ROWS; // 18,000 cells
  const WORLD_W = WORLD_COLS * TILE;          // 3840 px
  const WORLD_H = WORLD_ROWS * TILE;          // 4800 px

  const VIEW_W = 416; // 13 tiles wide
  const VIEW_H = 480; // 15 tiles tall

  // Safe player start in Sector (0, 0) at local row 3 so local rows 0..2 (top 20%) stay pure dirt for 8 apples!
  const START_SEC_X = 0;
  const START_SEC_Y = 0;
  const START_COL = START_SEC_X * SEC_COLS + 1;
  const START_ROW = START_SEC_Y * SEC_ROWS + 3;

  // Speed settings: Player moves 10% faster than Monsters (+8% more with TURBO_DRILL)
  const ENEMY_SPEED       = 4.35 * TILE;        // 139.2 px/sec
  const BASE_PLAYER_SPEED = ENEMY_SPEED * 1.10; // 153.12 px/sec
  const BALL_SPEED        = 9.0 * TILE;
  const APPLE_FALL_SPEED  = 7.6 * TILE;

  // Skill Card Definitions (ST.5 Pool: 3 base skills / ST.15 Pool: 2 remaining + STRONGMAN)
  const RELIC_META = {
    TURBO_DRILL: {
      code: 'TURBO_DRILL',
      icon: '⛏️',
      name: '터보 드릴',
      short: '드릴 +8%',
      desc: '흙을 팔 때 이동속도 저하 없음 + 일반 이동속도 추가 <strong>+8%</strong> 상승'
    },
    SHIELD: {
      code: 'SHIELD',
      icon: '🛡️',
      name: '비상 보호막',
      short: '보호막',
      desc: '<strong>섹터(칸)당 1회</strong> 적 충돌 및 적·폭발 공격을 방어하고 1.2초 무적 부여 (다른 칸 이동 시 재충전)'
    },
    FAST_CHARGE: {
      code: 'FAST_CHARGE',
      icon: '⚡',
      name: '고속충전',
      short: '충전 ×2',
      desc: '파워볼 <strong>재충전 속도 2배</strong> + 후반 해금 무기 <strong>발사·연사 속도 2배</strong> 가속'
    },
    STRONGMAN: {
      code: 'STRONGMAN',
      icon: '💪',
      name: '천하장사',
      short: '천하장사',
      desc: '가로로 놓인 <strong>사과를 연속 두 개까지</strong> 한꺼번에 밀어낼 수 있음'
    }
  };
  const STAGE5_POOL = ['TURBO_DRILL', 'SHIELD', 'FAST_CHARGE'];

  const T_TUNNEL = 0;
  const T_DIRT   = 1;
  const T_CHERRY = 2;
  const T_GEM    = 3;

  const DIRS = {
    UP:    { dx: 0,  dy: -1, code: 'UP',    opp: 'DOWN'  },
    DOWN:  { dx: 0,  dy: 1,  code: 'DOWN',  opp: 'UP'    },
    LEFT:  { dx: -1, dy: 0,  code: 'LEFT',  opp: 'RIGHT' },
    RIGHT: { dx: 1,  dy: 0,  code: 'RIGHT', opp: 'LEFT'  }
  };
  const DIR_LIST = [DIRS.UP, DIRS.RIGHT, DIRS.DOWN, DIRS.LEFT];
  const EXTRA_WORD = ['E', 'X', 'T', 'R', 'A'];

  const STORAGE_KEY = 'mrdo_openworld_best_v2';

  // Snake Stage Number (1 .. 100)
  function getStageNumber(sx, sy) {
    if (sy % 2 === 0) {
      return sy * WORLD_SECS_X + sx + 1;
    }
    return sy * WORLD_SECS_X + (WORLD_SECS_X - 1 - sx) + 1;
  }

  // Next sector in Snake order when sector (sx, sy) is cleared
  function getSnakeNextTarget(sx, sy) {
    if (sy % 2 === 0) {
      // Even row: move RIGHT; at right edge (sx === 9) move DOWN
      if (sx < WORLD_SECS_X - 1) {
        return { nsx: sx + 1, nsy: sy, dir: 'RIGHT', arrow: '▶' };
      }
      if (sy < WORLD_SECS_Y - 1) {
        return { nsx: sx, nsy: sy + 1, dir: 'DOWN', arrow: '▼' };
      }
      return null;
    } else {
      // Odd row: move LEFT; at left edge (sx === 0) move DOWN (except final stage 100 at sx=0, sy=9)
      if (sx > 0) {
        return { nsx: sx - 1, nsy: sy, dir: 'LEFT', arrow: '◀' };
      }
      if (sy < WORLD_SECS_Y - 1) {
        return { nsx: sx, nsy: sy + 1, dir: 'DOWN', arrow: '▼' };
      }
      return null;
    }
  }

  /* =====================================================================
     2. RETRO PIXEL SPRITE FACTORY (16x16 Crisp Pixel Matrices)
     ===================================================================== */
  const PAL = {
    '.': null,
    'W': '#ffffff',
    'R': '#ef4444',
    'D': '#991b1b',
    'F': '#fed7aa',
    'K': '#0f172a',
    'Y': '#facc15',
    'O': '#f97316',
    'G': '#22c55e',
    'E': '#15803d',
    'B': '#3b82f6',
    'C': '#38bdf8',
    'N': '#1d4ed8',
    'P': '#f472b6',
    'M': '#ec4899',
    'S': '#94a3b8'
  };

  function makeSprite(rows, scale, customMap) {
    const sc = scale || 2;
    const h = rows.length;
    const w = rows[0].length;
    const c = document.createElement('canvas');
    c.width = w * sc;
    c.height = h * sc;
    const cx = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        const col = (customMap && customMap[ch] !== undefined) ? customMap[ch] : PAL[ch];
        if (col) {
          cx.fillStyle = col;
          cx.fillRect(x * sc, y * sc, sc, sc);
        }
      }
    }
    return c;
  }

  const SPRITES = {};
  function buildSprites() {
    const mrDo1 = [
      "......WW........",
      ".....WWWW.......",
      "....RRRRRR......",
      "...RRRRRRRR.....",
      "...WWFFFFWW.....",
      "..WWFKWWKFWW....",
      "...WFFRRFFW.....",
      "...WWFFFFWW.....",
      "..RRRRWWWRRRR...",
      ".RRRWWWWWWWRRR..",
      ".WW.RRRRRRRR.WW.",
      "....RRRRRRRR....",
      "...RRRR..RRRR...",
      "..RRRR....RRRR..",
      "..WWW......WWW..",
      "................"
    ];
    const mrDo2 = [
      ".......WW.......",
      "......WWWW......",
      "....RRRRRR......",
      "...RRRRRRRR.....",
      "...WWFFFFWW.....",
      "..WWFKWWKFWW....",
      "...WFFRRFFW.....",
      "...WWFFFFWW.....",
      "...RRRWWWRRR....",
      "..RRWWWWWWWRR...",
      "..WWRRRRRRRWW...",
      "....RRRRRRRR....",
      "....RRR..RRR....",
      "...WWW....WWW...",
      "................",
      "................"
    ];
    SPRITES.mrDo = [makeSprite(mrDo1, 2), makeSprite(mrDo2, 2)];

    const mon1 = [
      "....YY....YY....",
      "...YYYY..YYYY...",
      "..RRRRRRRRRRRR..",
      ".RRRRRRRRRRRRRR.",
      ".RRWWKRRRRWWKRR.",
      ".RRWWKRRRRWWKRR.",
      ".RRRRRRRRRRRRRR.",
      "..RRRWWWWWWWRR..",
      "..RRW.W..W.WRR..",
      "..RRRRRRRRRRRR..",
      "...RRRRRRRRRR...",
      "..RRRRRRRRRRRR..",
      "..RRR..RR..RRR..",
      ".YYY........YYY.",
      "................",
      "................"
    ];
    const mon2 = [
      "....YY....YY....",
      "...YYYY..YYYY...",
      "..RRRRRRRRRRRR..",
      ".RRRRRRRRRRRRRR.",
      ".RRKWWKRRKWWKRR.",
      ".RRWWWRRRWWWRRR.",
      ".RRRRRRRRRRRRRR.",
      "..RRRRRRRRRRRR..",
      "..RRWWWWWWWWRR..",
      "...RRRRRRRRRR...",
      "..RRRRRRRRRRRR..",
      "...RRR.RR.RRR...",
      "....YY....YY....",
      "...YYY....YYY...",
      "................",
      "................"
    ];
    SPRITES.chaser = [makeSprite(mon1, 2), makeSprite(mon2, 2)];
    SPRITES.frozen = [
      makeSprite(mon1, 2, { 'R': '#64748b', 'Y': '#cbd5e1' }),
      makeSprite(mon2, 2, { 'R': '#475569', 'Y': '#94a3b8' })
    ];
    SPRITES.guard = [
      makeSprite(mon1, 2, { 'R': '#2563eb', 'Y': '#38bdf8' }),
      makeSprite(mon2, 2, { 'R': '#1d4ed8', 'Y': '#93c5fd' })
    ];
    SPRITES.alphaBase = [
      makeSprite(mon1, 2, { 'R': '#a855f7', 'Y': '#facc15' }),
      makeSprite(mon2, 2, { 'R': '#9333ea', 'Y': '#fde047' })
    ];

    // Crowned & Armored Mini-Boss (32x32 exact same size, distinct royal shape & multi-tier colors)
    const bossMat1 = [
      "..Y..YY..YY..Y..",
      "..YYYYYYYYYYYY..",
      "..OOOOOOOOOOOO..",
      ".BBBBBBBBBBBBBB.",
      ".BBWWKBBBBWWKBB.",
      ".BBWWKBBBBWWKBB.",
      ".BBBBBBBBBBBBBB.",
      ".OBBWWWWWWWWBBO.",
      ".OBBW.W..W.WBBO.",
      "..BBBBBBBBBBBB..",
      "..OBBYYYYYYBBO..",
      "..BBBBBBBBBBBB..",
      "..BBB..BB..BBB..",
      ".OOO........OOO.",
      "................",
      "................"
    ];
    const bossMat2 = [
      "..Y..YY..YY..Y..",
      "..YYYYYYYYYYYY..",
      "..OOOOOOOOOOOO..",
      ".BBBBBBBBBBBBBB.",
      ".BBKWWKBBKWWKBB.",
      ".BBWWWBBBBWWWBB.",
      ".BBBBBBBBBBBBBB.",
      ".OBBBBBBBBBBBBO.",
      ".OBBWWWWWWWWBBO.",
      "..OBBYYYYYYBBO..",
      "..BBBBBBBBBBBB..",
      "...BBB.BB.BBB...",
      "..OOO......OOO..",
      ".OOO........OOO.",
      "................",
      "................"
    ];
    const bossPalettes = [
      { 'B': '#dc2626', 'O': '#f59e0b', 'Y': '#fde047' }, // Tier 1, 6: Crimson Royal King
      { 'B': '#0d9488', 'O': '#38bdf8', 'Y': '#facc15' }, // Tier 2, 7: Emerald-Cyan Sovereign
      { 'B': '#7c3aed', 'O': '#f472b6', 'Y': '#fef08a' }, // Tier 3, 8: Violet Arch-Lord
      { 'B': '#ea580c', 'O': '#facc15', 'Y': '#ffffff' }, // Tier 4, 9: Magma Warlord
      { 'B': '#be185d', 'O': '#fb7185', 'Y': '#fde047' }  // Tier 5, 10: Obsidian Rose Emperor
    ];
    SPRITES.bossTiers = bossPalettes.map(function (pal) {
      return [makeSprite(bossMat1, 2, pal), makeSprite(bossMat2, 2, pal)];
    });
    SPRITES.bossHit = [
      makeSprite(bossMat1, 2, { 'B': '#ffffff', 'O': '#fde047', 'Y': '#ef4444' }),
      makeSprite(bossMat2, 2, { 'B': '#f8fafc', 'O': '#facc15', 'Y': '#ef4444' })
    ];
    SPRITES.bossFrozen = [
      makeSprite(bossMat1, 2, { 'B': '#475569', 'O': '#94a3b8', 'Y': '#e2e8f0' }),
      makeSprite(bossMat2, 2, { 'B': '#334155', 'O': '#64748b', 'Y': '#cbd5e1' })
    ];

    SPRITES.cherry = makeSprite([
      ".........GG.....",
      ".......GGGG.....",
      "......GG..G.....",
      ".....G....G.....",
      "....G....G......",
      "...RRRR..G......",
      "..RRRRRR.RRRR...",
      "..RWWRRRRRRRRR..",
      "..RRRRRRRRWWRR..",
      "..RRRRRRRRRRRR..",
      "...RRRR..RRRRR..",
      ".........RRRR...",
      "................",
      "................",
      "................",
      "................"
    ], 2);

    const appleMat = [
      ".......EE.GG....",
      ".......EEGGG....",
      "....RRRRRERRR...",
      "..RRRRRRRRRRRR..",
      ".RRRWWRRRRRRRRR.",
      ".RRWWWRRRRRRRRR.",
      ".RRRRRRRRRRRRRR.",
      ".RRRRRRRRRRRRRR.",
      ".RRRRRRRRRRRRRR.",
      ".RRRRRRRRRRRRDR.",
      "..RRRRRRRRRRDDR.",
      "..RRRRRRRRRDDDR.",
      "...RRRRRRRRDDR..",
      "....RRRR.RRRR...",
      "................",
      "................"
    ];
    SPRITES.apple = makeSprite(appleMat, 2);
    SPRITES.appleLeft = makeSprite(appleMat.map(function (r) { return r.slice(0, 8) + "........"; }), 2);
    SPRITES.appleRight = makeSprite(appleMat.map(function (r) { return "........" + r.slice(8); }), 2);

    SPRITES.cake = makeSprite([
      ".......RR.......",
      "......RRRR......",
      "......WWWW......",
      "...WWWWWWWWWW...",
      "..WWWRRWWWRRWW..",
      "..WWWWWWWWWWWW..",
      "..PPPPPPPPPPPP..",
      "..OOOOOOOOOOOO..",
      ".WWWWWWWWWWWWWW.",
      ".OOOOOOOOOOOOOO.",
      ".YYYYYYYYYYYYYY.",
      "..WWWWWWWWWWWW..",
      "................",
      "................",
      "................",
      "................"
    ], 2);

    const biomes = [
      { base: '#155e36', hi: '#228b4e', lo: '#0c3b21', dot: '#4ade80' },
      { base: '#7c3a16', hi: '#a34e1f', lo: '#4d220b', dot: '#fb923c' },
      { base: '#1e3a6e', hi: '#2b5299', lo: '#112244', dot: '#60a5fa' },
      { base: '#582866', hi: '#77378a', lo: '#361640', dot: '#e879f9' }
    ];

    SPRITES.dirtTiles = biomes.map(function (b) {
      const dc = document.createElement('canvas');
      dc.width = TILE;
      dc.height = TILE;
      const dx = dc.getContext('2d');
      dx.fillStyle = b.base;
      dx.fillRect(0, 0, TILE, TILE);
      dx.fillStyle = b.hi;
      for (let py = 0; py < TILE; py += 8) {
        const offset = (py % 16 === 0) ? 0 : 8;
        dx.fillRect((offset + 2) % TILE, py + 2, 6, 2);
        dx.fillRect((offset + 18) % TILE, py + 2, 6, 2);
      }
      dx.fillStyle = b.lo;
      for (let py = 0; py < TILE; py += 8) {
        dx.fillRect(0, py + 7, TILE, 1);
      }
      dx.fillStyle = b.dot;
      dx.fillRect(6, 5, 2, 2);
      dx.fillRect(22, 13, 2, 2);
      dx.fillRect(12, 21, 2, 2);
      dx.fillRect(26, 29, 2, 2);
      return dc;
    });

    // Dig Dug Hero (Taizo Hori - White Suit & Blue Helmet)
    const dd1 = [
      "....BBBBBBBB....",
      "...BBWWWWWWBB...",
      "..BBWWWWWWWWBB..",
      "..BWWFFKKFFWWB..",
      "..BWWFFFFFFWWB..",
      "...BBBBBBBBBB...",
      "..WWWWCCCCWWWW..",
      ".WWWCCCCCCCCWWW.",
      ".WW..WWWWWW..WW.",
      "....WWWWWWWW....",
      "...WWWW..WWWW...",
      "..BBBB....BBBB..",
      "..BBBB....BBBB..",
      "................",
      "................",
      "................"
    ];
    const dd2 = [
      "....BBBBBBBB....",
      "...BBWWWWWWBB...",
      "..BBWWWWWWWWBB..",
      "..BWWFFKKFFWWB..",
      "..BWWFFFFFFWWB..",
      "...BBBBBBBBBB...",
      "...WWWCCCCWWW...",
      "..WWCCCCCCCCWW..",
      "..WWWWWWWWWWWW..",
      "....WWWWWWWW....",
      "....WWW..WWW....",
      "...BBBB..BBBB...",
      "................",
      "................",
      "................",
      "................"
    ];
    SPRITES.digDug = [makeSprite(dd1, 2), makeSprite(dd2, 2)];

    // Pooka (Red Round Monster with Yellow Goggles)
    const pk1 = [
      "....RRRRRRRR....",
      "..RRRRRRRRRRRR..",
      ".RRRRRRRRRRRRRR.",
      ".RYYYYYYYYYYYYR.",
      ".RYWWKYYYYWWKYR.",
      ".RYWWKYYYYWWKYR.",
      ".RYYYYYYYYYYYYR.",
      ".RRRRRRRRRRRRRR.",
      ".RRRRWWWWWWWRRR.",
      "..RRRRRRRRRRRR..",
      "...RRRRRRRRRR...",
      "...YYY....YYY...",
      "..YYYY....YYYY..",
      "................",
      "................",
      "................"
    ];
    const pk2 = [
      "....RRRRRRRR....",
      "..RRRRRRRRRRRR..",
      ".RRRRRRRRRRRRRR.",
      ".RYYYYYYYYYYYYR.",
      ".RYKWWYYYYKWWYR.",
      ".RYYYYYYYYYYYYR.",
      ".RRRRRRRRRRRRRR.",
      "..RRRRWWWWWRRR..",
      "..RRRRRRRRRRRR..",
      "...RRRRRRRRRR...",
      "....YY....YY....",
      "...YYYY..YYYY...",
      "................",
      "................",
      "................",
      "................"
    ];
    SPRITES.pooka = [makeSprite(pk1, 2), makeSprite(pk2, 2)];
    SPRITES.pookaFrozen = [
      makeSprite(pk1, 2, { 'R': '#64748b', 'Y': '#cbd5e1' }),
      makeSprite(pk2, 2, { 'R': '#475569', 'Y': '#94a3b8' })
    ];

    // Fygar (Green Dragon with Wings & Orange Spikes)
    const fg1 = [
      "..OO..GGGG......",
      "...OOGGGGGGGG...",
      "....GGGGWWKGGG..",
      "..WWGGGGGGGGGGG.",
      ".WWWWGGGGGGGGGG.",
      ".WWWWGGGGGGGG...",
      "..WWGGGGGGGGGG..",
      "...GGGGGGGGGGGG.",
      "..GGGGGGGGGGGG..",
      "..GGGG....GGGG..",
      "..OOOO....OOOO..",
      "................",
      "................",
      "................",
      "................",
      "................"
    ];
    const fg2 = [
      "...OO.GGGG......",
      "....OGGGGGGGG...",
      "....GGGGKWWGGG..",
      "...YYGGGGGGGGGG.",
      "..YYYYGGGGGGGGG.",
      "...YYGGGGGGGG...",
      "....GGGGGGGGGG..",
      "...GGGGGGGGGGGG.",
      "..GGGGGGGGGGGG..",
      "...GGG....GGG...",
      "...OOO....OOO...",
      "................",
      "................",
      "................",
      "................",
      "................"
    ];
    SPRITES.fygar = [makeSprite(fg1, 2), makeSprite(fg2, 2)];
    SPRITES.fygarWarn = [
      makeSprite(fg1, 2, { 'G': '#f97316', 'W': '#fef08a', 'O': '#ffffff' }),
      makeSprite(fg2, 2, { 'G': '#ef4444', 'Y': '#ffffff', 'O': '#facc15' })
    ];
    SPRITES.fygarFrozen = [
      makeSprite(fg1, 2, { 'G': '#64748b', 'W': '#cbd5e1', 'O': '#94a3b8' }),
      makeSprite(fg2, 2, { 'G': '#475569', 'Y': '#cbd5e1', 'O': '#94a3b8' })
    ];

    // Dig Dug 4-Strata Dirt Tiles (Yellow -> Orange -> Brown -> Deep Dark Brown)
    const strata = [
      { base: '#ca8a04', hi: '#eab308', lo: '#854d0e', dot: '#fef08a' },
      { base: '#c2410c', hi: '#ea580c', lo: '#7c2d12', dot: '#fed7aa' },
      { base: '#853816', hi: '#a1461d', lo: '#54210b', dot: '#fdba74' },
      { base: '#451a03', hi: '#5c2408', lo: '#290e01', dot: '#d97706' }
    ];
    SPRITES.digDugDirtTiles = strata.map(function (s) {
      const dc = document.createElement('canvas');
      dc.width = TILE;
      dc.height = TILE;
      const dx = dc.getContext('2d');
      dx.fillStyle = s.base;
      dx.fillRect(0, 0, TILE, TILE);
      dx.fillStyle = s.hi;
      dx.fillRect(0, 0, TILE, 2);
      dx.fillRect(3, 9, 7, 2);
      dx.fillRect(19, 18, 8, 2);
      dx.fillStyle = s.lo;
      dx.fillRect(0, 30, TILE, 2);
      dx.fillRect(11, 14, 7, 2);
      dx.fillStyle = s.dot;
      dx.fillRect(5, 5, 2, 2);
      dx.fillRect(24, 7, 2, 2);
      dx.fillRect(9, 23, 2, 2);
      dx.fillRect(25, 25, 2, 2);
      return dc;
    });

    buildBoulderSprites();
    buildBomberSprites();
  }

  function buildBomberSprites() {
    // Classic White Bomberman (Magenta antenna, white helmet, pink visor face, blue suit, pink hands/boots)
    const bm1 = [
      ".......MM.......",
      "......MMMM......",
      "....WWWWWWWW....",
      "...WWWWWWWWWW...",
      "..WWFFFFFFFFWW..",
      "..WWFFKFFKFFWW..",
      "..WWFFKFFKFFWW..",
      "...WWWWWWWWWW...",
      "..PPBBBBBBBBPP..",
      ".PPPBBBBBBBBPPP.",
      "....KKKKKKKK....",
      "....BBBYYBBB....",
      "...BBBB..BBBB...",
      "..PPPP....PPPP..",
      "..MMMM....MMMM..",
      "................"
    ];
    const bm2 = [
      ".......MM.......",
      "......MMMM......",
      "....WWWWWWWW....",
      "...WWWWWWWWWW...",
      "..WWFFFFFFFFWW..",
      "..WWFFKFFKFFWW..",
      "..WWFFFFFFFFWW..",
      "...WWWWWWWWWW...",
      "...PBBBBBBBBP...",
      "..PPBBBBBBBBPP..",
      "....KKKKKKKK....",
      "....BBBYYBBB....",
      "....BBB..BBB....",
      "...MMMM..MMMM...",
      "................",
      "................"
    ];
    SPRITES.bomber = [makeSprite(bm1, 2), makeSprite(bm2, 2)];

    // Classic Time Bomb (2-frame sparking fuse)
    const bmb1 = [
      ".........YY.....",
      "........OYYO....",
      ".......SS.......",
      "......SSSS......",
      "....KKKKKKKK....",
      "...KKWWKKKKKK...",
      "..KKWWKKKKKKKK..",
      "..KKWKKKKKKKKK..",
      "..KKKKKKKKKKKK..",
      "..KKKKKKKKKKKK..",
      "..KKKKKKKKSSKK..",
      "...KKKKKKSSKK...",
      "....KKKKKKKK....",
      "................",
      "................",
      "................"
    ];
    const bmb2 = [
      "........RYYR....",
      ".........OO.....",
      ".......SS.......",
      "......SSSS......",
      "....KKKKKKKK....",
      "...KKWWKKKKKK...",
      "..KKWWKKKKKKKK..",
      "..KKWKKKKKKKKK..",
      "..KKKKKKKKKKKK..",
      "..KKKKKKKKKKKK..",
      "..KKKKKKKKSSKK..",
      "...KKKKKKSSKK...",
      "....KKKKKKKK....",
      "................",
      "................",
      "................"
    ];
    const bombPal = {
      'K': '#1e293b',
      'S': '#475569',
      'W': '#e2e8f0',
      'Y': '#fde047',
      'O': '#f97316',
      'R': '#ef4444'
    };
    SPRITES.bomb = [makeSprite(bmb1, 2, bombPal), makeSprite(bmb2, 2, bombPal)];
  }

  function buildBoulderSprites() {
    const mn1 = [
      "....YYYYYYYY....",
      "...YYYYCCYYYY...",
      "..YYYYWWWWYYYY..",
      "..SSOFFFFKKFOSS.",
      "..SSOFFFKKFFOSS.",
      "...OOFFFFFFOO...",
      "..CCCCYYYYCCCC..",
      ".CCCYYYYYYYYCCC.",
      ".WW..CCCCCC..WW.",
      "....CCCCCCCC....",
      "...CCCC..CCCC...",
      "..OOOO....OOOO..",
      "..KKKK....KKKK..",
      "................",
      "................",
      "................"
    ];
    const mn2 = [
      "....YYYYYYYY....",
      "...YYYYCCYYYY...",
      "..YYYYWWWWYYYY..",
      "..SSOFFFFKKFOSS.",
      "..SSOFFFKKFFOSS.",
      "...OOFFFFFFOO...",
      "...CCCYYYYCCC...",
      "..CCYYYYYYYYCC..",
      "..WWCCCCCCCCWW..",
      "....CCCCCCCC....",
      "....CCC..CCC....",
      "...OOOO..OOOO...",
      "................",
      "................",
      "................",
      "................"
    ];
    SPRITES.miner = [makeSprite(mn1, 2), makeSprite(mn2, 2)];

    const ff1 = [
      "....CC....CC....",
      "...CYYC..CYYC...",
      "..CCGGGGGGGGCC..",
      ".CGGGGYYYYGGGGC.",
      ".GGWWKGGGGWWKGG.",
      ".GGYYYYGGGGYYGG.",
      "..GGGGGGGGGGGG..",
      ".CCGGYYYYYYGGCC.",
      "CC.GGGGGGGGGG.CC",
      "...GG.GGGG.GG...",
      "..YY........YY..",
      "................",
      "................",
      "................",
      "................",
      "................"
    ];
    const ff2 = [
      ".....CC..CC.....",
      "....CYYCCYYC....",
      "..CCGGGGGGGGCC..",
      ".CGGGGYYYYGGGGC.",
      ".GGKWWGGGGKWWGG.",
      ".GGGGYYYYGGGGGG.",
      "..GGGGGGGGGGGG..",
      "..CGGYYYYYYGGC..",
      "...GGGGGGGGGG...",
      "..GG..GGGG..GG..",
      ".CC..........CC.",
      "................",
      "................",
      "................",
      "................",
      "................"
    ];
    SPRITES.firefly = [makeSprite(ff1, 2), makeSprite(ff2, 2)];
    SPRITES.fireflyFrozen = [
      makeSprite(ff1, 2, { 'G': '#64748b', 'Y': '#cbd5e1', 'C': '#94a3b8' }),
      makeSprite(ff2, 2, { 'G': '#475569', 'Y': '#94a3b8', 'C': '#64748b' })
    ];

    const rockMat = [
      ".....SSSSSS.....",
      "...SSWWWWSSSS...",
      "..SSWWSSSSSSSS..",
      ".SSWSSSSSSSSKSS.",
      ".SSSSSSSSSSKKSS.",
      ".SSSSSKKSSSSSSS.",
      ".SSSSKSSSSSSSSS.",
      ".SSSSSSSSSSSSKS.",
      ".SSKSSSSSSSSKKS.",
      "..SSKKSSSSSKKSS.",
      "..SSSSSSSSSKSS..",
      "...SSKKKKKKSS...",
      ".....SSSSSS.....",
      "................",
      "................",
      "................"
    ];
    const rockPal = { 'S': '#64748b', 'W': '#cbd5e1', 'K': '#334155' };
    SPRITES.boulder = makeSprite(rockMat, 2, rockPal);
    SPRITES.boulderLeft = makeSprite(rockMat.map(function (r) { return r.slice(0, 8) + "........"; }), 2, rockPal);
    SPRITES.boulderRight = makeSprite(rockMat.map(function (r) { return "........" + r.slice(8); }), 2, rockPal);

    const gem1 = [
      ".......CC.......",
      ".....CCWWCC.....",
      "....CCWWWWCC....",
      "...CCWWCCWWCC...",
      "..CCWWCCCCWWCC..",
      ".CCWWCCCCCCWWCC.",
      "..CCCCCCCCCCCC..",
      "...CCBBBBBBCC...",
      "....CCBBBBCC....",
      ".....CCBBCC.....",
      "......CCCC......",
      ".......CC.......",
      "................",
      "................",
      "................",
      "................"
    ];
    const gem2 = [
      ".......WW.......",
      ".....CCCCCC.....",
      "....CCWWWWCC....",
      "...CCCCWWCCCC...",
      "..CCCCCCCCCCCC..",
      ".CCCWWCCCCWWCCC.",
      "..CCBBBBBBBBCC..",
      "...CCBBBBBBCC...",
      "....CCCCCCCC....",
      ".....CCWWCC.....",
      "......CCCC......",
      ".......CC.......",
      "................",
      "................",
      "................",
      "................"
    ];
    SPRITES.gem = [
      makeSprite(gem1, 2, { 'C': '#22d3ee', 'W': '#ffffff', 'B': '#0284c7' }),
      makeSprite(gem2, 2, { 'C': '#34d399', 'W': '#ecfeff', 'B': '#059669' })
    ];

    const dc = document.createElement('canvas');
    dc.width = TILE;
    dc.height = TILE;
    const dx = dc.getContext('2d');
    dx.fillStyle = '#1e293b';
    dx.fillRect(0, 0, TILE, TILE);
    dx.fillStyle = '#334155';
    dx.fillRect(0, 0, TILE, 2);
    dx.fillRect(4, 10, 8, 2);
    dx.fillRect(18, 20, 9, 2);
    dx.fillStyle = '#0f172a';
    dx.fillRect(0, 30, TILE, 2);
    dx.fillRect(10, 15, 8, 2);
    dx.fillStyle = '#38bdf8';
    dx.fillRect(6, 6, 2, 2);
    dx.fillRect(24, 24, 2, 2);
    dx.fillStyle = '#94a3b8';
    dx.fillRect(22, 8, 2, 2);
    dx.fillRect(8, 23, 2, 2);
    SPRITES.boulderDirtTile = dc;
  }

  /* =====================================================================
     3. CHIPTUNE WEB AUDIO ENGINE (Offenbach's Can-Can + Arcade SFX)
     ===================================================================== */
  const Sound = (function () {
    let ctx = null;
    let muted = false;
    let bgmTimer = null;
    let stepIdx = 0;
    let nextNoteTime = 0;
    let alphaMode = false;
    let digDugAudio = false;
    let boulderAudio = false;
    let bomberAudio = false;
    let playerWalkingAudio = false;

    function m2f(midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    }

    const CANCAN_STEPS = [
      [72, 48], [0, 55], [72, 52], [0, 55], [74, 48], [77, 55], [76, 52], [74, 55],
      [79, 43], [0, 55], [79, 50], [0, 55], [79, 43], [81, 55], [76, 50], [77, 55],
      [74, 43], [0, 55], [74, 50], [0, 55], [74, 43], [77, 55], [76, 50], [74, 55],
      [72, 48], [84, 55], [83, 52], [81, 55], [79, 43], [77, 50], [76, 48], [74, 43],
      [72, 48], [0, 55], [72, 52], [0, 55], [74, 48], [77, 55], [76, 52], [74, 55],
      [79, 43], [0, 55], [79, 50], [0, 55], [79, 43], [81, 55], [76, 50], [77, 55],
      [74, 43], [0, 55], [74, 50], [0, 55], [74, 43], [77, 55], [76, 50], [74, 55],
      [72, 48], [0, 55], [79, 43], [0, 50], [72, 48], [0, 0], [60, 36], [0, 0]
    ];

    const ALPHA_STEPS = [
      [75, 48], [0, 48], [78, 51], [0, 51], [81, 54], [0, 54], [78, 51], [0, 51],
      [76, 49], [0, 49], [79, 52], [0, 52], [82, 55], [0, 55], [79, 52], [0, 52]
    ];

    const POPCORN_STEPS = [
      [76, 52], [74, 52], [76, 57], [71, 52], [67, 48], [71, 52], [64, 45], [0, 45],
      [76, 52], [74, 52], [76, 57], [71, 52], [67, 48], [71, 52], [64, 45], [0, 45],
      [76, 52], [78, 54], [79, 55], [78, 54], [79, 55], [76, 52], [78, 54], [76, 52],
      [78, 54], [74, 50], [76, 52], [74, 50], [76, 52], [72, 48], [76, 52], [0, 45]
    ];

    // Upbeat Bomberman-style arcade theme
    const BOMBER_STEPS = [
      [72, 48], [76, 55], [79, 52], [84, 55], [83, 47], [79, 55], [76, 50], [79, 55],
      [74, 50], [77, 55], [81, 53], [86, 55], [84, 48], [79, 55], [76, 52], [0, 48],
      [69, 45], [72, 52], [76, 48], [81, 52], [79, 43], [76, 50], [72, 48], [74, 50],
      [76, 48], [79, 55], [84, 52], [83, 50], [81, 48], [79, 47], [74, 43], [0, 0]
    ];

    // Classic upbeat staccato Dig Dug walking melody (plays strictly while moving)
    const DIGDUG_WALK_STEPS = [
      [79, 55], [79, 55], [79, 55], [76, 52], [79, 55], [84, 60], [79, 55], [76, 52],
      [74, 50], [74, 50], [74, 50], [71, 47], [74, 50], [79, 55], [74, 50], [72, 48]
    ];

    function unlock() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function schedTone(freq, tStart, dur, type, vol, slideTo) {
      if (muted || !ctx || freq <= 0) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, tStart);
      if (slideTo && slideTo > 0) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, tStart + dur);
      }
      g.gain.setValueAtTime(0.0001, tStart);
      g.gain.linearRampToValueAtTime(vol, tStart + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, tStart + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(tStart);
      osc.stop(tStart + dur + 0.015);
    }

    function schedulerTick() {
      if (!ctx || muted) return;
      if (digDugAudio && !alphaMode) {
        if (!playerWalkingAudio) {
          nextNoteTime = ctx.currentTime + 0.015;
          return;
        }
        const ddDur = 0.092;
        while (nextNoteTime < ctx.currentTime + 0.095) {
          const pair = DIGDUG_WALK_STEPS[stepIdx % DIGDUG_WALK_STEPS.length];
          if (pair[0] > 0) {
            schedTone(m2f(pair[0]), nextNoteTime, ddDur * 0.62, 'square', 0.05, 0);
          }
          if (pair[1] > 0) {
            schedTone(m2f(pair[1]), nextNoteTime, ddDur * 0.55, 'triangle', 0.052, 0);
          }
          nextNoteTime += ddDur;
          stepIdx++;
        }
        return;
      }

      const stepDur = alphaMode ? 0.12 : (bomberAudio ? 0.118 : (boulderAudio ? 0.115 : 0.132));
      const seq = alphaMode ? ALPHA_STEPS : (bomberAudio ? BOMBER_STEPS : (boulderAudio ? POPCORN_STEPS : CANCAN_STEPS));

      while (nextNoteTime < ctx.currentTime + 0.18) {
        const pair = seq[stepIdx % seq.length];
        if (pair[0] > 0) {
          schedTone(m2f(pair[0]), nextNoteTime, stepDur * 0.78, 'square', 0.045, 0);
        }
        if (pair[1] > 0) {
          schedTone(m2f(pair[1]), nextNoteTime, stepDur * 0.65, 'triangle', 0.055, 0);
        }
        nextNoteTime += stepDur;
        stepIdx++;
      }
    }

    function startBgm() {
      const ac = unlock();
      if (!ac) return;
      if (bgmTimer) clearInterval(bgmTimer);
      nextNoteTime = ac.currentTime + 0.03;
      bgmTimer = setInterval(schedulerTick, 35);
    }

    function stopBgm() {
      if (bgmTimer) {
        clearInterval(bgmTimer);
        bgmTimer = null;
      }
    }

    function nowSfx(f1, f2, dur, type, vol, delay) {
      if (muted) return;
      const ac = unlock();
      if (!ac) return;
      schedTone(f1, ac.currentTime + (delay || 0), dur, type, vol, f2);
    }

    return {
      unlock: unlock,
      startBgm: startBgm,
      stopBgm: stopBgm,
      setAlphaMode: function (flag) {
        if (alphaMode !== flag) {
          alphaMode = flag;
          stepIdx = 0;
          if (ctx) nextNoteTime = ctx.currentTime + 0.02;
        }
      },
      setMuted: function (m) {
        muted = m;
        if (!muted && ctx) nextNoteTime = ctx.currentTime + 0.05;
      },
      isMuted: function () { return muted; },
      dig: function () { nowSfx(150, 190, 0.035, 'triangle', 0.055, 0); },
      cherry: function (chain) {
        const notes = [523, 587, 659, 698, 784, 880, 987, 1046];
        const f = notes[Math.min(7, Math.max(0, chain - 1))];
        nowSfx(f, f * 1.06, 0.08, 'square', 0.09, 0);
        if (chain === 8) {
          nowSfx(1046, 1318, 0.12, 'square', 0.11, 0.08);
          nowSfx(1318, 1568, 0.18, 'square', 0.12, 0.18);
        }
      },
      throwBall: function () { nowSfx(880, 420, 0.09, 'sine', 0.1, 0); },
      bounce: function () { nowSfx(960, 1280, 0.04, 'sine', 0.06, 0); },
      catchBall: function () { nowSfx(620, 920, 0.07, 'triangle', 0.09, 0); },
      killEnemy: function () {
        nowSfx(280, 720, 0.11, 'square', 0.11, 0);
        nowSfx(720, 1120, 0.14, 'square', 0.1, 0.08);
      },
      bossHit: function () {
        nowSfx(190, 340, 0.09, 'sawtooth', 0.12, 0);
        nowSfx(420, 260, 0.11, 'square', 0.11, 0.06);
      },
      bossSpawn: function () {
        [220, 277, 330, 440].forEach(function (n, i) {
          nowSfx(n, n * 0.98, 0.11, 'sawtooth', 0.1, i * 0.07);
        });
      },
      shieldDeflect: function () {
        // Crisp metallic barrier deflection chime (NO freeze effect or freeze sound)
        nowSfx(540, 880, 0.08, 'triangle', 0.11, 0);
        nowSfx(880, 1180, 0.1, 'sine', 0.09, 0.06);
      },
      relicFanfare: function () {
        [523, 659, 784, 987, 1046].forEach(function (n, i) {
          nowSfx(n, n * 1.02, 0.1, 'triangle', 0.12, i * 0.07);
        });
      },
      wallUnlock: function () {
        [523, 659, 784, 1046].forEach(function (n, i) {
          nowSfx(n, n * 1.04, 0.09, 'triangle', 0.11, i * 0.065);
        });
      },
      spawnerPop: function () { nowSfx(330, 520, 0.08, 'sawtooth', 0.07, 0); },
      cakeSpawn: function () {
        nowSfx(659, 784, 0.09, 'triangle', 0.1, 0);
        nowSfx(784, 1046, 0.14, 'triangle', 0.11, 0.09);
      },
      eatCake: function () {
        [523, 659, 784, 1046].forEach(function (n, i) {
          nowSfx(n, n, 0.09, 'square', 0.11, i * 0.075);
        });
      },
      appleCrack: function () { nowSfx(210, 95, 0.13, 'sawtooth', 0.11, 0); },
      extraFanfare: function () {
        [523, 659, 784, 1046, 1318, 1568].forEach(function (n, i) {
          nowSfx(n, n, 0.11, 'square', 0.13, i * 0.08);
        });
      },
      die: function () {
        [440, 392, 349, 311, 261, 196, 130].forEach(function (n, i) {
          nowSfx(n, n * 0.9, 0.11, 'sawtooth', 0.12, i * 0.09);
        });
      },
      setDigDugMode: function (flag) {
        if (digDugAudio !== flag) {
          digDugAudio = flag;
          stepIdx = 0;
          if (ctx) nextNoteTime = ctx.currentTime + 0.02;
        }
      },
      setPlayerWalking: function (walking) {
        playerWalkingAudio = !!walking;
      },
      harpoonShoot: function () {
        nowSfx(1040, 520, 0.075, 'square', 0.09, 0);
      },
      pumpInflate: function (st) {
        nowSfx(260 + st * 115, 390 + st * 135, 0.08, 'triangle', 0.11, 0);
      },
      pumpPop: function () {
        nowSfx(320, 980, 0.1, 'sawtooth', 0.13, 0);
        nowSfx(880, 1360, 0.14, 'square', 0.12, 0.07);
      },
      fygarFire: function () {
        nowSfx(185, 108, 0.22, 'sawtooth', 0.11, 0);
        nowSfx(260, 140, 0.18, 'square', 0.08, 0.05);
      },
      modeSwitch: function () {
        [523, 659, 784, 1046, 1318, 1568].forEach(function (n, i) {
          nowSfx(n, n * 1.02, 0.1, 'triangle', 0.13, i * 0.065);
        });
      },
      setBoulderMode: function (flag) {
        if (boulderAudio !== flag) {
          boulderAudio = flag;
          stepIdx = 0;
          if (ctx) nextNoteTime = ctx.currentTime + 0.02;
        }
      },
      gem: function (chain) {
        const notes = [587, 659, 740, 784, 880, 987, 1108, 1174];
        const f = notes[Math.min(7, Math.max(0, chain - 1))];
        nowSfx(f, f * 1.08, 0.075, 'triangle', 0.1, 0);
        if (chain === 8) {
          nowSfx(1174, 1568, 0.14, 'square', 0.12, 0.07);
        }
      },
      setBomberMode: function (flag) {
        if (bomberAudio !== flag) {
          bomberAudio = flag;
          stepIdx = 0;
          if (ctx) nextNoteTime = ctx.currentTime + 0.02;
        }
      },
      placeBomb: function () {
        nowSfx(320, 180, 0.08, 'triangle', 0.11, 0);
        nowSfx(480, 360, 0.06, 'square', 0.07, 0.04);
      },
      explodeBomb: function () {
        nowSfx(165, 48, 0.28, 'sawtooth', 0.16, 0);
        nowSfx(115, 38, 0.32, 'square', 0.14, 0.03);
        nowSfx(240, 65, 0.22, 'triangle', 0.12, 0.06);
      }
    };
  })();

  /* =====================================================================
     4. GAME STATE, SECTOR WALL LOCKS & TUNNEL FLOW-FIELD STRUCTURES
     ===================================================================== */
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const miniCanvas = document.getElementById('minimapCanvas');
  const miniCtx = miniCanvas.getContext('2d');

  const grid = new Uint8Array(WORLD_CELLS);
  const bfsDist = new Int16Array(WORLD_CELLS);
  const bfsQueue = new Int32Array(WORLD_CELLS);
  let bfsTimer = 0;
  let lastBfsCol = -1;
  let lastBfsRow = -1;

  // Sector boundary unlock arrays:
  // openRightWall[sy * 10 + sx] === 1 -> border between (sx, sy) and (sx+1, sy) is OPEN
  // openDownWall[sy * 10 + sx]  === 1 -> border between (sx, sy) and (sx, sy+1) is OPEN
  const openRightWall = new Uint8Array(TOTAL_SECTORS);
  const openDownWall  = new Uint8Array(TOTAL_SECTORS);

  let sectors = [];
  let apples = [];
  let cakes = [];
  let enemies = [];
  let popups = [];
  let particles = [];

  // gameState: 'TITLE' | 'READY' | 'PLAYING' | 'SKILL_PICK' | 'DYING' | 'PAUSED' | 'ENDED'
  let gameState = 'TITLE';
  let score = 0;
  let bestScore = 0;
  let bestConquestPct = 0;
  let lastRunSummary = null;
  let extraCollected = [false, false, false, false, false];
  let totalCherries = 0;
  let harvestedCherries = 0;
  let spawnerKills = 0;
  let clearedSectorCount = 0;
  let freezeTimer = 0;
  let deathTimer = 0;
  let animClock = 0;

  // Roguelike Skill State (ST.5 & ST.15 boss rewards; completely reset on death)
  let ownedSkills = [];          // Ordered array of acquired skill codes
  let currentSkillChoices = [];  // Current 3 skill codes displayed in modal
  let boss5RewardOffered = false;
  let boss15RewardOffered = false;
  let shieldAvailable = false;   // Recharged whenever entering a different sector (1 hit per sector visit)
  let lastPlayerSectorIdx = -1;

  function hasSkill(code) {
    return ownedSkills.indexOf(code) !== -1;
  }

  const player = {
    x: 0,
    y: 0,
    dir: DIRS.RIGHT,
    moving: false,
    cherryChain: 0,
    cherryGrace: 0,
    gemChain: 0,
    gemGrace: 0,
    pushCrackTimer: 0,
    invulnTimer: 0
  };

  function getCurrentPlayerSpeed() {
    return hasSkill('TURBO_DRILL')
      ? (BASE_PLAYER_SPEED * 1.08)
      : BASE_PLAYER_SPEED;
  }

  const ball = {
    state: 'READY', // 'READY' | 'FLYING' | 'RECHARGING'
    x: 0,
    y: 0,
    dir: DIRS.RIGHT,
    age: 0,
    recharge: 0
  };

  // Dig Dug (ST.21~40), Boulder Dash (ST.41~50) & Bomberman Mode (ST.51~60)
  let digDugMode = false;
  let boulderMode = false;
  let bomberMode = false;
  let fireBtnHeld = false;
  let activeBomb = null;   // { col, row, x, y, timer, maxTimer, playerOverlap }
  let activeBlast = null;  // { id, cells: [{col, row, kind, dirCode}], timer, maxTimer }
  let blastSeq = 0;

  function hasBombAt(c, r) {
    return (activeBomb !== null && activeBomb.col === c && activeBomb.row === r) ? activeBomb : null;
  }

  const pump = {
    state: 'IDLE', // 'IDLE' | 'EXTENDING' | 'LATCHED'
    dir: DIRS.RIGHT,
    len: 0,
    targetEnemy: null,
    holdTimer: 0,
    cooldown: 0,
    shotMoveDir: null,
    moveGrace: 0
  };

  function isActionHeld() {
    return heldKeys.has('Space') || heldKeys.has('KeyZ') || fireBtnHeld;
  }

  function detachAirPump() {
    pump.state = 'IDLE';
    pump.len = 0;
    pump.targetEnemy = null;
    pump.holdTimer = 0;
  }

  const cam = { x: 0, y: 0 };

  /* =====================================================================
     5. SECTOR BOUNDARY WALL CHECK & UNLOCK HELPERS
     ===================================================================== */
  function areAdjacentSectorsOpen(sx1, sy1, sx2, sy2) {
    if (sx1 === sx2 && sy1 === sy2) return true;
    if (sx1 < 0 || sx1 >= WORLD_SECS_X || sy1 < 0 || sy1 >= WORLD_SECS_Y) return false;
    if (sx2 < 0 || sx2 >= WORLD_SECS_X || sy2 < 0 || sy2 >= WORLD_SECS_Y) return false;

    if (sy1 === sy2 && Math.abs(sx1 - sx2) === 1) {
      const leftSx = Math.min(sx1, sx2);
      return openRightWall[sy1 * WORLD_SECS_X + leftSx] === 1;
    }
    if (sx1 === sx2 && Math.abs(sy1 - sy2) === 1) {
      const topSy = Math.min(sy1, sy2);
      return openDownWall[topSy * WORLD_SECS_X + sx1] === 1;
    }
    return false;
  }

  function canCrossTileBoundary(c1, r1, c2, r2) {
    if (c2 < 0 || c2 >= WORLD_COLS || r2 < 0 || r2 >= WORLD_ROWS) return false;
    const sx1 = Math.floor(c1 / SEC_COLS);
    const sy1 = Math.floor(r1 / SEC_ROWS);
    const sx2 = Math.floor(c2 / SEC_COLS);
    const sy2 = Math.floor(r2 / SEC_ROWS);
    return areAdjacentSectorsOpen(sx1, sy1, sx2, sy2);
  }

    function unlockSnakeNextWall(sec) {
    const nt = sec.nextTarget;
    if (!nt) return;

    if (nt.dir === 'RIGHT') {
      openRightWall[sec.sy * WORLD_SECS_X + sec.sx] = 1;
    } else if (nt.dir === 'LEFT') {
      openRightWall[sec.sy * WORLD_SECS_X + nt.nsx] = 1;
    } else if (nt.dir === 'DOWN') {
      openDownWall[sec.sy * WORLD_SECS_X + sec.sx] = 1;
    }

    if (sec.stageNum >= 11 && (nt.dir === 'LEFT' || nt.dir === 'RIGHT') && nt.nsy > 0) {
      const upperSec = sectors[(nt.nsy - 1) * WORLD_SECS_X + nt.nsx];
      if (!sec.isEmptyStage || (upperSec && upperSec.isEmptyStage)) {
        openDownWall[(nt.nsy - 1) * WORLD_SECS_X + nt.nsx] = 1;
      }
    }

    lastBfsCol = -1; // Force tunnel flow-field refresh across newly opened border
  }

  function isSectorRevealed(sec) {
    if (!sec) return false;
    if (sec.activated || sec.cleared) return true;
    const curSx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(player.x / (SEC_COLS * TILE))));
    const curSy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(player.y / (SEC_ROWS * TILE))));
    if (sec.sx === curSx && sec.sy === curSy) return true;
    if (sec.isEmptyStage) return false;

    const sx = sec.sx;
    const sy = sec.sy;
    if (sx > 0 && openRightWall[sy * WORLD_SECS_X + (sx - 1)] === 1 && sectors[sy * WORLD_SECS_X + (sx - 1)].cleared) return true;
    if (sx < WORLD_SECS_X - 1 && openRightWall[sy * WORLD_SECS_X + sx] === 1 && sectors[sy * WORLD_SECS_X + (sx + 1)].cleared) return true;
    if (sy > 0 && openDownWall[(sy - 1) * WORLD_SECS_X + sx] === 1 && sectors[(sy - 1) * WORLD_SECS_X + sx].cleared) return true;
    if (sy < WORLD_SECS_Y - 1 && openDownWall[sy * WORLD_SECS_X + sx] === 1 && sectors[(sy + 1) * WORLD_SECS_X + sx].cleared) return true;
    return false;
  }

  function drawUnrevealedSectorFog(ox, oy, sX0, sX1, sY0, sY1) {
    ctx.save();
    ctx.fillStyle = '#03050a';
    for (let sy = sY0; sy <= sY1; sy++) {
      for (let sx = sX0; sx <= sX1; sx++) {
        const sec = sectors[sy * WORLD_SECS_X + sx];
        if (isSectorRevealed(sec)) continue;
        ctx.fillRect(
          sx * SEC_COLS * TILE - ox,
          sy * SEC_ROWS * TILE - oy,
          SEC_COLS * TILE,
          SEC_ROWS * TILE
        );
      }
    }
    ctx.restore();
  }

  /* =====================================================================
     6. PERSISTENCE & WORLD GENERATION (10x10 SECTORS, TOP 20% 8 APPLES)
     ===================================================================== */
  function loadRecords() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw) {
        if (typeof raw.bestScore === 'number') bestScore = raw.bestScore;
        if (typeof raw.bestConquestPct === 'number') bestConquestPct = raw.bestConquestPct;
      }
    } catch (e) {}
  }

  function saveRecords() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        bestScore: bestScore,
        bestConquestPct: bestConquestPct
      }));
    } catch (e) {}
  }

  function setTile(c, r, val) {
    if (c >= 0 && c < WORLD_COLS && r >= 0 && r < WORLD_ROWS) {
      grid[r * WORLD_COLS + c] = val;
    }
  }

  function getTile(c, r) {
    if (c < 0 || c >= WORLD_COLS || r < 0 || r >= WORLD_ROWS) return -1;
    return grid[r * WORLD_COLS + c];
  }

  function hasAppleAt(c, r, ignoreApple) {
    for (let i = 0; i < apples.length; i++) {
      const a = apples[i];
      if (a === ignoreApple || a.state === 'SPLITTING' || a.state === 'FALLING') continue;
      if (a.col === c && a.row === r) return a;
    }
    return null;
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function setupBoulderSector(sec, ox, oy) {
    const spec = getBoulderStageSpec(sec.stageNum);
    sec.gemsTotal = spec.gems;

    // 1) Carve starter cave galleries (wider & gentler in ST.41~43, tighter in ST.44~50)
    if (sec.stageNum <= 43) {
      for (let cx = ox + 2; cx <= ox + 9; cx++) {
        setTile(cx, oy + 3, T_TUNNEL);
        setTile(cx, oy + 8, T_TUNNEL);
      }
      for (let ry = oy + 3; ry <= oy + 11; ry++) {
        setTile(ox + 6, ry, T_TUNNEL);
      }
    } else {
      setTile(sec.spawnerCol - 1, sec.spawnerRow, T_TUNNEL);
      setTile(sec.spawnerCol,     sec.spawnerRow, T_TUNNEL);
      setTile(sec.spawnerCol + 1, sec.spawnerRow, T_TUNNEL);
      for (let ry = oy + 5; ry <= oy + 11; ry++) {
        setTile(sec.spawnerCol, ry, T_TUNNEL);
      }
    }

    // Safe entry pocket for ST.41 (entered from top ST.40) and ST.42~50 (entered from left)
    if (sec.stageNum === 41) {
      setTile(ox + 3, oy + 1, T_TUNNEL);
      setTile(ox + 3, oy + 2, T_TUNNEL);
      setTile(ox + 3, oy + 3, T_TUNNEL);
    } else {
      setTile(ox + 1, oy + 7, T_TUNNEL);
      setTile(ox + 2, oy + 7, T_TUNNEL);
    }

    // 2) Place Granite Boulders resting on solid dirt (skip local row 0 & outer cols 0,11)
    const rockCandidates = [];
    for (let lr = 1; lr <= 11; lr++) {
      for (let lc = 1; lc <= 10; lc++) {
        rockCandidates.push({ c: ox + lc, r: oy + lr });
      }
    }
    shuffleArray(rockCandidates);
    let placedRocks = 0;
    for (let i = 0; i < rockCandidates.length && placedRocks < spec.rocks; i++) {
      const rc = rockCandidates[i].c;
      const rr = rockCandidates[i].r;
      if (getTile(rc, rr) !== T_DIRT || getTile(rc, rr + 1) !== T_DIRT) continue;
      if (hasAppleAt(rc, rr, null) || hasAppleAt(rc, rr - 1, null)) continue;

      apples.push({
        sx: sec.sx,
        sy: sec.sy,
        col: rc,
        row: rr,
        x: rc * TILE + TILE / 2,
        y: rr * TILE + TILE / 2,
        targetX: rc * TILE + TILE / 2,
        state: 'IDLE',
        isRock: true,
        heldByPlayer: false,
        timer: 0,
        fallStartRow: rr,
        crushedCount: 0
      });
      setTile(rc, rr, T_TUNNEL);
      placedRocks++;
    }

    // 3) Place Emeralds / Gems in safe interior cells (cols 1..10, rows 2..13)
    const gemCandidates = [];
    for (let lr = 2; lr <= 13; lr++) {
      for (let lc = 1; lc <= 10; lc++) {
        gemCandidates.push({ c: ox + lc, r: oy + lr });
      }
    }
    shuffleArray(gemCandidates);
    let placedGems = 0;
    for (let i = 0; i < gemCandidates.length && placedGems < spec.gems; i++) {
      const gc = gemCandidates[i].c;
      const gr = gemCandidates[i].r;
      if (getTile(gc, gr) !== T_DIRT) continue;
      if (sec.stageNum <= 43 && hasAppleAt(gc, gr - 1, null)) continue;
      setTile(gc, gr, T_GEM);
      placedGems++;
    }
    sec.gemsTotal = placedGems;
  }

  function buildOpenWorld() {
    grid.fill(T_DIRT);
    bfsDist.fill(-1);
    openRightWall.fill(0);
    openDownWall.fill(0);
    lastBfsCol = -1;
    lastBfsRow = -1;

    sectors = [];
    apples = [];
    cakes = [];
    enemies = [];
    popups = [];
    particles = [];
    totalCherries = 0;
    harvestedCherries = 0;
    spawnerKills = 0;
    clearedSectorCount = 0;

    for (let sy = 0; sy < WORLD_SECS_Y; sy++) {
      for (let sx = 0; sx < WORLD_SECS_X; sx++) {
        const idx = sy * WORLD_SECS_X + sx;
        const ox = sx * SEC_COLS;
        const oy = sy * SEC_ROWS;
        const spawnerCol = ox + 6;
        const spawnerRow = oy + 8;
        const stageNum = getStageNumber(sx, sy);
        const nextTarget = getSnakeNextTarget(sx, sy);
        const isEmptyStage = (stageNum > PLAYABLE_SECTORS);
        const isBoulderStage = (stageNum >= 41 && stageNum <= 50);
        const isBomberStage = (stageNum >= 51 && stageNum <= PLAYABLE_SECTORS);
        const isBossStage = ((stageNum <= 40) || isBomberStage) && (stageNum % 5 === 0);
        const bossTier = isBossStage ? (stageNum / 5) : 0;
        const enemyQuota = getStageEnemyQuota(sy, stageNum);
        const biome = sy === 0 ? 0 : sy === 1 ? 1 : sy < 6 ? 2 : 3;

        const sec = {
          idx: idx,
          sx: sx,
          sy: sy,
          stageNum: stageNum,
          isBossStage: isBossStage,
          isBoulderStage: isBoulderStage,
          isBomberStage: isBomberStage,
          isEmptyStage: isEmptyStage,
          bossTier: bossTier,
          nextTarget: nextTarget,
          maxEnemies: enemyQuota,
          bonusCount: isEmptyStage ? 0 : getRowQuota(sy),
          gemsTotal: 0,
          gemsCollected: 0,
          spawnerCol: spawnerCol,
          spawnerRow: spawnerRow,
          biome: biome,
          activated: false,
          spawned: 0,
          spawnCooldown: 0,
          aliveFromSector: 0,
          killsFromSector: 0,
          cakeSpawned: false,
          cleared: false,
          shieldUsed: false
        };
        sectors.push(sec);

        // ST.61 ~ 100: Blank empty stages (no dirt, no objects, open internal borders)
        if (isEmptyStage) {
          for (let lr = 0; lr < SEC_ROWS; lr++) {
            for (let lc = 0; lc < SEC_COLS; lc++) {
              setTile(ox + lc, oy + lr, T_TUNNEL);
            }
          }
          unlockSnakeNextWall(sec);
          continue;
        }

        // ST.41 ~ 50: Boulder Dash / Digger cavern layout
        if (isBoulderStage) {
          setupBoulderSector(sec, ox, oy);
          continue;
        }

        // ST.1 ~ 40 (Mr. Do! & Dig Dug) & ST.51 ~ 60 (Bomberman on Dig Dug stage layout)
        setTile(spawnerCol - 1, spawnerRow, T_TUNNEL);
        setTile(spawnerCol,     spawnerRow, T_TUNNEL);
        setTile(spawnerCol + 1, spawnerRow, T_TUNNEL);

        const pattern = (sx * 3 + sy * 5) % 4;
        for (let ry = oy + 4; ry <= oy + 12; ry++) {
          setTile(spawnerCol, ry, T_TUNNEL);
        }
        if (pattern === 0) {
          for (let cx = ox + 4; cx <= ox + 7; cx++) {
            setTile(cx, oy + 4, T_TUNNEL);
            setTile(cx, oy + 12, T_TUNNEL);
          }
        } else if (pattern === 1) {
          for (let cx = ox + 4; cx <= ox + 7; cx++) setTile(cx, oy + 8, T_TUNNEL);
          setTile(ox + 4, oy + 7, T_TUNNEL);
          setTile(ox + 7, oy + 9, T_TUNNEL);
        } else if (pattern === 2) {
          for (let cx = ox + 4; cx <= ox + 6; cx++) setTile(cx, oy + 4, T_TUNNEL);
          for (let cx = ox + 6; cx <= ox + 7; cx++) setTile(cx, oy + 12, T_TUNNEL);
        } else {
          for (let cx = ox + 4; cx <= ox + 7; cx++) setTile(cx, oy + 12, T_TUNNEL);
          setTile(ox + 5, oy + 4, T_TUNNEL);
          setTile(ox + 7, oy + 4, T_TUNNEL);
        }

        if (sx === START_SEC_X && sy === START_SEC_Y) {
          setTile(ox + 1, oy + 3, T_TUNNEL);
          setTile(ox + 1, oy + 4, T_TUNNEL);
          setTile(ox + 2, oy + 4, T_TUNNEL);
          setTile(ox + 3, oy + 4, T_TUNNEL);
          setTile(ox + 4, oy + 4, T_TUNNEL);
          setTile(ox + 5, oy + 4, T_TUNNEL);
          setTile(spawnerCol, oy + 4, T_TUNNEL);
        }

        if (stageNum <= 20) {
          const cherryLeft = Math.random() < 0.5 ? ox + 2 : ox + 8;
          const cherryTop  = Math.random() < 0.5 ? oy + 5 : oy + 8;
          for (let dy = 0; dy < 4; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              const cc = cherryLeft + dx;
              const cr = cherryTop + dy;
              if (getTile(cc, cr) === T_DIRT) {
                setTile(cc, cr, T_CHERRY);
                totalCherries++;
              }
            }
          }
        }

        const colOrder = shuffleArray([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
        let placedApples = 0;
        for (let ci = 0; ci < colOrder.length && placedApples < APPLES_PER_SECTOR; ci++) {
          const localCol = colOrder[ci];
          const ac = ox + localCol;
          const rowChoices = shuffleArray([0, 1, 2]);
          for (let ri = 0; ri < rowChoices.length; ri++) {
            const ar = oy + rowChoices[ri];
            if (getTile(ac, ar) !== T_DIRT) continue;
            if (getTile(ac, ar + 1) !== T_DIRT) continue;
            if (hasAppleAt(ac, ar, null)) continue;

            apples.push({
              sx: sx,
              sy: sy,
              col: ac,
              row: ar,
              x: ac * TILE + TILE / 2,
              y: ar * TILE + TILE / 2,
              targetX: ac * TILE + TILE / 2,
              state: 'IDLE',
              isRock: false,
              heldByPlayer: false,
              timer: 0,
              fallStartRow: ar,
              crushedCount: 0
            });
            setTile(ac, ar, T_TUNNEL);
            placedApples++;
            break;
          }
        }

        if (placedApples < APPLES_PER_SECTOR) {
          for (let lr = 2; lr >= 0 && placedApples < APPLES_PER_SECTOR; lr--) {
            for (let lc = 0; lc < SEC_COLS && placedApples < APPLES_PER_SECTOR; lc++) {
              const ac = ox + lc;
              const ar = oy + lr;
              if (getTile(ac, ar) !== T_DIRT) continue;
              if (getTile(ac, ar + 1) === T_TUNNEL && !hasAppleAt(ac, ar + 1, null)) continue;
              if (hasAppleAt(ac, ar, null)) continue;

              apples.push({
                sx: sx,
                sy: sy,
                col: ac,
                row: ar,
                x: ac * TILE + TILE / 2,
                y: ar * TILE + TILE / 2,
                targetX: ac * TILE + TILE / 2,
                state: 'IDLE',
                isRock: false,
                heldByPlayer: false,
                timer: 0,
                fallStartRow: ar,
                crushedCount: 0
              });
              setTile(ac, ar, T_TUNNEL);
              placedApples++;
            }
          }
        }
      }
    }
  }

  /* =====================================================================
     7. TUNNEL-ONLY BFS FLOW FIELD (Respects Locked Sector Walls!)
     ===================================================================== */
  function rebuildTunnelDistanceMap(force) {
    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);
    if (!force && pCol === lastBfsCol && pRow === lastBfsRow && bfsTimer > 0) return;

    lastBfsCol = pCol;
    lastBfsRow = pRow;
    bfsTimer = 0.12;

    bfsDist.fill(-1);
    if (pCol < 0 || pCol >= WORLD_COLS || pRow < 0 || pRow >= WORLD_ROWS) return;

    const startCell = pRow * WORLD_COLS + pCol;
    bfsDist[startCell] = 0;
    let head = 0;
    let tail = 0;
    bfsQueue[tail++] = startCell;

    while (head < tail) {
      const cur = bfsQueue[head++];
      const d = bfsDist[cur];
      if (d >= 260) continue;

      const c = cur % WORLD_COLS;
      const r = (cur - c) / WORLD_COLS;

      // Up
      if (r > 0 && canCrossTileBoundary(c, r, c, r - 1)) {
        const ni = cur - WORLD_COLS;
        if (bfsDist[ni] === -1 && grid[ni] === T_TUNNEL && !hasAppleAt(c, r - 1, null) && !hasBombAt(c, r - 1)) {
          bfsDist[ni] = d + 1;
          bfsQueue[tail++] = ni;
        }
      }
      // Down
      if (r + 1 < WORLD_ROWS && canCrossTileBoundary(c, r, c, r + 1)) {
        const ni = cur + WORLD_COLS;
        if (bfsDist[ni] === -1 && grid[ni] === T_TUNNEL && !hasAppleAt(c, r + 1, null) && !hasBombAt(c, r + 1)) {
          bfsDist[ni] = d + 1;
          bfsQueue[tail++] = ni;
        }
      }
      // Left
      if (c > 0 && canCrossTileBoundary(c, r, c - 1, r)) {
        const ni = cur - 1;
        if (bfsDist[ni] === -1 && grid[ni] === T_TUNNEL && !hasAppleAt(c - 1, r, null) && !hasBombAt(c - 1, r)) {
          bfsDist[ni] = d + 1;
          bfsQueue[tail++] = ni;
        }
      }
      // Right
      if (c + 1 < WORLD_COLS && canCrossTileBoundary(c, r, c + 1, r)) {
        const ni = cur + 1;
        if (bfsDist[ni] === -1 && grid[ni] === T_TUNNEL && !hasAppleAt(c + 1, r, null) && !hasBombAt(c + 1, r)) {
          bfsDist[ni] = d + 1;
          bfsQueue[tail++] = ni;
        }
      }
    }
  }

  /* =====================================================================
     8. TOASTS, POPUPS & HUD UPDATES
     ===================================================================== */
  const toastEl = document.getElementById('stageToast');
  let toastTimeout = null;
  function showToast(msg, borderColor) {
    toastEl.textContent = msg;
    toastEl.style.borderColor = borderColor || '#38bdf8';
    toastEl.classList.add('show');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2300);
  }

  function addPopup(x, y, text, color) {
    popups.push({ x: x, y: y, text: text, color: color || '#facc15', life: 0.95 });
  }

  function addBurst(x, y, color, count) {
    const cnt = count || 10;
    for (let i = 0; i < cnt; i++) {
      const ang = (Math.PI * 2 * i) / cnt + Math.random() * 0.4;
      const spd = 45 + Math.random() * 95;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color: color,
        life: 0.35 + Math.random() * 0.25
      });
    }
  }

  function addScore(pts, x, y, color) {
    score += pts;
    if (score > bestScore) {
      bestScore = score;
      saveRecords();
    }
    if (x !== undefined && y !== undefined) {
      addPopup(x, y - 8, String(pts), color || '#facc15');
    }
  }

  function getConquestPct() {
    return Math.min(100, Math.floor((clearedSectorCount / PLAYABLE_SECTORS) * 100));
  }

  function nextTargetExtraIdx() {
    for (let i = 0; i < 5; i++) {
      if (!extraCollected[i]) return i;
    }
    return 0;
  }

  const domScore = document.getElementById('hudScore');
  const domBest = document.getElementById('hudBest');
  const domBall = document.getElementById('hudBall');
  const domRelics = document.getElementById('hudRelics');
  const domSector = document.getElementById('hudSector');
  const domConquest = document.getElementById('hudConquest');
  const domMiniPct = document.getElementById('miniPct');
  const btnFire = document.getElementById('btnFire');
  const fireBtnLbl = document.getElementById('fireBtnLbl');
  const extEls = EXTRA_WORD.map(function (ch) { return document.getElementById('ext' + ch); });

  let lastRelicsSignature = '';

  function renderSkillBadges() {
    const sig = ownedSkills.join(',') + '|' + (shieldAvailable ? '1' : '0');
    if (sig === lastRelicsSignature) return;
    lastRelicsSignature = sig;

    domRelics.innerHTML = '';
    for (let i = 0; i < ownedSkills.length; i++) {
      const code = ownedSkills[i];
      const meta = RELIC_META[code];
      if (!meta) continue;

      const badge = document.createElement('span');
      if (code === 'SHIELD') {
        badge.className = shieldAvailable
          ? 'pill-stat relic-shield-ready'
          : 'pill-stat relic-shield-used';
        badge.textContent = shieldAvailable ? '🛡️ 보호막 ON' : '🛡️ 보호막 소모';
        badge.title = '섹터당 1회 적 충돌 방어 (다른 칸 이동 시 자동 충전)';
      } else {
        badge.className = 'pill-stat relic-on';
        badge.textContent = meta.icon + ' ' + meta.short;
        badge.title = meta.name;
      }
      domRelics.appendChild(badge);
    }
  }

  function updateHUD() {
    domScore.textContent = score.toLocaleString();
    domBest.textContent = bestScore.toLocaleString();

    const targetIdx = nextTargetExtraIdx();
    for (let i = 0; i < 5; i++) {
      extEls[i].classList.toggle('lit', extraCollected[i]);
      extEls[i].classList.toggle('target', !extraCollected[i] && i === targetIdx);
    }

    const livesEl = document.getElementById('hudLives');
    if (livesEl) {
      livesEl.textContent = bomberMode
        ? '💣 봄버맨 단판'
        : (boulderMode ? '⛏️ 볼더대시 단판' : (digDugMode ? '🥽 디그더그 단판' : '🤡 단판 도전'));
    }

    const fireIconEl = btnFire.querySelector('.fire-icon');
    btnFire.classList.toggle('digdug-mode', digDugMode);

    if (bomberMode) {
      if (fireIconEl) fireIconEl.textContent = '💣';
      if (activeBomb) {
        const remSec = Math.max(0.1, activeBomb.timer).toFixed(1);
        domBall.className = 'pill-stat ball-wait';
        domBall.textContent = '💣 폭발 ' + remSec + 's';
        btnFire.classList.add('cooldown');
        fireBtnLbl.textContent = remSec + 's';
      } else if (freezeTimer > 0) {
        domBall.className = 'pill-stat freeze-on';
        domBall.textContent = '❄️ 적 정지 ' + freezeTimer.toFixed(1) + 's';
        btnFire.classList.remove('cooldown');
        fireBtnLbl.textContent = '폭탄 설치';
      } else {
        domBall.className = 'pill-stat ball-ready';
        domBall.textContent = '💣 폭탄 READY (1/1)';
        btnFire.classList.remove('cooldown');
        fireBtnLbl.textContent = '폭탄 설치';
      }
    } else if (digDugMode) {
      if (fireIconEl) fireIconEl.textContent = '🎈';
      if (pump.state === 'LATCHED' && pump.targetEnemy) {
        const st = pump.targetEnemy.inflateStage || 1;
        domBall.className = 'pill-stat freeze-on';
        domBall.textContent = '💨 펌프 주입 (' + st + '/4)';
        btnFire.classList.remove('cooldown');
        fireBtnLbl.textContent = '펌프 연타!';
      } else if (pump.state === 'EXTENDING') {
        domBall.className = 'pill-stat ball-wait';
        domBall.textContent = '🎯 작살 발사중';
        btnFire.classList.remove('cooldown');
        fireBtnLbl.textContent = '작살 발사';
      } else if (freezeTimer > 0) {
        domBall.className = 'pill-stat freeze-on';
        domBall.textContent = '❄️ 적 정지 ' + freezeTimer.toFixed(1) + 's';
        btnFire.classList.remove('cooldown');
        fireBtnLbl.textContent = '에어펌프';
      } else {
        domBall.className = 'pill-stat ball-ready';
        domBall.textContent = '🎈 에어펌프 READY';
        btnFire.classList.remove('cooldown');
        fireBtnLbl.textContent = '에어펌프';
      }
    } else {
      const wIcon = boulderMode ? '🔥' : '🔮';
      const wName = boulderMode ? '화염탄' : '파워볼';
      if (fireIconEl) fireIconEl.textContent = wIcon;
      if (freezeTimer > 0) {
        domBall.className = 'pill-stat freeze-on';
        domBall.textContent = '❄️ 적 정지 ' + freezeTimer.toFixed(1) + 's';
      } else if (ball.state === 'READY') {
        domBall.className = 'pill-stat ball-ready';
        domBall.textContent = wIcon + ' ' + wName + ' READY';
      } else if (ball.state === 'FLYING') {
        domBall.className = 'pill-stat ball-wait';
        domBall.textContent = wIcon + ' ' + wName + ' 비행중';
      } else {
        const pctBall = Math.min(99, Math.floor(ball.recharge * 100));
        domBall.className = 'pill-stat ball-wait';
        domBall.textContent = wIcon + ' 충전 ' + pctBall + '%';
      }

      const readyVisual = ball.state === 'READY';
      btnFire.classList.toggle('cooldown', !readyVisual);
      fireBtnLbl.textContent = readyVisual ? wName : (ball.state === 'FLYING' ? '비행중' : '충전중');
    }

    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);
    const psx = Math.min(9, Math.max(0, Math.floor(pCol / SEC_COLS)));
    const psy = Math.min(9, Math.max(0, Math.floor(pRow / SEC_ROWS)));
    const curSec = sectors[psy * WORLD_SECS_X + psx];
    const stNum = getStageNumber(psx, psy);

    if (curSec && curSec.isBoulderStage) {
      domSector.textContent = '💎 ST.' + stNum + ' (' + curSec.gemsCollected + '/' + curSec.gemsTotal + ')';
    } else if (curSec && curSec.isBossStage) {
      domSector.textContent = '👑 ST.' + stNum + ' (' + (psx + 1) + ',' + (psy + 1) + ')';
    } else {
      domSector.textContent = '📍 ST.' + stNum + ' (' + (psx + 1) + ',' + (psy + 1) + ')';
    }

    renderSkillBadges();

    const pct = getConquestPct();
    if (pct > bestConquestPct) {
      bestConquestPct = pct;
      saveRecords();
    }
    domConquest.textContent = '🗺️ 정복 ' + pct + '% (' + clearedSectorCount + '/' + PLAYABLE_SECTORS + '칸)';
    domMiniPct.textContent = clearedSectorCount + '/' + PLAYABLE_SECTORS;
    syncRoadmapSpoilers();
  }

  function syncRoadmapSpoilers() {
    const rev2 = digDugMode || boulderMode || bomberMode;
    const rev3 = boulderMode || bomberMode;
    const rev4 = bomberMode;
    const s2 = document.getElementById('relayStep2');
    const s3 = document.getElementById('relayStep3');
    const s4 = document.getElementById('relayStep4');
    if (s2) {
      document.getElementById('relaySt2').textContent = rev2 ? 'ST.21~40' : 'SECRET I';
      document.getElementById('relayName2').textContent = rev2 ? '🥽 디그더그' : '🔒 ???';
      s2.classList.toggle('is-new', digDugMode);
    }
    if (s3) {
      document.getElementById('relaySt3').textContent = rev3 ? 'ST.41~50' : 'SECRET II';
      document.getElementById('relayName3').textContent = rev3 ? '💎 볼더 대시' : '🔒 ???';
      s3.classList.toggle('is-new', boulderMode);
    }
    if (s4) {
      document.getElementById('relaySt4').textContent = rev4 ? 'ST.51~60' : 'SECRET III';
      document.getElementById('relayName4').textContent = rev4 ? '💣 봄버맨' : '🔒 ???';
      s4.classList.toggle('is-new', bomberMode);
    }
  }

  /* =====================================================================
     9. STAGE ACTIVATION, MINI-BOSS SPAWNING & ST.5/ST.15 SKILL MODAL
     ===================================================================== */
  const relicModalEl = document.getElementById('relicModal');
  const relicModalBadgeEl = document.getElementById('relicModalBadge');
  const relicModalTitleEl = document.getElementById('relicModalTitle');
  const relicModalDescEl = document.getElementById('relicModalDesc');
  const relicCardsContainer = document.getElementById('relicCardsContainer');

  function openSkillPickModal(bossTier) {
    if (gameState !== 'PLAYING') return;

    if (bossTier === 1) {
      boss5RewardOffered = true;
      currentSkillChoices = STAGE5_POOL.slice();
      relicModalBadgeEl.textContent = '👑 ST.5 FIRST BOSS DEFEATED · SKILL 1/2';
      relicModalTitleEl.textContent = 'ST.5 보스 격파! 스킬 카드 선택';
      relicModalDescEl.innerHTML = 'ST.5 미니 보스를 물리쳤습니다! 이번 도전에 장착할 <strong>첫 번째 능력</strong>을 선택하세요.';
    } else if (bossTier === 3) {
      boss15RewardOffered = true;
      // 2 unchosen skills from ST.5 + newly unlocked STRONGMAN ("천하장사")
      const unchosenFromSt5 = STAGE5_POOL.filter(function (code) {
        return !hasSkill(code);
      }).slice(0, 2);
      currentSkillChoices = unchosenFromSt5.concat(['STRONGMAN']);
      relicModalBadgeEl.textContent = '👑 ST.15 THIRD BOSS DEFEATED · SKILL 2/2';
      relicModalTitleEl.textContent = 'ST.15 보스 격파! 추가 스킬 선택';
      relicModalDescEl.innerHTML = 'ST.15 미니 보스를 물리쳤습니다! 이전 미선택 능력 2종과 신규 <strong>💪 천하장사</strong> 중 1가지를 선택하세요.';
    } else {
      return;
    }

    relicCardsContainer.innerHTML = '';
    currentSkillChoices.forEach(function (code, idx) {
      const meta = RELIC_META[code];
      if (!meta) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'relic-card-btn';
      btn.dataset.relic = code;
      btn.innerHTML =
        '<div class="relic-icon-box">' + meta.icon + '</div>' +
        '<div class="relic-info">' +
          '<div class="relic-name-row">' +
            '<span class="relic-name">' + meta.name + '</span>' +
            '<span class="relic-key-hint">KEY ' + (idx + 1) + '</span>' +
          '</div>' +
          '<div class="relic-effect">' + meta.desc + '</div>' +
        '</div>';

      btn.addEventListener('click', function () {
        Sound.unlock();
        chooseRelic(code);
      });
      relicCardsContainer.appendChild(btn);
    });

    gameState = 'SKILL_PICK';
    heldKeys.clear();
    setTouchDpad(null);
    player.moving = false;
    Sound.relicFanfare();
    relicModalEl.classList.add('open');
  }

  function chooseRelic(relicCode) {
    if (gameState !== 'SKILL_PICK' || !RELIC_META[relicCode]) return;
    if (currentSkillChoices.indexOf(relicCode) === -1) return;

    if (!hasSkill(relicCode)) {
      ownedSkills.push(relicCode);
    }
    if (relicCode === 'SHIELD') {
      shieldAvailable = true;
    }

    relicModalEl.classList.remove('open');
    Sound.extraFanfare();

    const meta = RELIC_META[relicCode];
    addPopup(player.x, player.y - 26, meta.icon + ' ' + meta.name + '!', '#facc15');
    addBurst(player.x, player.y, '#facc15', 16);
    showToast('✨ [' + meta.icon + ' ' + meta.name + '] 장착 완료! (' + ownedSkills.length + '개 보유)', '#facc15');

    gameState = 'PLAYING';
    updateHUD();
  }

  function damageBossEnemy(enemyIdx, hitX, hitY, dmgAmount) {
    const e = enemies[enemyIdx];
    if (!e) return;
    const dmg = dmgAmount || 1;
    if (pump.targetEnemy === e) detachAirPump();
    e.inflateVal = 0;
    e.inflateStage = 0;
    e.deflateTimer = 0;
    e.hp = Math.max(0, (e.hp || 1) - dmg);
    e.hitFlash = 0.28;

    if (e.hp > 0) {
      Sound.bossHit();
      addBurst(hitX, hitY, '#facc15', 12);
      addPopup(e.x, e.y - 20, '-' + dmg + ' HP (♥' + e.hp + ')', '#fde047');
    } else {
      const bossPts = 2000 * (e.bossTier || 1);
      onEnemyDefeated(enemyIdx, bossPts, '#facc15');
    }
  }

  function checkPlayerSectorEntry() {
    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);
    const sx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(pCol / SEC_COLS)));
    const sy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(pRow / SEC_ROWS)));
    const secIdx = sy * WORLD_SECS_X + sx;
    const sec = sectors[secIdx];

    // Recharge sector shield (1 hit per sector entry) whenever moving into a different sector
    if (secIdx !== lastPlayerSectorIdx) {
      lastPlayerSectorIdx = secIdx;
      if (hasSkill('SHIELD')) {
        shieldAvailable = true;
      }
    }

    if (!sec.activated) {
      sec.activated = true;
      if (sec.isEmptyStage) {
        showToast('🚧 ST.' + sec.stageNum + ' 빈 스테이지 구간입니다.', '#94a3b8');
        return;
      }
      sec.spawnCooldown = 1.0;
      if (sec.isBoulderStage) {
        if (sec.maxEnemies === 0) {
          showToast(
            '💎 ST.' + sec.stageNum + ' 볼더 대시! 보석 ' + sec.gemsTotal + '개를 모두 모으면 다음 벽 개방!',
            '#22d3ee'
          );
        } else {
          showToast(
            '💎 ST.' + sec.stageNum + ' 진입! 바위 낙하 & 동굴 적 주의 · 보석 ' + sec.gemsTotal + '개 수집 시 개방!',
            '#22d3ee'
          );
        }
      } else if (sec.isBossStage) {
        const bossHp = sec.bossTier + 1;
        showToast(
          '👑 보스 관문 ST.' + sec.stageNum + '! 마지막 스폰으로 미니보스(♥' + bossHp + ') 출현!',
          '#facc15'
        );
      } else {
        showToast(
          '⚡ ST.' + sec.stageNum + ' 칸(' + (sx + 1) + ',' + (sy + 1) + ') 진입! 적 ' + sec.maxEnemies + '명 처치 시 다음 벽 개방!',
          '#f97316'
        );
      }
    }
  }

  function spawnSectorEnemy(sec) {
    if (sec.maxEnemies <= 0) return;
    const x = sec.spawnerCol * TILE + TILE / 2;
    const y = sec.spawnerRow * TILE + TILE / 2;
    setTile(sec.spawnerCol, sec.spawnerRow, T_TUNNEL);

    // On every 5th stage up to ST.40, the LAST spawned enemy becomes the Mini-Boss!
    const isLastSpawnOfSector = (sec.spawned === sec.maxEnemies - 1);
    const spawnAsBoss = sec.isBossStage && isLastSpawnOfSector;
    const bossHp = spawnAsBoss ? (sec.bossTier + 1) : 1;
    let normalType = 'CHASER';
    if (sec.isBoulderStage) {
      normalType = 'FIREFLY';
    } else if (sec.stageNum >= 21 || digDugMode || bomberMode) {
      normalType = (sec.spawned % 2 === 1) ? 'FYGAR' : 'POOKA';
    }

    enemies.push({
      type: spawnAsBoss ? 'BOSS' : normalType,
      sectorIdx: sec.idx,
      fromSpawner: true,
      bossTier: spawnAsBoss ? sec.bossTier : 0,
      hp: bossHp,
      maxHp: bossHp,
      hitFlash: 0,
      lastBlastId: 0,
      inflateVal: 0,
      inflateStage: 0,
      deflateTimer: 0,
      facingX: (sec.spawned % 2 === 0) ? 1 : -1,
      fireCooldown: 2.0 + sec.spawned * 0.45,
      breathState: 'NONE',
      breathTimer: 0,
      breathDirX: 1,
      breathReach: 0,
      letterIdx: -1,
      col: sec.spawnerCol,
      row: sec.spawnerRow,
      nextCol: sec.spawnerCol,
      nextRow: sec.spawnerRow,
      x: x,
      y: y,
      dir: DIR_LIST[sec.spawned % 4]
    });

    sec.spawned++;
    sec.aliveFromSector++;

    if (spawnAsBoss) {
      if (Math.hypot(x - player.x, y - player.y) < VIEW_W * 1.4) {
        Sound.bossSpawn();
        addBurst(x, y, '#facc15', 14);
        showToast('👑 ST.' + sec.stageNum + ' 미니 보스 등장! (생명 ♥' + bossHp + ')', '#facc15');
      }
    } else if (Math.hypot(x - player.x, y - player.y) < VIEW_W * 1.1) {
      Sound.spawnerPop();
      const burstCol = normalType === 'FIREFLY' ? '#22d3ee' : (normalType === 'FYGAR' ? '#22c55e' : '#ef4444');
      addBurst(x, y, burstCol, 6);
    }

    // Bonus Cake appears in ST.1~40 right after all sec.maxEnemies have spawned
    if (!sec.isBoulderStage && !sec.isEmptyStage && sec.spawned >= sec.maxEnemies && !sec.cakeSpawned) {
      sec.cakeSpawned = true;
      cakes.push({
        sectorIdx: sec.idx,
        bonusCount: sec.bonusCount,
        col: sec.spawnerCol,
        row: sec.spawnerRow,
        x: x,
        y: y
      });
      if (Math.hypot(x - player.x, y - player.y) < VIEW_W * 1.3) {
        Sound.cakeSpawn();
        if (!spawnAsBoss) {
          showToast('🍰 ST.' + sec.stageNum + ' 보너스 케익 출현! (보너스단 ' + sec.bonusCount + '명)', '#f472b6');
        }
      }
    }
  }

  function updateSectorSpawners(dt) {
    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      if (!sec.activated || sec.spawned >= sec.maxEnemies) continue;
      if (freezeTimer > 0) continue;

      sec.spawnCooldown -= dt;
      if (sec.spawnCooldown <= 0) {
        spawnSectorEnemy(sec);
        sec.spawnCooldown += 1.0;
      }
    }
  }

  function pickTunnelSpawnCells(count) {
    rebuildTunnelDistanceMap(true);
    const preferred = [];
    const fallback = [];

    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);
    const rMin = Math.max(0, pRow - 14);
    const rMax = Math.min(WORLD_ROWS - 1, pRow + 14);
    const cMin = Math.max(0, pCol - 14);
    const cMax = Math.min(WORLD_COLS - 1, pCol + 14);

    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const d = bfsDist[r * WORLD_COLS + c];
        if (d >= 4 && d <= 11) {
          preferred.push({ c: c, r: r, d: d });
        } else if (d >= 2 && d <= 15) {
          fallback.push({ c: c, r: r, d: d });
        }
      }
    }

    const pool = preferred.length >= count ? preferred : preferred.concat(fallback);
    shuffleArray(pool);

    const chosen = [];
    for (let i = 0; i < pool.length && chosen.length < count; i++) {
      const cand = pool[i];
      const farEnough = chosen.every(function (prev) {
        return Math.hypot(prev.c - cand.c, prev.r - cand.r) >= 2;
      });
      if (farEnough) chosen.push(cand);
    }
    while (chosen.length < count && pool.length > 0) {
      chosen.push(pool[chosen.length % pool.length]);
    }
    return chosen;
  }

  function activateDigDugMode() {
    if (digDugMode) return;
    digDugMode = true;
    boulderMode = false;
    bomberMode = false;
    activeBomb = null;
    activeBlast = null;
    freezeTimer = 0;
    ball.state = 'READY';
    ball.recharge = 0;
    detachAirPump();

    Sound.setAlphaMode(false);
    Sound.setDigDugMode(true);
    Sound.setPlayerWalking(false);
    Sound.modeSwitch();

    const sec20 = sectors.find(function (s) { return s.stageNum === 20; });
    for (let i = enemies.length - 1; i >= 0; i--) {
      const rem = enemies[i];
      if (rem.type === 'ALPHA' || rem.type === 'GUARD' || (sec20 && rem.sectorIdx === sec20.idx)) {
        addBurst(rem.x, rem.y, '#fb923c', 8);
        enemies.splice(i, 1);
      }
    }

    // Immediately clear ST.20 and unlock the bottom boundary wall to ST.21!
    if (sec20 && !sec20.cleared) {
      const remQuota = Math.max(0, sec20.maxEnemies - sec20.killsFromSector);
      spawnerKills += remQuota;
      sec20.spawned = sec20.maxEnemies;
      sec20.killsFromSector = sec20.maxEnemies;
      sec20.aliveFromSector = 0;
      sec20.cleared = true;
      clearedSectorCount++;
      unlockSnakeNextWall(sec20);
      addScore(1000, player.x, player.y - 18, '#4ade80');
    }

    addBurst(player.x, player.y, '#fb923c', 22);
    addPopup(player.x, player.y - 28, '⛏️ DIG DUG MODE!', '#fb923c');
    showToast('🎉 ST.20 보스 처치! 디그더그 모드 전환 & ST.21 아래쪽(▼) 벽 개방!', '#fb923c');
    updateHUD();
  }

  // mrdo.js - completeSectorClear 함수 전체 교체
  function completeSectorClear(sec, px, py) {
    if (!sec || sec.cleared) return;
    sec.cleared = true;
    clearedSectorCount++;
    unlockSnakeNextWall(sec);
    Sound.wallUnlock();
    addScore(1000, px, py, '#4ade80');

    if (sec.isBoulderStage) {
      const remQuota = Math.max(0, sec.maxEnemies - sec.killsFromSector);
      spawnerKills += remQuota;
      sec.spawned = sec.maxEnemies;
      sec.killsFromSector = sec.maxEnemies;
      sec.aliveFromSector = 0;
      for (let i = enemies.length - 1; i >= 0; i--) {
        if (enemies[i].sectorIdx === sec.idx) {
          addScore(300, enemies[i].x, enemies[i].y, '#22d3ee');
          addBurst(enemies[i].x, enemies[i].y, '#22d3ee', 10);
          enemies.splice(i, 1);
        }
      }
    }

    if (sec.stageNum === 50 && !bomberMode) {
      activateBomberMode();
      return;
    }

    if (sec.stageNum === PLAYABLE_SECTORS) {
      finishVictory('ST.1 ~ ST.60 (미스터 두 · 디그더그 · 볼더 대시 · 봄버맨) 전 구간을 정복했습니다!');
      return;
    }

    if (sec.nextTarget) {
      const nt = sec.nextTarget;
      const dirKo = nt.dir === 'RIGHT'
        ? '오른쪽 ▶'
        : nt.dir === 'LEFT'
          ? '왼쪽 ◀'
          : '아래쪽 ▼';
      const alsoTop = (sec.stageNum >= 11 && (nt.dir === 'LEFT' || nt.dir === 'RIGHT') && nt.nsy > 0)
        ? ' + 윗벽 ▲'
        : '';
      showToast('✅ ST.' + sec.stageNum + ' 완료! ' + dirKo + alsoTop + ' 스테이지 벽 개방! (+1,000점)', '#22c55e');
    }
  }

  function activateBomberMode() {
    if (bomberMode) return;
    bomberMode = true;
    boulderMode = false;
    digDugMode = false;
    freezeTimer = 0;
    ball.state = 'READY';
    ball.recharge = 0;
    activeBomb = null;
    activeBlast = null;
    detachAirPump();

    Sound.setAlphaMode(false);
    Sound.setDigDugMode(false);
    Sound.setBoulderMode(false);
    Sound.setPlayerWalking(false);
    Sound.setBomberMode(true);
    Sound.modeSwitch();

    addBurst(player.x, player.y, '#fb923c', 22);
    addPopup(player.x, player.y - 28, '💣 BOMBERMAN MODE!', '#fb923c');
    showToast('🎉 ST.50 클리어! 봄버맨 모드 전환 & ST.51 아래쪽(▼) 벽 개방!', '#fb923c');
    updateHUD();
  }

  function activateBoulderMode() {
    if (boulderMode) return;
    boulderMode = true;
    digDugMode = false;
    bomberMode = false;
    activeBomb = null;
    activeBlast = null;
    Sound.setBomberMode(false);
    freezeTimer = 0;
    ball.state = 'READY';
    ball.recharge = 0;
    detachAirPump();

    Sound.setAlphaMode(false);
    Sound.setDigDugMode(false);
    Sound.setPlayerWalking(false);
    Sound.setBoulderMode(true);
    Sound.modeSwitch();

    const sec40 = sectors.find(function (s) { return s.stageNum === 40; });
    for (let i = enemies.length - 1; i >= 0; i--) {
      const rem = enemies[i];
      if (rem.type === 'ALPHA' || rem.type === 'GUARD' || (sec40 && rem.sectorIdx === sec40.idx)) {
        addBurst(rem.x, rem.y, '#22d3ee', 8);
        enemies.splice(i, 1);
      }
    }

    if (sec40 && !sec40.cleared) {
      const remQuota = Math.max(0, sec40.maxEnemies - sec40.killsFromSector);
      spawnerKills += remQuota;
      sec40.spawned = sec40.maxEnemies;
      sec40.killsFromSector = sec40.maxEnemies;
      sec40.aliveFromSector = 0;
      sec40.cleared = true;
      clearedSectorCount++;
      unlockSnakeNextWall(sec40);
      addScore(1000, player.x, player.y - 18, '#4ade80');
    }

    addBurst(player.x, player.y, '#22d3ee', 22);
    addPopup(player.x, player.y - 28, '💎 BOULDER DASH MODE!', '#22d3ee');
    showToast('🎉 ST.40 보스 처치! 볼더 대시/디거 전환 & ST.41 아래쪽(▼) 벽 개방!', '#22d3ee');
    updateHUD();
  }

  function triggerBonusCake(cake) {
    Sound.eatCake();
    addScore(1000, cake.x, cake.y, '#f472b6');
    addBurst(cake.x, cake.y, '#f472b6', 14);

    freezeTimer = 9.0;
    Sound.setAlphaMode(true);

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if ((e.type === 'ALPHA' || e.type === 'GUARD') && Math.hypot(e.x - player.x, e.y - player.y) > TILE * 24) {
        enemies.splice(i, 1);
      }
    }

    const hasActiveAlpha = enemies.some(function (e) { return e.type === 'ALPHA'; });
    if (!hasActiveAlpha) {
      const letterIdx = nextTargetExtraIdx();
      const letterChar = EXTRA_WORD[letterIdx];
      // Total bonus squad matches row quota: Row 0 -> 3 (1 Alpha + 2 Guards), Row 1 -> 4 (1+3), Row 2+ -> 5 (1+4)
      const squadTotal = cake.bonusCount || 3;
      const spawnCells = pickTunnelSpawnCells(squadTotal);

      for (let i = 0; i < spawnCells.length; i++) {
        const role = (i === 0) ? 'ALPHA' : 'GUARD';
        const sc = spawnCells[i].c;
        const sr = spawnCells[i].r;

        enemies.push({
          type: role,
          sectorIdx: -1,
          fromSpawner: false,
          bossTier: 0,
          hp: 1,
          maxHp: 1,
          hitFlash: 0,
          lastBlastId: 0,
          inflateVal: 0,
          inflateStage: 0,
          deflateTimer: 0,
          facingX: 1,
          breathState: 'NONE',
          breathTimer: 0,
          letterIdx: role === 'ALPHA' ? letterIdx : -1,
          col: sc,
          row: sr,
          nextCol: sc,
          nextRow: sr,
          x: sc * TILE + TILE / 2,
          y: sr * TILE + TILE / 2,
          dir: DIR_LIST[i % 4]
        });
        addBurst(sc * TILE + 16, sr * TILE + 16, role === 'ALPHA' ? '#facc15' : '#38bdf8', 8);
      }

      showToast('✨ [' + letterChar + '] 알파벳 + 보디가드 총 ' + squadTotal + '명 출현!', '#facc15');
    } else {
      showToast('🍰 일반 적 정지 시간 연장! (+1,000점)', '#f472b6');
    }
  }

  function onEnemyDefeated(idx, pts, color) {
    const e = enemies[idx];
    if (pump.targetEnemy === e) detachAirPump();
    enemies.splice(idx, 1);

    Sound.killEnemy();
    addScore(pts, e.x, e.y, color || '#38bdf8');
    addBurst(e.x, e.y, color || '#ef4444', 12);

    if (e.fromSpawner && e.sectorIdx >= 0) {
      spawnerKills++;
      const sec = sectors[e.sectorIdx];
      sec.aliveFromSector = Math.max(0, sec.aliveFromSector - 1);
      sec.killsFromSector++;

      if (!sec.isBoulderStage && sec.killsFromSector >= sec.maxEnemies && !sec.cleared) {
        completeSectorClear(sec, e.x, e.y - 18);
        if (gameState === 'ENDED') return;
      }
    }

    // ST.5 & ST.15 Skill Card Modals, ST.20 Dig Dug Switch, and ST.40 Boulder Dash Switch!
    if (e.type === 'BOSS' && gameState === 'PLAYING') {
      if (e.bossTier === 1 && !boss5RewardOffered) {
        openSkillPickModal(1);
      } else if (e.bossTier === 3 && !boss15RewardOffered) {
        openSkillPickModal(3);
      } else if (e.bossTier === 4 && !digDugMode && !boulderMode && !bomberMode) {
        activateDigDugMode();
      } else if (e.bossTier === 8 && !boulderMode && !bomberMode) {
        activateBoulderMode();
      }
    }

    // Handle Alphabet Monster Victory
    if (e.type === 'ALPHA' && e.letterIdx >= 0) {
      extraCollected[e.letterIdx] = true;
      const ch = EXTRA_WORD[e.letterIdx];
      addPopup(e.x, e.y - 22, 'LETTER ' + ch + '!', '#facc15');

      for (let j = enemies.length - 1; j >= 0; j--) {
        if (enemies[j].type === 'GUARD') {
          const g = enemies[j];
          addScore(500, g.x, g.y, '#60a5fa');
          addBurst(g.x, g.y, '#38bdf8', 10);
          enemies.splice(j, 1);
        }
      }

      if (freezeTimer > 0.9) freezeTimer = 0.9;
      Sound.setAlphaMode(false);

      if (extraCollected.every(Boolean)) {
        extraCollected = [false, false, false, false, false];
        Sound.extraFanfare();
        addScore(10000, player.x, player.y - 24, '#facc15');

        for (let k = enemies.length - 1; k >= 0; k--) {
          onEnemyDefeated(k, 500, '#fde047');
          if (gameState === 'ENDED') return;
        }
        showToast('🎉 E-X-T-R-A 완성! +10,000점 & 출현 적 전원 소탕!', '#facc15');
      } else {
        showToast('🔤 알파벳 [' + ch + '] 획득!', '#facc15');
      }
    }
  }

  /* =====================================================================
     10. PLAYER MOVEMENT (Locked Borders + Turbo Drill + Strongman 2-Apple Push)
     ===================================================================== */
  const heldKeys = new Set();
  let touchDir = null;

  function getDesiredDir() {
    if (touchDir) return DIRS[touchDir];
    if (heldKeys.has('ArrowUp')    || heldKeys.has('KeyW')) return DIRS.UP;
    if (heldKeys.has('ArrowDown')  || heldKeys.has('KeyS')) return DIRS.DOWN;
    if (heldKeys.has('ArrowLeft')  || heldKeys.has('KeyA')) return DIRS.LEFT;
    if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) return DIRS.RIGHT;
    return null;
  }

  // Evaluates whether 1 apple (or 2 consecutive IDLE apples with STRONGMAN) can be pushed horizontally
  function getPushableApplesChain(fromCol, row, toCol, dx) {
    if (dx === 0) return null;
    if (!canCrossTileBoundary(fromCol, row, toCol, row)) return null;

    const ap1 = hasAppleAt(toCol, row, null);
    if (!ap1) return [];
    if (ap1.state !== 'IDLE') return null;

    const nextCol1 = toCol + dx;
    if (!canCrossTileBoundary(toCol, row, nextCol1, row)) return null;
    if (getTile(nextCol1, row) !== T_TUNNEL) return null;
    if (hasBombAt(nextCol1, row)) return null;

    const ap2 = hasAppleAt(nextCol1, row, null);
    if (!ap2) {
      // Standard 1-apple push into empty open tunnel
      return [ap1];
    }

    // Second consecutive apple present: requires STRONGMAN ("천하장사") and an open empty tunnel behind ap2
    if (!hasSkill('STRONGMAN')) return null;
    if (ap2.state !== 'IDLE') return null;

    const nextCol2 = nextCol1 + dx;
    if (!canCrossTileBoundary(nextCol1, row, nextCol2, row)) return null;
    if (getTile(nextCol2, row) !== T_TUNNEL) return null;
    if (hasAppleAt(nextCol2, row, null) || hasBombAt(nextCol2, row)) return null;

    return [ap1, ap2];
  }

  function canPlayerEnterTile(fromCol, fromRow, toCol, toRow, dir) {
    if (!canCrossTileBoundary(fromCol, fromRow, toCol, toRow)) return false;
    if (activeBomb && activeBomb.col === toCol && activeBomb.row === toRow && !activeBomb.playerOverlap) {
      return false;
    }

    const ap = hasAppleAt(toCol, toRow, null);
    if (ap) {
      if (dir.dx === 0) return false;
      const chain = getPushableApplesChain(fromCol, fromRow, toCol, dir.dx);
      return chain !== null && chain.length > 0;
    }
    return true;
  }

  function harvestTileUnderPlayer(c, r) {
    const t = getTile(c, r);
    if (t === T_DIRT) {
      setTile(c, r, T_TUNNEL);
      lastBfsCol = -1;
      addScore(10);
      Sound.dig();
    } else if (t === T_CHERRY) {
      setTile(c, r, T_TUNNEL);
      lastBfsCol = -1;
      harvestedCherries++;
      player.cherryChain = (player.cherryGrace > 0) ? (player.cherryChain + 1) : 1;
      player.cherryGrace = 0.65;
      Sound.cherry(player.cherryChain);

      if (player.cherryChain >= 8) {
        player.cherryChain = 0;
        addScore(550, c * TILE + 16, r * TILE + 16, '#4ade80');
        showToast('🍒 체리 8연속 수확 보너스! +500점!', '#4ade80');
      } else {
        addScore(50);
      }

      if (harvestedCherries === totalCherries && totalCherries > 0) {
        Sound.extraFanfare();
        addScore(5000, c * TILE + 16, r * TILE - 8, '#facc15');
        showToast('🍒 ST.1~20 모든 체리 완벽 수확! 올클리어 보너스 +5,000점!', '#facc15');
      }
    } else if (t === T_GEM) {
      setTile(c, r, T_TUNNEL);
      lastBfsCol = -1;
      const sx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(c / SEC_COLS)));
      const sy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(r / SEC_ROWS)));
      const sec = sectors[sy * WORLD_SECS_X + sx];

      player.gemChain = (player.gemGrace > 0) ? (player.gemChain + 1) : 1;
      player.gemGrace = 0.9;
      Sound.gem(player.gemChain);
      addBurst(c * TILE + 16, r * TILE + 16, '#22d3ee', 7);

      if (player.gemChain >= 8) {
        player.gemChain = 0;
        addScore(800, c * TILE + 16, r * TILE + 16, '#22d3ee');
      } else {
        addScore(150, c * TILE + 16, r * TILE + 16, '#67e8f9');
      }

      if (sec) {
        sec.gemsCollected++;
        if (sec.isBoulderStage && sec.gemsCollected >= sec.gemsTotal && !sec.cleared) {
          completeSectorClear(sec, c * TILE + 16, r * TILE - 4);
        }
      }
    }
  }

  function updatePlayer(dt) {
    if (player.invulnTimer > 0) {
      player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    }

    if (player.cherryGrace > 0) {
      player.cherryGrace -= dt;
      if (player.cherryGrace <= 0) player.cherryChain = 0;
    }
    if (player.gemGrace > 0) {
      player.gemGrace -= dt;
      if (player.gemGrace <= 0) player.gemChain = 0;
    }

    const want = getDesiredDir();
    if (digDugMode && pump.state === 'EXTENDING') {
      player.moving = false;
      Sound.setPlayerWalking(false);
      return;
    }
    if (digDugMode && pump.state === 'LATCHED') {
      if (!want || (pump.moveGrace > 0 && want.code === pump.shotMoveDir && isActionHeld())) {
        player.moving = false;
        Sound.setPlayerWalking(false);
        return;
      }
      detachAirPump();
    }
    if (!want) {
      player.moving = false;
      Sound.setPlayerWalking(false);
      return;
    }

    const prevPx = player.x;
    const prevPy = player.y;
    player.moving = true;
    let remDist = getCurrentPlayerSpeed() * dt;

    let safety = 0;
    while (remDist > 0.001 && safety++ < 4) {
      const curCol = Math.floor(player.x / TILE);
      const curRow = Math.floor(player.y / TILE);
      const centerX = curCol * TILE + TILE / 2;
      const centerY = curRow * TILE + TILE / 2;

      if (want.code === player.dir.opp) {
        player.dir = want;
      } else if (want.code !== player.dir.code) {
        const perpDist = (player.dir.dx !== 0) ? Math.abs(player.x - centerX) : Math.abs(player.y - centerY);
        if (perpDist <= 11 && canPlayerEnterTile(curCol, curRow, curCol + want.dx, curRow + want.dy, want)) {
          player.x = centerX;
          player.y = centerY;
          player.dir = want;
        }
      }

      const d = player.dir;
      if (d.dx !== 0) player.y = centerY;
      else player.x = centerX;

      const aheadCol = curCol + d.dx;
      const aheadRow = curRow + d.dy;

      const distToCenter = (d.dx !== 0)
        ? (centerX - player.x) * d.dx
        : (centerY - player.y) * d.dy;

      if (distToCenter > 0) {
        const step = Math.min(remDist, distToCenter);
        player.x += d.dx * step;
        player.y += d.dy * step;
        remDist -= step;
      } else {
        if (!canPlayerEnterTile(curCol, curRow, aheadCol, aheadRow, d)) {
          if (want.code !== d.code && canPlayerEnterTile(curCol, curRow, curCol + want.dx, curRow + want.dy, want)) {
            player.x = centerX;
            player.y = centerY;
            player.dir = want;
            continue;
          }
          const jammedRock = (boulderMode || bomberMode) && canCrossTileBoundary(curCol, curRow, aheadCol, aheadRow)
            ? hasAppleAt(aheadCol, aheadRow, null)
            : null;
          if (jammedRock && jammedRock.isRock && jammedRock.state === 'IDLE') {
            player.pushCrackTimer += dt;
            if (player.pushCrackTimer >= (hasSkill('TURBO_DRILL') ? 0.32 : 0.55)) {
              player.pushCrackTimer = 0;
              jammedRock.state = 'SPLITTING';
              jammedRock.timer = 0.35;
              Sound.appleCrack();
              addBurst(jammedRock.x, jammedRock.y, '#94a3b8', 10);
              lastBfsCol = -1;
            }
          } else {
            player.pushCrackTimer = 0;
          }
          player.x = centerX;
          player.y = centerY;
          remDist = 0;
          break;
        }
        player.pushCrackTimer = 0;

        if (d.dx !== 0) {
          const pushChain = getPushableApplesChain(curCol, curRow, aheadCol, d.dx);
          if (pushChain && pushChain.length > 0) {
            // Move farthest apple first so tile occupancy stays cleanly non-overlapping
            for (let pi = pushChain.length - 1; pi >= 0; pi--) {
              const targetApple = pushChain[pi];
              const destCol = targetApple.col + d.dx;
              targetApple.col = destCol;
              targetApple.state = 'PUSHING';
              targetApple.targetX = destCol * TILE + TILE / 2;
            }
            lastBfsCol = -1;
          }
        }

        const nextCenterX = aheadCol * TILE + TILE / 2;
        const nextCenterY = aheadRow * TILE + TILE / 2;
        const distToNext = (d.dx !== 0)
          ? Math.abs(nextCenterX - player.x)
          : Math.abs(nextCenterY - player.y);

        const step = Math.min(remDist, Math.max(0.5, distToNext));
        player.x += d.dx * step;
        player.y += d.dy * step;
        remDist -= step;
      }

      const newCol = Math.floor(player.x / TILE);
      const newRow = Math.floor(player.y / TILE);
      harvestTileUnderPlayer(newCol, newRow);
    }

    player.x = Math.max(TILE / 2, Math.min(WORLD_W - TILE / 2, player.x));
    player.y = Math.max(TILE / 2, Math.min(WORLD_H - TILE / 2, player.y));

    if (activeBomb && activeBomb.playerOverlap) {
      if (Math.abs(player.x - activeBomb.x) >= TILE * 0.85 ||
          Math.abs(player.y - activeBomb.y) >= TILE * 0.85) {
        activeBomb.playerOverlap = false;
      }
    }

    const actuallyMoved = Math.hypot(player.x - prevPx, player.y - prevPy) > 0.05;
    player.moving = actuallyMoved;
    Sound.setPlayerWalking(actuallyMoved);

    checkPlayerSectorEntry();

    const pColNow = Math.floor(player.x / TILE);
    const pRowNow = Math.floor(player.y / TILE);
    for (let i = cakes.length - 1; i >= 0; i--) {
      const ck = cakes[i];
      if (canCrossTileBoundary(pColNow, pRowNow, ck.col, ck.row) &&
          Math.hypot(player.x - ck.x, player.y - ck.y) < TILE * 0.65) {
        cakes.splice(i, 1);
        triggerBonusCake(ck);
      }
    }
  }

  /* =====================================================================
     11. POWERBALL PHYSICS (Respects Locked Walls + Fast Charge Relic)
     ===================================================================== */
  function throwPowerball() {
    if (gameState !== 'PLAYING') return;
    if (bomberMode) {
      placeBomberBomb();
      return;
    }
    if (digDugMode) {
      triggerAirPump();
      return;
    }
    if (ball.state !== 'READY') return;
    ball.state = 'FLYING';
    ball.x = player.x;
    ball.y = player.y;
    ball.dir = player.dir;
    ball.age = 0;
    Sound.throwBall();
  }

  function pumpEnemyStep(e, amount) {
    const idx = enemies.indexOf(e);
    if (idx === -1) {
      detachAirPump();
      return;
    }
    const prevStage = e.inflateStage || 0;
    e.inflateVal = Math.min(4.0, (e.inflateVal || 0) + amount);
    e.inflateStage = Math.min(4, Math.max(1, Math.ceil(e.inflateVal)));
    e.deflateTimer = 0.72;
    e.breathState = 'NONE';
    e.breathTimer = 0;

    if (e.inflateVal >= 4.0) {
      const shotHoriz = (pump.dir.dx !== 0);
      detachAirPump();
      Sound.pumpPop();
      if (e.type === 'BOSS') {
        damageBossEnemy(idx, e.x, e.y);
      } else {
        const pts = e.type === 'ALPHA' ? 1000 : (e.type === 'FYGAR' ? (shotHoriz ? 1000 : 800) : 500);
        const popColor = e.type === 'ALPHA' ? '#facc15' : '#fb923c';
        onEnemyDefeated(idx, pts, popColor);
      }
    } else if (e.inflateStage > prevStage) {
      Sound.pumpInflate(e.inflateStage);
    }
  }

  function triggerAirPump() {
    const fastMult = hasSkill('FAST_CHARGE') ? 2.0 : 1.0;
    if (pump.state === 'IDLE' && pump.cooldown <= 0) {
      const curWant = getDesiredDir();
      pump.state = 'EXTENDING';
      pump.dir = player.dir;
      pump.len = 8;
      pump.shotMoveDir = curWant ? curWant.code : null;
      pump.moveGrace = 0.15;
      Sound.harpoonShoot();
    } else if (pump.state === 'LATCHED' && pump.targetEnemy) {
      pump.holdTimer = 0.26 / fastMult;
      pumpEnemyStep(pump.targetEnemy, 1.0 * fastMult);
    }
  }

  function updateAirPump(dt) {
    if (pump.cooldown > 0) pump.cooldown = Math.max(0, pump.cooldown - dt);
    if (pump.moveGrace > 0) pump.moveGrace = Math.max(0, pump.moveGrace - dt);
    const fastMult = hasSkill('FAST_CHARGE') ? 2.0 : 1.0;

    if (pump.state === 'EXTENDING') {
      const maxLen = TILE * 3.0;
      pump.len = Math.min(maxLen, pump.len + 13.5 * TILE * fastMult * dt);
      const pCol = Math.floor(player.x / TILE);
      const pRow = Math.floor(player.y / TILE);
      let prevC = pCol;
      let prevR = pRow;

      for (let d = 6; d <= pump.len; d += 6) {
        const sx = player.x + pump.dir.dx * d;
        const sy = player.y + pump.dir.dy * d;
        const tc = Math.floor(sx / TILE);
        const tr = Math.floor(sy / TILE);

        if (tc < 0 || tc >= WORLD_COLS || tr < 0 || tr >= WORLD_ROWS ||
            !canCrossTileBoundary(prevC, prevR, tc, tr) ||
            ((tc !== pCol || tr !== pRow) && getTile(tc, tr) !== T_TUNNEL) ||
            hasAppleAt(tc, tr, null)) {
          detachAirPump();
          pump.cooldown = 0.06 / fastMult;
          return;
        }
        prevC = tc;
        prevR = tr;

        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          const eCol = Math.floor(e.x / TILE);
          const eRow = Math.floor(e.y / TILE);
          if (!canCrossTileBoundary(pCol, pRow, eCol, eRow)) continue;
          if (Math.hypot(sx - e.x, sy - e.y) < TILE * 0.58) {
            pump.state = 'LATCHED';
            pump.targetEnemy = e;
            pump.holdTimer = 0.26 / fastMult;
            pumpEnemyStep(e, 1.0);
            return;
          }
        }
      }

      if (pump.len >= maxLen) {
        detachAirPump();
        pump.cooldown = 0.06 / fastMult;
      }
    } else if (pump.state === 'LATCHED') {
      if (!pump.targetEnemy || enemies.indexOf(pump.targetEnemy) === -1) {
        detachAirPump();
        return;
      }
      if (isActionHeld()) {
        pump.holdTimer -= dt;
        if (pump.holdTimer <= 0) {
          pump.holdTimer += 0.26 / fastMult;
          pumpEnemyStep(pump.targetEnemy, 1.0);
        }
      }
    }
  }

  function placeBomberBomb() {
    if (activeBomb !== null) return; // Max 1 bomb active at a time
    const c = Math.floor(player.x / TILE);
    const r = Math.floor(player.y / TILE);
    if (c < 0 || c >= WORLD_COLS || r < 0 || r >= WORLD_ROWS) return;
    if (hasAppleAt(c, r, null)) return;

    setTile(c, r, T_TUNNEL);
    activeBomb = {
      col: c,
      row: r,
      x: c * TILE + TILE / 2,
      y: r * TILE + TILE / 2,
      timer: 2.0,
      maxTimer: 2.0,
      playerOverlap: true
    };
    lastBfsCol = -1;
    Sound.placeBomb();
  }

  function detonateBomberBomb(b) {
    activeBomb = null;
    lastBfsCol = -1;
    Sound.explodeBomb();

    const cells = [{ col: b.col, row: b.row, kind: 'CENTER', dirCode: null }];
    for (let di = 0; di < DIR_LIST.length; di++) {
      const d = DIR_LIST[di];
      let prevC = b.col;
      let prevR = b.row;
      for (let step = 1; step <= 2; step++) {
        const nc = b.col + d.dx * step;
        const nr = b.row + d.dy * step;
        if (!canCrossTileBoundary(prevC, prevR, nc, nr)) break;
        if (getTile(nc, nr) !== T_TUNNEL) break; // No damage to dirt/walls
        const blockingObj = hasAppleAt(nc, nr, null);
        if (blockingObj) {
          // Apples take no damage and block the flame; leftover ST.50 granite rocks shatter if hit
          if (blockingObj.isRock && blockingObj.state === 'IDLE') {
            blockingObj.state = 'SPLITTING';
            blockingObj.timer = 0.35;
            addBurst(blockingObj.x, blockingObj.y, '#fb923c', 10);
          }
          break;
        }
        cells.push({
          col: nc,
          row: nr,
          kind: step === 2 ? 'END' : 'MID',
          dirCode: d.code
        });
        prevC = nc;
        prevR = nr;
      }
    }

    blastSeq++;
    activeBlast = {
      id: blastSeq,
      cells: cells,
      timer: 0.38,
      maxTimer: 0.38
    };

    for (let i = 0; i < cells.length; i++) {
      const cx = cells[i].col * TILE + TILE / 2;
      const cy = cells[i].row * TILE + TILE / 2;
      addBurst(cx, cy, i === 0 ? '#fde047' : '#fb923c', i === 0 ? 10 : 5);
    }
  }

  function applyBlastHits() {
    if (!activeBlast || activeBlast.timer <= 0.05) return;
    const cells = activeBlast.cells;
    const bId = activeBlast.id;

    // 1) Damage enemies & Mini-Bosses (-3 HP per bomb, max 1 hit per explosion)
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.lastBlastId === bId) continue;
      const eCol = Math.floor(e.x / TILE);
      const eRow = Math.floor(e.y / TILE);

      let hit = false;
      for (let ci = 0; ci < cells.length; ci++) {
        const cell = cells[ci];
        if (!canCrossTileBoundary(cell.col, cell.row, eCol, eRow)) continue;
        const cx = cell.col * TILE + TILE / 2;
        const cy = cell.row * TILE + TILE / 2;
        if (Math.abs(e.x - cx) < TILE * 0.72 && Math.abs(e.y - cy) < TILE * 0.72) {
          hit = true;
          break;
        }
      }

      if (hit) {
        e.lastBlastId = bId;
        if (e.type === 'BOSS') {
          damageBossEnemy(i, e.x, e.y, 3);
        } else {
          const pts = e.type === 'ALPHA' ? 1000 : 600;
          onEnemyDefeated(i, pts, '#fb923c');
        }
        if (gameState !== 'PLAYING') return;
      }
    }

    // 2) Damage player (unless protected by invulnTimer or Emergency Shield)
    if (player.invulnTimer <= 0) {
      const pCol = Math.floor(player.x / TILE);
      const pRow = Math.floor(player.y / TILE);
      let playerHit = false;
      for (let ci = 0; ci < cells.length; ci++) {
        const cell = cells[ci];
        if (!canCrossTileBoundary(cell.col, cell.row, pCol, pRow)) continue;
        const cx = cell.col * TILE + TILE / 2;
        const cy = cell.row * TILE + TILE / 2;
        if (Math.abs(player.x - cx) < TILE * 0.60 && Math.abs(player.y - cy) < TILE * 0.60) {
          playerHit = true;
          break;
        }
      }

      if (playerHit) {
        if (hasSkill('SHIELD') && shieldAvailable) {
          const psx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(pCol / SEC_COLS)));
          const psy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(pRow / SEC_ROWS)));
          shieldAvailable = false;
          player.invulnTimer = 1.2;
          Sound.shieldDeflect();
          addBurst(player.x, player.y, '#38bdf8', 14);
          addPopup(player.x, player.y - 20, '🛡️ 폭발 방어!', '#38bdf8');
          showToast('🛡️ 칸(' + (psx + 1) + ',' + (psy + 1) + ') 비상 보호막으로 폭탄 폭발 방어!', '#38bdf8');
        } else {
          triggerPlayerDeath();
        }
      }
    }
  }

  function updateBomberman(dt) {
    if (activeBomb) {
      if (activeBomb.playerOverlap) {
        if (Math.abs(player.x - activeBomb.x) >= TILE * 0.85 ||
            Math.abs(player.y - activeBomb.y) >= TILE * 0.85) {
          activeBomb.playerOverlap = false;
        }
      }
      activeBomb.timer -= dt;
      if (activeBomb.timer <= 0) {
        detonateBomberBomb(activeBomb);
      }
    }

    if (activeBlast) {
      applyBlastHits();
      if (gameState !== 'PLAYING') return;
      activeBlast.timer -= dt;
      if (activeBlast.timer <= 0) {
        activeBlast = null;
      }
    }
  }

  function isBallOpenFrom(fromCol, fromRow, toCol, toRow) {
    if (!canCrossTileBoundary(fromCol, fromRow, toCol, toRow)) return false;
    if (getTile(toCol, toRow) !== T_TUNNEL) return false;
    if (hasAppleAt(toCol, toRow, null)) return false;
    return true;
  }

  function updatePowerball(dt) {
    if (ball.state === 'READY') return;

    if (ball.state === 'RECHARGING') {
      const baseRate = player.moving ? 0.58 : 0.36;
      const mult = hasSkill('FAST_CHARGE') ? 2.0 : 1.0;
      ball.recharge += baseRate * mult * dt;
      if (ball.recharge >= 1) {
        ball.recharge = 0;
        ball.state = 'READY';
        Sound.catchBall();
        addBurst(player.x, player.y, '#38bdf8', 6);
      }
      return;
    }

    ball.age += dt;
    let rem = BALL_SPEED * dt;

    while (rem > 0.001) {
      const c = Math.floor(ball.x / TILE);
      const r = Math.floor(ball.y / TILE);
      const cx = c * TILE + TILE / 2;
      const cy = r * TILE + TILE / 2;
      const d = ball.dir;

      if (d.dx !== 0) ball.y = cy;
      else ball.x = cx;

      const distCenter = (d.dx !== 0) ? (cx - ball.x) * d.dx : (cy - ball.y) * d.dy;

      if (distCenter > 0) {
        const step = Math.min(rem, distCenter);
        ball.x += d.dx * step;
        ball.y += d.dy * step;
        rem -= step;
      } else {
        const fc = c + d.dx;
        const fr = r + d.dy;
        if (!isBallOpenFrom(c, r, fc, fr)) {
          if (boulderMode && canCrossTileBoundary(c, r, fc, fr)) {
            const hitRock = hasAppleAt(fc, fr, null);
            if (hitRock && hitRock.isRock && hitRock.state === 'IDLE') {
              hitRock.state = 'SPLITTING';
              hitRock.timer = 0.35;
              ball.state = 'RECHARGING';
              ball.recharge = 0.15;
              Sound.appleCrack();
              addBurst(hitRock.x, hitRock.y, '#fb923c', 10);
              lastBfsCol = -1;
              return;
            }
          }
          ball.x = cx;
          ball.y = cy;
          const perps = DIR_LIST.filter(function (cand) {
            return cand.code !== d.code && cand.code !== d.opp && isBallOpenFrom(c, r, c + cand.dx, r + cand.dy);
          });
          if (perps.length > 0) {
            ball.dir = perps[Math.floor(Math.random() * perps.length)];
          } else {
            ball.dir = DIRS[d.opp];
          }
          if (Math.hypot(ball.x - player.x, ball.y - player.y) < VIEW_W) {
            Sound.bounce();
          }
          continue;
        }

        const ncx = fc * TILE + TILE / 2;
        const ncy = fr * TILE + TILE / 2;
        const distNext = (d.dx !== 0) ? Math.abs(ncx - ball.x) : Math.abs(ncy - ball.y);
        const step = Math.min(rem, Math.max(0.5, distNext));
        ball.x += d.dx * step;
        ball.y += d.dy * step;
        rem -= step;
      }

      const bCol = Math.floor(ball.x / TILE);
      const bRow = Math.floor(ball.y / TILE);
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const eCol = Math.floor(e.x / TILE);
        const eRow = Math.floor(e.y / TILE);
        if (!canCrossTileBoundary(bCol, bRow, eCol, eRow)) continue;

        if (Math.hypot(ball.x - e.x, ball.y - e.y) < TILE * 0.62) {
          ball.state = 'RECHARGING';
          ball.recharge = 0;

          if (e.type === 'BOSS') {
            damageBossEnemy(i, ball.x, ball.y);
          } else {
            const pts = e.type === 'ALPHA' ? 1000 : 500;
            onEnemyDefeated(i, pts, '#38bdf8');
          }
          return;
        }
      }

      const pCol = Math.floor(player.x / TILE);
      const pRow = Math.floor(player.y / TILE);
      if (ball.age > 0.16 &&
          canCrossTileBoundary(bCol, bRow, pCol, pRow) &&
          Math.hypot(ball.x - player.x, ball.y - player.y) < TILE * 0.62) {
        ball.state = 'READY';
        Sound.catchBall();
        return;
      }
    }

    if (ball.age > 5.0 || Math.hypot(ball.x - player.x, ball.y - player.y) > TILE * 16) {
      ball.state = 'RECHARGING';
      ball.recharge = 0.25;
    }
  }

  /* =====================================================================
     12. APPLE GRAVITY, PLAYER HOLD, LOCKED BORDER LANDING & BOSS -1 HP
     ===================================================================== */
  function isPlayerUnderApple(a) {
    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);
    if (!canCrossTileBoundary(a.col, a.row, pCol, pRow)) return false;
    return (
      Math.abs(player.x - a.x) < TILE * 0.78 &&
      player.y > a.y &&
      player.y <= a.y + TILE * 1.55
    );
  }

  function isAppleBelowSpaceOpen(a, fromRow, belowRow) {
    if (belowRow >= WORLD_ROWS) return false;
    if (!canCrossTileBoundary(a.col, fromRow, a.col, belowRow)) return false;
    if (getTile(a.col, belowRow) !== T_TUNNEL) return false;
    if (hasAppleAt(a.col, belowRow, a) || hasBombAt(a.col, belowRow)) return false;
    return true;
  }

  function updateApples(dt) {
    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);

    for (let i = apples.length - 1; i >= 0; i--) {
      const a = apples[i];

      if (a.state === 'IDLE' && !a.heldByPlayer &&
          (Math.abs(a.col - pCol) > 28 || Math.abs(a.row - pRow) > 32)) {
        continue;
      }

      const spaceBelowOpen = isAppleBelowSpaceOpen(a, a.row, a.row + 1);

      if (a.state === 'PUSHING') {
        a.heldByPlayer = false;
        const diff = a.targetX - a.x;
        const step = getCurrentPlayerSpeed() * dt;
        if (Math.abs(diff) <= step) {
          a.x = a.targetX;
          a.state = 'IDLE';
          lastBfsCol = -1;
        } else {
          a.x += Math.sign(diff) * step;
        }
      } else if (a.state === 'IDLE') {
        if (spaceBelowOpen) {
          if (isPlayerUnderApple(a)) {
            a.heldByPlayer = true;
          } else {
            const releasedFromPlayer = a.heldByPlayer;
            a.heldByPlayer = false;
            a.state = 'WOBBLE';
            a.timer = releasedFromPlayer ? 0.20 : 0.42;
          }
        } else {
          a.heldByPlayer = false;
          if (a.isRock && a.row + 1 < WORLD_ROWS) {
            const underRock = hasAppleAt(a.col, a.row + 1, a);
            if (underRock && underRock.state === 'IDLE') {
              const dirs = [-1, 1];
              for (let di = 0; di < 2; di++) {
                const sc = a.col + dirs[di];
                if (canCrossTileBoundary(a.col, a.row, sc, a.row) &&
                    canCrossTileBoundary(sc, a.row, sc, a.row + 1) &&
                    getTile(sc, a.row) === T_TUNNEL &&
                    getTile(sc, a.row + 1) === T_TUNNEL &&
                    !hasAppleAt(sc, a.row, a) &&
                    !hasAppleAt(sc, a.row + 1, a) &&
                    !(pCol === sc && (pRow === a.row || pRow === a.row + 1))) {
                  a.col = sc;
                  a.targetX = sc * TILE + TILE / 2;
                  a.state = 'PUSHING';
                  lastBfsCol = -1;
                  break;
                }
              }
            }
          }
        }
      } else if (a.state === 'WOBBLE') {
        if (!spaceBelowOpen) {
          a.state = 'IDLE';
          a.heldByPlayer = false;
          a.timer = 0;
        } else if (isPlayerUnderApple(a)) {
          a.heldByPlayer = true;
          a.timer = Math.max(a.timer, 0.20);
        } else {
          a.heldByPlayer = false;
          a.timer -= dt;
          if (a.timer <= 0) {
            a.state = 'FALLING';
            a.fallStartRow = a.row;
            a.crushedCount = 0;
            lastBfsCol = -1;
          }
        }
      } else if (a.state === 'FALLING') {
        const prevRow = a.row;
        a.y += APPLE_FALL_SPEED * dt;

        // Check if bottom edge of falling apple hits dirt, another apple, or a locked horizontal sector wall
        const belowRow = Math.floor((a.y + TILE / 2) / TILE);
        let hitFloor = false;
        if (belowRow > prevRow) {
          if (!isAppleBelowSpaceOpen(a, prevRow, belowRow)) {
            hitFloor = true;
          }
        }

        if (!hitFloor) {
          a.row = Math.floor(a.y / TILE);
        }

        // Crush enemies (or deal 1 HP damage to Mini-Boss & split immediately)
        let appleShatteredOnBoss = false;
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          const eRow = Math.floor(e.y / TILE);
          if (!canCrossTileBoundary(a.col, prevRow, e.col, eRow) &&
              !canCrossTileBoundary(a.col, a.row, e.col, eRow)) {
            continue;
          }
          if (Math.abs(e.x - a.x) < TILE * 0.68 && Math.abs(e.y - a.y) < TILE * 0.68) {
            if (e.type === 'BOSS') {
              a.state = 'SPLITTING';
              a.timer = 0.42;
              Sound.appleCrack();
              lastBfsCol = -1;
              damageBossEnemy(j, a.x, a.y);
              appleShatteredOnBoss = true;
              break;
            } else {
              a.crushedCount++;
              const baseCrush = a.isRock ? 1500 : 1000;
              const multPts = baseCrush * Math.pow(2, Math.min(3, a.crushedCount - 1));
              onEnemyDefeated(j, multPts, a.isRock ? '#22d3ee' : '#facc15');
              if (gameState !== 'PLAYING') return;
            }
          }
        }
        if (appleShatteredOnBoss) {
          if (gameState !== 'PLAYING') return;
          continue;
        }

        // Crush player if directly underneath in same unlocked sector
        if (canCrossTileBoundary(a.col, a.row, pCol, pRow) &&
            Math.abs(player.x - a.x) < TILE * 0.54 &&
            Math.abs(player.y - a.y) < TILE * 0.54 &&
            player.y >= a.y - 6) {
          triggerPlayerDeath();
          return;
        }

        if (hitFloor) {
          const landRow = Math.max(0, belowRow - 1);
          a.row = landRow;
          a.y = landRow * TILE + TILE / 2;
          lastBfsCol = -1;
          if (!a.isRock && (landRow - a.fallStartRow >= 2 || a.crushedCount > 0)) {
            a.state = 'SPLITTING';
            a.timer = 0.42;
            if (Math.hypot(a.x - player.x, a.y - player.y) < VIEW_W * 1.1) {
              Sound.appleCrack();
            }
          } else {
            if (a.isRock && landRow > a.fallStartRow && Math.hypot(a.x - player.x, a.y - player.y) < VIEW_W) {
              Sound.dig();
            }
            a.state = 'IDLE';
          }
        }
      } else if (a.state === 'SPLITTING') {
        a.timer -= dt;
        if (a.timer <= 0) {
          apples.splice(i, 1);
          lastBfsCol = -1;
        }
      }
    }
  }

  /* =====================================================================
     13. ENEMY AI (STRICT TUNNEL-ONLY, RESPECTS LOCKED WALLS & SHIELD)
     ===================================================================== */
  function chooseEnemyStep(e) {
    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);

    const validDirs = [];
    for (let i = 0; i < DIR_LIST.length; i++) {
      const d = DIR_LIST[i];
      const nc = e.col + d.dx;
      const nr = e.row + d.dy;
      if (!canCrossTileBoundary(e.col, e.row, nc, nr)) continue;
      if (getTile(nc, nr) !== T_TUNNEL) continue;
      if (hasAppleAt(nc, nr, null) || hasBombAt(nc, nr)) continue;
      validDirs.push(d);
    }

    if (validDirs.length === 0) {
      e.nextCol = e.col;
      e.nextRow = e.row;
      return;
    }

    let choices = validDirs.filter(function (d) { return d.code !== e.dir.opp; });
    if (choices.length === 0) {
      choices = validDirs;
    }

    let bestDir = choices[0];
    let bestScoreMetric = Infinity;

    for (let i = 0; i < choices.length; i++) {
      const d = choices[i];
      const nc = e.col + d.dx;
      const nr = e.row + d.dy;
      const tunnelSteps = bfsDist[nr * WORLD_COLS + nc];

      let metric;
      if (tunnelSteps >= 0) {
        if (e.type === 'ALPHA' && tunnelSteps < 4) {
          metric = (10 - tunnelSteps) + Math.random() * 0.45;
        } else {
          metric = tunnelSteps + Math.random() * 0.45;
        }
      } else {
        metric = 1000 + Math.hypot(nc - pCol, nr - pRow) * 0.25 + Math.random() * 1.5;
      }

      if (metric < bestScoreMetric) {
        bestScoreMetric = metric;
        bestDir = d;
      }
    }

    e.dir = bestDir;
    e.nextCol = e.col + bestDir.dx;
    e.nextRow = e.row + bestDir.dy;
  }

  function calcFygarBreathReach(col, row, dirX) {
    let reach = 0;
    let prevC = col;
    for (let s = 1; s <= 3; s++) {
      const nc = col + dirX * s;
      if (!canCrossTileBoundary(prevC, row, nc, row)) break;
      if (getTile(nc, row) !== T_TUNNEL || hasAppleAt(nc, row, null)) break;
      reach = s;
      prevC = nc;
    }
    return reach;
  }

  function updateEnemyDigDugState(e, pCol, pRow, dt) {
    if (e.dir && e.dir.dx !== 0) {
      e.facingX = e.dir.dx;
    }

    // Inflated enemies pause movement & breath, and slowly deflate if pumping stops
    if (e.inflateVal && e.inflateVal > 0) {
      e.breathState = 'NONE';
      e.breathTimer = 0;
      if (pump.state !== 'LATCHED' || pump.targetEnemy !== e || !isActionHeld()) {
        e.deflateTimer = Math.max(0, (e.deflateTimer || 0) - dt);
        if (e.deflateTimer <= 0) {
          e.inflateVal = Math.max(0, e.inflateVal - 1.15 * dt);
          e.inflateStage = Math.ceil(e.inflateVal);
          if (e.inflateVal <= 0 && pump.targetEnemy === e) {
            detachAirPump();
          }
        }
      }
      return true;
    }

    if (freezeTimer > 0) {
      if (e.breathState && e.breathState !== 'NONE') {
        e.breathState = 'NONE';
        e.breathTimer = 0;
      }
      return false;
    }
    if (e.type !== 'FYGAR') return false;

    if (e.breathState === 'WARN') {
      e.breathTimer -= dt;
      if (e.breathTimer <= 0) {
        const rch = calcFygarBreathReach(e.col, e.row, e.breathDirX || 1);
        if (rch >= 1) {
          e.breathState = 'FIRE';
          e.breathTimer = 0.46;
          e.breathReach = rch;
          Sound.fygarFire();
        } else {
          e.breathState = 'NONE';
          e.fireCooldown = 2.2;
        }
      }
      return true;
    }

    if (e.breathState === 'FIRE') {
      e.breathTimer -= dt;
      const curLen = e.breathReach * TILE * Math.min(1, (0.46 - e.breathTimer) / 0.14 + 0.35);
      const sX = e.x + e.breathDirX * 12;
      const eX = sX + e.breathDirX * curLen;

      if (canCrossTileBoundary(e.col, e.row, pCol, pRow) &&
          Math.abs(player.y - e.y) < TILE * 0.56 &&
          player.x >= Math.min(sX, eX) - 8 &&
          player.x <= Math.max(sX, eX) + 8 &&
          player.invulnTimer <= 0) {
        if (hasSkill('SHIELD') && shieldAvailable) {
          const psx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(pCol / SEC_COLS)));
          const psy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(pRow / SEC_ROWS)));
          shieldAvailable = false;
          player.invulnTimer = 1.2;
          Sound.shieldDeflect();
          addBurst(player.x, player.y, '#38bdf8', 14);
          addPopup(player.x, player.y - 20, '🛡️ 불꽃 방어!', '#38bdf8');
          showToast('🛡️ 칸(' + (psx + 1) + ',' + (psy + 1) + ') 비상 보호막으로 불꽃 방어!', '#38bdf8');
        } else {
          triggerPlayerDeath();
          return true;
        }
      }

      if (e.breathTimer <= 0) {
        e.breathState = 'NONE';
        e.fireCooldown = 2.8 + Math.random() * 1.2;
      }
      return true;
    }

    e.fireCooldown = (e.fireCooldown || 2.4) - dt;
    if (e.fireCooldown <= 0) {
      const prefDir = Math.abs(player.y - e.y) < TILE * 1.5
        ? (player.x >= e.x ? 1 : -1)
        : (e.facingX || 1);
      const rch = calcFygarBreathReach(e.col, e.row, prefDir);
      if (rch >= 1 && Math.hypot(e.x - player.x, e.y - player.y) < VIEW_W * 0.95) {
        e.facingX = prefDir;
        e.breathDirX = prefDir;
        e.breathReach = rch;
        e.breathState = 'WARN';
        e.breathTimer = 0.55;
        return true;
      }
      e.fireCooldown = 0.85;
    }
    return false;
  }

  function updateEnemies(dt) {
    if (bfsTimer > 0) bfsTimer -= dt;
    rebuildTunnelDistanceMap(false);

    if (freezeTimer > 0) {
      freezeTimer = Math.max(0, freezeTimer - dt);
      if (freezeTimer <= 0) {
        Sound.setAlphaMode(false);
      }
    }

    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hitFlash && e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt);
      }

      if (updateEnemyDigDugState(e, pCol, pRow, dt)) {
        if (gameState !== 'PLAYING') return;
        continue;
      }

      const isSpecial = (e.type === 'ALPHA' || e.type === 'GUARD');
      if (!isSpecial && freezeTimer > 0) {
        continue;
      }

      if ((e.nextCol !== e.col || e.nextRow !== e.row) &&
          (!canCrossTileBoundary(e.col, e.row, e.nextCol, e.nextRow) ||
           getTile(e.nextCol, e.nextRow) !== T_TUNNEL ||
           hasAppleAt(e.nextCol, e.nextRow, null) ||
           hasBombAt(e.nextCol, e.nextRow))) {
        e.nextCol = e.col;
        e.nextRow = e.row;
        e.dir = DIRS[e.dir.opp];
      }

      const secOfEnemy = e.sectorIdx >= 0 ? sectors[e.sectorIdx] : null;
      const spdMult = (e.type === 'FIREFLY' && secOfEnemy && secOfEnemy.stageNum >= 47)
        ? (1 + (secOfEnemy.stageNum - 46) * 0.035)
        : 1;
      let rem = ENEMY_SPEED * spdMult * dt;
      let guard = 0;
      while (rem > 0.0001 && guard++ < 4) {
        const tx = e.nextCol * TILE + TILE / 2;
        const ty = e.nextRow * TILE + TILE / 2;
        const dx = tx - e.x;
        const dy = ty - e.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= 0.001) {
          e.col = e.nextCol;
          e.row = e.nextRow;
          e.x = tx;
          e.y = ty;
          chooseEnemyStep(e);
          if (e.nextCol === e.col && e.nextRow === e.row) break;
        } else if (rem >= dist) {
          e.x = tx;
          e.y = ty;
          e.col = e.nextCol;
          e.row = e.nextRow;
          rem -= dist;
          chooseEnemyStep(e);
          if (e.nextCol === e.col && e.nextRow === e.row) break;
        } else {
          e.x += (dx / dist) * rem;
          e.y += (dy / dist) * rem;
          rem = 0;
        }
      }

      const eCol = Math.floor(e.x / TILE);
      const eRow = Math.floor(e.y / TILE);
      if (canCrossTileBoundary(eCol, eRow, pCol, pRow) &&
          Math.hypot(e.x - player.x, e.y - player.y) < TILE * 0.58) {
        if (player.invulnTimer > 0) {
          continue;
        }
        // Emergency Shield: blocks 1 hit per sector visit, NO enemy freeze & NO freeze sound
        if (hasSkill('SHIELD') && shieldAvailable) {
          const psx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(pCol / SEC_COLS)));
          const psy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(pRow / SEC_ROWS)));
          shieldAvailable = false;
          player.invulnTimer = 1.2;
          Sound.shieldDeflect();
          addBurst(player.x, player.y, '#38bdf8', 14);
          addPopup(player.x, player.y - 20, '🛡️ 보호막 방어!', '#38bdf8');
          showToast('🛡️ 칸(' + (psx + 1) + ',' + (psy + 1) + ') 비상 보호막 발동! 다른 칸 진입 시 재충전!', '#38bdf8');
          continue;
        }

        triggerPlayerDeath();
        return;
      }
    }
  }

  /* =====================================================================
     14. DEATH -> COMPLETE FRESH START AT ST.1 (1,1) & VICTORY
     ===================================================================== */
  function triggerPlayerDeath() {
    if (gameState !== 'PLAYING') return;

    const pct = getConquestPct();
    if (score > bestScore) bestScore = score;
    if (pct > bestConquestPct) bestConquestPct = pct;
    saveRecords();

    lastRunSummary = { score: score, pct: pct };

    detachAirPump();
    fireBtnHeld = false;
    Sound.setPlayerWalking(false);
    gameState = 'DYING';
    deathTimer = 1.05;
    freezeTimer = 0;
    Sound.setAlphaMode(false);
    Sound.stopBgm();
    Sound.die();
    addBurst(player.x, player.y, '#ef4444', 18);
  }

  function resetToFreshStart(waitForFirstInput) {
    buildOpenWorld();

    score = 0;
    extraCollected = [false, false, false, false, false];
    freezeTimer = 0;
    digDugMode = false;
    boulderMode = false;
    bomberMode = false;
    activeBomb = null;
    activeBlast = null;
    fireBtnHeld = false;
    detachAirPump();

    // Completely reset roguelike skills & boss reward flags on death/restart
    ownedSkills = [];
    currentSkillChoices = [];
    boss5RewardOffered = false;
    boss15RewardOffered = false;
    shieldAvailable = false;
    lastPlayerSectorIdx = -1;
    lastRelicsSignature = '';

    Sound.setAlphaMode(false);
    Sound.setDigDugMode(false);
    Sound.setBoulderMode(false);
    Sound.setBomberMode(false);
    Sound.setPlayerWalking(false);

    player.x = START_COL * TILE + TILE / 2;
    player.y = START_ROW * TILE + TILE / 2;
    player.dir = DIRS.RIGHT;
    player.moving = false;
    player.cherryChain = 0;
    player.cherryGrace = 0;
    player.gemChain = 0;
    player.gemGrace = 0;
    player.pushCrackTimer = 0;
    player.invulnTimer = 0;

    ball.state = 'READY';
    ball.recharge = 0;

    updateCamera(true);
    rebuildTunnelDistanceMap(true);

    document.getElementById('startModal').classList.remove('open');
    document.getElementById('endModal').classList.remove('open');
    relicModalEl.classList.remove('open');

    if (waitForFirstInput) {
      heldKeys.clear();
      setTouchDpad(null);
      gameState = 'READY';
      Sound.stopBgm();
      const prevTxt = lastRunSummary
        ? (' (직전 ' + lastRunSummary.score.toLocaleString() + '점 · ' + lastRunSummary.pct + '%)')
        : '';
      showToast('🔄 처음부터 새로운 시작! 이동하면 출발합니다' + prevTxt, '#38bdf8');
    } else {
      lastRunSummary = null;
      gameState = 'PLAYING';
      checkPlayerSectorEntry();
      Sound.startBgm();
    }

    updateHUD();
  }

  function activateFromReadyState() {
    if (gameState !== 'READY') return;
    lastRunSummary = null;
    gameState = 'PLAYING';
    checkPlayerSectorEntry();
    Sound.startBgm();
    updateHUD();
  }

  function warpToStage20Test() {
    Sound.unlock();
    document.getElementById('btnResumePlay').classList.add('is-hidden');
    resetToFreshStart(false);

    enemies = [];
    cakes = [];
    spawnerKills = 0;
    clearedSectorCount = 0;

    // Clear ST.1 ~ ST.19 and unlock their snake progression boundaries
    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      if (sec.stageNum < 20) {
        sec.activated = true;
        sec.spawned = sec.maxEnemies;
        sec.aliveFromSector = 0;
        sec.killsFromSector = sec.maxEnemies;
        sec.cakeSpawned = true;
        sec.cleared = true;
        spawnerKills += sec.maxEnemies;
        clearedSectorCount++;
        unlockSnakeNextWall(sec);
      }
    }

    // Auto-equip 2 roguelike skills (ST.5 + ST.15 rewards)
    boss5RewardOffered = true;
    boss15RewardOffered = true;
    const skill1 = STAGE5_POOL[Math.floor(Math.random() * STAGE5_POOL.length)];
    const pool2 = STAGE5_POOL.filter(function (c) { return c !== skill1; }).concat(['STRONGMAN']);
    const skill2 = pool2[Math.floor(Math.random() * pool2.length)];
    ownedSkills = [skill1, skill2];
    shieldAvailable = hasSkill('SHIELD');
    lastRelicsSignature = '';

    // Warp player to safe tunnel spot at top-middle of ST.20 (preserving top 3 rows of 8 apples)
    const sec20 = sectors.find(function (s) { return s.stageNum === 20; });
    const ox = sec20.sx * SEC_COLS;
    const oy = sec20.sy * SEC_ROWS;
    for (let cx = ox + 3; cx <= ox + 6; cx++) {
      setTile(cx, oy + 4, T_TUNNEL);
    }

    player.x = (ox + 3) * TILE + TILE / 2;
    player.y = (oy + 4) * TILE + TILE / 2;
    player.dir = DIRS.RIGHT;
    player.moving = false;
    player.invulnTimer = 1.0;

    lastPlayerSectorIdx = sec20.idx;
    sec20.activated = true;
    sec20.spawnCooldown = 0.25;

    updateCamera(true);
    rebuildTunnelDistanceMap(true);
    updateHUD();
    showToast(
      '🧪 ST.20 보스전 워프! (' + RELIC_META[skill1].icon + RELIC_META[skill1].short + ' + ' + RELIC_META[skill2].icon + RELIC_META[skill2].short + ' 장착)',
      '#facc15'
    );
  }

  function warpToStage40Test() {
    Sound.unlock();
    document.getElementById('btnResumePlay').classList.add('is-hidden');
    resetToFreshStart(false);

    enemies = [];
    cakes = [];
    spawnerKills = 0;
    clearedSectorCount = 0;

    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      if (sec.stageNum < 40) {
        sec.activated = true;
        sec.spawned = sec.maxEnemies;
        sec.aliveFromSector = 0;
        sec.killsFromSector = sec.maxEnemies;
        sec.cakeSpawned = true;
        sec.cleared = true;
        spawnerKills += sec.maxEnemies;
        clearedSectorCount++;
        unlockSnakeNextWall(sec);
      }
    }

    digDugMode = true;
    boulderMode = false;
    Sound.setDigDugMode(true);
    Sound.setBoulderMode(false);

    boss5RewardOffered = true;
    boss15RewardOffered = true;
    const skill1 = 'FAST_CHARGE';
    const pool2 = ['TURBO_DRILL', 'SHIELD', 'STRONGMAN'];
    const skill2 = pool2[Math.floor(Math.random() * pool2.length)];
    ownedSkills = [skill1, skill2];
    shieldAvailable = hasSkill('SHIELD');
    lastRelicsSignature = '';

    const sec40 = sectors.find(function (s) { return s.stageNum === 40; });
    const ox = sec40.sx * SEC_COLS;
    const oy = sec40.sy * SEC_ROWS;
    for (let cx = ox + 3; cx <= ox + 6; cx++) {
      setTile(cx, oy + 4, T_TUNNEL);
    }

    player.x = (ox + 3) * TILE + TILE / 2;
    player.y = (oy + 4) * TILE + TILE / 2;
    player.dir = DIRS.RIGHT;
    player.moving = false;
    player.invulnTimer = 1.0;

    lastPlayerSectorIdx = sec40.idx;
    sec40.activated = true;
    sec40.spawnCooldown = 0.25;

    updateCamera(true);
    rebuildTunnelDistanceMap(true);
    updateHUD();
    showToast(
      '🧪 ST.40 보스전 워프! 처치 시 ST.41 볼더 대시 모드로 진입합니다!',
      '#22d3ee'
    );
  }

  function warpToStage51Test() {
    Sound.unlock();
    document.getElementById('btnResumePlay').classList.add('is-hidden');
    resetToFreshStart(false);

    enemies = [];
    cakes = [];
    spawnerKills = 0;
    clearedSectorCount = 0;

    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      if (sec.stageNum < 51) {
        sec.activated = true;
        sec.spawned = sec.maxEnemies;
        sec.aliveFromSector = 0;
        sec.killsFromSector = sec.maxEnemies;
        sec.gemsCollected = sec.gemsTotal;
        sec.cakeSpawned = true;
        sec.cleared = true;
        spawnerKills += sec.maxEnemies;
        clearedSectorCount++;
        unlockSnakeNextWall(sec);
      }
    }

    digDugMode = false;
    boulderMode = false;
    bomberMode = true;
    activeBomb = null;
    activeBlast = null;
    Sound.setDigDugMode(false);
    Sound.setBoulderMode(false);
    Sound.setBomberMode(true);

    boss5RewardOffered = true;
    boss15RewardOffered = true;
    const skill1 = STAGE5_POOL[Math.floor(Math.random() * STAGE5_POOL.length)];
    const pool2 = STAGE5_POOL.filter(function (c) { return c !== skill1; }).concat(['STRONGMAN']);
    const skill2 = pool2[Math.floor(Math.random() * pool2.length)];
    ownedSkills = [skill1, skill2];
    shieldAvailable = hasSkill('SHIELD');
    lastRelicsSignature = '';

    const sec51 = sectors.find(function (s) { return s.stageNum === 51; });
    const ox = sec51.sx * SEC_COLS;
    const oy = sec51.sy * SEC_ROWS;
    for (let cx = ox + 3; cx <= ox + 6; cx++) {
      setTile(cx, oy + 4, T_TUNNEL);
    }

    player.x = (ox + 3) * TILE + TILE / 2;
    player.y = (oy + 4) * TILE + TILE / 2;
    player.dir = DIRS.RIGHT;
    player.moving = false;
    player.invulnTimer = 1.0;

    lastPlayerSectorIdx = sec51.idx;
    sec51.activated = true;
    sec51.spawnCooldown = 0.25;

    updateCamera(true);
    rebuildTunnelDistanceMap(true);
    updateHUD();
    showToast(
      '🧪 ST.51 봄버맨 워프! (' + RELIC_META[skill1].icon + RELIC_META[skill1].short + ' + ' + RELIC_META[skill2].icon + RELIC_META[skill2].short + ' 장착)',
      '#fb923c'
    );
  }

  function finishVictory(reason) {
    gameState = 'ENDED';
    Sound.setAlphaMode(false);
    Sound.stopBgm();
    Sound.extraFanfare();

    const pct = getConquestPct();
    let isNew = false;
    if (score > bestScore) { bestScore = score; isNew = true; }
    if (pct > bestConquestPct) { bestConquestPct = pct; isNew = true; }
    saveRecords();
    updateHUD();

    document.getElementById('newRecordTag').classList.toggle('show', isNew);
    document.getElementById('endReason').textContent = reason;
    document.getElementById('endScore').textContent = score.toLocaleString();
    document.getElementById('endConquest').textContent = pct + '% (최고 ' + bestConquestPct + '%)';
    document.getElementById('endKills').textContent = spawnerKills + ' / ' + TOTAL_SPAWNER_ENEMIES;
    document.getElementById('endSectors').textContent = clearedSectorCount + ' / ' + PLAYABLE_SECTORS + '칸';

    document.getElementById('endModal').classList.add('open');
  }

  /* =====================================================================
     15. CAMERA, BORDER WALL RENDERER & 10x10 MINIMAP
     ===================================================================== */
  function updateCamera(instant) {
    const targetX = Math.max(0, Math.min(WORLD_W - VIEW_W, player.x - VIEW_W / 2));
    const targetY = Math.max(0, Math.min(WORLD_H - VIEW_H, player.y - VIEW_H / 2));
    if (instant) {
      cam.x = targetX;
      cam.y = targetY;
    } else {
      cam.x += (targetX - cam.x) * 0.22;
      cam.y += (targetY - cam.y) * 0.22;
    }
  }

  function drawLockBadge(bx, by, labelText) {
    ctx.save();
    ctx.font = '900 10px sans-serif';
    const tw = Math.max(38, ctx.measureText(labelText).width + 10);
    const th = 16;
    const rx = Math.round(bx - tw / 2);
    const ry = Math.round(by - th / 2);

    const pulse = 0.78 + 0.22 * Math.sin(animClock * 8);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(rx, ry, tw, th);
    ctx.strokeStyle = 'rgba(250, 204, 21, ' + pulse.toFixed(2) + ')';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx, ry, tw, th);

    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, Math.round(bx), Math.round(by + 0.5));
    ctx.restore();
  }

  function renderSectorBorders(ox, oy, sX0, sX1, sY0, sY1) {
    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);
    const curSx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(pCol / SEC_COLS)));
    const curSy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(pRow / SEC_ROWS)));
    const curSec = sectors[curSy * WORLD_SECS_X + curSx];
    const remKills = curSec ? Math.max(0, curSec.maxEnemies - curSec.killsFromSector) : 0;
    const remGems = curSec ? Math.max(0, curSec.gemsTotal - curSec.gemsCollected) : 0;
    const lockPrefix = (curSec && curSec.isBoulderStage) ? ('🔒💎' + remGems) : ('🔒' + remKills);

    // 1) Vertical Borders between (sx, sy) and (sx + 1, sy)
    for (let sy = sY0; sy <= sY1; sy++) {
      const yTop = sy * SEC_ROWS * TILE - oy;
      const yBot = (sy + 1) * SEC_ROWS * TILE - oy;

      for (let sx = Math.max(0, sX0 - 1); sx <= Math.min(WORLD_SECS_X - 2, sX1); sx++) {
        if (!isSectorRevealed(sectors[sy * WORLD_SECS_X + sx]) &&
            !isSectorRevealed(sectors[sy * WORLD_SECS_X + sx + 1])) continue;
        const xLine = (sx + 1) * SEC_COLS * TILE - ox;
        if (xLine < -24 || xLine > VIEW_W + 24) continue;

        const isOpen = openRightWall[sy * WORLD_SECS_X + sx] === 1;
        ctx.save();
        if (isOpen) {
          ctx.strokeStyle = 'rgba(34, 197, 94, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(xLine, yTop);
          ctx.lineTo(xLine, yBot);
          ctx.stroke();
          ctx.setLineDash([]);

          const midY = (yTop + yBot) / 2;
          ctx.fillStyle = 'rgba(6, 78, 59, 0.9)';
          ctx.fillRect(xLine - 16, midY - 7, 32, 14);
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 1;
          ctx.strokeRect(xLine - 16, midY - 7, 32, 14);
          ctx.fillStyle = '#bbf7d0';
          ctx.font = '900 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('OPEN', xLine, midY + 0.5);
        } else {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(xLine, yTop);
          ctx.lineTo(xLine, yBot);
          ctx.stroke();

          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(xLine, yTop);
          ctx.lineTo(xLine, yBot);
          ctx.stroke();
        }
        ctx.restore();

        // Target next wall badge for the player's current active sector
        if (!isOpen && curSec && !curSec.cleared && curSec.nextTarget && curSy === sy) {
          const nt = curSec.nextTarget;
          if ((nt.dir === 'RIGHT' && curSx === sx) || (nt.dir === 'LEFT' && curSx === sx + 1)) {
            const badgeY = Math.max(24, Math.min(VIEW_H - 24, (yTop + yBot) / 2));
            drawLockBadge(xLine, badgeY, lockPrefix + ' ' + nt.arrow);
          }
        }
      }
    }

    // 2) Horizontal Borders between (sx, sy) and (sx, sy + 1)
    for (let sy = Math.max(0, sY0 - 1); sy <= Math.min(WORLD_SECS_Y - 2, sY1); sy++) {
      const yLine = (sy + 1) * SEC_ROWS * TILE - oy;
      if (yLine < -24 || yLine > VIEW_H + 24) continue;

      for (let sx = sX0; sx <= sX1; sx++) {
        if (!isSectorRevealed(sectors[sy * WORLD_SECS_X + sx]) &&
            !isSectorRevealed(sectors[(sy + 1) * WORLD_SECS_X + sx])) continue;
        const xLeft = sx * SEC_COLS * TILE - ox;
        const xRight = (sx + 1) * SEC_COLS * TILE - ox;
        const isOpen = openDownWall[sy * WORLD_SECS_X + sx] === 1;

        ctx.save();
        if (isOpen) {
          ctx.strokeStyle = 'rgba(34, 197, 94, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(xLeft, yLine);
          ctx.lineTo(xRight, yLine);
          ctx.stroke();
          ctx.setLineDash([]);

          const midX = (xLeft + xRight) / 2;
          ctx.fillStyle = 'rgba(6, 78, 59, 0.9)';
          ctx.fillRect(midX - 16, yLine - 7, 32, 14);
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 1;
          ctx.strokeRect(midX - 16, yLine - 7, 32, 14);
          ctx.fillStyle = '#bbf7d0';
          ctx.font = '900 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('OPEN', midX, yLine + 0.5);
        } else {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(xLeft, yLine);
          ctx.lineTo(xRight, yLine);
          ctx.stroke();

          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(xLeft, yLine);
          ctx.lineTo(xRight, yLine);
          ctx.stroke();
        }
        ctx.restore();

        if (!isOpen && curSec && !curSec.cleared && curSec.nextTarget &&
            curSec.nextTarget.dir === 'DOWN' && curSx === sx && curSy === sy) {
          const badgeX = Math.max(30, Math.min(VIEW_W - 30, (xLeft + xRight) / 2));
          drawLockBadge(badgeX, yLine, lockPrefix + ' ▼');
        }
      }
    }

    // 3) Subtle Stage Corner Tag (ST.1 .. ST.100)
    ctx.save();
    ctx.font = '900 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let sy = sY0; sy <= sY1; sy++) {
      for (let sx = sX0; sx <= sX1; sx++) {
        const sec = sectors[sy * WORLD_SECS_X + sx];
        if (!isSectorRevealed(sec)) continue;
        const lx = sx * SEC_COLS * TILE - ox + 6;
        const ly = sy * SEC_ROWS * TILE - oy + 5;
        if (lx < -50 || lx > VIEW_W || ly < -20 || ly > VIEW_H) continue;

        ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
        ctx.fillRect(lx - 2, ly - 1, sec.isBossStage ? 52 : 38, 13);
        ctx.fillStyle = sec.cleared
          ? '#4ade80'
          : sec.isBossStage
            ? '#facc15'
            : (sec.activated ? '#fde047' : '#94a3b8');
        ctx.fillText(sec.isBossStage ? ('👑ST.' + sec.stageNum) : ('ST.' + sec.stageNum), lx, ly);
      }
    }
    ctx.restore();
  }

  function drawEnemyEntity(e, sprSet, frame, dx, dy) {
    const showFrozen = (freezeTimer > 0 && !(freezeTimer < 2.0 && Math.floor(animClock * 10) % 2 === 0));
    if (e.type === 'FIREFLY') {
      sprSet = showFrozen ? SPRITES.fireflyFrozen : SPRITES.firefly;
    } else if (e.type === 'POOKA') {
      sprSet = showFrozen ? SPRITES.pookaFrozen : SPRITES.pooka;
    } else if (e.type === 'FYGAR') {
      if (showFrozen) {
        sprSet = SPRITES.fygarFrozen;
      } else {
        sprSet = (e.breathState === 'WARN' && Math.floor(animClock * 18) % 2 === 0)
          ? SPRITES.fygarWarn
          : SPRITES.fygar;
      }
    }

    // Fygar horizontal fire telegraph & active flame stream
    if (e.type === 'FYGAR' && e.breathState === 'WARN') {
      ctx.save();
      ctx.fillStyle = 'rgba(251, 146, 60, 0.34)';
      const wx = e.breathDirX > 0 ? dx + 14 : dx - 14 - e.breathReach * TILE;
      ctx.fillRect(Math.round(wx), Math.round(dy - 7), e.breathReach * TILE, 14);
      ctx.restore();
    } else if (e.type === 'FYGAR' && e.breathState === 'FIRE') {
      const curLen = e.breathReach * TILE * Math.min(1, (0.46 - e.breathTimer) / 0.14 + 0.35);
      const fx = e.breathDirX > 0 ? dx + 12 : dx - 12 - curLen;
      ctx.save();
      ctx.fillStyle = (Math.floor(animClock * 28) % 2 === 0) ? '#ef4444' : '#f97316';
      ctx.fillRect(Math.round(fx), Math.round(dy - 10), Math.round(curLen), 20);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(fx + 2), Math.round(dy - 5), Math.max(4, Math.round(curLen - 4)), 10);
      ctx.restore();
    }

    const infScale = 1 + (e.inflateVal || 0) * 0.22;
    ctx.save();
    ctx.translate(Math.round(dx), Math.round(dy));
    if ((e.type === 'POOKA' || e.type === 'FYGAR') && e.facingX < 0) {
      ctx.scale(-1, 1);
    }
    ctx.scale(infScale, infScale);
    ctx.drawImage(sprSet[frame], -16, -16);
    ctx.restore();

    if (e.inflateStage && e.inflateStage > 0) {
      const pumpOffsetY = (e.type === 'ALPHA' ? -30 : -18) * infScale;
      ctx.save();
      ctx.fillStyle = '#fb923c';
      ctx.font = '900 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💨' + e.inflateStage + '/4', Math.round(dx), Math.round(dy + pumpOffsetY));
      ctx.restore();
    }
  }

  function renderAirPumpHose(ox, oy) {
    if (!digDugMode || pump.state === 'IDLE') return;
    const sx = player.x - ox + pump.dir.dx * 10;
    const sy = player.y - oy + pump.dir.dy * 10;
    let ex = player.x - ox + pump.dir.dx * pump.len;
    let ey = player.y - oy + pump.dir.dy * pump.len;
    if (pump.state === 'LATCHED' && pump.targetEnemy) {
      ex = pump.targetEnemy.x - ox;
      ey = pump.targetEnemy.y - oy;
    }
    ctx.save();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderBombsAndBlasts(ox, oy) {
    if (activeBomb) {
      const bx = activeBomb.x - ox;
      const by = activeBomb.y - oy;
      if (bx >= -TILE && bx <= VIEW_W + TILE && by >= -TILE && by <= VIEW_H + TILE) {
        const urgency = activeBomb.timer < 0.7 ? 18 : 9;
        const bFrame = Math.floor(animClock * urgency) % 2;
        const pulse = 1 + Math.sin(animClock * (activeBomb.timer < 0.7 ? 26 : 12)) * 0.09;

        ctx.save();
        ctx.translate(Math.round(bx), Math.round(by));
        if (activeBomb.timer < 0.6 && bFrame === 1) {
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 10;
        }
        ctx.scale(pulse, pulse);
        ctx.drawImage(SPRITES.bomb[bFrame], -16, -16);
        ctx.restore();

        // Compact fuse timer badge above bomb
        ctx.save();
        ctx.font = '900 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = activeBomb.timer < 0.7 ? '#fca5a5' : '#fde047';
        ctx.fillText(Math.max(0.1, activeBomb.timer).toFixed(1) + 's', Math.round(bx), Math.round(by - 17));
        ctx.restore();
      }
    }

    if (activeBlast) {
      const ratio = Math.max(0, activeBlast.timer / activeBlast.maxTimer);
      const flicker = Math.floor(animClock * 32) % 2 === 0;
      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.35);

      for (let i = 0; i < activeBlast.cells.length; i++) {
        const cell = activeBlast.cells[i];
        const fx = cell.col * TILE - ox;
        const fy = cell.row * TILE - oy;
        if (fx < -TILE || fx > VIEW_W + TILE || fy < -TILE || fy > VIEW_H + TILE) continue;

        const isHoriz = (cell.dirCode === 'LEFT' || cell.dirCode === 'RIGHT');
        const isVert = (cell.dirCode === 'UP' || cell.dirCode === 'DOWN');

        ctx.fillStyle = flicker ? '#ef4444' : '#f97316';
        if (cell.kind === 'CENTER') {
          ctx.fillRect(fx + 2, fy + 2, TILE - 4, TILE - 4);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(fx + 7, fy + 7, TILE - 14, TILE - 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(fx + 11, fy + 11, TILE - 22, TILE - 22);
        } else if (isHoriz) {
          ctx.fillRect(fx, fy + 5, TILE, TILE - 10);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(fx, fy + 10, TILE, TILE - 20);
        } else if (isVert) {
          ctx.fillRect(fx + 5, fy, TILE - 10, TILE);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(fx + 10, fy, TILE - 20, TILE);
        }
      }
      ctx.restore();
    }
  }

  function renderWorld() {
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    const c0 = Math.max(0, Math.floor(cam.x / TILE));
    const c1 = Math.min(WORLD_COLS - 1, Math.ceil((cam.x + VIEW_W) / TILE));
    const r0 = Math.max(0, Math.floor(cam.y / TILE));
    const r1 = Math.min(WORLD_ROWS - 1, Math.ceil((cam.y + VIEW_H) / TILE));

    const ox = Math.round(cam.x);
    const oy = Math.round(cam.y);

    // 1) Draw Dirt, Cherries & Gems
    const gemFrame = Math.floor(animClock * 5) % 2;
    for (let r = r0; r <= r1; r++) {
      const sy = Math.floor(r / SEC_ROWS);
      const drawY = r * TILE - oy;
      for (let c = c0; c <= c1; c++) {
        const t = grid[r * WORLD_COLS + c];
        if (t === T_TUNNEL) continue;

        const sx = Math.floor(c / SEC_COLS);
        const secTile = sectors[sy * WORLD_SECS_X + sx];
        if (!isSectorRevealed(secTile)) continue;
        const drawX = c * TILE - ox;
        const dirtSpr = secTile.isBoulderStage
          ? SPRITES.boulderDirtTile
          : (secTile.stageNum >= 21
              ? SPRITES.digDugDirtTiles[Math.min(3, Math.floor((r % SEC_ROWS) / 4))]
              : SPRITES.dirtTiles[secTile.biome]);

        ctx.drawImage(dirtSpr, drawX, drawY);
        if (t === T_CHERRY) {
          ctx.drawImage(SPRITES.cherry, drawX, drawY);
        } else if (t === T_GEM) {
          ctx.drawImage(SPRITES.gem[gemFrame], drawX, drawY);
        }
      }
    }

    const sX0 = Math.floor(c0 / SEC_COLS);
    const sX1 = Math.floor(c1 / SEC_COLS);
    const sY0 = Math.floor(r0 / SEC_ROWS);
    const sY1 = Math.floor(r1 / SEC_ROWS);

    // 2) Draw Sector Spawner Nests
    for (let sy = sY0; sy <= sY1; sy++) {
      for (let sx = sX0; sx <= sX1; sx++) {
        const sec = sectors[sy * WORLD_SECS_X + sx];
        if (sec.maxEnemies <= 0 || !isSectorRevealed(sec)) continue;
        const nx = sec.spawnerCol * TILE + TILE / 2 - ox;
        const ny = sec.spawnerRow * TILE + TILE / 2 - oy;

        ctx.save();
        ctx.strokeStyle = sec.cleared
          ? 'rgba(34, 197, 94, 0.55)'
          : sec.isBossStage
            ? '#facc15'
            : sec.activated
              ? '#f97316'
              : 'rgba(148, 163, 184, 0.4)';
        ctx.lineWidth = sec.isBossStage && !sec.cleared ? 2.5 : 2;
        ctx.strokeRect(nx - 13, ny - 13, 26, 26);

        if (sec.activated && sec.spawned < sec.maxEnemies) {
          const pulse = 0.65 + 0.35 * Math.sin(animClock * 10);
          ctx.fillStyle = sec.isBossStage
            ? ('rgba(245, 158, 11, ' + pulse.toFixed(2) + ')')
            : ('rgba(239, 68, 68, ' + pulse.toFixed(2) + ')');
          ctx.fillRect(nx - 10, ny - 10, 20, 20);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(sec.maxEnemies - sec.spawned), nx, ny + 1);
        }
        ctx.restore();
      }
    }

    // 3) Draw Bonus Cakes
    for (let i = 0; i < cakes.length; i++) {
      const ck = cakes[i];
      if (ck.sectorIdx >= 0 && !isSectorRevealed(sectors[ck.sectorIdx])) continue;
      const dx = ck.x - ox;
      const dy = ck.y - oy;
      if (dx < -TILE || dx > VIEW_W + TILE || dy < -TILE || dy > VIEW_H + TILE) continue;
      const bob = Math.sin(animClock * 6) * 2;
      ctx.drawImage(SPRITES.cake, Math.round(dx - 16), Math.round(dy - 16 + bob));
    }

    // 4) Draw Apples
    for (let i = 0; i < apples.length; i++) {
      const a = apples[i];
      const aSx = Math.min(WORLD_SECS_X - 1, Math.max(0, Math.floor(a.col / SEC_COLS)));
      const aSy = Math.min(WORLD_SECS_Y - 1, Math.max(0, Math.floor(a.row / SEC_ROWS)));
      if (!isSectorRevealed(sectors[aSy * WORLD_SECS_X + aSx])) continue;
      const dx = a.x - ox;
      const dy = a.y - oy;
      if (dx < -TILE || dx > VIEW_W + TILE || dy < -TILE || dy > VIEW_H + TILE) continue;

      if (a.state === 'SPLITTING') {
        const sep = (1 - a.timer / 0.42) * 12;
        ctx.globalAlpha = Math.max(0, a.timer / 0.42);
        ctx.drawImage(a.isRock ? SPRITES.boulderLeft : SPRITES.appleLeft,   Math.round(dx - 16 - sep), Math.round(dy - 16));
        ctx.drawImage(a.isRock ? SPRITES.boulderRight : SPRITES.appleRight, Math.round(dx - 16 + sep), Math.round(dy - 16));
        ctx.globalAlpha = 1;
      } else {
        const shake = a.state === 'WOBBLE'
          ? Math.sin(animClock * 42) * 3
          : a.heldByPlayer
            ? Math.sin(animClock * 20) * 1.2
            : 0;
        ctx.drawImage(a.isRock ? SPRITES.boulder : SPRITES.apple, Math.round(dx - 16 + shake), Math.round(dy - 16));
      }
    }

    // 5) Draw Fog over Unrevealed Sectors, then Locked / Unlocked Sector Boundaries & Target Badges
    drawUnrevealedSectorFog(ox, oy, sX0, sX1, sY0, sY1);
    renderSectorBorders(ox, oy, sX0, sX1, sY0, sY1);

    // 6) Draw Enemies & Crowned Mini-Bosses
    const frame = Math.floor(animClock * 7) % 2;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.sectorIdx >= 0 && !isSectorRevealed(sectors[e.sectorIdx])) continue;
      const dx = e.x - ox;
      const dy = e.y - oy;
      if (dx < -TILE || dx > VIEW_W + TILE || dy < -TILE || dy > VIEW_H + TILE) continue;

      let sprSet = SPRITES.chaser;
      const isSpecial = (e.type === 'ALPHA' || e.type === 'GUARD');

      if (e.type === 'BOSS') {
        if (e.hitFlash && e.hitFlash > 0 && Math.floor(animClock * 30) % 2 === 0) {
          sprSet = SPRITES.bossHit;
        } else if (freezeTimer > 0 && !(freezeTimer < 2.0 && Math.floor(animClock * 10) % 2 === 0)) {
          sprSet = SPRITES.bossFrozen;
        } else {
          const tierIdx = ((e.bossTier || 1) - 1) % SPRITES.bossTiers.length;
          sprSet = SPRITES.bossTiers[tierIdx];
        }
      } else if (!isSpecial && freezeTimer > 0) {
        if (freezeTimer < 2.0 && Math.floor(animClock * 10) % 2 === 0) {
          sprSet = SPRITES.chaser;
        } else {
          sprSet = SPRITES.frozen;
        }
      } else if (e.type === 'GUARD') {
        sprSet = SPRITES.guard;
      } else if (e.type === 'ALPHA') {
        sprSet = SPRITES.alphaBase;
      }

      drawEnemyEntity(e, sprSet, frame, dx, dy);

      if (e.type === 'BOSS') {
        const hpTxt = '♥' + e.hp;
        ctx.save();
        ctx.font = '900 10px sans-serif';
        const bw = Math.max(24, ctx.measureText(hpTxt).width + 8);
        const bh = 13;
        const bx = Math.round(dx - bw / 2);
        const by = Math.round(dy - 26);
        ctx.fillStyle = e.hitFlash > 0 ? '#facc15' : '#090d16';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = e.hitFlash > 0 ? '#090d16' : '#fef08a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hpTxt, Math.round(dx), by + bh / 2 + 0.5);
        ctx.restore();
      }

      if (e.type === 'ALPHA' && e.letterIdx >= 0) {
        const badgeY = dy - 16 * (1 + (e.inflateVal || 0) * 0.22);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(dx, badgeY, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#090d16';
        ctx.font = '900 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(EXTRA_WORD[e.letterIdx], dx, badgeY + 0.5);
      }
    }

    // 7) Draw Powerball
    if (ball.state === 'FLYING') {
      const bx = ball.x - ox;
      const by = ball.y - oy;
      const bounceWiggle = Math.sin(ball.age * 28) * 4;
      const wx = ball.dir.dy !== 0 ? bounceWiggle : 0;
      const wy = ball.dir.dx !== 0 ? bounceWiggle : 0;

      ctx.save();
      ctx.fillStyle = boulderMode ? '#fb923c' : '#38bdf8';
      ctx.shadowColor = boulderMode ? '#fde047' : '#7dd3fc';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(bx + wx, by + wy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx + wx - 2, by + wy - 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8) Draw Bombs/Flames, Air Pump Hose & Hero (Mr. Do! / Dig Dug / Miner / Bomberman)
    renderBombsAndBlasts(ox, oy);
    renderAirPumpHose(ox, oy);

    const heroSprites = bomberMode
      ? SPRITES.bomber
      : (boulderMode ? SPRITES.miner : (digDugMode ? SPRITES.digDug : SPRITES.mrDo));
    const px = player.x - ox;
    const py = player.y - oy;
    if (gameState === 'DYING') {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((1.05 - deathTimer) * 16);
      ctx.drawImage(heroSprites[0], -16, -16);
      ctx.restore();
    } else {
      const shieldReadyHere = (hasSkill('SHIELD') && shieldAvailable);

      if (shieldReadyHere) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, ' + (0.55 + 0.3 * Math.sin(animClock * 6)).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const blinkHide = (player.invulnTimer > 0 && Math.floor(animClock * 20) % 2 === 0);
      if (!blinkHide) {
        const pFrame = player.moving ? (Math.floor(animClock * 9) % 2) : 0;
        ctx.save();
        ctx.translate(Math.round(px), Math.round(py));
        if (player.dir.code === 'LEFT') ctx.scale(-1, 1);
        ctx.drawImage(heroSprites[pFrame], -16, -16);
        ctx.restore();
      }

      if (!digDugMode && !bomberMode && ball.state === 'READY') {
        const orbX = px + player.dir.dx * 11;
        const orbY = py + player.dir.dy * 11;
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath();
        ctx.arc(orbX, orbY, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 9) "PLAYER 1 READY!" Banner on Fresh Restart after Death
    if (gameState === 'READY') {
      ctx.save();
      ctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      const bw = 304;
      const bh = lastRunSummary ? 66 : 48;
      const bx = (VIEW_W - bw) / 2;
      const by = VIEW_H / 2 - bh / 2 - 22;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);

      ctx.fillStyle = '#facc15';
      ctx.font = '900 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PLAYER 1 READY! (ST.1 새 출발)', VIEW_W / 2, by + 20);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 11px sans-serif';
      if (lastRunSummary) {
        ctx.fillText(
          '직전 기록: ' + lastRunSummary.score.toLocaleString() + '점 · 정복 ' + lastRunSummary.pct + '%  |  방향키로 출발',
          VIEW_W / 2,
          by + 44
        );
      } else {
        ctx.fillText('방향키 또는 패드를 조작하면 즉시 시작합니다', VIEW_W / 2, by + 36);
      }
      ctx.restore();
    }

    // 10) Particles & Floating Score Popups
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - ox - 2, pt.y - oy - 2, 4, 4);
    }

    ctx.font = '900 12px sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < popups.length; i++) {
      const pp = popups[i];
      ctx.fillStyle = '#090d16';
      ctx.fillText(pp.text, pp.x - ox + 1, pp.y - oy + 1);
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x - ox, pp.y - oy);
    }
  }

  function renderMinimap() {
    miniCtx.fillStyle = '#090d16';
    miniCtx.fillRect(0, 0, 80, 80);

    const cell = 8;
    const cakeSet = new Set(cakes.map(function (ck) { return ck.sectorIdx; }));

    for (let sy = 0; sy < WORLD_SECS_Y; sy++) {
      for (let sx = 0; sx < WORLD_SECS_X; sx++) {
        const sec = sectors[sy * WORLD_SECS_X + sx];
        const mx = sx * cell;
        const my = sy * cell;

        if (!isSectorRevealed(sec)) {
          miniCtx.fillStyle = '#0f172a';
          miniCtx.fillRect(mx + 1, my + 1, cell - 2, cell - 2);
          continue;
        }

        if (sec.isEmptyStage) {
          miniCtx.fillStyle = '#0b0f19';
        } else if (sec.cleared) {
          miniCtx.fillStyle = '#16a34a';
        } else if (sec.activated) {
          miniCtx.fillStyle = (sec.aliveFromSector > 0 || sec.spawned < sec.maxEnemies) ? '#dc2626' : '#475569';
        } else if (sec.isBossStage) {
          miniCtx.fillStyle = '#422006';
        } else {
          miniCtx.fillStyle = '#1e293b';
        }
        miniCtx.fillRect(mx + 1, my + 1, cell - 2, cell - 2);

        if (sec.isBossStage && !sec.cleared) {
          miniCtx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
          miniCtx.lineWidth = 1;
          miniCtx.strokeRect(mx + 1.5, my + 1.5, cell - 3, cell - 3);
        }

        if (cakeSet.has(sec.idx)) {
          miniCtx.fillStyle = '#facc15';
          miniCtx.fillRect(mx + 2, my + 2, 4, 4);
        }
      }
    }

    // Draw bright green open bridges only between revealed sectors on minimap
    miniCtx.fillStyle = '#4ade80';
    for (let sy = 0; sy < WORLD_SECS_Y; sy++) {
      for (let sx = 0; sx < WORLD_SECS_X; sx++) {
        if (!isSectorRevealed(sectors[sy * WORLD_SECS_X + sx])) continue;
        if (sx < WORLD_SECS_X - 1 &&
            openRightWall[sy * WORLD_SECS_X + sx] === 1 &&
            isSectorRevealed(sectors[sy * WORLD_SECS_X + sx + 1])) {
          miniCtx.fillRect((sx + 1) * cell - 1, sy * cell + 3, 2, 2);
        }
        if (sy < WORLD_SECS_Y - 1 &&
            openDownWall[sy * WORLD_SECS_X + sx] === 1 &&
            isSectorRevealed(sectors[(sy + 1) * WORLD_SECS_X + sx])) {
          miniCtx.fillRect(sx * cell + 3, (sy + 1) * cell - 1, 2, 2);
        }
      }
    }

    // Enemy dots (Bosses shown in bright gold)
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.sectorIdx >= 0 && !isSectorRevealed(sectors[e.sectorIdx])) continue;
      const ex = Math.floor((e.x / WORLD_W) * 80);
      const ey = Math.floor((e.y / WORLD_H) * 80);
      if (e.type === 'BOSS') {
        miniCtx.fillStyle = '#facc15';
        miniCtx.fillRect(ex - 1, ey - 1, 3, 3);
      } else {
        miniCtx.fillStyle = '#fca5a5';
        miniCtx.fillRect(ex, ey, 2, 2);
      }
    }

    const psx = Math.min(9, Math.max(0, Math.floor(player.x / (SEC_COLS * TILE))));
    const psy = Math.min(9, Math.max(0, Math.floor(player.y / (SEC_ROWS * TILE))));
    miniCtx.strokeStyle = '#38bdf8';
    miniCtx.lineWidth = 1.5;
    miniCtx.strokeRect(psx * cell + 0.5, psy * cell + 0.5, cell - 1, cell - 1);

    if (Math.floor(animClock * 6) % 2 === 0) {
      miniCtx.fillStyle = '#ffffff';
      const px = Math.floor((player.x / WORLD_W) * 80);
      const py = Math.floor((player.y / WORLD_H) * 80);
      miniCtx.fillRect(px - 1, py - 1, 3, 3);
    }
  }

  /* =====================================================================
     16. MAIN LOOP
     ===================================================================== */
  function updateEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const pp = popups[i];
      pp.y -= 24 * dt;
      pp.life -= dt;
      if (pp.life <= 0) popups.splice(i, 1);
    }
  }

  let lastTs = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    animClock += dt;

    if (gameState === 'PLAYING') {
      updatePlayer(dt);
      if (gameState === 'PLAYING') {
        if (bomberMode) updateBomberman(dt);
        else if (digDugMode) updateAirPump(dt);
        else updatePowerball(dt);
      }
      if (gameState === 'PLAYING') updateSectorSpawners(dt);
      if (gameState === 'PLAYING') updateApples(dt);
      if (gameState === 'PLAYING') updateEnemies(dt);
      updateEffects(dt);
      updateCamera(false);
      updateHUD();
    } else {
      Sound.setPlayerWalking(false);
      if (gameState === 'DYING') {
        deathTimer -= dt;
        updateEffects(dt);
        if (deathTimer <= 0) {
          resetToFreshStart(true);
        }
      } else if (gameState === 'SKILL_PICK') {
        updateEffects(dt);
        updateCamera(false);
      }
    }

    renderWorld();
    renderMinimap();
    requestAnimationFrame(loop);
  }

  /* =====================================================================
     17. INPUT BINDINGS (Keyboard + Slide Touch D-Pad + Fire + Modals)
     ===================================================================== */
  const MOVE_CODES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);

  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) !== -1) {
      e.preventDefault();
    }

    if (gameState === 'SKILL_PICK' && !e.repeat) {
      if ((e.code === 'Digit1' || e.code === 'Numpad1') && currentSkillChoices[0]) {
        chooseRelic(currentSkillChoices[0]);
      } else if ((e.code === 'Digit2' || e.code === 'Numpad2') && currentSkillChoices[1]) {
        chooseRelic(currentSkillChoices[1]);
      } else if ((e.code === 'Digit3' || e.code === 'Numpad3') && currentSkillChoices[2]) {
        chooseRelic(currentSkillChoices[2]);
      }
      return;
    }

    heldKeys.add(e.code);
    if (!e.repeat && gameState === 'PLAYING' && digDugMode && pump.state === 'LATCHED' && MOVE_CODES.has(e.code)) {
      detachAirPump();
    }

    if (gameState === 'READY' && (MOVE_CODES.has(e.code) || e.code === 'Space' || e.code === 'KeyZ')) {
      Sound.unlock();
      activateFromReadyState();
    }

    if ((e.code === 'Space' || e.code === 'KeyZ') && !e.repeat) {
      if (gameState === 'PLAYING') {
        throwPowerball();
      } else if (gameState === 'TITLE') {
        resetToFreshStart(false);
      }
    } else if (e.code === 'KeyP' && !e.repeat) {
      togglePauseModal();
    } else if (e.code === 'KeyM' && !e.repeat) {
      toggleMute();
    }
  });

  window.addEventListener('keyup', function (e) {
    heldKeys.delete(e.code);
  });

  window.addEventListener('blur', function () {
    heldKeys.clear();
    fireBtnHeld = false;
    setTouchDpad(null);
  });

  const dpadWrap = document.getElementById('dpadWrap');
  const dpadBtns = Array.from(dpadWrap.querySelectorAll('.dpad-btn'));
  let dpadPointerId = null;

  function setTouchDpad(dirCode) {
    touchDir = dirCode;
    dpadBtns.forEach(function (b) {
      b.classList.toggle('active', b.dataset.dir === dirCode);
    });
  }

  function resolveDpadAt(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY);
    const btn = el && el.closest('.dpad-btn');
    if (btn) return btn.dataset.dir;
    const rect = dpadWrap.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    if (Math.hypot(dx, dy) < 12) return touchDir;
    return Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? 'RIGHT' : 'LEFT')
      : (dy > 0 ? 'DOWN' : 'UP');
  }

  dpadWrap.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    Sound.unlock();
    dpadPointerId = e.pointerId;
    try { dpadWrap.setPointerCapture(e.pointerId); } catch (err) {}
    const dir = resolveDpadAt(e.clientX, e.clientY);
    setTouchDpad(dir);
    if (dir && digDugMode && pump.state === 'LATCHED') detachAirPump();
    if (gameState === 'READY' && dir) activateFromReadyState();
  });

  dpadWrap.addEventListener('pointermove', function (e) {
    if (dpadPointerId !== e.pointerId) return;
    e.preventDefault();
    const dir = resolveDpadAt(e.clientX, e.clientY);
    if (dir !== touchDir && dir && digDugMode && pump.state === 'LATCHED') detachAirPump();
    setTouchDpad(dir);
    if (gameState === 'READY' && dir) activateFromReadyState();
  });

  function releaseDpad(e) {
    if (dpadPointerId !== null && e.pointerId !== dpadPointerId) return;
    dpadPointerId = null;
    setTouchDpad(null);
  }
  dpadWrap.addEventListener('pointerup', releaseDpad);
  dpadWrap.addEventListener('pointercancel', releaseDpad);

  btnFire.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    Sound.unlock();
    fireBtnHeld = true;
    btnFire.classList.add('pressed');
    try { btnFire.setPointerCapture(e.pointerId); } catch (err) {}
    if (gameState === 'READY') activateFromReadyState();
    throwPowerball();
  });

  function releaseFireBtn(e) {
    fireBtnHeld = false;
    btnFire.classList.remove('pressed');
  }
  btnFire.addEventListener('pointerup', releaseFireBtn);
  btnFire.addEventListener('pointercancel', releaseFireBtn);
  btnFire.addEventListener('lostpointercapture', releaseFireBtn);

  const btnWarp20El = document.getElementById('btnWarp20') || document.getElementById('btnWarp30');
  if (btnWarp20El) btnWarp20El.addEventListener('click', warpToStage20Test);
  const btnWarp40El = document.getElementById('btnWarp40');
  if (btnWarp40El) btnWarp40El.addEventListener('click', warpToStage40Test);
  const btnWarp51El = document.getElementById('btnWarp51');
  if (btnWarp51El) btnWarp51El.addEventListener('click', warpToStage51Test);

  const minimapCard = document.getElementById('minimapCard');
  minimapCard.addEventListener('click', function () {
    minimapCard.classList.toggle('expanded');
  });

  const btnMute = document.getElementById('btnMute');
  function toggleMute() {
    Sound.unlock();
    const next = !Sound.isMuted();
    Sound.setMuted(next);
    btnMute.textContent = next ? '🔇' : '🔊';
  }
  btnMute.addEventListener('click', toggleMute);

  function togglePauseModal() {
    if (gameState === 'SKILL_PICK') return;
    const startModal = document.getElementById('startModal');
    const btnStartPlay = document.getElementById('btnStartPlay');
    const btnResumePlay = document.getElementById('btnResumePlay');

    if (gameState === 'PLAYING' || gameState === 'READY') {
      gameState = 'PAUSED';
      Sound.stopBgm();
      document.getElementById('startModalTitle').textContent = '일시정지 · 규칙 안내';
      btnStartPlay.textContent = '처음부터 새로 시작 ↻';
      btnResumePlay.classList.remove('is-hidden');
      startModal.classList.add('open');
    } else if (gameState === 'PAUSED') {
      startModal.classList.remove('open');
      gameState = 'PLAYING';
      checkPlayerSectorEntry();
      Sound.startBgm();
    }
  }

  document.getElementById('btnPause').addEventListener('click', togglePauseModal);
  document.getElementById('btnResumePlay').addEventListener('click', function () {
    if (gameState === 'PAUSED') togglePauseModal();
  });
  document.getElementById('btnStartPlay').addEventListener('click', function () {
    document.getElementById('btnResumePlay').classList.add('is-hidden');
    resetToFreshStart(false);
  });
  document.getElementById('btnRestart').addEventListener('click', function () {
    resetToFreshStart(false);
  });

  function navigateToLauncher(e) {
    Sound.stopBgm();
    Sound.setPlayerWalking(false);
    try {
      if (window.history.length > 1 && document.referrer && location.origin !== 'null' && document.referrer.indexOf(location.origin) === 0) {
        const refPath = new URL(document.referrer).pathname;
        if (refPath.endsWith('/') || refPath.endsWith('/index.html')) {
          if (e) e.preventDefault();
          window.history.back();
          return;
        }
      }
    } catch (err) {}
    if (!e || e.currentTarget.tagName !== 'A') {
      window.location.href = './index.html';
    }
  }

  document.getElementById('btnLauncher').addEventListener('click', navigateToLauncher);
  const btnEndLauncher = document.getElementById('btnEndLauncher');
  if (btnEndLauncher) {
    btnEndLauncher.addEventListener('click', navigateToLauncher);
  }

  window.addEventListener('pagehide', function () {
    Sound.stopBgm();
    Sound.setPlayerWalking(false);
  });

  window.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* =====================================================================
     18. BOOTSTRAP
     ===================================================================== */
  loadRecords();
  buildSprites();
  buildOpenWorld();
  player.x = START_COL * TILE + TILE / 2;
  player.y = START_ROW * TILE + TILE / 2;
  updateCamera(true);
  updateHUD();
  requestAnimationFrame(loop);
})();
