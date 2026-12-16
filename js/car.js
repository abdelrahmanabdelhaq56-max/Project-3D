/* ============================================================
   car.js — المسار والسيارات (Path + PATHGEN + Car)
   ============================================================ */
/* ---------- 1) المسار: خطوط وأقواس بيزيه بطول قوسي s ---------- */
class Path {
  constructor(pts, vmax) {
    this.pts = pts; this.vmax = vmax; this.cum = [0];
    for (let i = 1; i < pts.length; i++) {
      this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    this.len = this.cum[this.cum.length - 1];
  }
  _seg(s) {
    const cum = this.cum; let lo = 0, hi = cum.length - 1;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    return lo;
  }
  pointAt(s) {
    if (s <= 0) return [this.pts[0][0], this.pts[0][1]];
    if (s >= this.len) { const p = this.pts[this.pts.length - 1]; return [p[0], p[1]]; }
    const i = this._seg(s), a = this.pts[i], b = this.pts[i + 1];
    const t = (s - this.cum[i]) / (this.cum[i + 1] - this.cum[i] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  tangentAt(s) {
    const a = this.pointAt(Math.max(0, s - 0.18)), b = this.pointAt(Math.min(this.len, s + 0.18));
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }
  vmaxAt(s) {
    s = Math.max(0, Math.min(this.len, s));
    const cum = this.cum, i = this._seg(s);
    if (i >= cum.length - 1) return this.vmax[this.vmax.length - 1];
    const t = (s - cum[i]) / (cum[i + 1] - cum[i] || 1);
    return this.vmax[i] + (this.vmax[i + 1] - this.vmax[i]) * t;
  }

  /* أقصى سرعة مسموحة الآن مع الكبح المسبق للمنحنيات ونهاية المسار */
  speedAt(s, dir, decel) {
    let v = this.vmaxAt(s);
    for (let d = 0.7; d <= 9.5; d += 0.7) {
      const ss = s + dir * d;
      if (ss < 0 || ss > this.len) break;
      const vm = this.vmaxAt(ss), lim = Math.sqrt(vm * vm + 2 * decel * d);
      if (lim < v) v = lim;
    }
    const rem = dir > 0 ? this.len - s : s;
    const limEnd = Math.sqrt(Math.max(0, 2 * decel * rem));
    return limEnd < v ? limEnd : v;
  }
}

/* نقاط المسار: خطوط وأقواس تربيعية (كل نقطة مع سرعتها القصوى) */
const PATHGEN = {
  _push(pts, vmax, x, z, v) {
    const n = pts.length;
    if (n > 0) { const dx = x - pts[n - 1][0], dz = z - pts[n - 1][1]; if (dx * dx + dz * dz < 1e-8) return; }
    pts.push([x, z]); vmax.push(v);
  },
  line(pts, vmax, x0, z0, x1, z1, v, spacing) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (spacing || 0.7)));
    for (let i = 0; i <= n; i++) { const t = i / n; this._push(pts, vmax, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, v); }
  },
  quad(pts, vmax, p0, c, p1, v, n) {
    n = n || 26;
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      this._push(pts, vmax, u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1], v);
    }
  },
};

/* مسار الدخول: من مكان السيارة على الممر → الدوران → منتصف المكان المخصص */
function buildEntryPath(startX, slot) {
  const pts = [], vmax = [], s = slot.sign, sx = slot.x, T = CONFIG.TURN;
  PATHGEN.line(pts, vmax, startX, 0, sx - T, 0, 5.6, 0.7);
  PATHGEN.quad(pts, vmax, [sx - T, 0], [sx, 0], [sx, s * T], 2.9, 28);
  PATHGEN.line(pts, vmax, sx, s * T, sx, s * CONFIG.SLOT_CENTER_Z, 3.0, 0.5);
  return new Path(pts, vmax);
}

/* مسار الخروج العكسي: من منتصف المكان → منتصف الممر (جاهزة للانطلاق للأمام) */
function buildExitReversePath(slot) {
  const pts = [], vmax = [], s = slot.sign, sx = slot.x, T = CONFIG.TURN;
  PATHGEN.line(pts, vmax, sx, s * CONFIG.SLOT_CENTER_Z, sx, s * T, 2.55, 0.5);
  PATHGEN.quad(pts, vmax, [sx, s * T], [sx, 0], [sx - T, 0], 2.45, 28);
  return new Path(pts, vmax);
}
function buildExitForwardPath(fromX) {
  const pts = [], vmax = [];
  PATHGEN.line(pts, vmax, fromX, 0, CONFIG.EXIT_GONE_X, 0, 5.6, 0.7);
  return new Path(pts, vmax);
}
let _carSeq = 0;
class Car {
  constructor(x, z, yaw, color) {
    this.id = ++_carSeq;
    this.x = x; this.z = z; this.yaw = yaw;
    this.color = color;           // [r,g,b] sRGB
    this.state = 'QUEUED';        // QUEUED | ENTERING | PARKED | WAIT_EXIT | EXITING | GONE
    this.speed = 0; this.slotId = null; this.queueIndex = 0;
    this.path = null; this.s = 0; this.phase = null;
    this.reversePath = null; this.forwardPath = null;
    this.enteredCounted = false; this.exitedCounted = false;
    this.parkedTime = 0; this.braking = false;
  }

