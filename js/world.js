/* ============================================================
   world.js — المجسمات + الأرضية + المشهد + الكاميرا + الرسم
   ============================================================ */

/* ---------- 1) توليد المجسمات ---------- */
const GEO = (function () {
  const empty = () => ({ positions: [], normals: [], indices: [] });

  /* صندوق مركزي */
  function box(w, h, d) {
    const x = w / 2, y = h / 2, z = d / 2;
    const faces = [
      { n: [1, 0, 0], v: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]] },
      { n: [-1, 0, 0], v: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]] },
      { n: [0, 1, 0], v: [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]] },
      { n: [0, -1, 0], v: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]] },
      { n: [0, 0, 1], v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]] },
      { n: [0, 0, -1], v: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]] },
    ];
    const m = empty();
    for (const f of faces) {
      const b = m.positions.length / 3;
      for (const p of f.v) {
        m.positions.push(p[0], p[1], p[2]);
        m.normals.push(f.n[0], f.n[1], f.n[2]);
      }
      m.indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return m;
  }

  /* أسطوانة على محور Y */
  function cylinderY(r, h, seg) {
    seg = seg || 20;
    const m = empty(), hy = h / 2;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b = m.positions.length / 3;
      m.positions.push(r * c0, -hy, r * s0, r * c1, -hy, r * s1, r * c1, hy, r * s1, r * c0, hy, r * s0);
      m.normals.push(c0, 0, s0, c1, 0, s1, c1, 0, s1, c0, 0, s0);
      m.indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    for (const dir of [1, -1]) {
      const b = m.positions.length / 3;
      m.positions.push(0, dir * hy, 0);
      m.normals.push(0, dir, 0);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        m.positions.push(r * Math.cos(a), dir * hy, r * Math.sin(a));
        m.normals.push(0, dir, 0);
      }
      for (let i = 0; i < seg; i++) {
        if (dir > 0) m.indices.push(b, b + 1 + i, b + 2 + i);
        else m.indices.push(b, b + 2 + i, b + 1 + i);
      }
    }
    return m;
  }

  /* بثق مقطع جانبي محدب (XY) على طول Z — تثليث مروحي */
  function extrude(profile, hw) {
    const m = empty(), n = profile.length;
    const tri = [];
    for (let i = 1; i < n - 1; i++) tri.push(0, i, i + 1);
    profile.forEach((p) => { m.positions.push(p[0], p[1], hw); m.normals.push(0, 0, 1); });
    tri.forEach((k) => m.indices.push(k));
    profile.forEach((p) => { m.positions.push(p[0], p[1], -hw); m.normals.push(0, 0, -1); });
    for (let i = 0; i < tri.length; i += 3) m.indices.push(n + tri[i], n + tri[i + 2], n + tri[i + 1]);
    for (let i = 0; i < n; i++) {
      const p1 = profile[i], p2 = profile[(i + 1) % n];
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1], len = Math.hypot(dx, dy) || 1;
      const nx = dy / len, ny = -dx / len, b = m.positions.length / 3;
      m.positions.push(p1[0], p1[1], hw, p2[0], p2[1], hw, p2[0], p2[1], -hw, p1[0], p1[1], -hw);
      m.normals.push(nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0);
      m.indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return m;
  }

  /* دمج ميش مع تحويل (مع تدوير النورمال) */
  function append(dst, src, mat) {
    const off = dst.positions.length / 3, nm = mat ? M.normalMat(mat) : null;
    for (let i = 0; i < src.positions.length; i += 3) {
      let x = src.positions[i], y = src.positions[i + 1], z = src.positions[i + 2];
      let nx = src.normals[i], ny = src.normals[i + 1], nz = src.normals[i + 2];
      if (mat) {
        [x, y, z] = [
          mat[0] * x + mat[4] * y + mat[8] * z + mat[12],
          mat[1] * x + mat[5] * y + mat[9] * z + mat[13],
          mat[2] * x + mat[6] * y + mat[10] * z + mat[14],
        ];
        let tx = nm[0] * nx + nm[3] * ny + nm[6] * nz;
        let ty = nm[1] * nx + nm[4] * ny + nm[7] * nz;
        let tz = nm[2] * nx + nm[5] * ny + nm[8] * nz;
        const l = Math.hypot(tx, ty, tz) || 1;
        nx = tx / l; ny = ty / l; nz = tz / l;
      }
      dst.positions.push(x, y, z);
      if (src.normals.length) dst.normals.push(nx, ny, nz);
    }
    for (let i = 0; i < src.indices.length; i++) dst.indices.push(src.indices[i] + off);
    return dst;
  }

  /* أجزاء السيارة: هيكل + زجاج + إطارات + جنوط + مصابيح */
  function carMeshes() {
    const lower = [
      [-1.95, 0.30], [1.95, 0.30], [2.18, 0.44], [2.20, 0.72], [2.08, 0.88], [1.72, 0.96],
      [0.98, 1.00], [-1.02, 1.02], [-1.98, 0.96], [-2.20, 0.84], [-2.20, 0.46],
    ];
    const glassP = [[-1.10, 1.00], [0.98, 1.00], [0.30, 1.44], [-0.62, 1.44]];
    const roofP = [[-0.66, 1.42], [0.32, 1.43], [0.25, 1.50], [-0.60, 1.49]];
    const body = extrude(lower, 0.95);
    append(body, extrude(roofP, 0.84), null);
    const glass = extrude(glassP, 0.80);
    const tire = empty(), rim = empty(), head = empty(), tail = empty();
    for (const [wx, wz] of [[1.38, -0.82], [1.38, 0.82], [-1.38, -0.82], [-1.38, 0.82]]) {
      const t = M.mulAll(M.translation(wx, 0.36, wz), M.rotationX(Math.PI / 2));
      append(tire, cylinderY(0.36, 0.30, 20), t);
      append(rim, cylinderY(0.215, 0.335, 14), t);
    }
    for (const z of [-0.60, 0.60]) {
      append(head, box(0.12, 0.15, 0.34), M.translation(2.16, 0.82, z));
      append(tail, box(0.10, 0.13, 0.42), M.translation(-2.21, 0.85, z * 0.97));
    }
    return { body, glass, tire, rim, head, tail };
  }
  return { empty, box, cylinderY, extrude, append, carMeshes };
})();

