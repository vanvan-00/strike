/* ══════════════════════════════════════════════════
   NEON SIEGE — Cyberpunk FPS
   script.js — Raycasting Engine + Full Game Logic
══════════════════════════════════════════════════ */
'use strict';

// ═══════════════════════════════════════════
// 1. MAP DEFINITION
// ═══════════════════════════════════════════
// 0=empty, 1-4=wall types
const RAW_MAP = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,2,2,0,0,1,0,0,2,2,0,0,0,1],
  [1,0,0,2,0,0,0,1,0,0,0,2,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,1,0,0,1,1,1,0,1,1,1,0,0,1,1,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,3,0,0,0,1,0,0,0,3,0,0,0,1],
  [1,0,0,3,3,0,0,1,0,0,3,3,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
];
const MAP_W = RAW_MAP[0].length;
const MAP_H = RAW_MAP.length;
const CELL  = 64; // world units per cell

function mapAt(x, y) {
  const mx = Math.floor(x / CELL);
  const my = Math.floor(y / CELL);
  if (mx < 0 || mx >= MAP_W || my < 0 || my >= MAP_H) return 1;
  return RAW_MAP[my][mx];
}

// Wall colors (cyberpunk neon palette)
const WALL_COLORS = {
  1: { ns:'#0d2040', ew:'#0a1830', edge:'#00e5ff' },
  2: { ns:'#200d30', ew:'#180a28', edge:'#bf5fff' },
  3: { ns:'#301000', ew:'#280d00', edge:'#ff8800' },
  4: { ns:'#001520', ew:'#001018', edge:'#39ff7e' },
};

// ═══════════════════════════════════════════
// 2. PLAYER
// ═══════════════════════════════════════════
const Player = {
  x: CELL * 2,
  y: CELL * 2,
  angle: 0,
  speed: 0,
  strafe: 0,
  turnSpeed: 0,
  health: 100,
  ammo: 30,
  maxAmmo: 30,
  kills: 0,
  moveSpeed: 2.8,
  radius: 14,
};

// ═══════════════════════════════════════════
// 3. CONSTANTS
// ═══════════════════════════════════════════
const FOV    = Math.PI / 3;      // 60°
const HALF   = FOV / 2;
const RAYS   = 320;              // ray count (performance vs quality)
const MAX_DEPTH = CELL * 16;
const TWO_PI = Math.PI * 2;

// ═══════════════════════════════════════════
// 4. GAME STATE
// ═══════════════════════════════════════════
let gameRunning = false;
let enemies     = [];
let particles   = [];
let bullets     = [];
let startTime   = 0;
let elapsed     = 0;
let level       = 1;
let recoilY     = 0;
let weaponBob   = 0;
let weaponBobT  = 0;
let bestKills   = parseInt(localStorage.getItem('nsFpsKills') || '0');
let bestTime    = localStorage.getItem('nsFpsTime') || null;

// Input state
const keys = {};
let mouseX  = 0;
let pointerLocked = false;

// ═══════════════════════════════════════════
// 5. DOM REFERENCES
// ═══════════════════════════════════════════
const rc        = document.getElementById('rc');
const ctx       = rc.getContext('2d');
const minimap   = document.getElementById('minimap');
const mctx      = minimap.getContext('2d');
const muzzle    = document.getElementById('muzzle-flash');
const barHealth = document.getElementById('bar-health');
const barAmmo   = document.getElementById('bar-ammo');
const numHealth = document.getElementById('num-health');
const numAmmo   = document.getElementById('num-ammo');
const hudKills  = document.getElementById('hud-kills');
const hudTime   = document.getElementById('hud-time');
const hudLevel  = document.getElementById('hud-level');
const menuBest  = document.getElementById('menu-best');
const menuKills = document.getElementById('menu-kills');

// Damage flash
const dmgFlash  = document.createElement('div');
dmgFlash.id = 'damage-flash';
document.body.appendChild(dmgFlash);

