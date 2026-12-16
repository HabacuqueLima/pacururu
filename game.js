(() => {
  "use strict";

  // PACURURU — protótipo jogável. Os desenhos abaixo são temporários:
  // cada função draw* concentra um elemento para facilitar a troca por ilustrações.
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = 960, H = 640;
  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const fuelBar = document.getElementById("fuelBar");
  const livesEl = document.getElementById("lives");
  const overlay = document.getElementById("overlay");
  const startButton = document.getElementById("startButton");
  const pauseChip = document.getElementById("pauseChip");
  const soundToggle = document.getElementById("soundToggle");

  const keys = Object.create(null);
  const state = {
    mode: "menu",
    scroll: 0,
    score: 0,
    best: readBest(),
    fuel: 100,
    lives: 3,
    speed: 190,
    nextSpawn: 650,
    nextBridge: 2450,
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

  const player = { x: W / 2, y: H * 0.77, w: 38, h: 48, tilt: 0, invulnerable: 0 };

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
    const width = clamp(365 + Math.sin(worldY * 0.00051 + 1.6) * 50
      + Math.sin(worldY * 0.0011) * 24, 285, 450);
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
    state.score = 0;
    state.fuel = 100;
    state.lives = 3;
    state.speed = 190;
    state.nextSpawn = 650;
    state.nextBridge = 2450;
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
      startButton.innerHTML = 'VOAR NOVAMENTE <span>↻</span>';
    } else {
      eyebrow.textContent = "ARCADE DE RIO • MISSÃO 001";
      title.textContent = "PACURURU";
      subtitle.textContent = "Siga o curso. Não perca o rio de vista.";
      copy.textContent = "Desvie das margens, enfrente os inimigos e encontre combustível pelo caminho.";
      startButton.innerHTML = 'INICIAR VOO <span>▶</span>';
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
    const limit = state.scroll + H + 120;
    while (state.nextSpawn < limit) {
      const y = state.nextSpawn;
      const river = riverAt(y);
      const roll = Math.random();
      let type = roll < 0.16 ? "fuel" : roll < 0.56 ? "boat" : "heli";
      const margin = type === "fuel" ? 28 : 32;
      const x = rand(river.left + margin, river.right - margin);
      state.entities.push({ type, x, worldY: y, alive: true, phase: rand(0, Math.PI * 2), hp: 1 });
      state.nextSpawn += rand(310, 470);
    }
    while (state.nextBridge < limit) {
      const y = state.nextBridge;
      state.entities.push({ type: "bridge", worldY: y, alive: true, hp: 4 });
      state.nextBridge += 2500;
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
    if (state.shootTimer > 0 || state.mode !== "playing") return;
    state.bullets.push({ x: player.x, y: player.y - 22, vy: -560, life: 1.5 });
    state.shootTimer = 0.19;
    beep(620, 0.055, "square", 0.018);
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
        if (!e.alive || e.type === "fuel") continue;
        const y = screenY(e.worldY);
        if (e.type === "bridge") {
          const river = riverAt(e.worldY);
          if (b.y > y - 12 && b.y < y + 12 && b.x > river.left && b.x < river.right) {
            e.hp -= 1; b.life = 0;
            burst(b.x, y, "#f8d28a", 4);
            if (e.hp <= 0) {
              e.alive = false;
              state.score += 500;
              burst(river.center, y, "#f08a4b", 34);
              beep(250, 0.28, "triangle", 0.045);
            }
            break;
          }
        } else if (Math.abs(b.y - y) < 25 && Math.abs(b.x - e.x) < 27) {
          e.alive = false;
          b.life = 0;
          state.score += e.type === "heli" ? 180 : 120;
          burst(e.x, y, e.type === "heli" ? "#f08a4b" : "#f4d49a", 16);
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
      const y = screenY(e.worldY);
      if (e.type === "fuel") {
        if (Math.abs(y - player.y) < 27 && Math.abs(e.x - player.x) < 31) {
          e.alive = false;
          state.fuel = clamp(state.fuel + 34, 0, 100);
          state.score += 60;
          burst(e.x, y, "#f4cc67", 16);
          beep(820, 0.18, "sine", 0.045);
        }
      } else if (e.type === "bridge") {
        if (Math.abs(y - player.y) < 18 && e.hp > 0 && player.invulnerable <= 0) {
          loseLife("PONTE");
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
    fuelBar.style.width = state.fuel + "%";
    fuelBar.style.background = state.fuel < 25 ? "#e25e43" : "#e8a657";
    livesEl.textContent = "♥ ".repeat(Math.max(0, state.lives)).trim() || "—";
  }

  function update(dt) {
    if (state.mode !== "playing") return;
    state.scroll += state.speed * dt;
    state.score += state.speed * dt * 0.085;
    state.fuel = Math.max(0, state.fuel - dt * 2.15);
    state.shootTimer = Math.max(0, state.shootTimer - dt);
    state.crashTimer = Math.max(0, state.crashTimer - dt);
    state.flash = Math.max(0, state.flash - dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (state.fuel <= 0) loseLife("COMBUSTÍVEL");

    updatePlayer(dt);
    if (keys.Space || keys.Enter) fire();
    spawnAhead();
    updateBullets(dt);
    updateEntities();
    updateParticles(dt);
    saveBest();
    updateHud();
  }

  function drawBackground() {
    ctx.fillStyle = "#536d4b";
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
    const water = ctx.createLinearGradient(0, 0, W, H);
    water.addColorStop(0, "#347a75"); water.addColorStop(0.5, "#2d7775"); water.addColorStop(1, "#286966");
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
    // Avião temporário visto de cima — será substituído pela arte enviada.
    ctx.fillStyle = "#e8d9b9"; ctx.strokeStyle = "#183c3b"; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -27); ctx.lineTo(7, -9); ctx.lineTo(28, 2); ctx.lineTo(29, 9);
    ctx.lineTo(8, 7); ctx.lineTo(7, 20); ctx.lineTo(16, 27); ctx.lineTo(15, 31);
    ctx.lineTo(0, 27); ctx.lineTo(-15, 31); ctx.lineTo(-16, 27); ctx.lineTo(-7, 20);
    ctx.lineTo(-8, 7); ctx.lineTo(-29, 9); ctx.lineTo(-28, 2); ctx.lineTo(-7, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e07d49"; ctx.beginPath(); ctx.ellipse(0, -7, 4, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#285b5a"; ctx.fillRect(-4, 9, 8, 11);
    ctx.restore();
  }

  function drawEnemy(e, y) {
    ctx.save(); ctx.translate(e.x, y);
    if (e.type === "boat") {
      ctx.fillStyle = "#a34f3d"; ctx.strokeStyle = "#3a3029"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-22, -12); ctx.lineTo(18, -12); ctx.lineTo(25, 5); ctx.lineTo(10, 18); ctx.lineTo(-15, 15); ctx.lineTo(-25, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#e4c89a"; ctx.fillRect(-9, -8, 18, 12);
      ctx.fillStyle = "#453e32"; ctx.fillRect(-3, -18, 6, 10);
    } else if (e.type === "heli") {
      const wobble = Math.sin(state.scroll * .02 + e.phase) * 2;
      ctx.fillStyle = "#d6ad6a"; ctx.strokeStyle = "#3b4335"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, 0, 15, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#52736b"; ctx.beginPath(); ctx.ellipse(0, -5, 8, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#e5d2a7"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-28, -wobble); ctx.lineTo(28, wobble); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 17); ctx.lineTo(0, 27); ctx.lineTo(19, 27); ctx.stroke();
    } else if (e.type === "fuel") {
      ctx.fillStyle = "#e7be61"; ctx.strokeStyle = "#473b2c"; ctx.lineWidth = 3;
      ctx.fillRect(-15, -17, 30, 34); ctx.strokeRect(-15, -17, 30, 34);
      ctx.fillStyle = "#3e6755"; ctx.fillRect(-10, -10, 20, 20);
      ctx.fillStyle = "#f7e3ad"; ctx.font = "bold 10px monospace"; ctx.textAlign = "center"; ctx.fillText("F", 0, 4);
      ctx.fillStyle = "#e7be61"; ctx.fillRect(-9, -22, 18, 5);
    }
    ctx.restore();
  }

  function drawBridge(e, y) {
    const r = riverAt(e.worldY);
    ctx.save();
    ctx.fillStyle = "#574c3c"; ctx.strokeStyle = "#ead2a1"; ctx.lineWidth = 4;
    ctx.fillRect(r.left + 5, y - 11, r.width - 10, 22);
    ctx.strokeRect(r.left + 5, y - 11, r.width - 10, 22);
    ctx.strokeStyle = "#342f27"; ctx.lineWidth = 5;
    for (let x = r.left + 18; x < r.right - 10; x += 34) {
      ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 14, y + 9); ctx.stroke();
    }
    ctx.fillStyle = "#f2d28d"; ctx.font = "10px monospace"; ctx.textAlign = "center";
    ctx.fillText("PONTE  •  " + e.hp, r.center, y - 17);
    ctx.restore();
  }

  function drawEntities() {
    for (const e of state.entities) {
      if (!e.alive) continue;
      const y = screenY(e.worldY);
      if (y < -50 || y > H + 50) continue;
      if (e.type === "bridge") drawBridge(e, y);
      else drawEnemy(e, y);
    }
  }

  function drawEffects() {
    for (const b of state.bullets) {
      ctx.fillStyle = "#ffe7a3"; ctx.fillRect(b.x - 2, b.y - 9, 4, 18);
      ctx.fillStyle = "rgba(255,231,163,.25)"; ctx.fillRect(b.x - 5, b.y - 13, 10, 24);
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

  // Arrastar o dedo/cursor no campo também desloca o avião, útil em telas sensíveis ao toque.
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
