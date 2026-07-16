(function () {
  "use strict";

  const SIZE_MIN = 5;
  const SIZE_MAX = 40;
  const SIZE_STEP = 5;
  const PAD = 84;
  const CELL = 96;
  const CLUE_FONT_SIZE = 36;

  const EDGE_EMPTY = 0;
  const EDGE_LINE = 1;
  const EDGE_X = 2;
  const DIFFICULTIES = {
    easy: {
      targetRate: 0.56,
      label: "低",
      minLinesAtFive: 10,
      clueWeights: [2.4, 1.0, 0.9, 2.6],
    },
    medium: {
      targetRate: 0.5,
      label: "中",
      minLinesAtFive: 16,
      clueWeights: [1.35, 1.0, 1.0, 1.5],
    },
    hard: {
      targetRate: 0.44,
      label: "高",
      minLinesAtFive: 24,
      clueWeights: [0.42, 1.2, 1.28, 0.52],
    },
  };
  const THEMES = new Set(["cyan", "light", "dark"]);

  const svg = document.getElementById("board");
  const boardWrap = document.querySelector(".board-wrap");
  let boardInput = document.getElementById("board-input");
  if (!boardInput && boardWrap) {
    boardInput = document.createElement("div");
    boardInput.id = "board-input";
    boardInput.className = "board-input";
    boardWrap.appendChild(boardInput);
  }
  const statusEl = document.getElementById("status");
  const timerEl = document.getElementById("timer");
  const sizeSelect = document.getElementById("size-select");
  const difficultySelect = document.getElementById("difficulty-select");
  const themeSelect = document.getElementById("theme-select");
  const sizeDisplay = document.getElementById("size-display");
  const completeModal = document.getElementById("complete-modal");
  const completeRating = document.getElementById("complete-rating");
  const completeTime = document.getElementById("complete-time");
  const completeHint = document.getElementById("complete-hint");

  let gridSize = 20;
  let ROWS = gridSize;
  let COLS = gridSize;
  let clues = [];
  let solutionH = [];
  let solutionV = [];
  let userH = [];
  let userV = [];
  let timerStart = null;
  let timerId = null;
  let markMode = false;
  let puzzleCompleted = false;
  let difficulty = "medium";
  let currentSolutionLines = 0;

  function boardWidth() {
    return PAD * 2 + COLS * CELL;
  }

  function boardHeight() {
    return PAD * 2 + ROWS * CELL;
  }

  function clueFontSize() {
    return CLUE_FONT_SIZE;
  }

  function edgeHitWidth() {
    return Math.max(36, Math.round(CELL * 0.75));
  }

  function isMarkMode() {
    return (
      document.getElementById("btn-mode").getAttribute("aria-pressed") === "true"
    );
  }

  function syncBoardInput() {
    if (!boardInput || !boardWrap) return;
    const wrapRect = boardWrap.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    boardInput.style.left = svgRect.left - wrapRect.left + "px";
    boardInput.style.top = svgRect.top - wrapRect.top + "px";
    boardInput.style.width = svgRect.width + "px";
    boardInput.style.height = svgRect.height + "px";
  }

  function isInsideBoard(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    return (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  }

  function dotRadius() {
    return Math.max(6, CELL * 0.12);
  }

  function lineStrokeWidth() {
    return Math.max(5, CELL * 0.12);
  }

  function xMarkSize() {
    return Math.max(10, Math.round(CELL * 0.22));
  }

  function setGridSize(size) {
    gridSize = size;
    ROWS = size;
    COLS = size;
  }

  function interiorMargin() {
    if (difficulty === "easy") {
      return Math.min(1, Math.max(0, Math.floor((gridSize - 3) / 2)));
    }
    return 0;
  }

  function minimumSolutionLines() {
    return Math.ceil(DIFFICULTIES[difficulty].minLinesAtFive * (gridSize / 5));
  }

  function initSizeSelect() {
    sizeSelect.innerHTML = "";
    for (let size = SIZE_MIN; size <= SIZE_MAX; size += SIZE_STEP) {
      const option = document.createElement("option");
      option.value = String(size);
      option.textContent = size + " × " + size;
      if (size === gridSize) option.selected = true;
      sizeSelect.appendChild(option);
    }
  }

  function updateSizeDisplay() {
    const label =
      gridSize + " × " + gridSize + " · " + DIFFICULTIES[difficulty].label +
      "难度 · " + currentSolutionLines + "线（≥" + minimumSolutionLines() + "）";
    sizeDisplay.textContent = label;
    svg.setAttribute("aria-label", label + "数圈谜题棋盘");
  }

  function dotX(c) {
    return PAD + c * CELL;
  }

  function dotY(r) {
    return PAD + r * CELL;
  }

  function idxH(r, c) {
    return r * COLS + c;
  }

  function idxV(r, c) {
    return r * (COLS + 1) + c;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function hasInteriorHole(interior) {
    const exterior = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const queue = [];

    for (let c = 0; c < COLS; c++) {
      if (!interior[0][c]) {
        exterior[0][c] = true;
        queue.push([0, c]);
      }
      if (!interior[ROWS - 1][c]) {
        exterior[ROWS - 1][c] = true;
        queue.push([ROWS - 1, c]);
      }
    }
    for (let r = 0; r < ROWS; r++) {
      if (!interior[r][0]) {
        exterior[r][0] = true;
        queue.push([r, 0]);
      }
      if (!interior[r][COLS - 1]) {
        exterior[r][COLS - 1] = true;
        queue.push([r, COLS - 1]);
      }
    }

    while (queue.length) {
      const [r, c] = queue.shift();
      for (const [nr, nc] of [
        [r - 1, c],
        [r + 1, c],
        [r, c - 1],
        [r, c + 1],
      ]) {
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
        if (interior[nr][nc] || exterior[nr][nc]) continue;
        exterior[nr][nc] = true;
        queue.push([nr, nc]);
      }
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!interior[r][c] && !exterior[r][c]) return true;
      }
    }
    return false;
  }

  function generateInterior() {
    const interior = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const margin = interiorMargin();
    const innerRows = ROWS - margin * 2;
    const innerCols = COLS - margin * 2;
    if (innerRows < 1 || innerCols < 1) return interior;

    const sr = margin + Math.floor(Math.random() * innerRows);
    const sc = margin + Math.floor(Math.random() * innerCols);
    const minCellsForPerimeter = Math.ceil((minimumSolutionLines() - 2) / 2);
    const availableCells = innerRows * innerCols;
    const target = Math.min(
      availableCells,
      Math.max(minCellsForPerimeter, Math.floor(ROWS * COLS * (0.3 + Math.random() * 0.16)))
    );
    const frontier = [[sr, sc]];
    interior[sr][sc] = true;
    let count = 1;

    while (frontier.length && count < target) {
      const frontierIndex = Math.floor(Math.random() * frontier.length);
      const [r, c] = frontier[frontierIndex];
      const candidates = shuffle([
        [r - 1, c],
        [r + 1, c],
        [r, c - 1],
        [r, c + 1],
      ]);
      let added = false;
      for (const [nr, nc] of candidates) {
        if (nr < margin || nr >= ROWS - margin || nc < margin || nc >= COLS - margin) continue;
        if (interior[nr][nc]) continue;
        const adjacentCount = [
          [nr - 1, nc],
          [nr + 1, nc],
          [nr, nc - 1],
          [nr, nc + 1],
        ].filter(([ar, ac]) => ar >= 0 && ar < ROWS && ac >= 0 && ac < COLS && interior[ar][ac]).length;
        const maxAdjacent = difficulty === "hard" ? 1 : 2;
        if (adjacentCount > maxAdjacent && Math.random() < 0.82) continue;
        interior[nr][nc] = true;
        count++;
        frontier.push([nr, nc]);
        added = true;
        break;
      }
      if (!added) frontier.splice(frontierIndex, 1);
    }
    return interior;
  }

  function countSolutionLines(h, v) {
    return h.flat().filter(Boolean).length + v.flat().filter(Boolean).length;
  }

  function interiorToLoop(interior) {
    const h = Array(ROWS + 1)
      .fill(null)
      .map(() => Array(COLS).fill(false));
    const v = Array(ROWS)
      .fill(null)
      .map(() => Array(COLS + 1).fill(false));

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const inside = interior[r][c];
        if (r === 0 ? inside : interior[r - 1][c] !== inside) h[r][c] = true;
        if (r === ROWS - 1 ? inside : interior[r + 1][c] !== inside) h[r + 1][c] = true;
        if (c === 0 ? inside : interior[r][c - 1] !== inside) v[r][c] = true;
        if (c === COLS - 1 ? inside : interior[r][c + 1] !== inside) v[r][c + 1] = true;
      }
    }
    return { h, v };
  }

  function countEdges(h, v, r, c) {
    let n = 0;
    if (h[r][c]) n++;
    if (h[r + 1][c]) n++;
    if (v[r][c]) n++;
    if (v[r][c + 1]) n++;
    return n;
  }

  function buildClues(h, v) {
    const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        grid[r][c] = countEdges(h, v, r, c);
      }
    }
    return grid;
  }

  function thinClues(full) {
    const profile = DIFFICULTIES[difficulty];
    const out = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    const candidates = [];

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const value = full[r][c];
        const weight = profile.clueWeights[value];
        // 加权随机排序：低难度偏爱能直接定线的 0/3；高难度偏爱更歧义的 1/2。
        const priority = -Math.log(Math.max(Number.EPSILON, Math.random())) / weight;
        candidates.push({ r, c, value, priority });
      }
    }

    candidates.sort((a, b) => a.priority - b.priority);
    const targetShown = Math.max(1, Math.round(ROWS * COLS * profile.targetRate));
    for (let i = 0; i < targetShown; i++) {
      const { r, c, value } = candidates[i];
      out[r][c] = value;
    }
    return out;
  }

  function fallbackPuzzle() {
    const interior = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    for (let r = 0; r < ROWS; r += 2) {
      for (let c = 0; c < COLS; c++) interior[r][c] = true;
      if (r + 1 < ROWS) {
        const connectorCol = Math.floor(r / 2) % 2 === 0 ? COLS - 1 : 0;
        interior[r + 1][connectorCol] = true;
      }
    }
    const { h, v } = interiorToLoop(interior);
    const full = buildClues(h, v);
    clues = thinClues(full);
    solutionH = h.map((row) => row.slice());
    solutionV = v.map((row) => row.slice());
    currentSolutionLines = countSolutionLines(h, v);
    resetUser();
  }

  function generatePuzzle() {
    for (let attempt = 0; attempt < 180; attempt++) {
      const interior = generateInterior();
      if (hasInteriorHole(interior)) continue;
      const { h, v } = interiorToLoop(interior);
      if (countSolutionLines(h, v) < minimumSolutionLines()) continue;
      if (!validateLoop(h, v).ok) continue;
      const full = buildClues(h, v);
      clues = thinClues(full);
      solutionH = h.map((row) => row.slice());
      solutionV = v.map((row) => row.slice());
      currentSolutionLines = countSolutionLines(h, v);
      resetUser();
      return;
    }
    fallbackPuzzle();
  }

  function resetUser() {
    userH = Array(ROWS + 1)
      .fill(null)
      .map(() => Array(COLS).fill(EDGE_EMPTY));
    userV = Array(ROWS)
      .fill(null)
      .map(() => Array(COLS + 1).fill(EDGE_EMPTY));
  }

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.className = "status" + (kind ? " status--" + kind : "");
  }

  function formatTime(ms) {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
  }

  function formatTimeChinese(ms) {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    if (m > 0) return m + " 分 " + s + " 秒";
    return s + " 秒";
  }

  function getElapsedMs() {
    if (!timerStart) return 0;
    return Date.now() - timerStart;
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    if (timerStart) {
      timerEl.textContent = formatTime(getElapsedMs());
    }
  }

  function startTimer() {
    timerStart = Date.now();
    if (timerId) clearInterval(timerId);
    timerId = setInterval(() => {
      timerEl.textContent = formatTime(Date.now() - timerStart);
    }, 1000);
    timerEl.textContent = "00:00";
  }

  function hideCompleteModal() {
    if (!completeModal) return;
    completeModal.classList.remove("complete-modal--open");
    completeModal.setAttribute("hidden", "");
  }

  function showCompleteModal() {
    if (puzzleCompleted || !completeModal) return;
    puzzleCompleted = true;
    stopTimer();

    const elapsed = getElapsedMs();
    const limitMin = gridSize;
    const limitMs = limitMin * 60 * 1000;
    const isGreat = elapsed < limitMs;

    completeRating.textContent = isGreat ? "Great" : "Good";
    completeRating.className =
      "complete-rating" + (isGreat ? " complete-rating--great" : " complete-rating--good");
    completeTime.textContent = "一共用时 " + formatTimeChinese(elapsed);
    completeHint.textContent =
      gridSize + " × " + gridSize + " · 参考时限 " + limitMin + " 分钟";

    completeModal.removeAttribute("hidden");
    requestAnimationFrame(() => {
      completeModal.classList.add("complete-modal--open");
    });
  }

  function onPuzzleSolved() {
    setStatus("墨成回路，妙哉！", "success");
    showCompleteModal();
  }

  function toggleLineEdge(state) {
    return state === EDGE_LINE ? EDGE_EMPTY : EDGE_LINE;
  }

  function toggleMarkEdge(state) {
    return state === EDGE_X ? EDGE_EMPTY : EDGE_X;
  }

  function render() {
    svg.setAttribute("viewBox", `0 0 ${boardWidth()} ${boardHeight()}`);
    svg.innerHTML = "";

    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    defs.innerHTML = `
      <filter id="ink-bleed" x="-20%" y="-20%" width="140%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" result="noise"/>
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="0.6" xChannelSelector="R" yChannelSelector="G"/>
      </filter>
      <filter id="soft-ink">
        <feGaussianBlur stdDeviation="0.3" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    `;
    svg.appendChild(defs);

    const gridG = document.createElementNS("http://www.w3.org/2000/svg", "g");
    gridG.setAttribute("opacity", "0.55");

    for (let r = 0; r <= ROWS; r++) {
      const y = dotY(r);
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", dotX(0));
      line.setAttribute("y1", y);
      line.setAttribute("x2", dotX(COLS));
      line.setAttribute("y2", y);
      line.setAttribute("class", "grid-line");
      line.setAttribute("stroke-width", "0.6");
      gridG.appendChild(line);
    }
    for (let c = 0; c <= COLS; c++) {
      const x = dotX(c);
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", x);
      line.setAttribute("y1", dotY(0));
      line.setAttribute("x2", x);
      line.setAttribute("y2", dotY(ROWS));
      line.setAttribute("class", "grid-line");
      line.setAttribute("stroke-width", "0.6");
      gridG.appendChild(line);
    }
    svg.appendChild(gridG);

    const cluesG = document.createElementNS("http://www.w3.org/2000/svg", "g");
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const val = clues[r][c];
        if (val === null) continue;
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", dotX(c) + CELL / 2);
        text.setAttribute("y", dotY(r) + CELL / 2);
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("dominant-baseline", "central");
        text.setAttribute("class", "clue");
        text.setAttribute("font-family", '"Ma Shan Zheng", serif');
        text.setAttribute("font-size", String(clueFontSize()));
        text.setAttribute("pointer-events", "none");
        text.textContent = String(val);
        cluesG.appendChild(text);
      }
    }
    svg.appendChild(cluesG);

    const edgesG = document.createElementNS("http://www.w3.org/2000/svg", "g");

    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x1 = dotX(c);
        const x2 = dotX(c + 1);
        const y = dotY(r);
        const state = userH[r][c];
        drawEdge(edgesG, x1, y, x2, y, state, "h", r, c);
      }
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const y1 = dotY(r);
        const y2 = dotY(r + 1);
        const x = dotX(c);
        const state = userV[r][c];
        drawEdge(edgesG, x, y1, x, y2, state, "v", r, c);
      }
    }
    svg.appendChild(edgesG);

    const dotsG = document.createElementNS("http://www.w3.org/2000/svg", "g");
    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        dot.setAttribute("cx", dotX(c));
        dot.setAttribute("cy", dotY(r));
        dot.setAttribute("r", String(dotRadius()));
        dot.setAttribute("class", "board-dot");
        dot.setAttribute("opacity", "0.65");
        dot.setAttribute("pointer-events", "none");
        dotsG.appendChild(dot);
      }
    }
    svg.appendChild(dotsG);
    syncBoardInput();
  }

  function drawEdge(g, x1, y1, x2, y2, state, kind, r, c) {
    if (state === EDGE_EMPTY) return;
    if (state === EDGE_LINE) {
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", x1);
      line.setAttribute("y1", y1);
      line.setAttribute("x2", x2);
      line.setAttribute("y2", y2);
      line.setAttribute("class", "drawn-line");
      line.setAttribute("stroke-width", String(lineStrokeWidth()));
      line.setAttribute("stroke-linecap", "round");
      line.setAttribute("data-edge", `${kind}-${r}-${c}`);
      line.setAttribute("pointer-events", "none");
      g.appendChild(line);
      return;
    }
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const size = xMarkSize();
    const gX = document.createElementNS("http://www.w3.org/2000/svg", "g");
    gX.setAttribute("pointer-events", "none");
    gX.setAttribute("opacity", "0.45");
    const l1 = document.createElementNS("http://www.w3.org/2000/svg", "line");
    l1.setAttribute("x1", mx - size);
    l1.setAttribute("y1", my - size);
    l1.setAttribute("x2", mx + size);
    l1.setAttribute("y2", my + size);
    l1.setAttribute("class", "x-line");
    l1.setAttribute("stroke-width", "1.8");
    l1.setAttribute("stroke-linecap", "round");
    const l2 = document.createElementNS("http://www.w3.org/2000/svg", "line");
    l2.setAttribute("x1", mx + size);
    l2.setAttribute("y1", my - size);
    l2.setAttribute("x2", mx - size);
    l2.setAttribute("y2", my + size);
    l2.setAttribute("class", "x-line");
    l2.setAttribute("stroke-width", "1.8");
    l2.setAttribute("stroke-linecap", "round");
    gX.appendChild(l1);
    gX.appendChild(l2);
    g.appendChild(gX);
  }

  function clientToSvg(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const vb = svg.viewBox.baseVal;
    return {
      x: ((clientX - rect.left) / rect.width) * vb.width,
      y: ((clientY - rect.top) / rect.height) * vb.height,
    };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function findEdgeAtClient(clientX, clientY) {
    const point = clientToSvg(clientX, clientY);
    if (!point) return null;

    let best = null;
    let bestDist = Infinity;

    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const dist = distToSegment(
          point.x,
          point.y,
          dotX(c),
          dotY(r),
          dotX(c + 1),
          dotY(r)
        );
        if (dist < bestDist) {
          bestDist = dist;
          best = { kind: "h", r, c };
        }
      }
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const dist = distToSegment(
          point.x,
          point.y,
          dotX(c),
          dotY(r),
          dotX(c),
          dotY(r + 1)
        );
        if (dist < bestDist) {
          bestDist = dist;
          best = { kind: "v", r, c };
        }
      }
    }

    if (!best || bestDist > edgeHitWidth()) return null;
    return best;
  }

  function setEdge(kind, ri, ci, useMark) {
    const apply = (grid) => {
      if (useMark) {
        grid[ri][ci] = toggleMarkEdge(grid[ri][ci]);
        return;
      }
      grid[ri][ci] = toggleLineEdge(grid[ri][ci]);
    };

    if (kind === "h") apply(userH);
    else apply(userV);
  }

  function applyEdgeAction(edge, useMark) {
    setEdge(edge.kind, edge.r, edge.c, useMark);
    setStatus("");
    render();
    if (!puzzleCompleted && isSolved()) {
      onPuzzleSolved();
    }
  }

  let lastPrimaryStamp = 0;

  function onEdgePrimary(clientX, clientY) {
    const now = Date.now();
    if (now - lastPrimaryStamp < 40) return;
    lastPrimaryStamp = now;

    const edge = findEdgeAtClient(clientX, clientY);
    if (!edge) {
      setStatus("请靠近圆点之间的边线点击");
      return;
    }
    markMode = isMarkMode();
    applyEdgeAction(edge, markMode);
  }

  function onBoardMouseDown(e) {
    if (puzzleCompleted) return;
    if (e.button === 2 || (e.buttons && e.buttons === 2)) return;
    if (!isInsideBoard(e.clientX, e.clientY)) return;
    e.preventDefault();
    onEdgePrimary(e.clientX, e.clientY);
  }

  function onBoardContextMenu(e) {
    if (puzzleCompleted) return;
    if (!isInsideBoard(e.clientX, e.clientY)) return;
    e.preventDefault();
    const edge = findEdgeAtClient(e.clientX, e.clientY);
    if (!edge) return;
    applyEdgeAction(edge, true);
  }

  function updateModeButton() {
    const btn = document.getElementById("btn-mode");
    btn.textContent = markMode ? "落笔：标记" : "落笔：连线";
    btn.setAttribute("aria-pressed", markMode ? "true" : "false");
  }

  function userToBoolH() {
    return userH.map((row) => row.map((s) => s === EDGE_LINE));
  }

  function userToBoolV() {
    return userV.map((row) => row.map((s) => s === EDGE_LINE));
  }

  function validateLoop(h, v) {
    const rows = h.length - 1;
    const cols = h[0].length;
    const deg = Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(0));

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!h[r][c]) continue;
        deg[r][c]++;
        deg[r][c + 1]++;
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= cols; c++) {
        if (!v[r][c]) continue;
        deg[r][c]++;
        deg[r + 1][c]++;
      }
    }

    let lineCount = 0;
    let start = null;
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const d = deg[r][c];
        if (d !== 0 && d !== 2) return { ok: false, reason: "交叉或分叉" };
        if (d === 2 && !start) start = [r, c];
        if (d === 2) lineCount++;
      }
    }

    if (lineCount === 0) return { ok: false, reason: "尚无回路" };

    const visited = new Set();
    let [cr, cc] = start;
    let prev = null;
    let steps = 0;
    const maxSteps = lineCount + 5;

    while (steps < maxSteps) {
      const key = cr + "," + cc;
      if (steps > 0 && cr === start[0] && cc === start[1]) {
        return visited.size === lineCount ? { ok: true } : { ok: false, reason: "非单一回路" };
      }
      if (visited.has(key)) return { ok: false, reason: "非单一回路" };
      visited.add(key);
      steps++;

      const neighbors = [];
      if (cc > 0 && h[cr][cc - 1]) neighbors.push([cr, cc - 1]);
      if (cc < cols && h[cr][cc]) neighbors.push([cr, cc + 1]);
      if (cr > 0 && v[cr - 1][cc]) neighbors.push([cr - 1, cc]);
      if (cr < rows && v[cr][cc]) neighbors.push([cr + 1, cc]);

      const next = neighbors.filter(([nr, nc]) => !prev || nr !== prev[0] || nc !== prev[1]);
      if (next.length === 0) return { ok: false, reason: "路径断裂" };
      prev = [cr, cc];
      [cr, cc] = next[0];
    }
    return { ok: false, reason: "非闭合回路" };
  }

  function cluesSatisfied(h, v) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (clues[r][c] === null) continue;
        if (countEdges(h, v, r, c) !== clues[r][c]) return false;
      }
    }
    return true;
  }

  function isSolved() {
    const h = userToBoolH();
    const v = userToBoolV();
    if (!cluesSatisfied(h, v)) return false;
    return validateLoop(h, v).ok;
  }

  function checkSolution() {
    const h = userToBoolH();
    const v = userToBoolV();

    if (!cluesSatisfied(h, v)) {
      setStatus("数字与画线不符", "error");
      return;
    }
    const loop = validateLoop(h, v);
    if (!loop.ok) {
      setStatus(loop.reason || "回路未成", "error");
      return;
    }
    onPuzzleSolved();
  }

  function giveHint() {
    const candidates = [];
    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (userH[r][c] !== EDGE_LINE && solutionH[r][c]) candidates.push(["h", r, c, EDGE_LINE]);
        if (userH[r][c] !== EDGE_X && !solutionH[r][c]) candidates.push(["h", r, c, EDGE_X]);
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        if (userV[r][c] !== EDGE_LINE && solutionV[r][c]) candidates.push(["v", r, c, EDGE_LINE]);
        if (userV[r][c] !== EDGE_X && !solutionV[r][c]) candidates.push(["v", r, c, EDGE_X]);
      }
    }
    if (candidates.length === 0) {
      setStatus("已无提示可给", "success");
      return;
    }
    const [kind, r, c, val] = candidates[Math.floor(Math.random() * candidates.length)];
    if (kind === "h") userH[r][c] = val;
    else userV[r][c] = val;
    setStatus("落笔一处");
    render();
  }

  function newPuzzle() {
    puzzleCompleted = false;
    hideCompleteModal();
    generatePuzzle();
    setStatus("");
    updateSizeDisplay();
    startTimer();
    render();
  }

  function restartPuzzle() {
    resetUser();
    puzzleCompleted = false;
    hideCompleteModal();
    setStatus("已清空，本题重新开始");
    startTimer();
    render();
  }

  function onDifficultyChange() {
    const nextDifficulty = difficultySelect.value;
    if (!DIFFICULTIES[nextDifficulty] || nextDifficulty === difficulty) return;
    difficulty = nextDifficulty;
    newPuzzle();
    setStatus("已切换为" + DIFFICULTIES[difficulty].label + "难度");
  }

  function applyTheme(theme) {
    const nextTheme = THEMES.has(theme) ? theme : "cyan";
    document.documentElement.dataset.theme = nextTheme;
    themeSelect.value = nextTheme;
    try {
      localStorage.setItem("shuquan-theme", nextTheme);
    } catch (_) {
      // 隐私模式下存储可能不可用，主题切换本身仍然生效。
    }
  }

  function initTheme() {
    let savedTheme = "cyan";
    try {
      savedTheme = localStorage.getItem("shuquan-theme") || "cyan";
    } catch (_) {
      savedTheme = "cyan";
    }
    applyTheme(savedTheme);
  }

  function onSizeChange() {
    const nextSize = Number(sizeSelect.value);
    if (!Number.isFinite(nextSize) || nextSize === gridSize) return;
    setGridSize(nextSize);
    newPuzzle();
  }

  document.getElementById("btn-new").addEventListener("click", newPuzzle);
  document.getElementById("btn-restart").addEventListener("click", restartPuzzle);
  document.getElementById("btn-check").addEventListener("click", checkSolution);
  document.getElementById("btn-hint").addEventListener("click", giveHint);
  document.getElementById("btn-mode").addEventListener("click", () => {
    markMode = !markMode;
    updateModeButton();
  });
  sizeSelect.addEventListener("change", onSizeChange);
  difficultySelect.addEventListener("change", onDifficultyChange);
  themeSelect.addEventListener("change", () => applyTheme(themeSelect.value));

  window.addEventListener("mousedown", onBoardMouseDown, true);
  window.addEventListener("contextmenu", onBoardContextMenu, true);
  window.addEventListener("resize", syncBoardInput);

  document.getElementById("complete-close").addEventListener("click", hideCompleteModal);

  initSizeSelect();
  initTheme();
  syncBoardInput();
  updateModeButton();
  updateSizeDisplay();
  newPuzzle();
})();