// ═══════════════════════════════════════════
// 6. SCREEN MANAGER
// ═══════════════════════════════════════════
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

// ═══════════════════════════════════════════
// 7. RESIZE
// ═══════════════════════════════════════════
function resize() {
  rc.width  = window.innerWidth;
  rc.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// ═══════════════════════════════════════════
// 8. RAYCASTING ENGINE
// ═══════════════════════════════════════════
function castRays() {
  const W = rc.width;
  const H = rc.height;
  const sliceW = W / RAYS;

  // Sky gradient (top half)
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.5);
  sky.addColorStop(0, '#05060f');
  sky.addColorStop(1, '#0a0f1e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H * 0.5);

  // Floor gradient (bottom half)
  const floor = ctx.createLinearGradient(0, H * 0.5, 0, H);
  floor.addColorStop(0, '#080810');
  floor.addColorStop(1, '#04040a');
  ctx.fillStyle = floor;
  ctx.fillRect(0, H * 0.5, W, H * 0.5);

  // Depth buffer for sprite clipping
  const zBuf = new Float32Array(RAYS);

  for (let i = 0; i < RAYS; i++) {
    const rayAngle = Player.angle - HALF + (i / RAYS) * FOV;
    const cosA = Math.cos(rayAngle);
    const sinA = Math.sin(rayAngle);

    // DDA algorithm
    let dist = 0;
    let hit  = false;
    let side = 0; // 0=EW wall, 1=NS wall
    let wallType = 1;

    const stepSize = 4;
    let rx = Player.x;
    let ry = Player.y;

    while (dist < MAX_DEPTH && !hit) {
      dist += stepSize;
      rx = Player.x + cosA * dist;
      ry = Player.y + sinA * dist;
      const cell = mapAt(rx, ry);
      if (cell > 0) {
        hit = true;
        wallType = cell;
        // Determine NS vs EW side for shading
        const mx = Math.floor(rx / CELL) * CELL;
        const my = Math.floor(ry / CELL) * CELL;
        const dx = rx - mx - CELL * 0.5;
        const dy = ry - my - CELL * 0.5;
        side = Math.abs(dy) > Math.abs(dx) ? 1 : 0;
      }
    }

    // Fix fisheye
    const corrDist = dist * Math.cos(rayAngle - Player.angle);
    zBuf[i] = corrDist;

    const sliceH = Math.min((CELL / corrDist) * (W * 0.7), H * 3);
    const top    = H / 2 - sliceH / 2;

    const wc  = WALL_COLORS[wallType] || WALL_COLORS[1];
    const col = side === 1 ? wc.ns : wc.ew;

    // Wall slice
    ctx.fillStyle = col;
    ctx.fillRect(i * sliceW, top, sliceW + 0.5, sliceH);

    // Neon edge glow (top & bottom of slice)
    const glowH = Math.max(1, sliceH * 0.04);
    const grad = ctx.createLinearGradient(0, top, 0, top + glowH * 4);
    grad.addColorStop(0, wc.edge + 'cc');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(i * sliceW, top, sliceW + 0.5, glowH * 4);

    const grad2 = ctx.createLinearGradient(0, top + sliceH - glowH * 4, 0, top + sliceH);
    grad2.addColorStop(0, 'transparent');
    grad2.addColorStop(1, wc.edge + 'cc');
    ctx.fillStyle = grad2;
    ctx.fillRect(i * sliceW, top + sliceH - glowH * 4, sliceW + 0.5, glowH * 4);

    // Distance fog
    const fog = Math.min(dist / MAX_DEPTH, 1);
    ctx.fillStyle = `rgba(5,6,12,${fog * 0.82})`;
    ctx.fillRect(i * sliceW, top, sliceW + 0.5, sliceH);
  }

  return zBuf;
}

// ═══════════════════════════════════════════
// 9. SPRITE / ENEMY RENDERING
// ═══════════════════════════════════════════
function renderSprites(zBuf) {
  const W = rc.width;
  const H = rc.height;

  // Sort enemies by distance (farthest first)
  const sorted = enemies
    .filter(e => e.alive || e.deathTimer > 0)
    .map(e => {
      const dx = e.x - Player.x;
      const dy = e.y - Player.y;
      return { e, dist: Math.sqrt(dx*dx+dy*dy) };
    })
    .sort((a,b) => b.dist - a.dist);

  for (const { e, dist } of sorted) {
    const dx = e.x - Player.x;
    const dy = e.y - Player.y;

    // Angle relative to player
    let angle = Math.atan2(dy, dx) - Player.angle;
    // Normalize
    while (angle > Math.PI)  angle -= TWO_PI;
    while (angle < -Math.PI) angle += TWO_PI;

    if (Math.abs(angle) > FOV) continue; // not in view

    const corrDist = dist * Math.cos(angle);
    if (corrDist < 8) continue;

    const screenX = (0.5 + angle / FOV) * W;
    const sprH = Math.min((CELL / corrDist) * (W * 0.7), H * 2) * 1.2;
    const sprW = sprH * 0.6;
    const sprTop = H / 2 - sprH / 2;
    const sprLeft = screenX - sprW / 2;

    // Depth test (rough — check 3 columns)
    const col0 = Math.floor((screenX - sprW * 0.4) / (W / RAYS));
    const col1 = Math.floor((screenX + sprW * 0.4) / (W / RAYS));
    const visible = zBuf[Math.max(0,Math.min(RAYS-1,Math.floor(screenX/(W/RAYS))))];
    if (corrDist > visible + 8) continue;

    if (e.alive) {
      // Draw drone body
      // Core glow
      ctx.save();
      ctx.shadowColor = e.color;
      ctx.shadowBlur  = 20;

      // Body hex
      ctx.fillStyle = e.color + '33';
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      hexPath(ctx, screenX, sprTop + sprH*0.42, sprW*0.32);
      ctx.fill();
      ctx.stroke();

      // Core dot
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(screenX, sprTop + sprH*0.42, sprW*0.1, 0, TWO_PI);
      ctx.fill();

      // Eye beam (flicker)
      ctx.strokeStyle = e.color;
      ctx.lineWidth   = 1.5;
      ctx.globalAlpha = 0.6 + Math.sin(Date.now()*0.01 + e.phase)*0.4;
      ctx.beginPath();
      ctx.moveTo(screenX - sprW*0.3, sprTop + sprH*0.42);
      ctx.lineTo(screenX + sprW*0.3, sprTop + sprH*0.42);
      ctx.stroke();

      // Health bar above
      const bw = sprW * 0.8;
      const bx = screenX - bw/2;
      const by = sprTop + sprH*0.08;
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#00000088';
      ctx.fillRect(bx, by, bw, 5);
      ctx.fillStyle = e.hp > 50 ? '#39ff7e' : e.hp > 25 ? '#ffd700' : '#ff2244';
      ctx.fillRect(bx, by, bw * (e.hp/e.maxHp), 5);

      ctx.restore();
    }
  }
}

function hexPath(ctx, cx, cy, r) {
  ctx.moveTo(cx + r, cy);
  for (let i = 1; i <= 6; i++) {
    ctx.lineTo(
      cx + r * Math.cos(i * Math.PI / 3),
      cy + r * Math.sin(i * Math.PI / 3)
    );
  }
  ctx.closePath();
}

// ═══════════════════════════════════════════
// 10. WEAPON RENDERING
// ═══════════════════════════════════════════
function renderWeapon() {
  const W = rc.width;
  const H = rc.height;

  const wW  = Math.min(W * 0.45, 280);
  const wH  = wW * 1.1;
  const wX  = W/2 - wW/2;
  const wY  = H - wH * 0.72 + recoilY + weaponBob;

  ctx.save();

  // Outer casing
  ctx.shadowColor = '#00e5ff';
  ctx.shadowBlur  = 18;
  ctx.fillStyle   = '#0a1020';
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth   = 2;

  // Barrel (top rectangle)
  const bX = wX + wW*0.38, bY = wY + wH*0.05;
  const bW = wW*0.24, bH = wH*0.3;
  ctx.fillRect(bX, bY, bW, bH);
  ctx.strokeRect(bX, bY, bW, bH);

  // Body
  const bodyX = wX + wW*0.2, bodyY = wY + wH*0.28;
  const bodyW = wW*0.6, bodyH = wH*0.5;
  ctx.fillRect(bodyX, bodyY, bodyW, bodyH);
  ctx.strokeRect(bodyX, bodyY, bodyW, bodyH);

  // Grip
  ctx.fillStyle   = '#060e1a';
  ctx.strokeStyle = '#00e5ff99';
  ctx.fillRect(wX + wW*0.38, wY+wH*0.68, wW*0.24, wH*0.24);
  ctx.strokeRect(wX + wW*0.38, wY+wH*0.68, wW*0.24, wH*0.24);

  // Neon accent lines
  ctx.fillStyle   = '#00e5ff';
  ctx.shadowBlur  = 8;
  ctx.fillRect(bodyX + 4,      bodyY + bodyH*0.3, bodyW - 8, 2);
  ctx.fillRect(bodyX + 4,      bodyY + bodyH*0.6, bodyW - 8, 2);
  ctx.fillStyle = '#bf5fff';
  ctx.fillRect(bodyX + bodyW*0.6, bodyY + 4, 3, bodyH - 8);

  // Muzzle tip glow
  ctx.fillStyle   = '#00e5ffaa';
  ctx.shadowColor = '#00e5ff';
  ctx.shadowBlur  = 24;
  ctx.beginPath();
  ctx.arc(wX + wW*0.5, wY + wH*0.05, 5, 0, TWO_PI);
  ctx.fill();

  ctx.restore();
}

// ═══════════════════════════════════════════
// 11. PARTICLES
// ═══════════════════════════════════════════
function spawnExplosion(wx, wy, color, count=24) {
  for (let i=0; i<count; i++) {
    const angle = Math.random()*TWO_PI;
    const spd   = 1+Math.random()*3;
    particles.push({
      x:wx, y:wy,
      vx:Math.cos(angle)*spd,
      vy:Math.sin(angle)*spd,
      life:1, decay:0.025+Math.random()*0.03,
      size:3+Math.random()*5,
      color, world:true,
    });
  }
}

function renderParticles2D(zBuf) {
  const W = rc.width;
  const H = rc.height;

  for (let i=particles.length-1; i>=0; i--) {
    const p = particles[i];
    if (!p.world) { particles.splice(i,1); continue; }
    p.x += p.vx; p.y += p.vy;
    p.vy += 0.04;
    p.life -= p.decay;
    if (p.life<=0){ particles.splice(i,1); continue; }

    // Project to screen
    const dx = p.x - Player.x;
    const dy = p.y - Player.y;
    let angle = Math.atan2(dy,dx) - Player.angle;
    while (angle>Math.PI)  angle -= TWO_PI;
    while (angle<-Math.PI) angle += TWO_PI;
    if (Math.abs(angle)>FOV) continue;

    const dist    = Math.sqrt(dx*dx+dy*dy);
    const corrD   = dist*Math.cos(angle);
    if (corrD<8) continue;
    const rayIdx  = Math.floor((0.5+angle/FOV)*RAYS);
    if (corrD > (zBuf[Math.max(0,Math.min(RAYS-1,rayIdx))]||9999)+8) continue;

    const screenX = (0.5+angle/FOV)*W;
    const scale   = (CELL/corrD)*(W*0.7)/CELL;
    const screenY = H/2 + (p.vy*0 - 0)*scale; // flat

    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.fillStyle   = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur  = 10;
    ctx.beginPath();
    ctx.arc(screenX, H/2 + (Math.random()-0.5)*20*p.life, p.size*scale*0.3, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
}

// ═══════════════════════════════════════════
// 12. ENEMIES
// ═══════════════════════════════════════════
const DRONE_COLORS = ['#00e5ff','#bf5fff','#ff8800','#39ff7e','#ff3f6c'];

function spawnEnemy() {
  // Find open cell
  let ex, ey, tries=0;
  do {
    ex = (1+Math.floor(Math.random()*(MAP_W-2)))*CELL+CELL/2;
    ey = (1+Math.floor(Math.random()*(MAP_H-2)))*CELL+CELL/2;
    tries++;
  } while(mapAt(ex,ey)!==0 && tries<50);

  const maxHp = 60 + level*20;
  enemies.push({
    x:ex, y:ey,
    vx:0, vy:0,
    alive:true,
    deathTimer:0,
    hp:maxHp, maxHp,
    speed: 0.6+level*0.15,
    color: DRONE_COLORS[Math.floor(Math.random()*DRONE_COLORS.length)],
    phase: Math.random()*100,
    shootTimer: 60+Math.random()*120,
    attackDist: CELL*5,
  });
}

function updateEnemies(dt) {
  for (let i=enemies.length-1; i>=0; i--) {
    const e = enemies[i];
    if (!e.alive) {
      e.deathTimer -= dt;
      if (e.deathTimer<=0) enemies.splice(i,1);
      continue;
    }

    // Chase player with simple steering
    const dx = Player.x - e.x;
    const dy = Player.y - e.y;
    const dist = Math.sqrt(dx*dx+dy*dy);
    const nx = dx/dist, ny = dy/dist;

    // Move toward player if far enough
    if (dist > CELL*1.5) {
      const nx2 = e.x + nx*e.speed;
      const ny2 = e.y + ny*e.speed;
      if (mapAt(nx2, e.y)===0) e.x = nx2;
      if (mapAt(e.x, ny2)===0) e.y = ny2;
    }

    // Attack player
    e.shootTimer -= dt;
    if (e.shootTimer<=0 && dist<e.attackDist) {
      e.shootTimer = 90+Math.random()*90;
      Player.health -= 8+level*2;
      Player.health = Math.max(0,Player.health);
      showDamage();
      if (Player.health<=0) triggerGameOver();
    }
  }
}

function showDamage() {
  dmgFlash.classList.add('hit');
  setTimeout(()=>dmgFlash.classList.remove('hit'),150);
}

// ═══════════════════════════════════════════
// 13. BULLETS / SHOOTING
// ═══════════════════════════════════════════
let shootCooldown = 0;

function shoot() {
  if (shootCooldown>0 || Player.ammo<=0 || !gameRunning) return;
  Player.ammo--;
  shootCooldown = 14;
  recoilY = -28;

  // Muzzle flash
  muzzle.classList.add('active');
  setTimeout(()=>muzzle.classList.remove('active'),80);

  // Raycast for hit
  const cosA = Math.cos(Player.angle);
  const sinA = Math.sin(Player.angle);
  let best   = null, bestDist = Infinity;

  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.x - Player.x;
    const dy = e.y - Player.y;
    const dist = Math.sqrt(dx*dx+dy*dy);
    const dot  = dx*cosA + dy*sinA; // projection on ray
    if (dot < 10) continue;
    const cross = Math.abs(dx*sinA - dy*cosA); // perp dist
    if (cross < CELL*0.4 && dist < bestDist) {
      best = e; bestDist = dist;
    }
  }

  if (best) {
    const dmg = 25+Math.floor(Math.random()*15);
    best.hp -= dmg;
    spawnExplosion(best.x, best.y, best.color, 8);
    if (best.hp<=0) killEnemy(best);
  }

  updateHUD();
}

function killEnemy(e) {
  e.alive = false;
  e.deathTimer = 60;
  Player.kills++;
  hudKills.textContent = Player.kills;
  spawnExplosion(e.x, e.y, e.color, 32);
  // Ammo drop
  if (Math.random()<0.4) {
    Player.ammo = Math.min(Player.maxAmmo, Player.ammo+8);
  }
}

// ═══════════════════════════════════════════
// 14. MINIMAP
// ═══════════════════════════════════════════
function renderMinimap() {
  const MW = minimap.width;
  const MH = minimap.height;
  const cs = MW / MAP_W;

  mctx.clearRect(0,0,MW,MH);

  // Walls
  for (let y=0;y<MAP_H;y++) {
    for (let x=0;x<MAP_W;x++) {
      const cell = RAW_MAP[y][x];
      if (cell>0) {
        const wc = WALL_COLORS[cell]||WALL_COLORS[1];
        mctx.fillStyle = wc.edge+'55';
        mctx.fillRect(x*cs,y*cs,cs,cs);
        mctx.strokeStyle = wc.edge+'aa';
        mctx.lineWidth=.5;
        mctx.strokeRect(x*cs,y*cs,cs,cs);
      }
    }
  }

  // Enemies
  for (const e of enemies) {
    if (!e.alive) continue;
    mctx.fillStyle = e.color;
    mctx.shadowColor = e.color;
    mctx.shadowBlur = 4;
    mctx.beginPath();
    mctx.arc(e.x/CELL*cs, e.y/CELL*cs, cs*0.35, 0, TWO_PI);
    mctx.fill();
  }
  mctx.shadowBlur=0;

  // Player
  const px = Player.x/CELL*cs;
  const py = Player.y/CELL*cs;
  mctx.fillStyle='#ffffff';
  mctx.beginPath();
  mctx.arc(px,py,cs*0.45,0,TWO_PI);
  mctx.fill();

  // Direction arrow
  mctx.strokeStyle='#39ff7e';
  mctx.lineWidth=1.5;
  mctx.shadowColor='#39ff7e';
  mctx.shadowBlur=4;
  mctx.beginPath();
  mctx.moveTo(px,py);
  mctx.lineTo(px+Math.cos(Player.angle)*cs*1.5,py+Math.sin(Player.angle)*cs*1.5);
  mctx.stroke();
  mctx.shadowBlur=0;
}

// ═══════════════════════════════════════════
// 15. HUD UPDATE
// ═══════════════════════════════════════════
function updateHUD() {
  barHealth.style.width = Player.health+'%';
  numHealth.textContent = Math.ceil(Player.health);
  const ammoPct = (Player.ammo/Player.maxAmmo)*100;
  barAmmo.style.width = ammoPct+'%';
  numAmmo.textContent = Player.ammo;
}

function formatTime(ms) {
  const s = Math.floor(ms/1000);
  const m = Math.floor(s/60);
  return `${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
}

// ═══════════════════════════════════════════
// 16. PLAYER MOVEMENT
// ═══════════════════════════════════════════
function movePlayer(dt) {
  const spd = Player.moveSpeed * dt * 0.06;

  // Forward/backward
  const fw  = (keys['KeyW']||keys['ArrowUp'])   ? 1 : (keys['KeyS']||keys['ArrowDown'])  ? -1 : Player.speed;
  const str = (keys['KeyA']||keys['ArrowLeft'])  ? -1 : (keys['KeyD']||keys['ArrowRight']) ? 1  : Player.strafe;

  const cosA = Math.cos(Player.angle);
  const sinA = Math.sin(Player.angle);
  const cosSt = Math.cos(Player.angle+Math.PI/2);
  const sinSt = Math.sin(Player.angle+Math.PI/2);

  let nx = Player.x + (cosA*fw + cosSt*str)*spd*2;
  let ny = Player.y + (sinA*fw + sinSt*str)*spd*2;

  const r = Player.radius;
  if (mapAt(nx, Player.y)===0) Player.x = nx;
  if (mapAt(Player.x, ny)===0) Player.y = ny;

  // Turn (keyboard)
  if (keys['ArrowLeft'])  Player.angle -= 0.04;
  if (keys['ArrowRight']) Player.angle += 0.04;

  // Turn (mouse delta)
  Player.angle += mouseX * 0.003;
  mouseX = 0;

  // Joystick turning
  Player.angle += joyLook * 0.035;

  // Weapon bob
  const moving = (fw!==0||str!==0);
  weaponBobT += moving ? 0.15 : 0;
  weaponBob   = moving ? Math.sin(weaponBobT)*4 : weaponBob*0.85;

  // Recoil recovery
  recoilY += (0 - recoilY) * 0.18;

  // Cooldowns
  if (shootCooldown>0) shootCooldown -= dt*0.06;
}

// ═══════════════════════════════════════════
// 17. LEVEL PROGRESSION
// ═══════════════════════════════════════════
let spawnTimer = 0;
let enemyCount = 0;

function updateProgression(dt) {
  elapsed += dt;
  const elapsedSec = elapsed / 1000;

  // Level up every 30 seconds
  const newLevel = Math.floor(elapsedSec/30)+1;
  if (newLevel>level) {
    level = newLevel;
    hudLevel.textContent = level;
  }

  // Spawn timer
  spawnTimer -= dt;
  if (spawnTimer<=0) {
    const maxEnemies = 3+level*2;
    if (enemies.filter(e=>e.alive).length < maxEnemies) {
      spawnEnemy();
    }
    spawnTimer = Math.max(60, 200-level*20);
  }

  // Update timer display
  hudTime.textContent = formatTime(elapsed);
}

// ═══════════════════════════════════════════
// 18. GAME LOOP
// ═══════════════════════════════════════════
let lastTime = 0;
let animId   = null;

function gameLoop(ts) {
  if (!gameRunning) return;
  const dt = Math.min(ts - lastTime, 50);
  lastTime = ts;

  movePlayer(dt);
  updateEnemies(dt);
  updateProgression(dt);
  updateHUD();

  // Render
  const zBuf = castRays();
  renderSprites(zBuf);
  renderParticles2D(zBuf);
  renderWeapon();
  renderMinimap();

  animId = requestAnimationFrame(gameLoop);
}

// ═══════════════════════════════════════════
// 19. START / GAMEOVER
// ═══════════════════════════════════════════
function startGame() {
  // Reset state
  Player.x = CELL*1.5; Player.y = CELL*1.5;
  Player.angle = 0.3;
  Player.health = 100;
  Player.ammo   = 30;
  Player.kills  = 0;
  enemies   = [];
  particles = [];
  elapsed   = 0;
  level     = 1;
  recoilY   = 0;
  shootCooldown = 0;
  spawnTimer    = 60;

  hudLevel.textContent = 1;
  hudKills.textContent = 0;
  updateHUD();

  // Spawn initial enemies
  for (let i=0;i<3;i++) spawnEnemy();

  gameRunning = true;
  showScreen('screen-game');

  if (animId) cancelAnimationFrame(animId);
  lastTime = performance.now();
  animId   = requestAnimationFrame(gameLoop);
}

function triggerGameOver() {
  if (!gameRunning) return;
  gameRunning = false;

  // Save best
  if (bestKills < Player.kills) {
    bestKills = Player.kills;
    localStorage.setItem('nsFpsKills', bestKills);
  }
  const timeStr = formatTime(elapsed);
  localStorage.setItem('nsFpsTime', timeStr);

  document.getElementById('go-kills').textContent = Player.kills;
  document.getElementById('go-time').textContent  = timeStr;
  document.getElementById('go-best').textContent  = bestKills;

  setTimeout(()=>showScreen('screen-gameover'), 800);
}

function updateMenuDisplay() {
  menuBest.textContent  = localStorage.getItem('nsFpsTime') || '--:--';
  menuKills.textContent = localStorage.getItem('nsFpsKills') || '0';
}

// ═══════════════════════════════════════════
// 20. INPUT — KEYBOARD
// ═══════════════════════════════════════════
document.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code==='Space' || e.code==='KeyF') shoot();
  e.preventDefault();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });

// ═══════════════════════════════════════════
// 21. INPUT — MOUSE (Pointer Lock)
// ═══════════════════════════════════════════
rc.addEventListener('click', () => {
  if (!gameRunning) return;
  if (!pointerLocked) {
    rc.requestPointerLock();
  } else {
    shoot();
  }
});

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === rc;
});

document.addEventListener('mousemove', e => {
  if (pointerLocked) mouseX += e.movementX;
});

document.addEventListener('mousedown', e => {
  if (e.button===0 && pointerLocked) shoot();
});

// ═══════════════════════════════════════════
// 22. INPUT — MOBILE JOYSTICK
// ═══════════════════════════════════════════
const joyBase  = document.getElementById('joystick-base');
const joyStick = document.getElementById('joystick-stick');
const fireBtn  = document.getElementById('fire-btn');

let joyActive = false, joyId = null;
let joyOriX=0, joyOriY=0;
let joyDX=0, joyDY=0;
let joyLook=0;

// Right-side look drag
let lookActive=false, lookId=null, lookLastX=0;

const mobileZone = document.getElementById('mobile-controls');

mobileZone.addEventListener('touchstart', e=>{
  for (const t of e.changedTouches) {
    const zone = document.getElementById('joystick-zone');
    const zr   = zone.getBoundingClientRect();
    if (t.clientX >= zr.left && t.clientX <= zr.right &&
        t.clientY >= zr.top  && t.clientY <= zr.bottom) {
      // Joystick
      joyActive = true; joyId = t.identifier;
      joyOriX = t.clientX; joyOriY = t.clientY;
    } else {
      // Look drag on right side
      lookActive = true; lookId = t.identifier; lookLastX = t.clientX;
    }
  }
  e.preventDefault();
},{passive:false});

mobileZone.addEventListener('touchmove', e=>{
  for (const t of e.changedTouches) {
    if (t.identifier===joyId) {
      const maxR = 40;
      joyDX = t.clientX - joyOriX;
      joyDY = t.clientY - joyOriY;
      const len = Math.sqrt(joyDX*joyDX+joyDY*joyDY);
      if (len>maxR){joyDX=joyDX/len*maxR;joyDY=joyDY/len*maxR;}
      joyStick.style.transform=`translate(${joyDX}px,${joyDY}px)`;
      // Map joystick to movement keys
      keys['KeyW'] = joyDY < -12;
      keys['KeyS'] = joyDY >  12;
      keys['KeyA'] = joyDX < -12;
      keys['KeyD'] = joyDX >  12;
    }
    if (t.identifier===lookId) {
      joyLook = (t.clientX - lookLastX)*0.4;
      lookLastX = t.clientX;
    }
  }
  e.preventDefault();
},{passive:false});

mobileZone.addEventListener('touchend', e=>{
  for (const t of e.changedTouches) {
    if (t.identifier===joyId) {
      joyActive=false; joyId=null; joyDX=0; joyDY=0;
      joyStick.style.transform='translate(0,0)';
      keys['KeyW']=keys['KeyS']=keys['KeyA']=keys['KeyD']=false;
    }
    if (t.identifier===lookId) {
      lookActive=false; lookId=null; joyLook=0;
    }
  }
},{passive:true});

fireBtn.addEventListener('touchstart', e=>{ shoot(); e.preventDefault(); },{passive:false});
fireBtn.addEventListener('click', ()=>shoot());

// ═══════════════════════════════════════════
// 23. UI BUTTONS
// ═══════════════════════════════════════════
document.getElementById('btn-start').addEventListener('click', ()=>{
  requestAnimationFrame(()=>requestAnimationFrame(()=>startGame()));
});
document.getElementById('btn-retry').addEventListener('click', ()=>{
  requestAnimationFrame(()=>requestAnimationFrame(()=>startGame()));
});

// ═══════════════════════════════════════════
// 24. BOOT
// ═══════════════════════════════════════════
updateMenuDisplay();
showScreen('screen-menu');
// Pre-render one frame so canvas is ready
resize();
