/**
 * engine.js — Pure state machine for 《小朋友齊打牌》
 * Zero DOM dependency. Works in browser (window.MahjongEngine) and Node.js.
 *
 * Rules implemented:
 * - 144 Hong Kong Mahjong tiles: 36 筒, 36 索, 36 萬, 28 番子 + 8 花 (春夏秋冬=col 7, 梅蘭菊竹=col 8).
 * - 4 players, each deals 36 face-down tiles into 4 rows × 9 columns (row 0 = top, row 3 = bottom).
 * - "執位": draw {東(honor), 一筒(dot), 一索(bamboo), 一萬(char)} to assign suits & starting player (東家).
 * - Opening a face-down tile ALWAYS opens from row 3 (bottom) and shifts rows 0..2 down to 1..3,
 *   leaving a single EMPTY slot at row 0 (top).
 * - Placing activeTile:
 *   - Target player = owner of activeTile.suit; target column = activeTile.col.
 *   - If target column row 0 is EMPTY (null): fill row 0 face-up, no tile pushed out -> trigger FREE_OPEN.
 *   - Else: push activeTile face-up into row 0, shift rows 0..2 down, pop row 3 out, flip face-up -> continue chain.
 * - FREE_OPEN owner: starting from the player who just received the tile into their empty slot,
 *   if unfinished they open; otherwise clockwise/counter-clockwise 下家 → 對家 → 上家 ((p+1)%4, ...).
 * - Win condition: all 36 tiles on a player's board are face-up. Other players keep playing until all 4 finish.
 */
