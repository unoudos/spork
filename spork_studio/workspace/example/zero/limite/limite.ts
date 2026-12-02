function procesar_touch(pos) {
  nucleo_x = pos.x;
  nucleo_y = pos.y;
}

function procesar_touch_move(pos) {
  nucleo_x = pos.x;
  nucleo_y = pos.y;
}

function update(dt) {
  let p, dx, dy, dist_sq, dist, fuerza, v_mag;
  if (keyboard.left) {
    nucleo_x -= 400.0 * dt;
  }
  if (keyboard.right) {
    nucleo_x += 400.0 * dt;
  }
  if (keyboard.up) {
    nucleo_y -= 400.0 * dt;
  }
  if (keyboard.down) {
    nucleo_y += 400.0 * dt;
  }
  for (p of particulas) {
    dx = nucleo_x - p.x;
    dy = nucleo_y - p.y;
    dist_sq = dx * dx + dy * dy + 400.0;
    dist = Math.sqrt(dist_sq);
    fuerza = G / dist_sq;
    p.vx = (p.vx + dx / dist * fuerza);
    p.vy = (p.vy + dy / dist * fuerza);
    p.vx = (p.vx * 0.99);
    p.vy = (p.vy * 0.99);
    v_mag = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    if (v_mag > MAX_VEL) {
      p.vx = (p.vx / v_mag * MAX_VEL);
      p.vy = (p.vy / v_mag * MAX_VEL);
    }
    p.x = (p.x + p.vx * dt);
    p.y = (p.y + p.vy * dt);
    p.angle = Math.atan2(p.vy, p.vx);
    if (v_mag > 350.0) {
      p.color = "#ff3355";
    } else if (v_mag > 150.0) {
      p.color = "#ffaa00";
    } else {
      p.color = "#00ffcc";
    }
    if (p.x < 0.0 || p.x > 1000.0) {
      p.vx = (p.vx * (-1.0));
    }
    if (p.y < 0.0 || p.y > 750.0) {
      p.vy = (p.vy * (-1.0));
    }
  }
}

function draw() {
  let p;
  fill_rect(nucleo_x - 16, nucleo_y - 16, 32, 32, { color: "#ffffff", radius: 16, alpha: 0.3 });
  fill_rect(nucleo_x - 6, nucleo_y - 6, 12, 12, { color: "#ff00ff", radius: 6 });
  for (p of particulas) {
    ((typeof p === 'object' && p !== null && !Array.isArray(p) && typeof p.draw === 'function') ? p.draw() : draw(p));
  }
  fill_rect(10, 10, 280, 85, { color: "#000000", radius: 5, alpha: 0.7 });
  text("SPORKZERO WEBGL BENCHMARK", { x: 20, y: 15, size: 14, color: "#00ffcc" });
  text("Entidades activas: " + NUM_PARTICULAS, { x: 20, y: 35, size: 12, color: "#fff" });
  text("Carga de Físicas: O(N) Puro en Bun", { x: 20, y: 55, size: 12, color: "#aaa" });
  return text("Controles: Teclas dirección / Touch", { x: 20, y: 75, size: 11, color: "#888" });
}

const WIDTH = 1000;
const HEIGHT = 750;
const TITLE = "SporkZero WebGL Extreme Stress Test";
const BG = [10, 10, 18];
var NUM_PARTICULAS = 1500;
var G = 30000.0;
var MAX_VEL = 500.0;
var particulas = [];
let i = 0;

while (i < NUM_PARTICULAS) {
  const px = random(50.0, 950.0);
  const py = random(50.0, 700.0);
  var p = Actor;
  { x: px, y: py, w: 4, h: 4, color: "#00ffff", angle: random(0.0, 6.28), vx: random(-50.0, 50.0), vy: random(-50.0, 50.0) };
  particulas.add(p);
  i += 1;
}

var nucleo_x = 500.0;
var nucleo_y = 375.0;
on("touch", procesar_touch);
on("touch_move", procesar_touch_move);

