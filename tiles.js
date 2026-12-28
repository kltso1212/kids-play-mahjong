/**
 * tiles.js — 144-tile Hong Kong Mahjong renderer & metadata
 * Tile faces are hand-drawn inline SVG artwork (no font / glyph dependency).
 * Works both on file:// (browser global window.MahjongTiles) and Node.js.
 */
(function (root) {
  'use strict';

  const SUIT_META = {
    dot: {
      key: 'dot',
      name: '筒子',
      shortName: '筒',
      color: '#1f6fb2',
      accent: '#d63b30',
      badgeBg: '#e4f1fc',
      drawLabel: '一筒',
      colLabels: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    },
    bamboo: {
      key: 'bamboo',
      name: '索子',
      shortName: '索',
      color: '#15803d',
      accent: '#d63b30',
      badgeBg: '#e3f7ea',
      drawLabel: '一索',
      colLabels: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    },
    char: {
      key: 'char',
      name: '萬子',
      shortName: '萬',
      color: '#b91c1c',
      accent: '#1e293b',
      badgeBg: '#fce8e8',
      drawLabel: '一萬',
      colLabels: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    },
    honor: {
      key: 'honor',
      name: '番子／花',
      shortName: '番',
      color: '#7c2d12',
      accent: '#b45309',
      badgeBg: '#fdf2e0',
      drawLabel: '東',
      colLabels: ['東', '南', '西', '北', '中', '發', '白', '春', '梅'],
    },
  };

  const CHAR_NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const WIND_CHARS = ['東', '南', '西', '北'];
  const DRAGON_CHARS = ['中', '發', '白'];
  const SEASONS = ['春', '夏', '秋', '冬'];
  const PLANTS = ['梅', '蘭', '竹', '菊'];

  const PALETTE = {
    red: '#cf2727',
    green: '#16793f',
    blue: '#1754a8',
    ink: '#182433',
    gold: '#b87611',
  };

  function renderDot(cx, cy, r, color) {
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="#ffffff" stroke-width="0.6"/>
      <circle cx="${cx}" cy="${cy}" r="${r * 0.62}" fill="none" stroke="#ffffff" stroke-width="${Math.max(0.8, r * 0.2)}"/>
      <circle cx="${cx}" cy="${cy}" r="${r * 0.26}" fill="#ffffff"/>
    `;
  }

  function renderDotsSVG(rank) {
    if (rank === 1) {
      return `
        <circle cx="30" cy="40" r="20" fill="${PALETTE.green}" opacity="0.16"/>
        <circle cx="30" cy="40" r="18" fill="${PALETTE.red}" stroke="${PALETTE.blue}" stroke-width="3.2"/>
        <circle cx="30" cy="40" r="13" fill="none" stroke="#fff7ed" stroke-width="1.6" stroke-dasharray="3.2 2.2"/>
        <circle cx="30" cy="40" r="9.2" fill="${PALETTE.blue}"/>
        <circle cx="30" cy="40" r="5.5" fill="${PALETTE.green}" stroke="#ffffff" stroke-width="1.2"/>
        <circle cx="30" cy="40" r="2.2" fill="#fde047"/>
      `;
    }
    const layouts = {
      2: [[30, 23, 9.2, PALETTE.blue], [30, 57, 9.2, PALETTE.green]],
      3: [[17, 20, 8.2, PALETTE.blue], [30, 40, 8.2, PALETTE.red], [43, 60, 8.2, PALETTE.green]],
      4: [
        [18, 24, 8.4, PALETTE.blue], [42, 24, 8.4, PALETTE.green],
        [18, 56, 8.4, PALETTE.green], [42, 56, 8.4, PALETTE.blue],
      ],
      5: [
        [17, 20, 7.8, PALETTE.blue], [43, 20, 7.8, PALETTE.green],
        [30, 40, 8.2, PALETTE.red],
        [17, 60, 7.8, PALETTE.green], [43, 60, 7.8, PALETTE.blue],
      ],
      6: [
        [19, 19, 7.6, PALETTE.green], [41, 19, 7.6, PALETTE.green],
        [19, 41, 7.6, PALETTE.red], [41, 41, 7.6, PALETTE.red],
        [19, 61, 7.6, PALETTE.red], [41, 61, 7.6, PALETTE.red],
      ],
      7: [
        [16, 16, 6.8, PALETTE.green], [30, 22, 6.8, PALETTE.green], [44, 28, 6.8, PALETTE.green],
        [19, 45, 7.2, PALETTE.red], [41, 45, 7.2, PALETTE.red],
        [19, 63, 7.2, PALETTE.red], [41, 63, 7.2, PALETTE.red],
      ],
      8: [
        [19, 15, 6.8, PALETTE.blue], [41, 15, 6.8, PALETTE.blue],
        [19, 32, 6.8, PALETTE.blue], [41, 32, 6.8, PALETTE.blue],
        [19, 49, 6.8, PALETTE.blue], [41, 49, 6.8, PALETTE.blue],
        [19, 66, 6.8, PALETTE.blue], [41, 66, 6.8, PALETTE.blue],
      ],
      9: [
        [14, 18, 6.6, PALETTE.green], [30, 18, 6.6, PALETTE.green], [46, 18, 6.6, PALETTE.green],
        [14, 40, 6.6, PALETTE.red], [30, 40, 6.6, PALETTE.red], [46, 40, 6.6, PALETTE.red],
        [14, 62, 6.6, PALETTE.blue], [30, 62, 6.6, PALETTE.blue], [46, 62, 6.6, PALETTE.blue],
      ],
    };
    return layouts[rank].map(([x, y, r, c]) => renderDot(x, y, r, c)).join('');
  }

  function renderStick(x, y, h, color, w = 6.2, angle = 0) {
    const cx = x;
    const cy = y + h / 2;
    const transform = angle ? `transform="rotate(${angle} ${cx} ${cy})"` : '';
    return `
      <g ${transform}>
        <rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="${w * 0.44}" fill="${color}"/>
        <rect x="${x - w / 2 + 0.9}" y="${y + 2}" width="${w - 1.8}" height="${h * 0.28}" rx="1.2" fill="#ffffff" opacity="0.28"/>
        <ellipse cx="${x}" cy="${y + h / 2}" rx="${w * 0.62}" ry="1.8" fill="${color}" stroke="#ffffff" stroke-width="0.9"/>
        <ellipse cx="${x}" cy="${y + 1.4}" rx="${w * 0.36}" ry="1.1" fill="#ffffff" opacity="0.7"/>
        <ellipse cx="${x}" cy="${y + h - 1.4}" rx="${w * 0.36}" ry="1.1" fill="#ffffff" opacity="0.7"/>
      </g>
    `;
  }

  function renderBambooSVG(rank) {
    if (rank === 1) {
      // Iconic stylized Hong Kong 1-bamboo bird (麻雀/么雞)
      return `
        <g transform="translate(0,1)">
          <!-- tail feathers -->
          <path d="M26 53 L15 66 L23 64 L27 71 L32 61" fill="${PALETTE.green}"/>
          <path d="M30 53 L38 69 L34 57" fill="${PALETTE.red}"/>
          <!-- body -->
          <ellipse cx="30" cy="44" rx="11" ry="13" fill="${PALETTE.green}"/>
          <ellipse cx="29" cy="45" rx="7" ry="8.5" fill="#e9f9ee"/>
          <!-- wing -->
          <path d="M31 35 C44 34, 48 45, 38 52 C34 46, 33 41, 31 35 Z" fill="${PALETTE.red}"/>
          <path d="M33 38 C40 39, 42 45, 37 49" fill="none" stroke="#fef08a" stroke-width="1.6" stroke-linecap="round"/>
          <!-- head -->
          <circle cx="28" cy="24" r="8.5" fill="${PALETTE.green}"/>
          <circle cx="25" cy="22" r="2.2" fill="#ffffff"/>
          <circle cx="24.5" cy="22" r="1.1" fill="#0f172a"/>
          <!-- beak -->
          <polygon points="20,23 11,26 21,28" fill="${PALETTE.red}"/>
          <!-- crest -->
          <path d="M28 16 C31 11, 37 12, 35 19" fill="${PALETTE.blue}"/>
          <!-- bamboo perch -->
          <rect x="10" y="55" width="40" height="4.2" rx="2" fill="${PALETTE.blue}"/>
          <circle cx="30" cy="57" r="2" fill="#fde047"/>
        </g>
      `;
    }
    const g = PALETTE.green;
    const r = PALETTE.red;
    const b = PALETTE.blue;
    const s = {
      2: () => renderStick(30, 12, 24, b) + renderStick(30, 44, 24, g),
      3: () => renderStick(30, 13, 24, b) + renderStick(18, 44, 23, g) + renderStick(42, 44, 23, g),
      4: () =>
        renderStick(19, 13, 23, b) + renderStick(41, 13, 23, g) +
        renderStick(19, 44, 23, g) + renderStick(41, 44, 23, b),
      5: () =>
        renderStick(16, 13, 22, g) + renderStick(44, 13, 22, b) +
        renderStick(30, 29, 22, r) +
        renderStick(16, 45, 22, b) + renderStick(44, 45, 22, g),
      6: () =>
        renderStick(15, 13, 23, g) + renderStick(30, 13, 23, g) + renderStick(45, 13, 23, g) +
        renderStick(15, 44, 23, g) + renderStick(30, 44, 23, g) + renderStick(45, 44, 23, g),
      7: () =>
        renderStick(30, 9, 19, r, 5.8) +
        renderStick(15, 31, 19, g, 5.8) + renderStick(30, 31, 19, b, 5.8) + renderStick(45, 31, 19, g, 5.8) +
        renderStick(15, 53, 19, g, 5.8) + renderStick(30, 53, 19, b, 5.8) + renderStick(45, 53, 19, g, 5.8),
      8: () =>
        renderStick(13, 13, 18, g, 5.6) + renderStick(23, 15, 18, b, 5.2, -26) +
        renderStick(37, 15, 18, b, 5.2, 26) + renderStick(47, 13, 18, g, 5.6) +
        renderStick(13, 49, 18, g, 5.6) + renderStick(23, 47, 18, b, 5.2, 26) +
        renderStick(37, 47, 18, b, 5.2, -26) + renderStick(47, 49, 18, g, 5.6),
      9: () =>
        renderStick(15, 10, 18, r, 5.6) + renderStick(30, 10, 18, b, 5.6) + renderStick(45, 10, 18, g, 5.6) +
        renderStick(15, 31, 18, r, 5.6) + renderStick(30, 31, 18, b, 5.6) + renderStick(45, 31, 18, g, 5.6) +
        renderStick(15, 52, 18, r, 5.6) + renderStick(30, 52, 18, b, 5.6) + renderStick(45, 52, 18, g, 5.6),
    };
    return s[rank]();
  }

  function renderCharSVG(rank) {
    const numChar = CHAR_NUMERALS[rank - 1];
    return `
      <text x="30" y="34" text-anchor="middle" font-size="30" font-weight="900" fill="${PALETTE.ink}" font-family="'Noto Serif TC','Microsoft JhengHei','PMingLiU',serif">${numChar}</text>
      <text x="30" y="66" text-anchor="middle" font-size="31" font-weight="900" fill="${PALETTE.red}" font-family="'Noto Serif TC','Microsoft JhengHei','PMingLiU',serif">萬</text>
    `;
  }

  function renderHonorSVG(tile) {
    const { rank, sub, label } = tile;
    // Winds 1..4
    if (rank >= 1 && rank <= 4) {
      return `
        <text x="30" y="53" text-anchor="middle" font-size="40" font-weight="900" fill="${PALETTE.ink}" font-family="'Noto Serif TC','Microsoft JhengHei','PMingLiU',serif">${label}</text>
      `;
    }
    // Red Dragon (中)
    if (rank === 5) {
      return `
        <text x="30" y="54" text-anchor="middle" font-size="42" font-weight="900" fill="${PALETTE.red}" font-family="'Noto Serif TC','Microsoft JhengHei','PMingLiU',serif">中</text>
      `;
    }
    // Green Dragon (發)
    if (rank === 6) {
      return `
        <text x="30" y="54" text-anchor="middle" font-size="40" font-weight="900" fill="${PALETTE.green}" font-family="'Noto Serif TC','Microsoft JhengHei','PMingLiU',serif">發</text>
      `;
    }
    // White Dragon (白板)
    if (rank === 7) {
      return `
        <rect x="11" y="13" width="38" height="54" rx="5" fill="#f8fbff" stroke="${PALETTE.blue}" stroke-width="4.2"/>
        <rect x="16" y="18" width="28" height="44" rx="2.5" fill="none" stroke="${PALETTE.blue}" stroke-width="1.4" stroke-dasharray="3 2.5" opacity="0.65"/>
      `;
    }
    // Seasons (col 8 / rank 8)
    if (rank === 8) {
      return `
        <rect x="7" y="7" width="46" height="66" rx="6" fill="#fff7f7" stroke="${PALETTE.red}" stroke-width="1.6" stroke-dasharray="3 2"/>
        <text x="15" y="21" text-anchor="middle" font-size="14" font-weight="900" fill="${PALETTE.red}" font-family="sans-serif">${sub}</text>
        <text x="30" y="57" text-anchor="middle" font-size="33" font-weight="900" fill="${PALETTE.red}" font-family="'Noto Serif TC','Microsoft JhengHei','PMingLiU',serif">${label}</text>
      `;
    }
    // Plants / Gentlemen (col 9 / rank 9)
    return `
      <rect x="7" y="7" width="46" height="66" rx="6" fill="#f3f8ff" stroke="${PALETTE.blue}" stroke-width="1.6" stroke-dasharray="3 2"/>
      <text x="15" y="21" text-anchor="middle" font-size="14" font-weight="900" fill="${PALETTE.blue}" font-family="sans-serif">${sub}</text>
      <text x="30" y="57" text-anchor="middle" font-size="33" font-weight="900" fill="${PALETTE.blue}" font-family="'Noto Serif TC','Microsoft JhengHei','PMingLiU',serif">${label}</text>
    `;
  }

  function renderTileSVG(tile) {
    let inner = '';
    if (tile.suit === 'dot') inner = renderDotsSVG(tile.rank);
    else if (tile.suit === 'bamboo') inner = renderBambooSVG(tile.rank);
    else if (tile.suit === 'char') inner = renderCharSVG(tile.rank);
    else inner = renderHonorSVG(tile);

    return `<svg viewBox="0 0 60 80" class="tile-svg" aria-hidden="true">${inner}</svg>`;
  }

  function renderTile(tile) {
    return renderTileSVG(tile);
  }

  function getDrawTile(suitKey) {
    if (suitKey === 'dot') return { id: 'draw-dot', suit: 'dot', col: 0, rank: 1, label: '一筒', sub: 0 };
    if (suitKey === 'bamboo') return { id: 'draw-bamboo', suit: 'bamboo', col: 0, rank: 1, label: '一索', sub: 0 };
    if (suitKey === 'char') return { id: 'draw-char', suit: 'char', col: 0, rank: 1, label: '一萬', sub: 0 };
    return { id: 'draw-honor', suit: 'honor', col: 0, rank: 1, label: '東', sub: 0 };
  }

  function getSuitLabel(tile) {
    return SUIT_META[tile.suit].name;
  }

  function getColumnHint(suitKey, colIndex) {
    return SUIT_META[suitKey].colLabels[colIndex];
  }

  const api = {
    SUIT_META,
    CHAR_NUMERALS,
    WIND_CHARS,
    DRAGON_CHARS,
    SEASONS,
    PLANTS,
    renderTileSVG,
    renderTile,
    getDrawTile,
    getSuitLabel,
    getColumnHint,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.MahjongTiles = api;
})(typeof window !== 'undefined' ? window : globalThis);
