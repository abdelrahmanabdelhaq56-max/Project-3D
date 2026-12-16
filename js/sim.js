/* ============================================================
   sim.js — محاكاة الجراج (Sim: الأماكن، الطابور، البوابات)
   ============================================================ */
/* ---------- 2) محاكاة الجراج: الأماكن، الطابور، الممر، البوابات ---------- */
class Sim {
  constructor() {
    this.onEvent = null;
    this.slots = SLOTS.map((s) => ({ id: s.id, index: s.index, x: s.x, z: s.z, sign: s.sign, state: 'FREE', carId: null }));
    this.cars = [];
    this.queue = [];        // معرفات السيارات المنتظرة خارج بوابة الدخول
    this.exitQueue = [];    // معرفات السيارات المنتظرة للخروج
    this.aisleHolder = null;
    this.lastGrant = 'enter';
    this.gates = {
      entry: { key: 'entry', name: 'بوابة الدخول', openness: 0, target: 0, mode: 'auto', passable: false, needed: false, inZone: false },
      exit:  { key: 'exit',  name: 'بوابة الخروج', openness: 0, target: 0, mode: 'auto', passable: false, needed: false, inZone: false },
    };
    this.time = 0; this.entered = 0; this.exited = 0;
    this.autoTraffic = false; this.autoTimer = 3.0; this._lastColor = null;
    this.reset(false);
  }
  emit(kind, msg) { if (this.onEvent) this.onEvent(kind, msg); }
  slotById(id) { return this.slots.find((s) => s.id === id) || null; }
  carById(id) { return this.cars.find((c) => c.id === id) || null; }
  freeSlots() { return this.slots.filter((s) => s.state === 'FREE'); }
  _pickColor() {
    const pal = CONFIG.CAR_COLORS;
    let c = pal[Math.floor(Math.random() * pal.length)], guard = 0;
    while (this._lastColor === c && guard++ < 12) c = pal[Math.floor(Math.random() * pal.length)];
    this._lastColor = c;
    return c;
  }
  reset(seed) {
    for (const s of this.slots) { s.state = 'FREE'; s.carId = null; }
    this.cars = []; this.queue = []; this.exitQueue = [];
    this.aisleHolder = null; this.lastGrant = 'enter';
    for (const k of ['entry', 'exit']) {
      const g = this.gates[k];
      g.openness = g.target = 0; g.mode = 'auto';
      g.passable = g.needed = g.inZone = false;
    }
    this.time = this.entered = this.exited = 0;
    this.autoTimer = 3.0;
    if (seed) this.seedDemo(seed === true ? 4 : seed);
    this.emit('info', 'تمت إعادة تشغيل المحاكاة');
  }
  seedDemo(n) {
    const free = this.freeSlots();
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [free[i], free[j]] = [free[j], free[i]];
    }
    const count = Math.min(n, free.length);
    for (let i = 0; i < count; i++) {
      const slot = free[i];
      const car = new Car(slot.x, slot.z, -slot.sign * Math.PI / 2, this._pickColor());
      car.state = 'PARKED'; car.slotId = slot.id; car.enteredCounted = true;
      slot.state = 'OCCUPIED'; slot.carId = car.id;
      this.cars.push(car);
    }
    this.entered += count;
  }

  /* إضافة سيارة: حجز مكان فاضي (محدد أو عشوائي) ودخولها الطابور */
  addCar(slotId) {
    const free = this.freeSlots();
    if (!free.length) { this.emit('toast', 'الجراج ممتلئ — مفيش أماكن فاضية'); return null; }
    if (this.queue.length >= CONFIG.QUEUE_MAX) { this.emit('toast', 'الطابور خارج البوابة ممتلئ'); return null; }
    let slot;
    if (slotId) {
      slot = this.slots.find((s) => s.id === slotId && s.state === 'FREE');
      if (!slot) { this.emit('toast', 'المكان ده مش متاح'); return null; }
    } else slot = free[Math.floor(Math.random() * free.length)];
    const idx = this.queue.length;
    const car = new Car(CONFIG.QUEUE_FRONT_X - idx * CONFIG.QUEUE_SPACING - CONFIG.QUEUE_SPAWN_OFFSET, 0, 0, this._pickColor());
    car.queueIndex = idx; car.slotId = slot.id;
    slot.state = 'RESERVED'; slot.carId = car.id;
    this.cars.push(car); this.queue.push(car.id);
    this.emit('enter', 'سيارة #' + car.id + ' وصلت واتحجز لها المكان ' + slot.id);
    return car;
  }
  requestExit(car) {
    if (!car || car.state !== 'PARKED') return false;
    car.state = 'WAIT_EXIT'; this.exitQueue.push(car.id);
    this.emit('info', 'سيارة #' + car.id + ' طلبت الخروج من ' + car.slotId);
    return true;
  }
  removeRandomCar() {
    const parked = this.cars.filter((c) => c.state === 'PARKED');
    if (!parked.length) {
      this.emit('toast', this.cars.some((c) => c.state === 'WAIT_EXIT')
        ? 'فيه سيارات بالفعل في انتظار الخروج' : 'مفيش سيارات مركونة عشان تخرج');
      return null;
    }
    const car = parked[Math.floor(Math.random() * parked.length)];
    this.requestExit(car);
    return car;
  }
  exitAll() {
    const parked = this.cars.filter((c) => c.state === 'PARKED');
    if (!parked.length) {
      this.emit('toast', this.cars.some((c) => c.state === 'WAIT_EXIT')
        ? 'كل السيارات بالفعل في انتظار الخروج' : 'مفيش سيارات مركونة');
      return 0;
    }
    parked.forEach((c) => this.requestExit(c));
    return parked.length;
  }
  setGateMode(which, mode) {
    const g = this.gates[which];
    if (!g || g.mode === mode) return;
    g.mode = mode;
    const label = mode === 'auto' ? 'تلقائي' : mode === 'open' ? 'فتح يدوي' : 'قفل يدوي';
    this.emit('gate', g.name + ': ' + label);
  }
  gateStatus(g) {
    if (g.openness > 0.97) return 'open';
    if (g.openness < 0.03) return 'closed';
    return g.target > g.openness ? 'opening' : 'closing';
  }
  _gateTarget(g, needed, inZone) {
    if (g.mode === 'open') return 1;
    if (g.mode === 'closed') return inZone ? 1 : 0;   // القفل اليدوي يفتح للسيارة الموجودة داخل المنطقة
    return (needed || inZone) ? 1 : 0;
  }
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const entry = this.gates.entry, exit = this.gates.exit;
    this.queue.forEach((id, i) => { const c = this.carById(id); if (c) c.queueIndex = i; });
    if (this.aisleHolder === null) this._tryGrant();   // أولوية الممر لسيارة واحدة

    // احتياج البوابات حسب المواضع الحالية
    let needEntry = false, zoneEntry = false, needExit = false, zoneExit = false;
    for (const c of this.cars) {
      if (c.state === 'ENTERING') {
        if (c.x < CONFIG.ENTRY_CLEAR_X) needEntry = true;
        if (c.x > -20.8 && c.x < -15.2) zoneEntry = true;
      } else if (c.state === 'EXITING') {
        if (c.x > 9.0) needExit = true;
        if (c.x > 15.2 && c.x < 20.9) zoneExit = true;
      }
    }
    entry.needed = needEntry; entry.inZone = zoneEntry;
    exit.needed = needExit; exit.inZone = zoneExit;
    entry.target = this._gateTarget(entry, needEntry, zoneEntry);
    exit.target = this._gateTarget(exit, needExit, zoneExit);
    for (const g of [entry, exit]) {
      g.openness = g.openness < g.target ? Math.min(g.target, g.openness + 1.45 * dt)
                                         : Math.max(g.target, g.openness - 1.45 * dt);
      g.passable = g.openness > 0.8;
    }
    for (const c of this.cars) {
      switch (c.state) {
        case 'QUEUED': c.updateQueued(dt, this); break;
        case 'ENTERING': c.updateEntering(dt, this); break;
        case 'PARKED': case 'WAIT_EXIT': c.parkedTime += dt; break;
        case 'EXITING': c.updateExiting(dt, this); break;
      }
    }

    // عدادات الدخول/الخروج وتحرير الممر
    for (const c of this.cars) {
      if (!c.enteredCounted && c.state !== 'QUEUED' && c.x > CONFIG.ENTRY_CLEAR_X) {
        c.enteredCounted = true; this.entered++;
        this.emit('enter', 'سيارة #' + c.id + ' دخلت الجراج');
      }
      if (!c.exitedCounted && c.state === 'EXITING' && c.x > CONFIG.EXIT_CLEAR_X) {
        c.exitedCounted = true; this.exited++;
        this.emit('exit', 'سيارة #' + c.id + ' خرجت من الجراج');
      }
      if (this.aisleHolder === c.id && c.state === 'EXITING' && c.x > CONFIG.EXIT_CLEAR_X) this.aisleHolder = null;
    }
    if (this.cars.some((c) => c.state === 'GONE')) this.cars = this.cars.filter((c) => c.state !== 'GONE');

    // حركة تلقائية: وصول ومغادرة حسب توفر الأماكن
    if (this.autoTraffic) {
      this.autoTimer -= dt;
      if (this.autoTimer <= 0) {
        const free = this.freeSlots();
        const parked = this.cars.filter((c) => c.state === 'PARKED' && c.parkedTime > 5);
        const canAdd = free.length > 0 && this.queue.length < CONFIG.QUEUE_MAX;
        if (canAdd && (Math.random() < 0.62 || parked.length === 0)) this.addCar();
        else if (parked.length) this.requestExit(parked[Math.floor(Math.random() * parked.length)]);
        this.autoTimer = 2.4 + Math.random() * 2.6;
      }
    }
  }

  /* منح الممر لسيارة واحدة: تبادل أدوار بين الدخول والخروج */
  _tryGrant() {
    const exitId = this.exitQueue.find((id) => { const c = this.carById(id); return c && c.state === 'WAIT_EXIT'; });
    const enterId = this.queue.length ? this.queue[0] : null;
    if (exitId == null && enterId == null) return;
    const pick = exitId != null && enterId != null ? (this.lastGrant === 'enter' ? 'exit' : 'enter') : (exitId != null ? 'exit' : 'enter');
    if (pick === 'exit') {
      const car = this.carById(exitId);
      this.exitQueue.shift();
      const slot = car.slotId ? this.slotById(car.slotId) : null, slotId = car.slotId;
      car.startExit(this);
      if (slot) { slot.state = 'FREE'; slot.carId = null; }
      car.slotId = null; this.aisleHolder = car.id; this.lastGrant = 'exit';
      this.emit('info', 'سيارة #' + car.id + ' بدأت تخرج من المكان ' + slotId);
      return;
    }
    const car = this.carById(enterId);
    if (!car) { this.queue.shift(); return; }
    if (car.x < CONFIG.QUEUE_FRONT_X - 1.0) return;   // لازم توصل لصدر الطابور
    this.queue.shift();
    const slotId = car.slotId;
    car.startEntry(this);
    this.aisleHolder = car.id; this.lastGrant = 'enter';
    this.emit('info', 'سيارة #' + car.id + ' مسموح لها بالدخول → المكان ' + slotId);
  }
  onCarParked(car) {
    const slot = this.slotById(car.slotId);
    if (slot) { slot.state = 'OCCUPIED'; slot.carId = car.id; }
    if (this.aisleHolder === car.id) this.aisleHolder = null;
    this.emit('park', 'سيارة #' + car.id + ' ركنت في المكان ' + car.slotId);
  }
  stats() {
    let free = 0, reserved = 0, occupied = 0;
    for (const s of this.slots) {
      if (s.state === 'FREE') free++;
      else if (s.state === 'RESERVED') reserved++;
      else occupied++;
    }
    let inside = 0, queued = 0, waitingExit = 0, exiting = 0;
    for (const c of this.cars) {
      if (c.state === 'QUEUED') queued++;
      else if (c.state === 'WAIT_EXIT') { waitingExit++; inside++; }
      else if (c.state === 'EXITING') { exiting++; if (c.x < CONFIG.GARAGE_HALF_X + 0.2) inside++; }
      else if ((c.state === 'PARKED' || c.state === 'ENTERING') && c.x > -CONFIG.GARAGE_HALF_X + 0.6) inside++;
    }
    return {
      total: this.slots.length, free, reserved, occupied, inside, queued, waitingExit, exiting,
      entered: this.entered, exited: this.exited,
      pct: this.slots.length ? occupied / this.slots.length : 0, holder: this.aisleHolder,
    };
  }
}
