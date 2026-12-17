(() => {
  "use strict";

  // PACURURU — protótipo jogável. Os desenhos abaixo são temporários:
  // cada função draw* concentra um elemento para facilitar a troca por ilustrações.
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = 960, H = 640;
  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const frogCountEl = document.getElementById("frogCount");
  const livesEl = document.getElementById("lives");
  const overlay = document.getElementById("overlay");
  const startButton = document.getElementById("startButton");
  const pauseChip = document.getElementById("pauseChip");
  const soundToggle = document.getElementById("soundToggle");
  const bagImages = ["IMG_9798.webp"].map(src => { const img = new Image(); img.src = "assets/" + src + "?v=3"; img.onerror = () => console.error("PACURURU: não foi possível carregar", img.src); return img; });
  const fishImage = new Image();
  fishImage.src = "assets/peixe.webp?v=3";
  const frogImage = new Image();
  frogImage.src = "assets/sapo.webp?v=6";
  frogImage.onload = () => console.info("PACURURU: sapo carregado", frogImage.naturalWidth, frogImage.naturalHeight);
  frogImage.onerror = () => console.error("PACURURU: falha ao carregar assets/sapo.webp");

  const keys = Object.create(null);
  const state = {
    mode: "menu",
    scroll: 0,
    elapsed: 0,
    score: 0,
    best: readBest(),
    frogs: 0,
    bagsDestroyed: 0,
    speed: 190,
    speedStage: 0,
    lives: 3,
    nextSpawn: 300,
    spawnIndex: 0,
    consecutiveBags: 0,
    entities: [],
    bullets: [],
    particles: [],
    shootTimer: 0,
    crashTimer: 0,
    flash: 0,
    sound: true,
    audio: null,
    lastTime: 0
  };

  const player = { x: W / 2, y: H * 0.77, w: 48, h: 78, tilt: 0, invulnerable: 0 };

  function readBest() {
    try { return Number(localStorage.getItem("pacururu-best") || 0); }
    catch (_) { return 0; }
  }
  function saveBest() {
    if (state.score > state.best) {
      state.best = Math.floor(state.score);
      try { localStorage.setItem("pacururu-best", String(state.best)); } catch (_) {}
    }
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }

  // O rio é uma função de distância: as curvas acompanham o avanço da câmera.
  function riverAt(worldY) {
    const center = W * 0.5
      + Math.sin(worldY * 0.00072 + 0.7) * 118
      + Math.sin(worldY * 0.00183 + 2.2) * 56
      + Math.sin(worldY * 0.00024) * 52;
    const baseWidth = 365 + Math.sin(worldY * 0.00051 + 1.6) * 50
      + Math.sin(worldY * 0.0011) * 24;
    // Estreitamentos periódicos: o rio afunila gradualmente e depois se abre.
    const section = ((worldY + 420) % 2100) / 2100;
    const pinchShape = Math.max(0, 1 - Math.abs(section - 0.5) / 0.23);
    const pinch = pinchShape * pinchShape * (3 - 2 * pinchShape);
    const width = clamp(baseWidth - pinch * 125, 220, 450);
    return { center, width, left: center - width / 2, right: center + width / 2 };
  }
  function playerWorldY() { return state.scroll + H - player.y; }
  function screenY(worldY) { return H - (worldY - state.scroll); }

  function startAudio() {
    if (!state.sound) return;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor && !state.audio) state.audio = new AudioCtor();
      if (state.audio && state.audio.state === "suspended") state.audio.resume();
    } catch (_) {}
  }
  function beep(freq, duration, type = "square", volume = 0.035) {
    if (!state.sound || !state.audio) return;
    try {
      const osc = state.audio.createOscillator();
      const gain = state.audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, state.audio.currentTime);
      gain.gain.setValueAtTime(volume, state.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, state.audio.currentTime + duration);
      osc.connect(gain); gain.connect(state.audio.destination);
      osc.start(); osc.stop(state.audio.currentTime + duration);
    } catch (_) {}
  }

  function resetGame() {
    state.scroll = 0;
    state.elapsed = 0;
    state.score = 0;
    state.frogs = 0;
    state.bagsDestroyed = 0;
    state.lives = 3;
    state.speed = 190;
    state.speedStage = 0;
    state.nextSpawn = 300;
    state.spawnIndex = 0;
    state.consecutiveBags = 0;
    state.entities = [];
    state.bullets = [];
    state.particles = [];
    state.shootTimer = 0;
    state.crashTimer = 0;
    state.flash = 0;
    player.x = W / 2;
    player.y = H * 0.77;
    player.tilt = 0;
    player.invulnerable = 0;
    updateHud();
  }

  function showOverlay(kind) {
    overlay.classList.remove("hidden");
    const title = overlay.querySelector("h1");
    const subtitle = overlay.querySelector(".intro-subtitle");
    const copy = overlay.querySelector(".intro-copy");
    const eyebrow = overlay.querySelector(".eyebrow");
    if (kind === "over") {
      eyebrow.textContent = "FIM DE VOO • MISSÃO ENCERRADA";
      title.textContent = "FIM DE JOGO";
      subtitle.textContent = "O rio continua seu caminho.";
      copy.textContent = "Pontuação: " + Math.floor(state.score).toString().padStart(6, "0") + "  ·  Recorde: " + state.best.toString().padStart(6, "0");
      startButton.innerHTML = 'JOGAR NOVAMENTE <span>↻</span>';
    } else {
      eyebrow.textContent = "ARCADE DE RIO • MISSÃO 001";
      title.textContent = "PACURURU";
      subtitle.textContent = "Siga o curso. Não perca o rio de vista.";
      copy.textContent = "Nade pelo rio, coma os sapos e cuspa-os nas sacolas de lixo.";
      startButton.innerHTML = 'INICIAR <span>▶</span>';
    }
  }

  function startGame() {
    resetGame();
    startAudio();
    state.mode = "playing";
    overlay.classList.add("hidden");
    pauseChip.hidden = true;
    beep(440, 0.1, "triangle", 0.025);
  }

  function togglePause() {
    if (state.mode === "playing") {
      state.mode = "paused";
      pauseChip.hidden = false;
    } else if (state.mode === "paused") {
      state.mode = "playing";
      pauseChip.hidden = true;
      state.lastTime = performance.now();
    }
  }

  function spawnAhead() {
    const limit = state.scroll + H + 30;
    while (state.nextSpawn < limit) {
      const y = state.nextSpawn;
      const river = riverAt(y);
      // Distribuição variável, sem padrão fixo e sem longos intervalos sem sapos.
      const forceFrog = state.consecutiveBags >= 3;
      const type = (forceFrog || Math.random() < 0.36) ? "frog" : "bag";
      state.consecutiveBags = type === "bag" ? state.consecutiveBags + 1 : 0;
      state.spawnIndex += 1;
      const margin = type === "frog" ? 28 : 38;
      const x = rand(river.left + margin, river.right - margin);
      const swayAmp = type === "bag" ? Math.min(58, (river.width - 76) / 2) : 0;
      const baseX = type === "bag"
        ? clamp(x, river.left + 38 + swayAmp, river.right - 38 - swayAmp)
        : x;
      state.entities.push({ type, x: baseX, baseX, swayAmp, worldY: y, alive: true, phase: rand(0, Math.PI * 2), hp: 1 });
      state.nextSpawn += rand(220, 290);
    }
  }

  function updatePlayer(dt) {
    const horizontal = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    const vertical = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
    const targetTilt = horizontal * 0.24;
    player.tilt += (targetTilt - player.tilt) * Math.min(1, dt * 8);
    player.x += horizontal * 330 * dt;
    player.y += vertical * 265 * dt;
    player.y = clamp(player.y, 95, H - 75);

    const river = riverAt(playerWorldY());
    const half = player.w * 0.34;
    if (player.x - half < river.left + 3 || player.x + half > river.right - 3) {
      if (player.invulnerable <= 0) loseLife("MARGEM");
    }
  }

  function fire() {
    if (state.shootTimer > 0 || state.mode !== "playing" || state.frogs <= 0) return;
    state.frogs -= 1;
    state.bullets.push({ x: player.x, y: player.y - 42, vy: -560, life: 1.5 });
    state.shootTimer = 0.32;
    updateHud();
    beep(620, 0.075, "square", 0.025);
  }

  function burst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = rand(45, 190);
      state.particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: rand(0.25, 0.65), max: 0.65, color, size: rand(2, 5) });
    }
  }

  function loseLife(reason) {
    if (player.invulnerable > 0 || state.mode !== "playing") return;
    state.lives -= 1;
    player.invulnerable = 1.8;
    player.x = riverAt(playerWorldY()).center;
    player.y = H * 0.77;
    state.crashTimer = 0.25;
    burst(player.x, player.y, "#f08a4b", 24);
    beep(130, 0.35, "sawtooth", 0.05);
    updateHud();
    if (state.lives <= 0) {
      state.mode = "over";
      saveBest();
      updateHud();
      showOverlay("over");
    }
  }

  function updateBullets(dt) {
    for (const b of state.bullets) {
      b.y += b.vy * dt;
      b.life -= dt;
    }
    state.bullets = state.bullets.filter(b => b.life > 0 && b.y > -30);

    for (const b of state.bullets) {
      for (const e of state.entities) {
        if (!e.alive || e.type === "frog") continue;
        const y = screenY(e.worldY);
        if (Math.abs(b.y - y) < 25 && Math.abs(b.x - e.x) < 27) {
          e.alive = false;
          b.life = 0;
          state.score += 120;
          state.bagsDestroyed += 1;
          burst(e.x, y, "#f4d49a", 16);
          beep(210, 0.12, "triangle", 0.035);
          break;
        }
      }
    }
  }

  function updateEntities() {
    const py = playerWorldY();
    for (const e of state.entities) {
      if (!e.alive) continue;
      if (e.type === "bag" && state.score >= 2000) {
        // A partir de 2.000 pontos, as sacolas atravessam o rio de um lado para o outro.
        const bagSwaySpeed = state.score >= 4500 ? 2.25 : 1.45;
        e.x = e.baseX + Math.sin(state.elapsed * bagSwaySpeed + e.phase) * e.swayAmp;
      }
      const y = screenY(e.worldY);
      if (e.type === "frog") {
        if (Math.abs(y - player.y) < 38 && Math.abs(e.x - player.x) < 38) {
          e.alive = false;
          state.frogs = Math.min(99, state.frogs + 1);
          state.score += 60;
          burst(e.x, y, "#a8d36b", 16);
          beep(820, 0.18, "sine", 0.045);
        }
      } else if (Math.abs(y - player.y) < 28 && Math.abs(e.x - player.x) < 30 && player.invulnerable <= 0) {
        e.alive = false;
        loseLife("COLISÃO");
      }
    }
    state.entities = state.entities.filter(e => e.alive && screenY(e.worldY) > -90 && screenY(e.worldY) < H + 90);
  }

  function updateParticles(dt) {
    for (const p of state.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.985; p.vy *= 0.985;
      p.life -= dt;
    }
    state.particles = state.particles.filter(p => p.life > 0);
  }

  function updateHud() {
    scoreEl.textContent = Math.floor(state.score).toString().padStart(6, "0");
    bestEl.textContent = state.best.toString().padStart(6, "0");
    frogCountEl.textContent = "× " + state.frogs;
    const bagsEl = document.getElementById("bagsDestroyed");
    if (bagsEl) bagsEl.textContent = String(state.bagsDestroyed).padStart(2, "0");
    livesEl.textContent = "♥ ".repeat(Math.max(0, state.lives)).trim() || "—";
  }

  function update(dt) {
    if (state.mode !== "playing") return;
    state.scroll += state.speed * dt;
    state.elapsed += dt;
    state.score += state.speed * dt * 0.085;
    const speedMilestones = [
      { score: 3500, multiplier: 1.15 },
      { score: 4000, multiplier: 1.15 },
      { score: 5000, multiplier: 1.15 },
      { score: 6000, multiplier: 1.20 }
    ];
    while (state.speedStage < speedMilestones.length &&
           state.score >= speedMilestones[state.speedStage].score) {
      state.speed *= speedMilestones[state.speedStage].multiplier;
      state.speedStage += 1;
    }
    state.shootTimer = Math.max(0, state.shootTimer - dt);
    state.crashTimer = Math.max(0, state.crashTimer - dt);
    state.flash = Math.max(0, state.flash - dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);

    updatePlayer(dt);
    if (keys.Space || keys.Enter) fire();
    spawnAhead();
    updateBullets(dt);
    updateEntities();
    updateParticles(dt);
    saveBest();
    updateHud();
  }

  function blendHex(a, b, t) {
    const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const ca = parse(a), cb = parse(b);
    const eased = t * t * (3 - 2 * t);
    return "#" + ca.map((v, i) => Math.round(v + (cb[i] - v) * eased).toString(16).padStart(2, "0")).join("");
  }

  // Cada cor permanece por bastante tempo; a transição entre elas é gradual.
  function slowColorCycle(palette, secondsPerColor, timeOffset = 0) {
    const position = ((state.elapsed + timeOffset) / secondsPerColor) % palette.length;
    const index = Math.floor(position);
    return blendHex(palette[index], palette[(index + 1) % palette.length], position - index);
  }

  function drawBackground() {
    const grassPalette = ["#477b43", "#183f2c", "#91ad5b"];
    const grassColor = slowColorCycle(grassPalette, 85);
    ctx.fillStyle = grassColor;
    ctx.fillRect(0, 0, W, H);

    // Vegetação provisória nas margens, gerada de modo estável para não tremular.
    for (let row = -30; row < H + 40; row += 24) {
      const world = state.scroll + H - row;
      const r = riverAt(world);
      for (let side = 0; side < 2; side++) {
        for (let i = 0; i < 14; i++) {
          const seed = Math.sin((Math.floor(world / 24) + i * 17 + side * 53) * 127.1) * 43758.5;
          const n = seed - Math.floor(seed);
          const x = side === 0 ? n * Math.max(0, r.left - 12) : r.right + n * Math.max(0, W - r.right - 12);
          const y = row + n * 12;
          ctx.fillStyle = i % 3 === 0 ? "rgba(23,52,42,.42)" : "rgba(171,174,104,.26)";
          ctx.beginPath();
          ctx.ellipse(x, y, 2 + n * 4, 1.5 + n * 2, n * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const left = [], right = [];
    for (let y = -8; y <= H + 8; y += 8) {
      const r = riverAt(state.scroll + H - y);
      left.push([r.left, y]); right.push([r.right, y]);
    }
    ctx.beginPath();
    left.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    const riverPalette = ["#287fbd", "#43b9a5", "#123d78", "#51458f", "#79c9e8"];
    const water = ctx.createLinearGradient(0, 0, W, H);
    water.addColorStop(0, slowColorCycle(riverPalette, 72));
    water.addColorStop(0.5, slowColorCycle(riverPalette, 72, 24));
    water.addColorStop(1, slowColorCycle(riverPalette, 72, 48));
    ctx.fillStyle = water; ctx.fill();

    // Margens claras e linhas de corrente.
    ctx.lineWidth = 5; ctx.strokeStyle = "#c5ae78";
    ctx.beginPath();
    left.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.stroke();
    ctx.beginPath();
    right.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    left.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath(); ctx.clip();
    ctx.strokeStyle = "rgba(200,231,196,.16)"; ctx.lineWidth = 2;
    const offset = (state.scroll * 0.7) % 52;
    for (let y = -52 + offset; y < H + 52; y += 52) {
      const r = riverAt(state.scroll + H - y);
      ctx.beginPath(); ctx.moveTo(r.center - r.width * .36, y); ctx.lineTo(r.center - r.width * .12, y - 5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r.center + r.width * .16, y + 15); ctx.lineTo(r.center + r.width * .37, y + 10); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer() {
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0) return;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);
    // Peixe ilustrado enviado pelo usuário.
    if (fishImage.complete && fishImage.naturalWidth) {
      ctx.drawImage(fishImage, -29, -45, 58, 90);
    } else {
      ctx.fillStyle = "#4b79c8";
      ctx.beginPath(); ctx.ellipse(0, 0, 18, 34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(-13, 47); ctx.lineTo(13, 47); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawEnemy(e, y) {
    ctx.save();
    ctx.translate(e.x, y);
    if (e.type === "bag") {
      const index = Math.abs(Math.floor(e.phase * 10)) % bagImages.length;
      const img = bagImages[index];
      const wobble = Math.sin(state.scroll * .018 + e.phase) * 2;
      if (img.complete && img.naturalWidth) {
        ctx.drawImage(img, -25, -27 + wobble, 50, 54);
      } else {
        ctx.fillStyle = "#e8d9ad"; ctx.strokeStyle = "#263b32"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0,-25); ctx.lineTo(19,-10); ctx.lineTo(17,16); ctx.lineTo(0,25); ctx.lineTo(-17,16); ctx.lineTo(-19,-10); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (e.type === "frog") {
      if (frogImage.complete && frogImage.naturalWidth) {
        ctx.drawImage(frogImage, -19.8, -22.44, 39.6, 44.88); // 34% menor
      } else {
        // Não desenhar um sapo genérico: preservar a ilustração original.
        console.warn("PACURURU: aguardando a ilustração original do sapo carregar.");
      }
    }
    ctx.restore();
  }

  function drawEntities() {
    for (const e of state.entities) {
      if (!e.alive) continue;
      const y = screenY(e.worldY);
      if (y < -50 || y > H + 50) continue;
      drawEnemy(e, y);
    }
  }

  function drawEffects() {
    for (const b of state.bullets) {
      if (frogImage.complete && frogImage.naturalWidth) {
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.PI); ctx.drawImage(frogImage, -13, -15, 26, 30); ctx.restore();
      } else { ctx.fillStyle = "#a8d36b"; ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, Math.PI * 2); ctx.fill(); }
    }
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawEntities();
    drawEffects();
    drawPlayer();

    if (state.mode === "menu") {
      ctx.fillStyle = "rgba(13,36,36,.13)";
      ctx.fillRect(0, 0, W, H);
    }
    if (state.mode === "paused") {
      ctx.fillStyle = "rgba(8,24,25,.22)";
      ctx.fillRect(0, 0, W, H);
    }
    if (state.flash > 0) {
      ctx.fillStyle = "rgba(255,235,196," + (state.flash * 0.25) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function loop(now) {
    const dt = state.lastTime ? Math.min(0.04, (now - state.lastTime) / 1000) : 0;
    state.lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function setKey(code, value) {
    keys[code] = value;
    if (code === "Space" && value) fire();
  }
  window.addEventListener("keydown", e => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) e.preventDefault();
    if (e.repeat && (e.code === "KeyP" || e.code === "Escape")) return;
    if (e.code === "KeyP" || e.code === "Escape") togglePause();
    setKey(e.code, true);
  });
  window.addEventListener("keyup", e => setKey(e.code, false));
  window.addEventListener("blur", () => {
    for (const k of Object.keys(keys)) keys[k] = false;
    if (state.mode === "playing") togglePause();
  });

  startButton.addEventListener("click", startGame);
  soundToggle.addEventListener("click", () => {
    state.sound = !state.sound;
    soundToggle.textContent = "SOM: " + (state.sound ? "ON" : "OFF");
    if (state.sound) { startAudio(); beep(560, 0.08, "sine", 0.025); }
  });

  document.querySelectorAll("[data-key]").forEach(button => {
    const code = button.dataset.key;
    const down = e => { e.preventDefault(); setKey(code, true); };
    const up = e => { e.preventDefault(); setKey(code, false); };
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointerup", up);
    button.addEventListener("pointercancel", up);
    button.addEventListener("pointerleave", up);
  });
  const fireTouch = document.getElementById("fireTouch");
  fireTouch.addEventListener("pointerdown", e => { e.preventDefault(); setKey("Space", true); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(ev => fireTouch.addEventListener(ev, e => { e.preventDefault(); setKey("Space", false); }));

  // Arrastar o dedo/cursor no campo também desloca o peixe, útil em telas sensíveis ao toque.
  let dragging = false;
  canvas.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch" && state.mode === "playing") {
      dragging = true; canvas.setPointerCapture(e.pointerId);
      moveToPointer(e);
    }
  });
  canvas.addEventListener("pointermove", e => { if (dragging) moveToPointer(e); });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("pointercancel", () => { dragging = false; });
  function moveToPointer(e) {
    const rect = canvas.getBoundingClientRect();
    player.x = clamp((e.clientX - rect.left) * W / rect.width, 35, W - 35);
    player.y = clamp((e.clientY - rect.top) * H / rect.height, 100, H - 75);
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.width * (H / W) * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  updateHud();
  showOverlay("menu");
  requestAnimationFrame(loop);
})();
