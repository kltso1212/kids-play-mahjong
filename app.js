/**
 * app.js — UI controller, detailed Open / Pass / Push animations,
 * human receive-pause, 執位 flow, and confetti for 《小朋友齊打牌》
 */
(function () {
  'use strict';

  const E = window.MahjongEngine;
  const T = window.MahjongTiles;
  const S = window.MahjongSound;

  // Calmer, readable timings — every step clearly shows Open → Flip → Center → Throw → Push → Pop & Flip
  const SPEEDS = {
    slow:   { flip: 540, toCenter: 480, centerHold: 680, flyToCol: 640, pushSlide: 520, aiThink: 420 },
    normal: { flip: 380, toCenter: 340, centerHold: 480, flyToCol: 460, pushSlide: 360, aiThink: 280 },
    fast:   { flip: 210, toCenter: 190, centerHold: 230, flyToCol: 250, pushSlide: 190, aiThink: 120 },
    turbo:  { flip: 55,  toCenter: 45,  centerHold: 45,  flyToCol: 75,  pushSlide: 60,  aiThink: 25  },
  };

  const RANK_MEDALS = ['🥇', '🥈', '🥉', '4️⃣'];
  const RANK_TEXT = ['第 1 名', '第 2 名', '第 3 名', '第 4 名'];
  const SEAT_ROLE_LABELS = ['你', '小明', '阿欣', '家豪'];
  const TITLE_TILE_SUITS = ['dot', 'bamboo', 'char', 'honor'];

  // App state
  let gameState = null;
  let speedKey = 'normal';
  let autoPlay = false;
  let isAnimating = false;
  let spotlightGhost = false;
  let runToken = 0;
  let pendingTimer = null;
  let lastPlacedKey = null; // "seat-row-col"
  let lastShiftedCol = null; // "seat-col"
  let includeTopInShift = false;
  let wrongPickTimer = null;
  let history = [];
  let savedSuitOrder = null;
  let aboutReturnFocus = null;

  // 執位 draw state
  let drawDeck = [];
  let drawPickedIndex = null;

  // DOM refs
  const dom = {
    statProgress: document.getElementById('stat-progress'),
    statMoves: document.getElementById('stat-moves'),
    turnBadge: document.getElementById('turn-badge'),
    actionText: document.getElementById('action-text'),
    dirArrow: document.getElementById('dir-arrow'),
    activeTileSlot: document.getElementById('active-tile-slot'),
    activeMeta: document.getElementById('active-meta'),
    humanHint: document.getElementById('human-hint'),
    humanHintText: document.getElementById('human-hint-text'),
    miniStandings: document.getElementById('mini-standings'),
    historyStrip: document.getElementById('history-strip'),
    fxLayer: document.getElementById('fx-layer'),
    confettiCanvas: document.getElementById('confetti-canvas'),
    btnAuto: document.getElementById('btn-auto'),
    btnAutoIcon: document.getElementById('btn-auto-icon'),
    btnAutoLabel: document.getElementById('btn-auto-label'),
    btnReseat: document.getElementById('btn-reseat'),
    btnRestart: document.getElementById('btn-restart'),
    btnSound: document.getElementById('btn-sound'),
    btnRules: document.getElementById('btn-rules'),
    btnAbout: document.getElementById('btn-about'),
    drawModal: document.getElementById('draw-modal'),
    drawTilesRow: document.getElementById('draw-tiles-row'),
    drawResult: document.getElementById('draw-result'),
    btnStartGame: document.getElementById('btn-start-game'),
    gameoverModal: document.getElementById('gameover-modal'),
    gameoverTitle: document.getElementById('gameover-title'),
    gameoverSubtitle: document.getElementById('gameover-subtitle'),
    rankingList: document.getElementById('ranking-list'),
    summaryStats: document.getElementById('summary-stats'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    btnGoReseat: document.getElementById('btn-go-reseat'),
    btnViewBoard: document.getElementById('btn-view-board'),
    btnCloseGameover: document.getElementById('btn-close-gameover'),
    rulesModal: document.getElementById('rules-modal'),
    btnCloseRules: document.getElementById('btn-close-rules'),
    btnOkRules: document.getElementById('btn-ok-rules'),
    aboutModal: document.getElementById('about-modal'),
    btnCloseAbout: document.getElementById('btn-close-about'),
    btnOkAbout: document.getElementById('btn-ok-about'),
    titleModal: document.getElementById('title-modal'),
    titleTiles: document.getElementById('title-tiles'),
    btnTitleStart: document.getElementById('btn-title-start'),
    btnTitleHelp: document.getElementById('btn-title-help'),
    btnTitleAbout: document.getElementById('btn-title-about'),
  };

  function getSpeed() {
    return SPEEDS[speedKey] || SPEEDS.normal;
  }

  function applySpeedCSS() {
    const sp = getSpeed();
    document.documentElement.style.setProperty('--shift-dur', `${sp.pushSlide}ms`);
  }

  function clearScheduled() {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function wait(ms, token) {
    return new Promise((resolve) => {
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        resolve(token === runToken);
      }, ms);
    });
  }

  function pushHistory(text) {
    history.unshift(text);
    if (history.length > 3) history.pop();
    renderHistory();
  }

  function renderHistory() {
    dom.historyStrip.innerHTML = history
      .map((line) => `<div class="history-item" title="${escapeHtml(line)}">${escapeHtml(line)}</div>`)
      .join('');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isColumnComplete(player, col) {
    for (let r = 0; r < E.ROWS; r++) {
      if (!player.grid[r][col] || !player.grid[r][col].faceUp) return false;
    }
    return true;
  }

  function countAllFaceUp() {
    if (!gameState) return 0;
    return gameState.players.reduce((sum, p) => sum + p.faceUpCount, 0);
  }

  function getSlotEl(seatIndex, row, col) {
    return document.querySelector(`#board-${seatIndex} .tile-slot[data-row="${row}"][data-col="${col}"]`);
  }

  function getColDisplay(suitKey, col) {
    const label = T.getColumnHint(suitKey, col);
    if (suitKey === 'honor') {
      return col >= 7 ? `${label}(第${col + 1}欄)` : `「${label}」`;
    }
    return `第 ${col + 1} 欄`;
  }

  function isHumanWaitingToOpen() {
    if (!gameState || autoPlay || isAnimating) return false;
    if (gameState.phase !== 'FIRST_OPEN' && gameState.phase !== 'FREE_OPEN') return false;
    return Boolean(gameState.players[gameState.activeTurnSeat]?.isHuman);
  }

  function isHumanWaitingToReceive() {
    if (!gameState || autoPlay || isAnimating) return false;
    if (gameState.phase !== 'PASSING' || !gameState.activeTile || !gameState.activeTarget) return false;
    return Boolean(gameState.players[gameState.activeTarget.seatIndex]?.isHuman);
  }

  /* ================= Title Screen & 執位 (Seat & Suit Draw) ================= */

  function renderTitleTiles() {
    dom.titleTiles.innerHTML = TITLE_TILE_SUITS.map((suitKey) => {
      const tile = T.getDrawTile(suitKey);
      return `<div class="title-tile">${T.renderTile(tile)}</div>`;
    }).join('');
  }

  function openDrawModal() {
    runToken++;
    clearScheduled();
    isAnimating = false;
    spotlightGhost = false;
    stopConfetti();
    dom.fxLayer.innerHTML = '';
    dom.titleModal.classList.add('hidden');
    dom.gameoverModal.classList.add('hidden');
    dom.drawModal.classList.remove('hidden');
    dom.drawResult.classList.add('hidden');
    dom.btnStartGame.classList.add('hidden');

    drawDeck = E.shuffle(E.SUITS);
    drawPickedIndex = null;
    savedSuitOrder = null;

    dom.drawTilesRow.innerHTML = drawDeck
      .map((suitKey, idx) => {
        const drawTile = T.getDrawTile(suitKey);
        return `
          <div class="draw-card-slot">
            <button class="draw-tile-btn" data-idx="${idx}" aria-label="執位牌 ${idx + 1}">
              <div class="draw-tile-inner">
                <div class="draw-face back">？</div>
                <div class="draw-face front">${T.renderTile(drawTile)}</div>
              </div>
            </button>
            <div class="draw-owner-label" data-owner="${idx}"></div>
          </div>
        `;
      })
      .join('');

    dom.drawTilesRow.querySelectorAll('.draw-tile-btn').forEach((btn) => {
      btn.addEventListener('click', () => handlePickDrawTile(Number(btn.dataset.idx)));
    });
  }

  function handlePickDrawTile(idx) {
    if (drawPickedIndex !== null) return;
    drawPickedIndex = idx;
    const token = runToken;

    const seatSuits = Array(4).fill(null);
    seatSuits[0] = drawDeck[idx];
    const remainingIdx = [0, 1, 2, 3].filter((i) => i !== idx);
    remainingIdx.forEach((cardIdx, pos) => {
      seatSuits[pos + 1] = drawDeck[cardIdx];
    });
    savedSuitOrder = seatSuits;

    const ownerLabels = SEAT_ROLE_LABELS;
    const ownerByCard = {};
    ownerByCard[idx] = 0;
    remainingIdx.forEach((cardIdx, pos) => {
      ownerByCard[cardIdx] = pos + 1;
    });

    const revealOrder = [idx, ...remainingIdx];
    revealOrder.forEach((cardIdx, step) => {
      setTimeout(() => {
        if (token !== runToken) return;
        const btn = dom.drawTilesRow.querySelector(`.draw-tile-btn[data-idx="${cardIdx}"]`);
        const lbl = dom.drawTilesRow.querySelector(`.draw-owner-label[data-owner="${cardIdx}"]`);
        if (btn) {
          btn.classList.add('revealed');
          if (cardIdx === idx) btn.classList.add('picked');
        }
        const seat = ownerByCard[cardIdx];
        const suitMeta = T.SUIT_META[drawDeck[cardIdx]];
        if (lbl) {
          const isStarter = drawDeck[cardIdx] === 'honor';
          lbl.textContent = `${ownerLabels[seat]}：${suitMeta.shortName}${isStarter ? ' (先手)' : ''}`;
          if (seat === 0) lbl.classList.add('is-you');
        }
        S.playDrawReveal();

        if (step === revealOrder.length - 1) {
          const starterSeat = seatSuits.indexOf('honor');
          const yourMeta = T.SUIT_META[seatSuits[0]];
          dom.drawResult.innerHTML = `你抽中 <strong>${yourMeta.drawLabel}</strong>，負責收集 <strong>${yourMeta.name}</strong>！<br />由抽到 <strong>東</strong> 嘅 <strong>${ownerLabels[starterSeat]}</strong> 先手開第一隻牌。`;
          dom.drawResult.classList.remove('hidden');
          dom.btnStartGame.classList.remove('hidden');
        }
      }, step * 210);
    });
  }

  /* ================= Start / Restart Game ================= */

  function startNewGame(reuseSuits = false) {
    runToken++;
    clearScheduled();
    isAnimating = false;
    spotlightGhost = false;
    stopConfetti();
    dom.fxLayer.innerHTML = '';

    dom.titleModal.classList.add('hidden');
    dom.drawModal.classList.add('hidden');
    dom.gameoverModal.classList.add('hidden');

    const suitOrder = reuseSuits && savedSuitOrder ? savedSuitOrder : savedSuitOrder || E.shuffle(E.SUITS);
    savedSuitOrder = suitOrder.slice();

    gameState = E.createGameState({
      suitOrder,
      humanSeat: 0,
    });
    lastPlacedKey = null;
    lastShiftedCol = null;
    includeTopInShift = false;
    history = [];

    autoPlay = false;
    updateAutoButton();
    applySpeedCSS();

    const starter = gameState.players[gameState.starterSeat];
    pushHistory(`執位完成！${starter.name}（東家）先手開牌`);
    renderAll();

    scheduleNextOpenIfNeeded(runToken);
  }

  /* ================= Rendering ================= */

  function renderAll() {
    if (!gameState) return;

    dom.statProgress.textContent = `${countAllFaceUp()} / 144`;
    dom.statMoves.textContent = `${gameState.moveCount}`;

    for (let s = 0; s < 4; s++) {
      renderPlayerBoard(s);
    }

    renderCenterStage();
    renderMiniStandings();
  }

  function renderPlayerBoard(seatIndex) {
    const p = gameState.players[seatIndex];
    const panel = document.getElementById(`board-${seatIndex}`);
    const meta = T.SUIT_META[p.suit];

    const isTurnToOpen =
      (gameState.phase === 'FIRST_OPEN' || gameState.phase === 'FREE_OPEN') &&
      gameState.activeTurnSeat === seatIndex;
    const isHumanOpen = isTurnToOpen && p.isHuman && !autoPlay && !isAnimating;

    const isTarget = Boolean(gameState.activeTarget && gameState.activeTarget.seatIndex === seatIndex);
    const targetCol = isTarget ? gameState.activeTarget.col : -1;
    const isHumanReceive =
      gameState.phase === 'PASSING' && isTarget && p.isHuman && !autoPlay && !isAnimating;
    const showTargetColHighlight = isTarget && !isHumanReceive;

    panel.classList.toggle('is-human-panel', p.isHuman);
    panel.classList.toggle('is-active-turn', isTurnToOpen || isHumanReceive);
    panel.classList.toggle('is-target-player', showTargetColHighlight && !isTurnToOpen);
    panel.classList.toggle('is-finished', p.finished);

    const colHeadersHtml = meta.colLabels
      .map((lbl, c) => {
        const classes = ['col-head'];
        if (isHumanReceive) classes.push('is-human-pickable');
        else if (showTargetColHighlight && c === targetCol) classes.push('is-target-col');
        else if (isColumnComplete(p, c)) classes.push('is-col-done');
        const clickable = isHumanReceive ? 'role="button" tabindex="0"' : '';
        return `<div class="${classes.join(' ')}" data-col="${c}" title="第 ${c + 1} 欄：${lbl}" ${clickable}>${lbl}</div>`;
      })
      .join('');

    let gridHtml = '';
    for (let r = 0; r < E.ROWS; r++) {
      for (let c = 0; c < E.COLS; c++) {
        const tile = p.grid[r][c];
        const slotClasses = ['tile-slot'];
        if (isHumanReceive) {
          slotClasses.push('is-human-pickable');
        } else if (showTargetColHighlight && c === targetCol) {
          slotClasses.push('is-target-col');
        }

        if (!tile) {
          slotClasses.push('is-empty');
          const emptyClick = isHumanReceive ? `role="button" tabindex="0" aria-label="放入第 ${c + 1} 欄"` : '';
          gridHtml += `<div class="${slotClasses.join(' ')}" data-row="${r}" data-col="${c}" ${emptyClick}></div>`;
          continue;
        }

        const tileClasses = ['m-tile'];
        if (tile.faceUp) {
          tileClasses.push('face-up');
        } else {
          tileClasses.push('face-down');
          if (isHumanOpen && r === E.ROWS - 1) {
            tileClasses.push('openable');
          }
        }

        const isShiftedRow = lastShiftedCol === `${seatIndex}-${c}` && (includeTopInShift ? r >= 0 : r > 0);
        if (isShiftedRow) {
          tileClasses.push('just-shifted');
        }
        if (lastPlacedKey === `${seatIndex}-${r}-${c}`) {
          tileClasses.push('just-placed');
        }

        const inner = tile.faceUp ? T.renderTile(tile) : '';
        const clickableAttrs =
          isHumanOpen && r === E.ROWS - 1 && !tile.faceUp
            ? `role="button" tabindex="0" aria-label="開第 ${c + 1} 欄最底隻牌"`
            : '';

        gridHtml += `
          <div class="${slotClasses.join(' ')}" data-row="${r}" data-col="${c}">
            <div class="${tileClasses.join(' ')}" data-seat="${seatIndex}" data-row="${r}" data-col="${c}" ${clickableAttrs}>${inner}</div>
          </div>
        `;
      }
    }

    const pct = Math.round((p.faceUpCount / 36) * 100);
    const medalHtml = p.finished
      ? `<span class="rank-medal">${RANK_MEDALS[p.finishRank - 1]} 第${p.finishRank}名</span>`
      : '';
    const starterHtml = p.isStarter ? `<span class="starter-tag">東先手</span>` : '';

    panel.innerHTML = `
      <div class="panel-header">
        <div class="panel-title">
          <span class="suit-pill" style="background:${meta.badgeBg};color:${meta.color}">${meta.name}</span>
          <span class="player-name">${escapeHtml(p.name)}</span>
          ${starterHtml}
          ${medalHtml}
        </div>
        <div class="panel-progress">
          <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
          <span class="prog-text">${p.faceUpCount}/36</span>
        </div>
      </div>
      <div class="board-wrap">
        <div class="col-headers">${colHeadersHtml}</div>
        <div class="tile-grid">${gridHtml}</div>
      </div>
    `;

    // Bind human click handlers to open bottom-row face-down tiles
    if (isHumanOpen) {
      panel.querySelectorAll('.m-tile.openable').forEach((el) => {
        const col = Number(el.dataset.col);
        el.addEventListener('click', () => handleHumanOpen(seatIndex, col));
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleHumanOpen(seatIndex, col);
          }
        });
      });
    }

    // Bind human click handlers to pick which column receives the tile (no hint spoiled!)
    if (isHumanReceive) {
      panel.querySelectorAll('.col-head.is-human-pickable, .tile-slot.is-human-pickable').forEach((el) => {
        const col = Number(el.dataset.col);
        const onPick = () => handleHumanReceive(seatIndex, col);
        el.addEventListener('click', onPick);
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onPick();
          }
        });
      });
    }
  }

  function renderCenterStage() {
    const { phase, activeTile, activeTarget, activeTurnSeat } = gameState;

    if (activeTile && activeTarget) {
      dom.dirArrow.className = `dir-arrow to-${activeTarget.seatIndex}`;
    } else {
      dom.dirArrow.className = 'dir-arrow hidden';
    }

    if (activeTile) {
      const ghostClass = spotlightGhost ? ' is-spotlight-ghost' : '';
      dom.activeTileSlot.innerHTML = `<div class="m-tile face-up${ghostClass}">${T.renderTile(activeTile)}</div>`;
      const targetP = gameState.players[activeTarget.seatIndex];
      if (isHumanWaitingToReceive()) {
        dom.activeMeta.textContent = `${activeTile.label} → 交畀 ${targetP.name}`;
      } else {
        const actionVerb = activeTarget.willFillEmpty ? '補空位' : '推牌';
        dom.activeMeta.textContent = `${activeTile.label} → ${targetP.name} ${getColDisplay(targetP.suit, activeTarget.col)} (${actionVerb})`;
      }
    } else {
      dom.activeTileSlot.innerHTML = `
        <div class="arena-placeholder">
          <span class="arena-placeholder-char">牌</span>
          <span class="arena-placeholder-sub">${phase === 'GAME_OVER' ? '已完成' : '等待開牌'}</span>
        </div>
      `;
      dom.activeMeta.textContent = '';
    }

    dom.humanHint.classList.add('hidden');

    if (phase === 'FIRST_OPEN') {
      const p = gameState.players[activeTurnSeat];
      dom.turnBadge.textContent = '開局第一隻';
      dom.actionText.textContent = `${p.name} 揭開最底嗰行第一隻牌`;
      if (p.isHuman && !autoPlay) {
        dom.humanHint.classList.remove('hidden');
        dom.humanHintText.textContent = '輪到你開局！撳你最底嗰行任何一隻蓋牌';
      }
    } else if (phase === 'FREE_OPEN') {
      const p = gameState.players[activeTurnSeat];
      const fb = gameState.lastFreeOpenFallback;
      dom.turnBadge.textContent = '自由開一隻';
      dom.actionText.textContent = fb
        ? `${gameState.players[fb.originalSeat].name} 已贏，順延畀 ${p.name} 開！`
        : `頂格空位補滿！由 ${p.name} 自由開一隻`;
      if (p.isHuman && !autoPlay) {
        dom.humanHint.classList.remove('hidden');
        dom.humanHintText.textContent = '自由開一隻！撳你最底嗰行閃光嘅蓋牌';
      }
    } else if (phase === 'PASSING') {
      const targetP = activeTarget ? gameState.players[activeTarget.seatIndex] : null;
      const ev = gameState.lastEvent;
      if (isHumanWaitingToReceive() && activeTile && targetP) {
        dom.turnBadge.textContent = '輪到你接牌';
        dom.actionText.textContent = `收到「${activeTile.label}」！請放去對應嗰一欄`;
        dom.humanHint.classList.remove('hidden');
        dom.humanHintText.textContent = `撳返「${activeTile.label}」所屬嗰一欄放入`;
      } else {
        dom.turnBadge.textContent = `推牌接力 #${gameState.chainLength}`;
        if (ev && ev.type === 'PUSH') {
          const tp = gameState.players[ev.toSeat];
          dom.actionText.textContent = `${tp.name} 打出「${ev.pushedOutTile.label}」`;
        } else if (ev) {
          dom.actionText.textContent = `${gameState.players[ev.fromSeat].name} 開出「${ev.tile.label}」`;
        }
      }
    } else if (phase === 'GAME_OVER') {
      dom.turnBadge.textContent = '全場完成';
      dom.actionText.textContent = '144 隻牌全部開晒！';
    }
  }

  function renderMiniStandings() {
    dom.miniStandings.innerHTML = gameState.players
      .map((p) => {
        const meta = T.SUIT_META[p.suit];
        const status = p.finished ? `${RANK_MEDALS[p.finishRank - 1]}` : `${p.faceUpCount}/36`;
        return `
          <div class="mini-card ${p.finished ? 'finished' : ''}">
            <span class="mini-label" style="color:${p.finished ? '#86efac' : '#f1f5f9'}">${meta.shortName} · ${escapeHtml(p.name)}</span>
            <span class="mini-val">${status}</span>
          </div>
        `;
      })
      .join('');
  }

  /* ================= Detailed Animation Primitives ================= */

  function createFlipCardEl(rect, tile) {
    const el = document.createElement('div');
    el.className = 'fx-flip-card';
    el.style.width = `${rect.width}px`;
    el.style.height = `${rect.height}px`;
    el.style.left = `${rect.left}px`;
    el.style.top = `${rect.top}px`;
    el.innerHTML = `
      <div class="fx-flip-inner">
        <div class="fx-face back"></div>
        <div class="fx-face front">${T.renderTile(tile)}</div>
      </div>
    `;
    dom.fxLayer.appendChild(el);
    return el;
  }

  /**
   * 3D lift + 180-degree flip from emerald tile back to ivory tile face.
   * Returns the created element so the caller can smoothly glide it onward.
   */
  async function animateFlipReveal(fromRect, tile, durationMs, token, slideOutFirst = false) {
    if (!fromRect || fromRect.width === 0 || durationMs < 40) return null;

    const card = createFlipCardEl(fromRect, tile);
    const inner = card.querySelector('.fx-flip-inner');
    const dyPop = slideOutFirst ? fromRect.height * 0.92 : 0;

    if (slideOutFirst) {
      // Slide the pushed-out face-down tile out from below the column
      const slideAnim = card.animate(
        [
          { transform: 'translate(0px, 0px) scale(1)' },
          { transform: `translate(0px, ${dyPop}px) scale(1.04)` },
        ],
        { duration: Math.round(durationMs * 0.72), easing: 'cubic-bezier(0.22, 0.85, 0.35, 1)', fill: 'forwards' }
      );
      await waitAnim(slideAnim, token);
      if (token !== runToken) {
        card.remove();
        return null;
      }
      S.playFlip();
    }

    const flipLift = card.animate(
      [
        { transform: `translate(0px, ${dyPop}px) scale(1)` },
        { transform: `translate(0px, ${dyPop - 18}px) scale(1.24)`, offset: 0.5 },
        { transform: `translate(0px, ${dyPop - 6}px) scale(1.16)` },
      ],
      { duration: durationMs, easing: 'ease-in-out', fill: 'forwards' }
    );
    const flipSpin = inner.animate(
      [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }],
      { duration: durationMs, easing: 'cubic-bezier(0.35, 0.05, 0.25, 1)', fill: 'forwards' }
    );
    await Promise.all([waitAnim(flipLift, token), waitAnim(flipSpin, token)]);
    if (token !== runToken) {
      card.remove();
      return null;
    }
    return card;
  }

  /**
   * Move an already-flipped FX card (or fresh flying face-up tile) smoothly along an arc to a target rect.
   */
  async function animateGlideToRect(fxEl, tile, startRect, endRect, durationMs, token, arcLift = 34, endScale = 1.0) {
    if (!startRect || !endRect || durationMs < 40) {
      if (fxEl) fxEl.remove();
      return;
    }

    let el = fxEl;
    if (!el) {
      el = document.createElement('div');
      el.className = 'flying-tile m-tile face-up';
      el.innerHTML = T.renderTile(tile);
      el.style.width = `${startRect.width}px`;
      el.style.height = `${startRect.height}px`;
      el.style.left = `${startRect.left}px`;
      el.style.top = `${startRect.top}px`;
      dom.fxLayer.appendChild(el);
    } else {
      // Normalize start coordinates to current rendered visual box so glide continues seamlessly
      const cur = el.getBoundingClientRect();
      el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      el.style.left = `${cur.left}px`;
      el.style.top = `${cur.top}px`;
      el.style.width = `${cur.width}px`;
      el.style.height = `${cur.height}px`;
      const inner = el.querySelector('.fx-flip-inner');
      if (inner) inner.style.transform = 'rotateY(180deg)';
      startRect = cur;
    }

    const startCx = startRect.left + startRect.width / 2;
    const startCy = startRect.top + startRect.height / 2;
    const endCx = endRect.left + endRect.width / 2;
    const endCy = endRect.top + endRect.height / 2;
    const dx = endCx - startCx;
    const dy = endCy - startCy;
    const sx = (endRect.width / Math.max(1, startRect.width)) * endScale;
    const sy = (endRect.height / Math.max(1, startRect.height)) * endScale;
    const tilt = Math.max(-10, Math.min(10, dx * 0.025));

    const anim = el.animate(
      [
        { transform: 'translate(0px, 0px) scale(1) rotate(0deg)', opacity: 1 },
        {
          transform: `translate(${dx * 0.5}px, ${dy * 0.5 - arcLift}px) scale(${Math.max(1.12, (sx + 1) * 0.55)}) rotate(${tilt}deg)`,
          opacity: 1,
          offset: 0.52,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(0deg)`, opacity: 0.98 },
      ],
      { duration: durationMs, easing: 'cubic-bezier(0.22, 0.85, 0.35, 1)' }
    );
    await waitAnim(anim, token);
    el.remove();
  }

  function spawnEmptyFillRing(rect) {
    if (!rect || rect.width === 0) return;
    const ring = document.createElement('div');
    ring.className = 'fx-empty-ring';
    ring.style.left = `${rect.left - 3}px`;
    ring.style.top = `${rect.top - 3}px`;
    ring.style.width = `${rect.width + 6}px`;
    ring.style.height = `${rect.height + 6}px`;
    dom.fxLayer.appendChild(ring);
    const anim = ring.animate(
      [
        { transform: 'scale(0.85)', opacity: 1 },
        { transform: 'scale(1.45)', opacity: 0 },
      ],
      { duration: 480, easing: 'ease-out' }
    );
    anim.onfinish = () => ring.remove();
  }

  function waitAnim(anim, token) {
    return new Promise((resolve) => {
      if (!anim) {
        resolve(token === runToken);
        return;
      }
      anim.onfinish = () => resolve(token === runToken);
      anim.oncancel = () => resolve(token === runToken);
    });
  }

  /* ================= Choreographed Actions ================= */

  async function handleHumanOpen(seatIndex, col) {
    if (!isHumanWaitingToOpen()) return;
    if (gameState.activeTurnSeat !== seatIndex) return;
    await performOpenStep(seatIndex, col);
  }

  async function handleHumanReceive(seatIndex, col) {
    if (!isHumanWaitingToReceive()) return;
    if (col !== gameState.activeTarget.col) {
      // Gentle shake feedback on wrong column without spoiling the right column number
      S.playTileClick(0.55);
      const panel = document.getElementById(`board-${seatIndex}`);
      const wrongEls = panel.querySelectorAll(`.col-head[data-col="${col}"], .tile-slot[data-col="${col}"]`);
      wrongEls.forEach((el) => {
        el.classList.remove('is-wrong-pick');
        void el.offsetWidth;
        el.classList.add('is-wrong-pick');
      });
      dom.humanHintText.textContent = `呢欄唔啱呀，睇清楚「${gameState.activeTile.label}」再試！`;
      clearTimeout(wrongPickTimer);
      wrongPickTimer = setTimeout(() => {
        wrongEls.forEach((el) => el.classList.remove('is-wrong-pick'));
      }, 360);
      return;
    }
    await performPlaceStep();
  }

  /**
   * Step 1: Open bottom tile -> Shift rows 0..2 down -> 3D flip reveal -> Float to center spotlight.
   */
  async function performOpenStep(seatIndex, col) {
    const token = runToken;
    isAnimating = true;
    const sp = getSpeed();

    const bottomSlot = getSlotEl(seatIndex, E.ROWS - 1, col);
    const bottomRect = bottomSlot ? bottomSlot.getBoundingClientRect() : null;
    const ev = E.openBottomTile(gameState, seatIndex, col);

    lastPlacedKey = null;
    lastShiftedCol = `${seatIndex}-${col}`;
    includeTopInShift = false;
    spotlightGhost = true;

    const opener = gameState.players[seatIndex];
    const targetP = gameState.players[ev.toSeat];
    const prefix = ev.type === 'FIRST_OPEN' ? '開局' : '自由開';
    pushHistory(`${prefix}：${opener.name} 開出「${ev.tile.label}」→ ${targetP.name}`);

    S.playFlip();
    renderAll();

    // 3D flip right above the bottom row while rows 0..2 slide down behind it!
    const flipCard = await animateFlipReveal(bottomRect, ev.tile, sp.flip, token, false);
    if (token !== runToken) return;

    // Glide revealed tile smoothly into center spotlight
    const centerRect = dom.activeTileSlot.getBoundingClientRect();
    await animateGlideToRect(flipCard, ev.tile, bottomRect, centerRect, sp.toCenter, token, 32);
    if (token !== runToken) return;

    lastShiftedCol = null;
    spotlightGhost = false;
    renderAll();

    // Hold briefly at center so player can read the tile and see where it goes
    if (!(await wait(sp.centerHold, token))) return;

    isAnimating = false;
    continueFromPassing(token);
  }

  /**
   * Decide whether to pause for human receive, pause for user toggle, or auto-push.
   */
  function continueFromPassing(token) {
    if (token !== runToken || !gameState || gameState.phase !== 'PASSING' || !gameState.activeTile) return;

    const targetSeat = gameState.activeTarget.seatIndex;
    const targetPlayer = gameState.players[targetSeat];

    if (targetPlayer.isHuman && !autoPlay) {
      // Stop and let human click their highlighted target column!
      renderAll();
      return;
    }

    const sp = getSpeed();
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      if (token !== runToken || isAnimating) return;
      performPlaceStep();
    }, sp.aiThink);
  }

  /**
   * Step 2: Throw tile from center to target column top -> Push full column down (or fill empty slot)
   *         -> Slide pushed-out tile out & 3D flip -> Glide back to center spotlight!
   */
  async function performPlaceStep() {
    if (!gameState || gameState.phase !== 'PASSING' || !gameState.activeTile) return;
    const token = runToken;
    isAnimating = true;
    const sp = getSpeed();

    const activeTile = gameState.activeTile;
    const tSeat = gameState.activeTarget.seatIndex;
    const tCol = gameState.activeTarget.col;
    const willFillEmpty = gameState.activeTarget.willFillEmpty;

    const centerRect = dom.activeTileSlot.getBoundingClientRect();
    const topSlot = getSlotEl(tSeat, 0, tCol);
    const bottomSlot = getSlotEl(tSeat, E.ROWS - 1, tCol);
    const topRect = topSlot ? topSlot.getBoundingClientRect() : null;
    const bottomRect = bottomSlot ? bottomSlot.getBoundingClientRect() : null;

    // 1. Hide spotlight solid & fly tile in an arc straight to top of target column
    spotlightGhost = true;
    renderAll();

    await animateGlideToRect(null, activeTile, centerRect, topRect, sp.flyToCol, token, 42);
    if (token !== runToken) return;

    // 2. Apply state mutation now that incoming tile arrived at top slot!
    const placeEv = E.placeActiveTile(gameState);
    const receiver = gameState.players[placeEv.toSeat];

    if (placeEv.type === 'FILL_EMPTY' || placeEv.type === 'FILL_AND_GAME_OVER') {
      lastPlacedKey = `${placeEv.toSeat}-0-${placeEv.toCol}`;
      lastShiftedCol = null;
      includeTopInShift = false;
      spotlightGhost = false;

      if (placeEv.type === 'FILL_EMPTY') {
        S.playEmptyFill();
        const nextName = gameState.players[placeEv.nextFreeOpenSeat].name;
        pushHistory(`補空位！${receiver.name} 填滿 → ${nextName} 自由開一隻`);
      } else {
        S.playPlayerFinish();
        pushHistory(`完成！${receiver.name} 填滿最後一隻，全場結束！`);
      }

      renderAll();
      spawnEmptyFillRing(topRect);

      if (gameState.phase === 'GAME_OVER') {
        await wait(Math.max(350, sp.centerHold), token);
        isAnimating = false;
        showGameOver();
        return;
      }

      await wait(sp.centerHold, token);
      if (token !== runToken) return;
      isAnimating = false;
      scheduleNextOpenIfNeeded(token);
      return;
    }

    // 3. Full-column PUSH (or empty-top push keeping row 0 empty): tiles slide down, bottom tile pops out & flips 3D!
    const placedRow = placeEv.placedRow ?? 0;
    lastPlacedKey = `${placeEv.toSeat}-${placedRow}-${placeEv.toCol}`;
    lastShiftedCol = `${placeEv.toSeat}-${placeEv.toCol}`;
    includeTopInShift = placedRow === 0;
    spotlightGhost = true;

    S.playSlide();
    pushHistory(`打牌：${receiver.name} 打出「${placeEv.pushedOutTile.label}」`);
    if (placeEv.justFinished) {
      S.playPlayerFinish();
      pushHistory(`🎉 ${receiver.name} 第 ${placeEv.finishRank} 名開晒 36 隻！`);
    }
    renderAll();

    // Slide the face-down bottom tile out below row 3 & 3D flip it to reveal!
    const flipCard = await animateFlipReveal(bottomRect, placeEv.pushedOutTile, sp.flip, token, true);
    if (token !== runToken) return;

    // Glide the revealed tile to center spotlight
    const newCenterRect = dom.activeTileSlot.getBoundingClientRect();
    await animateGlideToRect(flipCard, placeEv.pushedOutTile, bottomRect, newCenterRect, sp.toCenter, token, 32);
    if (token !== runToken) return;

    lastShiftedCol = null;
    includeTopInShift = false;
    spotlightGhost = false;
    renderAll();

    // Hold briefly at center so player can clearly see what came out & where it's heading!
    if (!(await wait(sp.centerHold, token))) return;

    isAnimating = false;
    continueFromPassing(token);
  }

  function scheduleNextOpenIfNeeded(token) {
    if (token !== runToken || !gameState || gameState.phase === 'GAME_OVER') return;
    if (gameState.phase !== 'FIRST_OPEN' && gameState.phase !== 'FREE_OPEN') return;

    const p = gameState.players[gameState.activeTurnSeat];
    if (p.isHuman && !autoPlay) {
      renderAll();
      return;
    }

    const delay = getSpeed().aiThink;
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      if (token !== runToken || isAnimating) return;
      const col = E.chooseAIColumn(gameState, gameState.activeTurnSeat);
      if (col !== null) {
        performOpenStep(gameState.activeTurnSeat, col);
      }
    }, delay);
  }

  /* ================= Game Over & Confetti ================= */

  function showGameOver() {
    const durationSec = Math.max(1, Math.round((gameState.endedAt - gameState.startedAt) / 1000));
    const winner = gameState.players[gameState.finishOrder[0]];

    if (winner.isHuman) {
      dom.gameoverTitle.textContent = '🎉 恭喜你拎第一名！';
      dom.gameoverSubtitle.textContent = `你最快開晒全部 36 隻「${T.SUIT_META[winner.suit].name}」！`;
    } else {
      const humanRank = gameState.players[0].finishRank;
      dom.gameoverTitle.textContent = `${winner.name} 勝出！`;
      dom.gameoverSubtitle.textContent = `你今局獲得 ${RANK_TEXT[humanRank - 1]}，全場 144 隻牌已全部開晒！`;
    }

    dom.rankingList.innerHTML = gameState.finishOrder
      .map((seatIdx, idx) => {
        const p = gameState.players[seatIdx];
        const meta = T.SUIT_META[p.suit];
        return `
          <div class="ranking-row rank-${idx + 1}">
            <div class="ranking-left">
              <div class="ranking-medal">${RANK_MEDALS[idx]}</div>
              <div>
                <div class="ranking-name">${escapeHtml(p.name)}</div>
                <div class="ranking-tags">
                  <span class="suit-pill" style="background:${meta.badgeBg};color:${meta.color}">${meta.name}</span>
                  ${p.isStarter ? '<span class="starter-tag">東先手</span>' : ''}
                </div>
              </div>
            </div>
            <div class="ranking-right">
              <strong>${RANK_TEXT[idx]}</strong>
              <span>第 ${p.finishMove} 步開晒</span>
            </div>
          </div>
        `;
      })
      .join('');

    dom.summaryStats.innerHTML = `
      <div>總步數<strong>${gameState.moveCount}</strong></div>
      <div>用時<strong>${durationSec}s</strong></div>
    `;

    dom.gameoverModal.classList.remove('hidden');
    launchConfetti();
  }

  let confettiAnimId = null;
  function launchConfetti() {
    stopConfetti();
    const canvas = dom.confettiCanvas;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#facc15', '#ef4444', '#22c55e', '#38bdf8', '#fde68a', '#fb923c'];
    const particles = Array.from({ length: 95 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 240,
      w: 6 + Math.random() * 7,
      h: 4 + Math.random() * 5,
      vx: -1.8 + Math.random() * 3.6,
      vy: 2.2 + Math.random() * 3.5,
      rot: Math.random() * Math.PI * 2,
      vrot: -0.14 + Math.random() * 0.28,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    let frames = 0;
    function tick() {
      frames++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        if (p.y < canvas.height + 30) alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, Math.min(1, (260 - frames) / 80));
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (alive && frames < 260) {
        confettiAnimId = requestAnimationFrame(tick);
      } else {
        stopConfetti();
      }
    }
    confettiAnimId = requestAnimationFrame(tick);
  }

  function stopConfetti() {
    if (confettiAnimId !== null) {
      cancelAnimationFrame(confettiAnimId);
      confettiAnimId = null;
    }
    const ctx = dom.confettiCanvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, dom.confettiCanvas.width, dom.confettiCanvas.height);
  }

  /* ================= Controls Wiring ================= */

  function updateAutoButton() {
    dom.btnAuto.classList.toggle('active', autoPlay);
    dom.btnAutoIcon.textContent = autoPlay ? '⏸' : '▶';
    dom.btnAutoLabel.textContent = autoPlay ? '暫停' : '自動';
  }

  function resumeCurrentState() {
    if (!gameState || isAnimating || gameState.phase === 'GAME_OVER') return;
    if (gameState.phase === 'PASSING') continueFromPassing(runToken);
    else scheduleNextOpenIfNeeded(runToken);
  }

  function toggleAuto() {
    autoPlay = !autoPlay;
    updateAutoButton();
    if (autoPlay) {
      resumeCurrentState();
    } else {
      clearScheduled();
      renderAll();
    }
  }

  function initEvents() {
    document.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        speedKey = btn.dataset.speed;
        applySpeedCSS();
        document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    dom.btnTitleStart.addEventListener('click', openDrawModal);
    dom.btnTitleHelp.addEventListener('click', openRulesModal);

    dom.btnStartGame.addEventListener('click', () => startNewGame(true));
    dom.btnAuto.addEventListener('click', toggleAuto);
    dom.btnReseat.addEventListener('click', openDrawModal);
    dom.btnRestart.addEventListener('click', () => startNewGame(true));
    dom.btnPlayAgain.addEventListener('click', () => startNewGame(true));
    dom.btnGoReseat.addEventListener('click', openDrawModal);
    dom.btnViewBoard.addEventListener('click', () => dom.gameoverModal.classList.add('hidden'));
    dom.btnCloseGameover.addEventListener('click', () => dom.gameoverModal.classList.add('hidden'));

    dom.btnSound.addEventListener('click', () => {
      const next = !S.isMuted();
      S.setMuted(next);
      dom.btnSound.textContent = next ? '🔇' : '🔊';
      dom.btnSound.title = next ? '取消靜音' : '靜音';
    });

    dom.btnRules.addEventListener('click', openRulesModal);
    dom.btnCloseRules.addEventListener('click', closeRulesModal);
    dom.btnOkRules.addEventListener('click', closeRulesModal);
    dom.rulesModal.addEventListener('click', (e) => {
      if (e.target === dom.rulesModal) closeRulesModal();
    });

    dom.btnAbout.addEventListener('click', openAboutModal);
    dom.btnTitleAbout.addEventListener('click', openAboutModal);
    dom.btnCloseAbout.addEventListener('click', closeAboutModal);
    dom.btnOkAbout.addEventListener('click', closeAboutModal);
    dom.aboutModal.addEventListener('click', (e) => {
      if (e.target === dom.aboutModal) closeAboutModal();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !dom.aboutModal.classList.contains('hidden')) {
        closeAboutModal();
        return;
      }
      if (e.key === 'Escape' && !dom.rulesModal.classList.contains('hidden')) {
        closeRulesModal();
        return;
      }
      if (!dom.aboutModal.classList.contains('hidden')) return;
      if (!dom.titleModal.classList.contains('hidden')) return;
      if (!dom.drawModal.classList.contains('hidden')) return;
      if (!dom.rulesModal.classList.contains('hidden')) return;
      if (e.key === ' ') {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
        e.preventDefault();
        toggleAuto();
      } else if (e.key === 'r' || e.key === 'R') {
        startNewGame(true);
      }
    });
  }

  function openRulesModal() {
    dom.rulesModal.classList.remove('hidden');
  }

  function closeRulesModal() {
    dom.rulesModal.classList.add('hidden');
  }

  function openAboutModal() {
    aboutReturnFocus = document.activeElement;
    dom.aboutModal.classList.remove('hidden');
    dom.btnOkAbout.focus();
  }

  function closeAboutModal() {
    dom.aboutModal.classList.add('hidden');
    if (aboutReturnFocus && typeof aboutReturnFocus.focus === 'function') {
      aboutReturnFocus.focus();
    }
    aboutReturnFocus = null;
  }

  initEvents();
  applySpeedCSS();
  renderTitleTiles();
  // The title screen is shown first; pressing 開始遊戲 opens the 執位 draw modal.
})();