(function (root) {
  'use strict';

  const ROWS = 4;
  const COLS = 9;
  const SUITS = ['honor', 'dot', 'bamboo', 'char'];
  const NUM_LABELS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const WIND_CHARS = ['東', '南', '西', '北'];
  const DRAGON_CHARS = ['中', '發', '白'];
  const SEASONS = ['春', '夏', '秋', '冬'];
  const PLANTS = ['梅', '蘭', '竹', '菊'];

  function createDeck() {
    const deck = [];
    let nextId = 1;

    // 筒子, 索子, 萬子: 1..9 × 4 each = 108 tiles
    const suitedNames = { dot: '筒', bamboo: '索', char: '萬' };
    for (const suit of ['dot', 'bamboo', 'char']) {
      for (let rank = 1; rank <= 9; rank++) {
        for (let copy = 0; copy < 4; copy++) {
          deck.push({
            id: nextId++,
            suit,
            col: rank - 1,
            rank,
            sub: copy + 1,
            label: `${NUM_LABELS[rank - 1]}${suitedNames[suit]}`,
            faceUp: false,
          });
        }
      }
    }

    // 番子: 東南西北 (col 0..3), 中發白 (col 4..6) × 4 each = 28 tiles
    const honorChars = [...WIND_CHARS, ...DRAGON_CHARS];
    for (let i = 0; i < honorChars.length; i++) {
      for (let copy = 0; copy < 4; copy++) {
        deck.push({
          id: nextId++,
          suit: 'honor',
          col: i,
          rank: i + 1,
          sub: copy + 1,
          label: honorChars[i],
          faceUp: false,
        });
      }
    }

    // 花牌: 春夏秋冬 (col 7), 梅蘭竹菊 (col 8) = 8 tiles
    for (let i = 0; i < 4; i++) {
      deck.push({
        id: nextId++,
        suit: 'honor',
        col: 7,
        rank: 8,
        sub: i + 1,
        label: SEASONS[i],
        faceUp: false,
      });
    }
    for (let i = 0; i < 4; i++) {
      deck.push({
        id: nextId++,
        suit: 'honor',
        col: 8,
        rank: 9,
        sub: i + 1,
        label: PLANTS[i],
        faceUp: false,
      });
    }

    return deck;
  }

  function shuffle(array, rng = Math.random) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /**
   * Create a new game state given seat-to-suit assignment.
   * suitOrder[seatIndex] is one of 'honor' | 'dot' | 'bamboo' | 'char'.
   * Seat 0 = bottom (You), Seat 1 = right (下家), Seat 2 = top (對家), Seat 3 = left (上家).
   * The other three seats are always computer players.
   */
  function createGameState({
    suitOrder,
    humanSeat = 0,
    rng = Math.random,
  } = {}) {
    const assignedSuits = suitOrder && suitOrder.length === 4 ? suitOrder.slice() : shuffle(SUITS, rng);
    const deck = shuffle(createDeck(), rng);

    const playerNames = ['你', '小明', '阿欣', '家豪'];

    const players = assignedSuits.map((suit, seatIndex) => {
      const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
      const slice = deck.slice(seatIndex * 36, (seatIndex + 1) * 36);
      let idx = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          grid[r][c] = slice[idx++];
        }
      }
      return {
        seatIndex,
        suit,
        name: playerNames[seatIndex],
        seatRole: playerNames[seatIndex],
        isHuman: seatIndex === humanSeat,
        grid,
        faceUpCount: 0,
        finished: false,
        finishRank: null,
        finishMove: null,
        isStarter: suit === 'honor',
        deadEndCols: [],
        wasEverDeadEnd: false,
      };
    });

    const suitOwner = {};
    let starterSeat = 0;
    for (const p of players) {
      suitOwner[p.suit] = p.seatIndex;
      if (p.suit === 'honor') starterSeat = p.seatIndex;
    }

    const state = {
      phase: 'FIRST_OPEN', // 'FIRST_OPEN' | 'PASSING' | 'FREE_OPEN' | 'GAME_OVER'
      humanSeat,
      players,
      suitOwner,
      starterSeat,
      activeTurnSeat: starterSeat, // who must perform FIRST_OPEN or FREE_OPEN
      activeTile: null,
      activeSource: null, // { seatIndex, col, row }
      activeTarget: null, // { seatIndex, col, willFillEmpty }
      moveCount: 0,
      freeOpenCount: 0,
      chainLength: 0,
      finishOrder: [], // array of seatIndex in order of finishing
      lastEvent: null,
      lastFreeOpenFallback: null,
      startedAt: Date.now(),
      endedAt: null,
    };

    recomputeStats(state);
    return state;
  }

  function recomputeStats(state) {
    for (const p of state.players) {
      let up = 0;
      const deadEndCols = [];
      for (let c = 0; c < COLS; c++) {
        let colFaceUp = 0;
        let colFaceDown = 0;
        let matchingDownAtBottom = false;
        let allMatchingOrEmpty = true;

        for (let r = 0; r < ROWS; r++) {
          const t = p.grid[r][c];
          if (!t) continue;
          if (t.faceUp) {
            up++;
            colFaceUp++;
          } else {
            colFaceDown++;
            if (t.suit !== p.suit || t.col !== c) {
              allMatchingOrEmpty = false;
            }
          }
        }

        // Check if a column has at least one face-down tile AND every copy of this column's
        // target tiles (4 total in deck) is already inside this column — so no external push can open it!
        if (colFaceDown > 0 && allMatchingOrEmpty && colFaceUp + colFaceDown === ROWS) {
          matchingDownAtBottom = true;
          deadEndCols.push(c);
        } else if (colFaceDown > 0) {
          // Even more exact: check if all 4 tiles matching (p.suit, c) are trapped inside this column
          let matchCountInCol = 0;
          for (let r = 0; r < ROWS; r++) {
            const t = p.grid[r][c];
            if (t && t.suit === p.suit && t.col === c) matchCountInCol++;
          }
          if (matchCountInCol === 4 && colFaceDown > 0) {
            matchingDownAtBottom = true;
            deadEndCols.push(c);
          }
        }
        void matchingDownAtBottom;
      }

      p.faceUpCount = up;
      p.deadEndCols = deadEndCols;
      if (deadEndCols.length > 0) p.wasEverDeadEnd = true;
    }

    if (state.activeTile) {
      const targetSeat = state.suitOwner[state.activeTile.suit];
      const targetCol = state.activeTile.col;
      const targetPlayer = state.players[targetSeat];
      const bottom = targetPlayer.grid[ROWS - 1][targetCol];
      const hasFaceDownBelow = Boolean(bottom && !bottom.faceUp);
      state.activeTarget = {
        seatIndex: targetSeat,
        col: targetCol,
        willFillEmpty: !hasFaceDownBelow,
      };
    } else {
      state.activeTarget = null;
    }
  }

  function getOpenableColumns(state, seatIndex) {
    const p = state.players[seatIndex];
    const cols = [];
    for (let c = 0; c < COLS; c++) {
      const bottom = p.grid[ROWS - 1][c];
      if (bottom && !bottom.faceUp) {
        cols.push(c);
      }
    }
    return cols;
  }

  function checkAndRecordFinish(state, seatIndex) {
    const p = state.players[seatIndex];
    if (p.finished) return false;
    let count = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = p.grid[r][c];
        if (t && t.faceUp) count++;
      }
    }
    if (count === ROWS * COLS) {
      p.finished = true;
      p.finishRank = state.finishOrder.length + 1;
      p.finishMove = state.moveCount;
      state.finishOrder.push(seatIndex);
      return true;
    }
    return false;
  }

  function pickNextUnfinishedSeat(state, fromSeat) {
    for (let offset = 0; offset < 4; offset++) {
      const s = (fromSeat + offset) % 4;
      if (!state.players[s].finished) {
        return { seat: s, offset };
      }
    }
    return null;
  }

  /**
   * Open a face-down tile at row 3 (bottom) of column `col` for `seatIndex`.
   * Shifts rows 0..2 down by 1 so row 0 becomes EMPTY (null).
   */
  function openBottomTile(state, seatIndex, col) {
    if (state.phase !== 'FIRST_OPEN' && state.phase !== 'FREE_OPEN') {
      throw new Error(`Cannot open tile during phase ${state.phase}`);
    }
    if (seatIndex !== state.activeTurnSeat) {
      throw new Error(`Not seat ${seatIndex}'s turn to open (expected ${state.activeTurnSeat})`);
    }
    const p = state.players[seatIndex];
    const tile = p.grid[ROWS - 1][col];
    if (!tile || tile.faceUp) {
      throw new Error(`Column ${col} bottom tile is not face-down`);
    }

    const wasFirstOpen = state.phase === 'FIRST_OPEN';
    const wasSelfStuck = p.deadEndCols.includes(col);

    // Shift rows 0..2 down into 1..3, leaving row 0 empty (null)
    for (let r = ROWS - 1; r > 0; r--) {
      p.grid[r][col] = p.grid[r - 1][col];
    }
    p.grid[0][col] = null;

    tile.faceUp = true;
    state.activeTile = tile;
    state.activeSource = { seatIndex, col, row: ROWS - 1 };
    state.moveCount++;
    state.chainLength = 1;
    if (!wasFirstOpen) {
      state.freeOpenCount++;
    }
    state.phase = 'PASSING';
    state.lastFreeOpenFallback = null;

    recomputeStats(state);

    const event = {
      type: wasFirstOpen ? 'FIRST_OPEN' : 'FREE_OPEN',
      move: state.moveCount,
      fromSeat: seatIndex,
      fromCol: col,
      toSeat: state.activeTarget.seatIndex,
      toCol: state.activeTarget.col,
      tile,
      wasSelfStuck,
      willFillEmpty: state.activeTarget.willFillEmpty,
    };
    state.lastEvent = event;
    return event;
  }

  /**
   * Place `state.activeTile` onto its target player's column top (row 0).
   * Rule: Only trigger FREE_OPEN when there is NO face-down tile left at the bottom to push out!
   * If an empty slot (`null`) is in the column while row 3 is still face-down, push the column down
   * (so the empty slot shifts downward and row 3 pops out to continue the chain!).
   */
  function placeActiveTile(state) {
    if (state.phase !== 'PASSING' || !state.activeTile) {
      throw new Error(`No active tile to place (phase=${state.phase})`);
    }

    const tile = state.activeTile;
    const targetSeat = state.suitOwner[tile.suit];
    const targetCol = tile.col;
    const targetPlayer = state.players[targetSeat];
    const bottom = targetPlayer.grid[ROWS - 1][targetCol];
    const hasFaceDownBottom = Boolean(bottom && !bottom.faceUp);

    if (!hasFaceDownBottom) {
      // No face-down tile left at bottom -> fill the empty slot at row 0 and trigger FREE_OPEN!
      if (targetPlayer.grid[0][targetCol] !== null) {
        throw new Error(`Expected empty slot at row 0 (${targetSeat}, c=${targetCol})`);
      }
      targetPlayer.grid[0][targetCol] = tile;
      state.activeTile = null;
      state.activeSource = null;

      const justFinished = checkAndRecordFinish(state, targetSeat);
      const next = pickNextUnfinishedSeat(state, targetSeat);

      let event;
      if (!next) {
        state.phase = 'GAME_OVER';
        state.activeTurnSeat = null;
        state.endedAt = Date.now();
        event = {
          type: 'FILL_AND_GAME_OVER',
          move: state.moveCount,
          tile,
          toSeat: targetSeat,
          toCol: targetCol,
          justFinished,
          finishRank: justFinished ? targetPlayer.finishRank : null,
        };
      } else {
        state.phase = 'FREE_OPEN';
        state.activeTurnSeat = next.seat;
        state.lastFreeOpenFallback = next.offset > 0 ? { originalSeat: targetSeat, fallbackSeat: next.seat, offset: next.offset } : null;
        event = {
          type: 'FILL_EMPTY',
          move: state.moveCount,
          tile,
          toSeat: targetSeat,
          toCol: targetCol,
          justFinished,
          finishRank: justFinished ? targetPlayer.finishRank : null,
          nextFreeOpenSeat: next.seat,
          usedFallback: next.offset > 0,
        };
      }

      recomputeStats(state);
      state.lastEvent = event;
      return event;
    }

    // Bottom row is still face-down!
    // If row 0 is empty (`null`), keep row 0 empty (空位一定第一行): push incoming tile into row 1,
    // shifting rows 1..2 down to 2..3 and popping row 3 out!
    const hasEmptyAtTop = targetPlayer.grid[0][targetCol] === null;
    const pushedOut = targetPlayer.grid[ROWS - 1][targetCol];
    if (hasEmptyAtTop) {
      for (let r = ROWS - 1; r > 1; r--) {
        targetPlayer.grid[r][targetCol] = targetPlayer.grid[r - 1][targetCol];
      }
      targetPlayer.grid[1][targetCol] = tile;
    } else {
      for (let r = ROWS - 1; r > 0; r--) {
        targetPlayer.grid[r][targetCol] = targetPlayer.grid[r - 1][targetCol];
      }
      targetPlayer.grid[0][targetCol] = tile;
    }
    pushedOut.faceUp = true;

    const justFinished = checkAndRecordFinish(state, targetSeat);
    state.moveCount++;
    state.chainLength++;

    state.activeTile = pushedOut;
    state.activeSource = { seatIndex: targetSeat, col: targetCol, row: ROWS - 1 };

    recomputeStats(state);

    const event = {
      type: 'PUSH',
      move: state.moveCount,
      placedTile: tile,
      placedRow: hasEmptyAtTop ? 1 : 0,
      toSeat: targetSeat,
      toCol: targetCol,
      pushedOutTile: pushedOut,
      nextTargetSeat: state.activeTarget.seatIndex,
      nextTargetCol: state.activeTarget.col,
      willFillEmpty: state.activeTarget.willFillEmpty,
      justFinished,
      finishRank: justFinished ? targetPlayer.finishRank : null,
    };
    state.lastEvent = event;
    return event;
  }

  /**
   * Smart AI column chooser: prefers a non-stuck column or picks randomly among openable columns.
   * For realism (kids just pick casually), usually picks randomly with a small preference for
   * opening stuck columns only when they're the main ones left (keeps the authentic dead-end feel!).
   */
  function chooseAIColumn(state, seatIndex, rng = Math.random) {
    const openable = getOpenableColumns(state, seatIndex);
    if (openable.length === 0) return null;
    if (openable.length === 1) return openable[0];

    // First open of the game defaults to column 0 (leftmost) just like the traditional rule!
    if (state.phase === 'FIRST_OPEN' && openable.includes(0)) {
      return 0;
    }

    // Prefer columns that are NOT known self-stuck? No, pick casually at random so kids' luck shines!
    return openable[Math.floor(rng() * openable.length)];
  }

  /**
   * Strict mathematical invariant validator (used in automated testing).
   */
  function validateState(state) {
    const errors = [];
    const seenIds = new Set();
    let nullCount = 0;
    let faceUpCount = 0;
    let faceDownCount = 0;

    if (state.activeTile) {
      seenIds.add(state.activeTile.id);
      if (!state.activeTile.faceUp) errors.push('activeTile must be faceUp');
    }

    for (const p of state.players) {
      for (let c = 0; c < COLS; c++) {
        let sawFaceDown = false;
        for (let r = 0; r < ROWS; r++) {
          const t = p.grid[r][c];
          if (t === null) {
            nullCount++;
            if (r !== 0) errors.push(`Empty slot at non-top row (${p.seatIndex}, r=${r}, c=${c})`);
          } else {
            if (seenIds.has(t.id)) errors.push(`Duplicate tile id ${t.id}`);
            seenIds.add(t.id);
            if (t.faceUp) {
              faceUpCount++;
              if (sawFaceDown) errors.push(`Face-up tile below face-down tile at (${p.seatIndex}, r=${r}, c=${c})`);
              if (t.suit !== p.suit || t.col !== c) {
                errors.push(`Misplaced face-up tile ${t.label} at (${p.seatIndex}, r=${r}, c=${c})`);
              }
            } else {
              faceDownCount++;
              sawFaceDown = true;
            }
          }
        }
      }
    }

    if (seenIds.size !== 144) errors.push(`Expected 144 unique tiles, got ${seenIds.size}`);
    if (state.activeTile && nullCount !== 1) errors.push(`Expected 1 null slot while passing, got ${nullCount}`);
    if (!state.activeTile && nullCount !== 0) errors.push(`Expected 0 null slots when idle, got ${nullCount}`);
    if (state.phase === 'GAME_OVER' && faceDownCount !== 0) {
      errors.push(`GAME_OVER with ${faceDownCount} face-down tiles remaining`);
    }
    void faceUpCount;
    return errors;
  }

  const api = {
    ROWS,
    COLS,
    SUITS,
    createDeck,
    shuffle,
    createGameState,
    getOpenableColumns,
    openBottomTile,
    placeActiveTile,
    chooseAIColumn,
    validateState,
    recomputeStats,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.MahjongEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