/* ---------- 2) رسم أرضية المشهد على Canvas 2D ---------- */
const FLOOR = (function () {
  const W = 100, H = 62.5, TW = 2048, TH = 1280;
  function draw() {
    const c = document.createElement('canvas');
    c.width = TW; c.height = TH;
    const ctx = c.getContext('2d'), S = TW / W;
    const X = (x) => (x + W / 2) * S, Z = (z) => (z + H / 2) * S, U = (u) => u * S;
    const rect = (x, z, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(X(x), Z(z), U(w), U(h)); };
    const arrow = (x, z, color) => {
      ctx.save(); ctx.translate(X(x), Z(z)); ctx.fillStyle = color; ctx.beginPath();
      ctx.moveTo(-U(1.5), -U(0.17)); ctx.lineTo(U(0.35), -U(0.17)); ctx.lineTo(U(0.35), -U(0.55));
      ctx.lineTo(U(1.55), 0); ctx.lineTo(U(0.35), U(0.55)); ctx.lineTo(U(0.35), U(0.17));
      ctx.lineTo(-U(1.5), U(0.17)); ctx.closePath(); ctx.fill(); ctx.restore();
    };

    /* الأسفلت + حبيبات خفيفة + الرصيف + طريقا الدخول والخروج */
    rect(-W / 2, -H / 2, W, H, '#23262c');
    for (let i = 0; i < 3500; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.10)';
      ctx.fillRect(Math.random() * TW, Math.random() * TH, 1.6, 1.6);
    }
    rect(-21.8, -14.8, 43.6, 29.6, '#2b2f37');
    for (const [x0, x1] of [[-50, -18.4], [18.4, 50]]) {
      rect(x0, -3.5, x1 - x0, 7.0, '#1e2127');
      rect(x0, -3.15, x1 - x0, 0.1, 'rgba(222,178,50,0.5)');
      rect(x0, 3.05, x1 - x0, 0.1, 'rgba(222,178,50,0.5)');
      for (let x = x0 + 3; x < x1 - 2; x += 8) arrow(x, 0, 'rgba(255,255,255,0.26)');
    }

    /* أرضية الجراج الداخلية + إضاءة مركزية */
    rect(-18, -11, 36, 22, '#3a3f49');
    const gg = ctx.createRadialGradient(X(0), Z(0), U(2), X(0), Z(0), U(24));
    gg.addColorStop(0, 'rgba(255,255,255,0.07)'); gg.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = gg; ctx.fillRect(X(-18), Z(-11), U(36), U(22));

    /* الممر + حدود صفراء + أسهم الاتجاه */
    rect(-17.6, -4.2, 35.2, 8.4, 'rgba(14,17,22,0.16)');
    rect(-17.6, -4.12, 35.2, 0.14, 'rgba(226,180,48,0.55)');
    rect(-17.6, 3.98, 35.2, 0.14, 'rgba(226,180,48,0.55)');
    for (const x of [-11, 0, 11]) arrow(x, 0, 'rgba(255,255,255,0.30)');

    /* أرقام الأماكن */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + Math.round(U(1.15)) + 'px "Segoe UI", Arial, sans-serif';
    for (const s of SLOTS) {
      ctx.fillStyle = 'rgba(255,255,255,0.30)'; ctx.fillText(s.id, X(s.x), Z(s.z));
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillText(s.id, X(s.x) + 1.5, Z(s.z) + 1.5);
    }

    /* خطوط التوقف + مناطق تحذير عند البوابتين */
    rect(-21.88, -2.35, 0.36, 4.7, 'rgba(255,255,255,0.75)');
    rect(14.32, -2.35, 0.36, 4.7, 'rgba(255,255,255,0.75)');
    for (const x of [-18, 18]) {
      rect(x - 0.42, -2.3, 0.84, 4.6, '#171a1f');
      for (let z = -2.05; z < 2.3; z += 0.75) rect(x - 0.42, z, 0.84, 0.34, 'rgba(228,182,48,0.85)');
    }
    return c;
  }
  return { draw };
})();