  /* الانتظار في الطابور خارج البوابة (تقدّم حتى نقطة التوقف الخاصة بترتيبه) */
  updateQueued(dt) {
    const targetX = CONFIG.QUEUE_FRONT_X - this.queueIndex * CONFIG.QUEUE_SPACING;
    const dist = targetX - this.x, decel = 3.8, accel = 3.0;
    let vAllow = dist > 0.005 ? Math.min(4.6, Math.sqrt(2 * decel * dist)) : 0;
    this.speed = this.speed < vAllow ? Math.min(vAllow, this.speed + accel * dt) : Math.max(vAllow, this.speed - decel * dt);
    this.x += this.speed * dt;
    if (this.x >= targetX) { this.x = targetX; this.speed = 0; }
    this.z = 0; this.yaw = 0;
  }
  startEntry(sim) {
    this.state = 'ENTERING';
    this.path = buildEntryPath(this.x, sim.slotById(this.slotId));
    this.s = 0; this.speed = Math.min(this.speed, 1.5); this.enteredCounted = false;
  }
  updateEntering(dt, sim) {
    const p = this.path, accel = 3.4, decel = 4.8, pose = () => this._applyPathPose(p);
    let vAllow = p.speedAt(this.s, 1, decel);
    const sStop = CONFIG.ENTRY_STOP_X - p.pts[0][0];
    if (sStop > 0 && this.s <= sStop + 0.03 && !sim.gates.entry.passable) {
      vAllow = Math.min(vAllow, Math.sqrt(2 * decel * Math.max(0, sStop - this.s)));
      if (sStop - this.s < 0.01) { this.speed = 0; pose(); this.braking = true; return; }
    }
    this.speed = this.speed < vAllow ? Math.min(vAllow, this.speed + accel * dt) : Math.max(vAllow, this.speed - decel * dt);
    let ds = this.speed * dt;
    if (sStop > 0 && this.s < sStop && !sim.gates.entry.passable) ds = Math.min(ds, Math.max(0, sStop - this.s));
    this.s += ds;
    this.braking = this.speed > vAllow + 0.3;
    if (this.s >= p.len - 0.001) {
      this.s = p.len; pose(); this.speed = 0;
      this.state = 'PARKED'; this.parkedTime = 0; this.path = null;
      sim.onCarParked(this);
      return;
    }
    pose();
  }
  startExit(sim) {
    this.state = 'EXITING'; this.phase = 'REVERSE';
    this.reversePath = buildExitReversePath(sim.slotById(this.slotId));
    this.s = 0; this.forwardPath = null; this.speed = 0; this.exitedCounted = false;
  }
  updateExiting(dt, sim) {
    const accel = 2.8, decel = 4.4;
    if (this.phase === 'REVERSE') {
      const p = this.reversePath, pose = () => this._applyReversePose(p);
      let vAllow = p.speedAt(this.s, 1, decel);
      this.speed = this.speed < vAllow ? Math.min(vAllow, this.speed + accel * dt) : Math.max(vAllow, this.speed - decel * dt);
      this.s += this.speed * dt; this.braking = true;
      if (this.s >= p.len - 0.001) {
        this.s = p.len; pose();
        this.phase = 'FORWARD';
        this.forwardPath = buildExitForwardPath(p.pts[p.pts.length - 1][0]);
        this.speed = 0; this.s = 0;
        return;
      }
      pose();
      return;
    }

    // الانطلاق للأمام نحو بوابة الخروج ثم خارج المشهد
    const p = this.forwardPath, pose = () => this._applyPathPose(p);
    const sStop = CONFIG.EXIT_STOP_X - p.pts[0][0];
    let vAllow = p.speedAt(this.s, 1, decel);
    if (sStop > 0 && this.s <= sStop + 0.03 && !sim.gates.exit.passable) {
      vAllow = Math.min(vAllow, Math.sqrt(2 * decel * Math.max(0, sStop - this.s)));
      if (sStop - this.s < 0.01) { this.speed = 0; pose(); this.braking = true; return; }
    }
    this.speed = this.speed < vAllow ? Math.min(vAllow, this.speed + accel * dt) : Math.max(vAllow, this.speed - decel * dt);
    let ds = this.speed * dt;
    if (sStop > 0 && this.s < sStop && !sim.gates.exit.passable) ds = Math.min(ds, Math.max(0, sStop - this.s));
    this.s += ds;
    this.braking = this.speed > vAllow + 0.3 && this.s > 1.0;
    if (this.s >= p.len - 0.001) { this.s = p.len; pose(); this.state = 'GONE'; return; }
    pose();
  }
  _applyPathPose(p) {
    const pos = p.pointAt(this.s), tan = p.tangentAt(this.s);
    this.x = pos[0]; this.z = pos[1]; this.yaw = Math.atan2(-tan[1], tan[0]);
  }
  _applyReversePose(p) {
    const pos = p.pointAt(this.s), tan = p.tangentAt(this.s);
    this.x = pos[0]; this.z = pos[1];
    this.yaw = Math.atan2(tan[1], -tan[0]);   // في الرجوع: المقدمة عكس اتجاه الحركة
  }
}
