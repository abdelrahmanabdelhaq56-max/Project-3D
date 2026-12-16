/* ---------- 3) لوحة التحكم: الإحصائيات، خريطة الأماكن، البوابات، السجل ---------- */
const UI = (function () {
  const $ = (id) => document.getElementById(id);
  const cache = {}, chipEls = {}, chipClass = {}, segBtns = {}, segMode = {};
  let sim = null, camera = null, toastTimer = 0;
  function set(id, key, v, apply) {
    const k = id + '|' + key;
    if (cache[k] === v) return;
    cache[k] = v;
    const el = $(id); if (el) apply(el, v);
  }
  const setText = (id, v) => set(id, 't', String(v), (el, x) => { el.textContent = x; });
  const setWidth = (id, v) => set(id, 'w', v, (el, x) => { el.style.width = x; });
  const setClass = (id, v) => set(id, 'c', v, (el, x) => { el.className = x; });
  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }
  function onEvent(kind, msg) { if (kind === 'toast') toast(msg); }

  /* الضغط على مكان: فاضي → إضافة سيارة، مشغول → طلب خروجها، محجوز → تنبيه */
  function onSlotClick(slotId) {
    if (!sim) return;
    const slot = sim.slotById(slotId);
    if (!slot) return;
    if (slot.state === 'FREE') sim.addCar(slotId);
    else if (slot.state === 'OCCUPIED') { const car = slot.carId ? sim.carById(slot.carId) : null; if (car) sim.requestExit(car); }
    else toast('المكان ' + slotId + ' محجوز لسيارة في الطريق');
  }
  function setCamActive(name) {
    const wrap = $('cam-btns');
    if (wrap) wrap.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.cam === name));
  }
  function clearCamActive() {
    const wrap = $('cam-btns');
    if (wrap) wrap.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
  }
  function init(simRef, cameraRef) {
    sim = simRef; camera = cameraRef;
    const rowA = $('row-a'), rowB = $('row-b'), perRow = CONFIG.ROW_XS.length;
    for (const slot of sim.slots) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'slot-chip free'; b.textContent = slot.id; b.dataset.slot = slot.id;
      b.addEventListener('click', () => onSlotClick(slot.id));
      (slot.index < perRow ? rowA : rowB).appendChild(b);
      chipEls[slot.id] = b;
    }
    $('btn-add').addEventListener('click', () => sim.addCar());
    $('btn-exit-one').addEventListener('click', () => sim.removeRandomCar());
    $('btn-exit-all').addEventListener('click', () => sim.exitAll());
    $('btn-reset').addEventListener('click', () => sim.reset(5));
    const auto = $('auto-traffic');
    auto.addEventListener('change', () => {
      sim.autoTraffic = auto.checked;
      if (sim.autoTraffic) sim.autoTimer = 1.2;
      sim.emit('info', 'الحركة التلقائية: ' + (sim.autoTraffic ? 'تشغيل' : 'إيقاف'));
    });
    document.querySelectorAll('.seg').forEach((seg) => {
      const key = seg.dataset.gate;
      segBtns[key] = Array.from(seg.querySelectorAll('button'));
      segBtns[key].forEach((b) => b.addEventListener('click', () => sim.setGateMode(key, b.dataset.mode)));
    });
    const cams = $('cam-btns');
    if (cams) cams.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      camera.preset(b.dataset.cam); setCamActive(b.dataset.cam);
    }));
  }
  function update() {
    if (!sim) return;
    const st = sim.stats();
    setText('kpi-free', st.free); setText('kpi-res', st.reserved);
    setText('kpi-occ', st.occupied); setText('kpi-in', st.inside);
    const pct = Math.round(st.pct * 100);
    setText('occ-pct', pct + '%'); setWidth('occ-bar', pct + '%');
    setText('ch-queue', st.queued); setText('ch-in', st.entered); setText('ch-out', st.exited);
    setText('hud-free', st.free); setText('hud-occ', st.occupied); setText('hud-res', st.reserved);

    // خريطة الأماكن: أخضر متاح / كهرماني محجوز / أحمر مشغول
    for (const slot of sim.slots) {
      const cls = 'slot-chip ' + (slot.state === 'FREE' ? 'free' : slot.state === 'RESERVED' ? 'res' : 'occ');
      if (chipClass[slot.id] !== cls) { chipClass[slot.id] = cls; chipEls[slot.id].className = cls; }
      const t = 'مكان ' + slot.id + (slot.state === 'FREE' ? ' — فاضي (اضغط لإضافة سيارة)'
        : slot.state === 'RESERVED' ? ' — محجوز لسيارة في الطريق' : ' — به سيارة (اضغط لإخراجها)');
      if (chipEls[slot.id].title !== t) chipEls[slot.id].title = t;
    }

    // البوابات
    for (const key of ['entry', 'exit']) {
      const g = sim.gates[key], status = sim.gateStatus(g);
      let label, cls;
      if (status === 'open') { label = g.mode === 'closed' ? 'مفتوحة (أمان)' : 'مفتوحة'; cls = g.mode === 'closed' ? 'moving' : 'open'; }
      else if (status === 'closed') { label = g.mode === 'closed' ? 'مقفولة يدويًا' : 'مغلقة'; cls = 'closed'; }
      else { label = status === 'opening' ? 'جاري الفتح…' : 'جاري القفل…'; cls = 'moving'; }
      setText('st-' + key, label); setClass('st-' + key, 'gate-status ' + cls);
      setWidth('gf-' + key, Math.round(g.openness * 100) + '%');
      if (segBtns[key] && segMode[key] !== g.mode) { segMode[key] = g.mode; segBtns[key].forEach((b) => b.classList.toggle('on', b.dataset.mode === g.mode)); }
    }
  }
  return { init, update, onEvent, toast, onSlotClick, setCamActive, clearCamActive };
})();