/* ---------- 3) بناء المشهد الثابت ---------- */
const SCENE = (function () {
  const MAT = {
    wall:   { color: [0.355, 0.375, 0.425], spec: [0.05, 0.05, 0.06], shine: 14, specStr: 0.10, rim: 0.10 },
    band:   { color: [0.185, 0.205, 0.255], spec: [0.06, 0.06, 0.07], shine: 20, specStr: 0.16, rim: 0.12 },
    trim:   { color: [0.145, 0.155, 0.185], spec: [0.10, 0.10, 0.11], shine: 30, specStr: 0.25, rim: 0.15 },
    pillar: { color: [0.42, 0.44, 0.48], spec: [0.04, 0.04, 0.05], shine: 10, specStr: 0.08, rim: 0.08 },
    steel:  { color: [0.225, 0.24, 0.285], spec: [0.5, 0.5, 0.55], shine: 70, specStr: 0.45, rim: 0.3 },
    yellow: { color: [0.80, 0.60, 0.10], spec: [0.25, 0.2, 0.1], shine: 34, specStr: 0.3, rim: 0.2 },
    dark:   { color: [0.09, 0.10, 0.12], spec: [0.15, 0.15, 0.16], shine: 40, specStr: 0.2, rim: 0.1 },
    curb:   { color: [0.58, 0.49, 0.19], spec: [0.05, 0.05, 0.04], shine: 16, specStr: 0.1, rim: 0.05 },
    panel:  { color: [0.03, 0.03, 0.03], emissive: [2.6, 2.05, 1.35], spec: [0, 0, 0], shine: 1, specStr: 0, rim: 0 },
  };
  function build(gl) {
    const meshes = {
      box: GLU.createMesh(gl, GEO.box(1, 1, 1)),
      cyl: GLU.createMesh(gl, GEO.cylinderY(0.5, 1, 20)),
      car: {},
    };
    const carParts = GEO.carMeshes();
    for (const k in carParts) meshes.car[k] = GLU.createMesh(gl, carParts[k]);
    const items = [];
    const add = (mesh, model, mat) => items.push({
      mesh, model, color: mat.color, spec: mat.spec || [0.1, 0.1, 0.1],
      emissive: mat.emissive || [0, 0, 0], shine: mat.shine == null ? 20 : mat.shine,
      specStr: mat.specStr == null ? 0.2 : mat.specStr, rim: mat.rim == null ? 0.1 : mat.rim,
    });
    const addBox = (x, y, z, w, h, d, mat) => add(meshes.box, M.mul(M.translation(x, y, z), M.scaling(w, h, d)), mat);
    const addCyl = (x, y, z, dia, h, mat) => add(meshes.cyl, M.mul(M.translation(x, y, z), M.scaling(dia, h, dia)), mat);

    /* الحوائط: خلفي/أمامي + جانبيان بهما فتحتا البوابتين */
    const HX = CONFIG.GARAGE_HALF_X, HZ = CONFIG.GARAGE_HALF_Z, WH = CONFIG.WALL_H;
    const GHW = CONFIG.GATE_HALF_W, GH = CONFIG.GATE_H, len = HZ - GHW;
    addBox(0, WH / 2, -HZ - 0.2, 2 * HX + 0.8, WH, 0.4, MAT.wall);
    addBox(0, WH / 2, HZ + 0.2, 2 * HX + 0.8, WH, 0.4, MAT.wall);
    // شرائط سفلية وعلوية
    addBox(0, 0.45, -HZ - 0.22, 2 * HX + 0.9, 0.9, 0.46, MAT.band);
    addBox(0, 0.45, HZ + 0.22, 2 * HX + 0.9, 0.9, 0.46, MAT.band);
    addBox(0, WH - 0.09, -HZ - 0.22, 2 * HX + 0.95, 0.18, 0.55, MAT.trim);
    addBox(0, WH - 0.09, HZ + 0.22, 2 * HX + 0.95, 0.18, 0.55, MAT.trim);
    for (const sx of [-1, 1]) {
      const wx = sx * (HX + 0.2);
      addBox(wx, WH / 2, -(GHW + len / 2), 0.4, WH, len, MAT.wall);
      addBox(wx, WH / 2, GHW + len / 2, 0.4, WH, len, MAT.wall);
      addBox(wx, (GH + WH) / 2, 0, 0.4, WH - GH, 2 * GHW, MAT.wall);
      for (const sz of [-1, 1]) {
        addBox(wx, 0.45, sz * (GHW + len / 2), 0.46, 0.9, len, MAT.band);
        addBox(wx, WH - 0.09, sz * (GHW + len / 2), 0.55, 0.18, len, MAT.trim);
        addBox(wx, 2.55, sz * (HZ + 0.2), 0.95, 5.1, 0.95, MAT.pillar);   // أعمدة الأركان
      }
      addBox(wx, WH - 0.09, 0, 0.55, 0.18, 2 * GHW, MAT.trim);
    }

    /* كمرات معدنية أعلى المبنى (عمود لكل مكان) + أرصفة صفراء */
    CONFIG.ROW_XS.forEach((x) => addBox(x, WH + 0.18, 0, 0.26, 0.24, 2 * HZ + 0.4, MAT.steel));
    addBox(0, 0.08, -10.35, 2 * HX - 0.8, 0.16, 0.36, MAT.curb);
    addBox(0, 0.08, 10.35, 2 * HX - 0.8, 0.16, 0.36, MAT.curb);

    /* الكشافات: 4 على امتداد الممر */
    const lamps = [];
    for (const x of [-10.8, -3.6, 3.6, 10.8]) {
      addCyl(x, 4.50, 0, 0.05, 0.34, MAT.steel);
      addBox(x, 4.30, 0, 0.86, 0.13, 0.32, MAT.dark);
      addBox(x, 4.225, 0, 0.78, 0.035, 0.25, MAT.panel);
      lamps.push({
        pos: [x, 4.16, 0], color: [2.7, 2.27, 1.67],
        glowColor: [1.0, 0.80, 0.52], glowSize: 1.95, glowIntensity: 0.62,
      });
    }

    /* البوابات: إطار أصفر + كابينة + ذراع حاجز (6 شرائح) + مؤشران */
    const gates = {};
    for (const sx of [-1, 1]) {
      const key = sx < 0 ? 'entry' : 'exit', gx = sx * HX, pz = -2.85;
      addBox(gx, GH / 2, -(GHW + 0.18), 0.3, GH, 0.3, MAT.yellow);
      addBox(gx, GH / 2, GHW + 0.18, 0.3, GH, 0.3, MAT.yellow);
      addBox(gx, GH + 0.16, 0, 0.32, 0.32, 2 * GHW + 0.8, MAT.yellow);
      addBox(gx, 0.62, pz, 0.54, 1.24, 0.54, MAT.yellow);
      addBox(gx, 1.28, pz, 0.58, 0.08, 0.58, MAT.dark);
      addBox(gx, 0.5, GHW + 0.5, 0.22, 1.0, 0.22, MAT.yellow);
      gates[key] = {
        key, x: gx, pivotZ: pz, pivotY: 1.0,
        segments: 6, segLen: 5.2 / 6, segW: 0.13, segH: 0.13,
        indicators: [-1.6, 1.6].map((z) => ({ pos: [gx - sx * 0.18, GH + 0.16, z], size: 0.17 })),
      };
    }

    /* الأرضيات والأماكن */
    const floorQuad = GLU.createMesh(gl, {
      positions: [-50, 0, -31.25, 50, 0, -31.25, 50, 0, 31.25, -50, 0, 31.25],
      uvs: [0, 0, 1, 0, 1, 1, 0, 1],
      indices: [0, 2, 1, 0, 3, 2],
    });
    const groundQuad = GLU.createMesh(gl, {
      positions: [-400, -0.04, -400, 400, -0.04, -400, 400, -0.04, 400, -400, -0.04, 400],
      uvs: [0, 0, 1, 0, 1, 1, 0, 1],
      indices: [0, 2, 1, 0, 3, 2],
    });
    const slotQuad = GLU.createMesh(gl, {
      positions: [-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5],
      indices: [0, 1, 2, 0, 2, 3],
    });
    const slotOverlays = SLOTS.map((s) => ({
      slot: s,
      model: M.mul(M.translation(s.x, 0.04, s.z), M.scaling(CONFIG.SLOT_W + 1.0, 1, CONFIG.SLOT_D + 1.0)),
    }));
    return { items, lamps, gates, meshes, floorQuad, groundQuad, slotQuad, slotOverlays, floorCanvas: FLOOR.draw() };
  }
  return { build };
})();

