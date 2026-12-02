function update(dt) {
  let v, rad_x, y1, z1, x1, rad_y, x2, z2, y2, rad_z, x3, y3, z3, z_final, px, py;
  if (keyboard.left) {
    vel_rot_y -= (0.5 * dt);
  }
  if (keyboard.right) {
    vel_rot_y += (0.5 * dt);
  }
  if (keyboard.up) {
    vel_rot_x += (0.5 * dt);
  }
  if (keyboard.down) {
    vel_rot_x -= (0.5 * dt);
  }
  angulo_x += (vel_rot_x * dt);
  angulo_y += (vel_rot_y * dt);
  angulo_z += (vel_rot_z * dt);
  puntos_pantalla = [];
  for (v of vertices) {
    rad_x = angulo_x;
    y1 = ((v.y * Math.cos(rad_x)) - (v.z * Math.sin(rad_x)));
    z1 = ((v.y * Math.sin(rad_x)) + (v.z * Math.cos(rad_x)));
    x1 = v.x;
    rad_y = angulo_y;
    x2 = ((x1 * Math.cos(rad_y)) + (z1 * Math.sin(rad_y)));
    z2 = (((-x1) * Math.sin(rad_y)) + (z1 * Math.cos(rad_y)));
    y2 = y1;
    rad_z = angulo_z;
    x3 = ((x2 * Math.cos(rad_z)) - (y2 * Math.sin(rad_z)));
    y3 = ((x2 * Math.sin(rad_z)) + (y2 * Math.cos(rad_z)));
    z3 = z2;
    z_final = (z3 + camara_z);
    px = Math.trunc(Number((((x3 * FOV) / z_final) + (WIDTH / 2))));
    py = Math.trunc(Number((((y3 * FOV) / z_final) + (HEIGHT / 2))));
    puntos_pantalla.add({ x: px, y: py });
  }
}

function draw() {
  let edge, p1, p2, pasos, i, t, lx, ly, p;
  for (edge of aristas) {
    p1 = puntos_pantalla[edge.a];
    p2 = puntos_pantalla[edge.b];
    pasos = 25;
    i = 0;
    while ((i <= pasos)) {
      t = (Number(i) / Number(pasos));
      lx = Math.trunc(Number((p1.x + ((p2.x - p1.x) * t))));
      ly = Math.trunc(Number((p1.y + ((p2.y - p1.y) * t))));
      fill_rect((lx - 1), (ly - 1), 3, 3, { color: "#00ffcc" });
      i += 1;
    }
  }
  for (p of puntos_pantalla) {
    fill_rect((p.x - 4), (p.y - 4), 8, 8, { color: "#ffffff" });
  }
  text("SPORK 3D WIREFRAME ENGINE v1.0", { x: 20, y: 15, size: 14, color: "#00ffcc" });
  text((("Rotación Y: " + (Math.trunc(Number((vel_rot_y * 10))) / 10)) + " rad/s (Flechas Izq/Der)"), { x: 20, y: 38, size: 11, color: "#888" });
  return text((("Rotación X: " + (Math.trunc(Number((vel_rot_x * 10))) / 10)) + " rad/s (Flechas Arriba/Abajo)"), { x: 20, y: 54, size: 11, color: "#888" });
}

var WIDTH = 480;

var HEIGHT = 320;

var TITLE = "Spork";

var BG = "#000000";

var PI = 3.14159265358979;

WIDTH = 640;

HEIGHT = 480;

TITLE = "SporkZero Real 3D Cube";

BG = [5, 5, 15];

var FOV = 400.0;

var camara_z = 3.5;

var angulo_x = 0.0;

var angulo_y = 0.0;

var angulo_z = 0.0;

var vel_rot_x = 0.6;

var vel_rot_y = 0.9;

var vel_rot_z = 0.3;

var vertices = [{ x: (-1.0), y: (-1.0), z: (-1.0) }, { x: 1.0, y: (-1.0), z: (-1.0) }, { x: 1.0, y: 1.0, z: (-1.0) }, { x: (-1.0), y: 1.0, z: (-1.0) }, { x: (-1.0), y: (-1.0), z: 1.0 }, { x: 1.0, y: (-1.0), z: 1.0 }, { x: 1.0, y: 1.0, z: 1.0 }, { x: (-1.0), y: 1.0, z: 1.0 }];

var aristas = [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3 }, { a: 3, b: 0 }, { a: 4, b: 5 }, { a: 5, b: 6 }, { a: 6, b: 7 }, { a: 7, b: 4 }, { a: 0, b: 4 }, { a: 1, b: 5 }, { a: 2, b: 6 }, { a: 3, b: 7 }];

var puntos_pantalla = [];