/* ---------- 4) التشغيل: اختيار الأماكن + التحكم بالماوس/اللمس + حلقة الرسم ---------- */
(function () {
  'use strict';
  const canvas = document.getElementById('gl'), fatal = document.getElementById('fatal'), tip = document.getElementById('tooltip');
  let renderer;
  try { renderer = new Renderer(canvas); }
  catch (err) {
    console.error(err);
    fatal.hidden = false;
    fatal.innerHTML = 'للأسف المتصفح مش قادر يشغّل WebGL.<br>جرّب Google Chrome أو Edge حديث، وتأكد إن تسريع العتاد (Hardware Acceleration) مفعّل.';
    return;
  }
  const sim = new Sim(), camera = new OrbitCamera();
  UI.init(sim, camera);
  sim.onEvent = (kind, msg) => UI.onEvent(kind, msg);
  sim.reset(5);

  /* اختيار المكان من المشهد: عكس إسقاط نقطة الماوس ثم تقاطع الشعاع مع مستوى الأرض y=0.04 */
  function unproject(m, x, y, z) {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w];
  }
  function pickSlot(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const inv = M.invert(M.mul(camera.proj(renderer.aspect), camera.view()));
    const a = unproject(inv, nx, ny, -1), b = unproject(inv, nx, ny, 1);
    const dy = b[1] - a[1];
    if (Math.abs(dy) < 1e-6) return null;
    const t = (0.04 - a[1]) / dy;
    if (t < 0) return null;
    const px = a[0] + (b[0] - a[0]) * t, pz = a[2] + (b[2] - a[2]) * t;
    if (Math.abs(px) > 20 || Math.abs(pz) > 13) return null;
    const hw = CONFIG.SLOT_W / 2 + 0.25, hd = CONFIG.SLOT_D / 2 + 0.25;
    for (const s of sim.slots) {
      if (Math.abs(px - s.x) <= hw && Math.abs(pz - s.z) <= hd) return s;
    }
    return null;
  }
  let hoverSlot = null;
  function hideTooltip() {
    tip.classList.remove('show'); canvas.classList.remove('pointing'); hoverSlot = null;
  }
  function updateHover(clientX, clientY) {
    const slot = pickSlot(clientX, clientY);
    if (!slot) { hideTooltip(); return; }
    hoverSlot = slot;
    const rect = canvas.getBoundingClientRect(), car = slot.carId ? sim.carById(slot.carId) : null;
    const cls = slot.state === 'FREE' ? 'free' : slot.state === 'RESERVED' ? 'res' : 'occ';
    const html = 'مكان <b>' + slot.id + '</b> · ' + (slot.state === 'FREE' ? 'فاضي — اضغط لإضافة سيارة'
      : slot.state === 'RESERVED' ? 'محجوز لسيارة في الطريق' : (car ? 'سيارة #' + car.id + ' — اضغط لإخراجها' : 'مشغول'));
    tip.className = 'show ' + cls; tip.innerHTML = html;
    tip.style.left = (clientX - rect.left) + 'px'; tip.style.top = (clientY - rect.top) + 'px';
    canvas.classList.add('pointing');
  }

  /* ===== التحكم بالماوس واللمس: سحب = تدوير، Shift/زر يمين = تحريك، عجلة = تقريب، إصبعان = تكبير ===== */
  const pointers = new Map();
  let drag = null, pinch = null;
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* تجاهل */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) };
      drag = null; hideTooltip(); return;
    }
    if (e.button === 1) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, button: e.button, pan: e.button === 2 || e.shiftKey, t: performance.now() };
    hideTooltip(); canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const pts = Array.from(pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinch.dist > 2 && d > 2) camera.zoom(pinch.dist / d);
      pinch.dist = d;
      return;
    }
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 4) {
        if (drag.pan) camera.pan(dx, dy); else { camera.orbit(dx, dy); UI.clearCamActive(); }
        hideTooltip();
      }
      return;
    }
    if (e.pointerType !== 'touch') updateHover(e.clientX, e.clientY);
  });
  function endPointer(e, cancelled) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!drag || drag.id !== e.pointerId) { canvas.classList.remove('dragging'); return; }
    const d = drag; drag = null; canvas.classList.remove('dragging');
    if (!cancelled && d.button === 0 && d.moved < 6 && performance.now() - d.t < 700) {
      const slot = pickSlot(e.clientX, e.clientY);
      if (slot) UI.onSlotClick(slot.id);
      if (e.pointerType !== 'touch') updateHover(e.clientX, e.clientY);
    }
  }
  canvas.addEventListener('pointerup', (e) => endPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
  canvas.addEventListener('pointerleave', () => { if (!drag) hideTooltip(); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const k = Math.abs(e.deltaY) > 40 ? 1.12 : 1.055;
    camera.zoom(e.deltaY > 0 ? k : 1 / k);
  }, { passive: false });
  window.addEventListener('resize', () => renderer.resize());
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTooltip(); });

  /* ===== أدوات تجربة اختيارية عبر رابط الصفحة (لا تؤثر على التشغيل العادي) =====
     ?cam=overview|top|inside|entry|exit · ?fresh=1 · ?auto=1 · ?add=3 · ?exitAt=120
     ?click=A1,B2&clickAt=.. · ?gate=entry:closed · ?gate2=exit:open:20 · ?fill=10
     ?sim=30 · ?cy=..&cp=..&cd=..&ctx=..&cty=..&ctz=.. */
  (function devHooks() {
    const q = new URLSearchParams(location.search), num = (k) => parseFloat(q.get(k)), get = (k) => q.get(k);
    if (get('fresh') === '1') { sim.reset(false); }
    if (get('cam')) { camera.preset(get('cam')); UI.setCamActive(get('cam')); }
    if (get('cy') != null) {
      for (const [k, f] of [['cy', 'goalYaw'], ['cp', 'goalPitch'], ['cd', 'goalDist']]) if (get(k)) camera[f] = num(k);
      ['ctx', 'cty', 'ctz'].forEach((k, i) => { if (get(k)) camera.goalTarget[i] = num(k); });
      UI.clearCamActive();
    }
    camera.snap();
    const events = [], at = (t, fn) => events.push({ t, fn });
    if (get('auto') === '1') { const cb = document.getElementById('auto-traffic'); cb.checked = true; cb.dispatchEvent(new Event('change')); }
    for (let i = 0, n = parseInt(get('add') || '0', 10); i < n; i++) at(0.02 + 0.45 * i, () => sim.addCar());
    if (get('exitAt')) at(num('exitAt'), () => sim.exitAll());
    if (get('click')) get('click').split(',').forEach((id, i) => at((num('clickAt') || 0.1) + i * 0.12, () => UI.onSlotClick(id.trim())));
    const gate = (v, t) => { const p = (v || '').split(':'); if (p.length === (t ? 3 : 2)) at(t ? parseFloat(p[2]) || 0 : 0, () => sim.setGateMode(p[0], p[1])); };
    gate(get('gate'), false); gate(get('gate2'), true);
    const fill = parseInt(get('fill') || '0', 10), span = parseFloat(get('sim') || '0');
    if (get('sim') && span > 0) {
      let filled = 0, nextFill = 0.15;
      for (let t = 0; t < span; t += 1 / 60) {
        for (const ev of events) if (!ev.done && t >= ev.t) { ev.done = true; ev.fn(); }
        if (filled < fill && t >= nextFill) { nextFill = t + 0.9; if (sim.addCar()) filled++; }
        sim.update(1 / 60); camera.update(1 / 60);
      }
    }
  })();

  /* حلقة الرسم */
  let last = performance.now(), time = 0;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now; time += dt;
    camera.update(dt); sim.update(dt);
    renderer.hoverSlotId = hoverSlot ? hoverSlot.id : null;
    renderer.resize();
    renderer.render(dt, time, sim, camera);
    UI.update(sim);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