/* ---------- 4) الكاميرا المدارية ---------- */
class OrbitCamera {
  constructor() {
    this.target = [0, 0.8, 0]; this.goalTarget = [0, 0.8, 0];
    this.yaw = 0.24; this.goalYaw = 0.24;
    this.pitch = 0.78; this.goalPitch = 0.78;
    this.dist = 50; this.goalDist = 50;
    this.minPitch = 0.10; this.maxPitch = 1.45; this.minDist = 9; this.maxDist = 95;
  }
  eye() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    return [
      this.target[0] + this.dist * Math.sin(this.yaw) * cp,
      this.target[1] + this.dist * sp,
      this.target[2] + this.dist * Math.cos(this.yaw) * cp,
    ];
  }
  view() { return M.lookAt(this.eye(), this.target, [0, 1, 0]); }
  proj(aspect) {
    // 45° رأسيًا، مع توسيع تلقائي في الشاشات الضيقة للحفاظ على مجال أفقي كافٍ
    const base = 45 * Math.PI / 180, minTanH = Math.tan(30 * Math.PI / 180);
    const fov = Math.tan(base / 2) * aspect >= minTanH ? base : 2 * Math.atan(minTanH / Math.max(aspect, 0.35));
    return M.perspective(fov, aspect, 0.4, 420);
  }
  orbit(dx, dy) {
    this.goalYaw -= dx * 0.0055;
    this.goalPitch = M.clamp(this.goalPitch + dy * 0.0042, this.minPitch, this.maxPitch);
  }
  pan(dx, dy) {
    const k = this.dist * 0.0016, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    this.goalTarget[0] = M.clamp(this.goalTarget[0] - cy * dx * k - sy * dy * k, -60, 60);
    this.goalTarget[2] = M.clamp(this.goalTarget[2] + sy * dx * k - cy * dy * k, -40, 40);
  }
  zoom(f) { this.goalDist = M.clamp(this.goalDist * f, this.minDist, this.maxDist); }
  preset(name) {
    const p = {
      overview: { yaw: 0.24, pitch: 0.78, dist: 50, target: [0, 0.8, 0] },
      top:      { yaw: 0.0,  pitch: 1.43, dist: 49, target: [0, 0.5, 0] },
      entry:    { yaw: -1.05, pitch: 0.36, dist: 25, target: [-16, 1.2, 0] },
      exit:     { yaw: 1.05,  pitch: 0.36, dist: 25, target: [16, 1.2, 0] },
      inside:   { yaw: 1.85,  pitch: 0.14, dist: 16, target: [-1, 0.9, 4.5] },
    }[name];
    if (!p) return;
    this.goalYaw = p.yaw; this.goalPitch = p.pitch; this.goalDist = p.dist; this.goalTarget = p.target.slice();
  }
  snap() {
    this.yaw = this.goalYaw; this.pitch = this.goalPitch; this.dist = this.goalDist; this.target = this.goalTarget.slice();
  }
  update(dt) {
    const k = 1 - Math.exp(-dt * 7.5);
    this.yaw += (this.goalYaw - this.yaw) * k;
    this.pitch += (this.goalPitch - this.pitch) * k;
    this.dist += (this.goalDist - this.dist) * k;
    for (let i = 0; i < 3; i++) this.target[i] += (this.goalTarget[i] - this.target[i]) * k;
  }
}

/* ---------- 5) الرسم بـ WebGL ---------- */
class Renderer {
  constructor(canvas) {
    const attrs = { antialias: true, alpha: false, depth: true, powerPreference: 'high-performance' };
    let gl = canvas.getContext('webgl2', attrs);
    this.isGL2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
    if (!gl) throw new Error('WebGL not supported');
    this.gl = gl;
    this.canvas = canvas;
    this.aspect = 1;
    this.hoverSlotId = null;
    this.progs = {
      lit:   GLU.createProgram(gl, SHADERS.litVS, SHADERS.litFS, 'lit'),
      floor: GLU.createProgram(gl, SHADERS.floorVS, SHADERS.floorFS, 'floor'),
      slot:  GLU.createProgram(gl, SHADERS.slotVS, SHADERS.slotFS, 'slot'),
      glow:  GLU.createProgram(gl, SHADERS.glowVS, SHADERS.glowFS, 'glow'),
    };
    this.scene = SCENE.build(gl);
    this.floorTex = GLU.createTextureFromCanvas(gl, this.scene.floorCanvas, this.isGL2);
    if (this.isGL2) {
      const ext = gl.getExtension('EXT_texture_filter_anisotropic');
      if (ext) {
        gl.bindTexture(gl.TEXTURE_2D, this.floorTex);
        gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      }
    }

    // مستطيل الهالة (Billboard)
    this.glowBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    this.glowIdx = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glowIdx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);

    // بيئة الإضاءة
    this.env = {
      ambientSky: [0.235, 0.275, 0.39], ambientGround: [0.085, 0.09, 0.11],
      sunDir: [0.35, 0.80, 0.45], sunColor: [0.36, 0.40, 0.56],
      fogColor: [0.050, 0.062, 0.092], fogDensity: 0.0112, exposure: 1.32,
    };

    // بيانات الكشافات والإطارات
    const NL = CONFIG.MAX_LIGHTS, NC = CONFIG.MAX_CARS_SHADOW;
    this.lightPos = new Float32Array(NL * 3);
    this.lightColor = new Float32Array(NL * 3);
    this.scene.lamps.forEach((l, i) => {
      if (i >= NL) return;
      this.lightPos.set(l.pos, i * 3);
      this.lightColor.set(l.color, i * 3);
    });
    this.carA = new Float32Array(NC * 4);
    this.carB = new Float32Array(NC * 4);

    // مواد السيارات وذراع البوابة
    const zero = [0, 0, 0];
    this.carMat = {
      body:  { spec: [0.55, 0.56, 0.62], shine: 64, specStr: 0.85, rim: 0.45, emissive: zero },
      glass: { color: [0.045, 0.06, 0.08], spec: [0.85, 0.9, 1.0], shine: 150, specStr: 1.45, rim: 0.65, emissive: zero },
      tire:  { color: [0.035, 0.035, 0.04], spec: [0.08, 0.08, 0.09], shine: 10, specStr: 0.12, rim: 0.06, emissive: zero },
      rim:   { color: [0.60, 0.62, 0.66], spec: [0.9, 0.92, 0.96], shine: 80, specStr: 0.95, rim: 0.35, emissive: zero },
      head:  { color: [0.2, 0.19, 0.16], spec: zero, shine: 4, specStr: 0, rim: 0, emissive: [1.7, 1.6, 1.35] },
      tail:  { color: [0.2, 0.02, 0.02], spec: zero, shine: 4, specStr: 0, rim: 0, emissive: [1.25, 0.10, 0.06] },
      tailBrake: { color: [0.2, 0.02, 0.02], spec: zero, shine: 4, specStr: 0, rim: 0, emissive: [2.6, 0.22, 0.12] },
    };
    this.armMats = {
      red:   { color: [0.62, 0.08, 0.07], spec: [0.3, 0.1, 0.1], shine: 46, specStr: 0.3, rim: 0.2, emissive: zero },
      white: { color: [0.85, 0.86, 0.85], spec: [0.2, 0.2, 0.2], shine: 40, specStr: 0.25, rim: 0.2, emissive: [0, 0, 0] },
    };
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(this.env.fogColor[0], this.env.fogColor[1], this.env.fogColor[2], 1);
  }
  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(c.clientWidth * dpr)), h = Math.max(1, Math.floor(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.aspect = w / h;
  }
  _setEnv(p, cam) {
    const gl = this.gl, u = p.u, e = this.env;
    gl.uniformMatrix4fv(u.uProj, false, cam.proj);
    gl.uniformMatrix4fv(u.uView, false, cam.view);
    gl.uniform3fv(u.uCamPos, cam.eye);
    gl.uniform3fv(u.uAmbientSky, e.ambientSky);
    gl.uniform3fv(u.uAmbientGround, e.ambientGround);
    gl.uniform3fv(u.uSunDir, e.sunDir);
    gl.uniform3fv(u.uSunColor, e.sunColor);
    gl.uniform3fv(u.uFogColor, e.fogColor);
    gl.uniform1f(u.uFogDensity, e.fogDensity);
    gl.uniform1f(u.uExposure, e.exposure);
    gl.uniform3fv(u.uLightPos, this.lightPos);
    gl.uniform3fv(u.uLightColor, this.lightColor);
  }
  render(dt, time, sim, camera) {
    const gl = this.gl, cam = { proj: camera.proj(this.aspect), view: camera.view(), eye: camera.eye() };
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    this._gatherGlows(sim, time);

    /* 1) الأرضية الخارجية ثم أرضية الجراج (مع ظلال السيارات) */
    const fp = this.progs.floor;
    gl.useProgram(fp.prog);
    this._setEnv(fp, cam);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.floorTex);
    gl.uniform1i(fp.u.uTex, 0);
    const nCars = this._fillCarShadows(sim);
    gl.uniform4fv(fp.u.uCarA, this.carA);
    gl.uniform4fv(fp.u.uCarB, this.carB);
    gl.uniform1i(fp.u.uCarCount, 0);
    gl.uniform1f(fp.u.uUseTex, 0);
    gl.uniform3f(fp.u.uTint, 1, 1, 1);
    GLU.drawMesh(gl, this.scene.groundQuad, true);
    gl.uniform1i(fp.u.uCarCount, nCars);
    gl.uniform1f(fp.u.uUseTex, 1);
    GLU.drawMesh(gl, this.scene.floorQuad, true);

    /* 2) أقنعة الأماكن (شفافة) */
    this._drawSlotOverlays(sim, time, cam);

    /* 3) المجسمات */
    this._drawLitScene(sim, time, cam);

    /* 4) الهالات المضيئة (جمع إضافي) */
    this._drawGlows(cam);
  }
  _fillCarShadows(sim) {
    const A = this.carA, B = this.carB, max = CONFIG.MAX_CARS_SHADOW;
    let n = 0;
    for (const c of sim.cars) {
      if (n >= max) break;
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      A.set([c.x, c.z, CONFIG.CAR_HALF_W + 0.32, CONFIG.CAR_HALF_L + 0.30], n * 4);
      B.set([cs, sn, 1.0, 0], n * 4);
      n++;
    }
    return n;
  }
  _drawSlotOverlays(sim, time, cam) {
    const gl = this.gl, p = this.progs.slot, u = p.u;
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(u.uProj, false, cam.proj);
    gl.uniformMatrix4fv(u.uView, false, cam.view);
    gl.uniform1f(u.uTime, time);
    gl.uniform2f(u.uSlotSize, CONFIG.SLOT_W + 1.0, CONFIG.SLOT_D + 1.0);
    gl.uniform2f(u.uHalf, CONFIG.SLOT_W / 2, CONFIG.SLOT_D / 2);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const ov of this.scene.slotOverlays) {
      const slot = sim.slotById(ov.slot.id);
      if (!slot) continue;
      // أخضر متاح / كهرماني متقطع محجوز / أحمر مشغول
      const col = slot.state === 'FREE' ? [0.20, 1.0, 0.56] : slot.state === 'RESERVED' ? [1.0, 0.70, 0.16] : [1.0, 0.27, 0.21];
      const fill = slot.state === 'FREE' ? 0.075 : slot.state === 'RESERVED' ? 0.095 : 0.16;
      gl.uniformMatrix4fv(u.uModel, false, ov.model);
      gl.uniform3fv(u.uColor, col);
      gl.uniform1f(u.uFill, fill);
      gl.uniform1f(u.uDashed, slot.state === 'RESERVED' ? 1 : 0);
      gl.uniform1f(u.uHover, this.hoverSlotId === slot.id ? 1 : 0);
      GLU.drawMesh(gl, this.scene.slotQuad, false);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  _drawLit(mesh, model, mat, colorOverride) {
    const gl = this.gl, u = this.progs.lit.u;
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniformMatrix3fv(u.uNormalMat, false, M.normalMat(model));
    gl.uniform3fv(u.uBaseColor, colorOverride || mat.color);
    gl.uniform3fv(u.uSpecColor, mat.spec);
    gl.uniform3fv(u.uEmissive, mat.emissive);
    gl.uniform1f(u.uShininess, mat.shine);
    gl.uniform1f(u.uSpecStrength, mat.specStr);
    gl.uniform1f(u.uRim, mat.rim);
    GLU.drawMesh(gl, mesh, false);
  }
  _drawLitScene(sim, time, cam) {
    const gl = this.gl, sc = this.scene, tmp = { color: [0.06, 0.06, 0.06], spec: [0, 0, 0], shine: 4, specStr: 0, rim: 0, emissive: [0, 0, 0] };
    gl.useProgram(this.progs.lit.prog);
    this._setEnv(this.progs.lit, cam);

    // العناصر الثابتة
    for (const it of sc.items) this._drawLit(it.mesh, it.model, it);

    // ذراع الحاجز لكل بوابة + المؤشرات
    for (const key of ['entry', 'exit']) {
      const gd = sc.gates[key], gs = sim.gates[key];
      const base = M.mul(M.translation(gd.x, gd.pivotY, gd.pivotZ), M.rotationX(-gs.openness * 78 * Math.PI / 180));
      for (let i = 0; i < gd.segments; i++) {
        const zc = 0.30 + gd.segLen / 2 + i * gd.segLen;
        const model = M.mulAll(base, M.translation(0, 0, zc), M.scaling(gd.segW, gd.segH, gd.segLen));
        this._drawLit(sc.meshes.box, model, i % 2 === 0 ? this.armMats.red : this.armMats.white);
      }
      const ind = this._indicatorColor(gs, time);
      tmp.emissive = [ind[0] * 2.4, ind[1] * 2.4, ind[2] * 2.4];
      for (const m of gd.indicators) {
        const model = M.mul(M.translation(m.pos[0], m.pos[1], m.pos[2]), M.scaling(m.size, m.size, m.size * 2.2));
        this._drawLit(sc.meshes.box, model, tmp);
      }
    }

    // السيارات
    const parts = sc.meshes.car, cm = this.carMat;
    for (const car of sim.cars) {
      const model = M.mul(M.translation(car.x, 0, car.z), M.rotationY(car.yaw));
      this._drawLit(parts.body, model, cm.body, car.color);
      for (const k of ['glass', 'tire', 'rim', 'head']) this._drawLit(parts[k], model, cm[k]);
      this._drawLit(parts.tail, model, car.braking ? cm.tailBrake : cm.tail);
    }
  }
  _indicatorColor(gs, time) {
    const st = Sim.prototype.gateStatus(gs);
    if (st === 'open') return [0.14, 1.0, 0.32];
    if (st === 'closed') return [1.0, 0.10, 0.06];
    const k = 0.45 + 0.55 * Math.abs(Math.sin(time * 9));   // وميض كهرماني أثناء الحركة
    return [k, 0.62 * k, 0.08 * k];
  }
  _gatherGlows(sim, time) {
    const list = [];
    for (const l of this.scene.lamps) {
      list.push({ pos: l.pos, color: l.glowColor, size: l.glowSize, intensity: l.glowIntensity });
    }
    // مؤشرات البوابات
    for (const key of ['entry', 'exit']) {
      const gd = this.scene.gates[key], c = this._indicatorColor(sim.gates[key], time);
      for (const m of gd.indicators) list.push({ pos: m.pos, color: c, size: 0.62, intensity: 0.85 });
    }
    // أنوار السيارات المتحركة
    for (const car of sim.cars) {
      if (car.state === 'PARKED' || car.state === 'WAIT_EXIT') continue;
      const cs = Math.cos(car.yaw), sn = Math.sin(car.yaw);
      const put = (lx, ly, lz, color, size, intensity) => list.push({
        pos: [car.x + lx * cs + lz * sn, ly, car.z - lx * sn + lz * cs], color, size, intensity,
      });
      const hi = car.state === 'QUEUED' ? 0.22 : 0.34;
      put(2.28, 0.82, -0.60, [1.0, 0.93, 0.78], 0.62, hi);
      put(2.28, 0.82, 0.60, [1.0, 0.93, 0.78], 0.62, hi);
      if (car.braking) {
        put(-2.30, 0.85, -0.58, [1.0, 0.16, 0.08], 0.62, 0.55);
        put(-2.30, 0.85, 0.58, [1.0, 0.16, 0.08], 0.62, 0.55);
      }
    }
    this._glows = list;
  }
  _drawGlows(cam) {
    const gl = this.gl, p = this.progs.glow, u = p.u, list = this._glows || [];
    if (!list.length) return;
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(u.uProj, false, cam.proj);
    gl.uniformMatrix4fv(u.uView, false, cam.view);
    gl.uniform3f(u.uRight, cam.view[0], cam.view[4], cam.view[8]);
    gl.uniform3f(u.uUp, cam.view[1], cam.view[5], cam.view[9]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuf);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glowIdx);
    for (const g of list) {
      gl.uniform3fv(u.uCenter, g.pos);
      gl.uniform3fv(u.uColor, g.color);
      gl.uniform1f(u.uSize, g.size);
      gl.uniform1f(u.uIntensity, g.intensity);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
    gl.disableVertexAttribArray(3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
