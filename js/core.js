/* ============================================================
 * 保卫羊村·怀旧服  —  核心工具 & 地图模型
 * ============================================================ */
(function (global) {
  'use strict';
  const SV = global.SV = global.SV || {};
  const D = global.SVD;
  SV.D = D;

  /* ---------- 随机数 ---------- */
  function RNG(seed) { this.s = (seed >>> 0) || 123456789; }
  RNG.prototype.next = function () {
    let t = (this.s += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  RNG.prototype.range = function (a, b) { return a + (b - a) * this.next(); };
  RNG.prototype.int = function (a, b) { return Math.floor(this.range(a, b + 1)); };
  RNG.prototype.pick = function (arr) { return arr[Math.floor(this.next() * arr.length)]; };
  RNG.prototype.chance = function (p) { return this.next() < p; };
  SV.RNG = RNG;
  SV.rand = new RNG((Date.now() ^ 0x9e3779b9) >>> 0);

  /* ---------- 小工具 ---------- */
  SV.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  SV.dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  SV.fmt = function (n) {
    n = Math.floor(n);
    const neg = n < 0; if (neg) n = -n;
    let s;
    if (n >= 1e8) s = (n / 1e8).toFixed(n >= 1e9 ? 1 : 2).replace(/\.?0+$/, '') + '亿';
    else if (n >= 1e4) s = (n / 1e4).toFixed(n >= 1e5 ? 1 : 2).replace(/\.?0+$/, '') + '万';
    else s = String(n);
    return (neg ? '-' : '') + s;
  };
  SV.fmtFull = n => Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  SV.fmtTime = function (sec) {
    sec = Math.max(0, Math.ceil(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(s).padStart(2, '0');
  };
  SV.hash2 = function (x, y, seed) {
    let h = (x * 374761393 + y * 668265263 + (seed || 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  /* ---------- 常量 ---------- */
  SV.GEM_TIERS = ['碎片', '晶体', '宝石', '精华', '强化'];
  SV.GEM_COLORS = D.gems;                       // hong lv huang zi lan hei
  SV.TOWER_ORDER = ['sentry', 'scatter', 'cannon', 'pulse', 'inlay'];
  SV.TOWER_ICON = { sentry: '🏹', scatter: '💥', cannon: '💣', pulse: '🌀', inlay: '💎' };
  SV.SPEED_MULT = 2;                            // 攻速倍率（与论坛工具"默认2"对齐）
  SV.CELL_SPEED = 1 / 36;                       // 数据移速 → 格/秒
  /* 原作的格子不是正方形：实机录像里墙/塔的间距实测 x≈65、y≈50（原作素材坐标），
     与 gameUI_landform.swf 的 FloorGridAllow（69×53.6）同比例。渲染按这个比例摆格子，
     原作地图底图里烘好的羊村/出怪台才能和格子对上。 */
  SV.CELL_W = 65; SV.CELL_H = 50; SV.CELL_AR = SV.CELL_H / SV.CELL_W;
  SV.WAVE_LABEL = { '0.8': '小菜一碟', '0.9': '轻而易举', '1': '势均力敌', '1.1': '有惊无险', '1.2': '稍有难度', '1.3': '困难重重' };

  /* ---------- 地图分组/主题 ---------- */
  const THEME_BY_NAME = {
    '巴罗村': 'grass', '比丘村': 'grass', '卡西村': 'grass', '呼噜噜村': 'river', '安蒂亚村': 'desert', '菲洛克村': 'canyon',
    '凯奇镇': 'grass', '艾伊尔村': 'ruins', '拉帕斯村': 'desert', '沃夫沼泽': 'swamp', '麦恩矿山': 'mine',
    '埃特纳村': 'volcano', '雷尼尔村': 'volcano', '拉卡维村': 'volcano', '坦克尔村': 'canyon', '莫诺雷村': 'snow',
    '奥兹玛村': 'snow', '西利村': 'snow', '塔特村': 'snow', '苏兰德城': 'snow', '赤火地带': 'volcano', '烈焰熔炉': 'volcano',
    '银蛇之巅': 'snow', '特洛伊岛': 'beach', '钓鱼岛': 'beach', '齿轮工厂': 'factory', '虎克工厂': 'factory',
    '斯蒂尔镇': 'factory', '拉瓦锡镇': 'factory', '佛里特镇': 'factory', '斯贝斯镇': 'factory', '泰威尔镇': 'factory',
    '泰勒斯镇': 'factory', '克勒蒙村': 'factory', '鲁姆车间': 'factory', '弗兰克镇': 'factory', '生命森林': 'forest',
    '防线': 'town', '香树镇': 'forest', '远古冰川': 'snow', '缠怨谷': 'volcano', '金沙桥': 'desert', '楼兰城': 'desert',
    '梨花冰场': 'snow', '凌绽雪原': 'snow', '枫威瀑布': 'river'
  };
  SV.CHAPTER_NAMES = { 1: '第一大陆 · 青青草原', 2: '第二大陆 · 烈焰雪域', 3: '第三大陆 · 机械工业', 4: '第四大陆 · 防线要塞' };

  /* ---------- 狼定义 ---------- */
  SV.wolfDef = function (id) {
    const w = D.wolves[id];
    if (!w) return null;
    if (!w._d) {
      w._d = true;
      w.id = id;
      w.speed = w.spd * SV.CELL_SPEED;
      w.res = w.res || {};
      w.sk = w.sk || {};
      w.fixed = (w.b === 0 && w.c === 0);
      w.boss = w.fixed || w.pop >= 99;
      w.size = SV.clamp(Math.sqrt((w.w * w.h) / (600 * 750)), 0.55, 1.9);
      if (/自爆/.test(w.n)) w.sk.burst = 1;
      if (/护士|奶妈/.test(w.n)) w.sk.heal = 1;
    }
    return w;
  };
  SV.wolfHP = function (id, L, diff) {
    const w = SV.wolfDef(id);
    return Math.max(1, Math.floor((w.a + L * (w.b + L * w.c)) * diff));
  };

  /* ---------- 地图模型 ---------- */
  const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  SV.DIRS8 = DIRS8;
  const BELT = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };

  function MapModel(idx) {
    const def = D.maps[idx];
    this.idx = idx; this.def = def; this.name = def.n;
    this.cols = def.c; this.rows = def.r;
    this.theme = THEME_BY_NAME[def.n] || 'grass';
    const n = this.cols * this.rows;
    this.type = new Uint8Array(n);
    this.feat = new Array(n).fill(null);
    this.belt = new Array(n).fill(null);
    this.teleId = new Int8Array(n);
    this.spawns = []; this.goals = [];
    this.springs = new Set(def.spring || []);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const i = r * this.cols + c;
      const t = +def.g[r][c];
      this.type[i] = t;
      const key = r + '_' + c;
      if (def.feat[key]) this.feat[i] = def.feat[key];
      if (def.belt[key]) this.belt[i] = BELT[def.belt[key]];
      if (def.tele[key] != null) this.teleId[i] = def.tele[key];
      if (t === 2) this.spawns.push(i);
      if (t === 3) this.goals.push(i);
    }
    // 出口/入口方位提示（用于绘制箭头）
    this.labels = {};
    for (const k in def.lab) { const [r, c] = k.split('_').map(Number); this.labels[r * this.cols + c] = def.lab[k]; }
    // 传送门
    this.teleIn = {}; this.teleOut = {};
    for (let i = 0; i < n; i++) {
      if (this.type[i] === 4) (this.teleIn[this.teleId[i]] = this.teleIn[this.teleId[i]] || []).push(i);
      if (this.type[i] === 5) (this.teleOut[this.teleId[i]] = this.teleOut[this.teleId[i]] || []).push(i);
    }
    // 连通片：火山 / 反应炉 / 核电厂
    this.hazards = [];
    const seen = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const f = this.feat[i];
      if (!f || seen[i]) continue;
      let kind = null;
      if (f === '火山') kind = 'volcano'; else if (f === '反应炉') kind = 'reactor'; else if (f === '核电厂') kind = 'nuclear';
      if (!kind) continue;
      const cells = []; const st = [i]; seen[i] = 1;
      while (st.length) {
        const u = st.pop(); cells.push(u);
        const ux = u % this.cols, uy = (u / this.cols) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = ux + dx, y = uy + dy;
          if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) continue;
          const j = y * this.cols + x;
          if (!seen[j] && this.feat[j] === f) { seen[j] = 1; st.push(j); }
        }
      }
      const big = cells.length >= 6;
      this.hazards.push({
        kind, cells, big,
        period: kind === 'volcano' ? (big ? 10 : 7) : kind === 'reactor' ? 10 : 4,
        t: 2 + (this.hazards.length % 5) * 0.7, flash: 0
      });
    }
    this.hasHazard = this.hazards.length > 0;
  }
  MapModel.prototype.inb = function (x, y) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows; };
  // 格子本身是否可走（不含建筑）
  MapModel.prototype.walkableBase = function (i) {
    const t = this.type[i]; return t === 1 || t === 2 || t === 3 || t === 4 || t === 5 || t === 7;
  };
  MapModel.prototype.buildableBase = function (i) {
    const t = this.type[i]; return t === 1 || t === 6;
  };
  SV.MapModel = MapModel;

  /* ---------- 寻路（Dijkstra 流场）---------- */
  // occ: 数组，非 null 且 blocking 的格子不可走
  SV.computeField = function (map, blockedFn) {
    const n = map.cols * map.rows, cols = map.cols, rows = map.rows;
    const dist = new Float32Array(n).fill(Infinity);
    const nxt = new Int16Array(n).fill(-1);
    const walk = new Uint8Array(n);
    for (let i = 0; i < n; i++) walk[i] = map.walkableBase(i) && !blockedFn(i) ? 1 : 0;
    // 简易 Dijkstra（小图，用数组当优先队列）
    const open = [];
    for (const g of map.goals) { dist[g] = 0; open.push(g); }
    const inq = new Uint8Array(n);
    for (const g of map.goals) inq[g] = 1;
    while (open.length) {
      // 取最小
      let bi = 0, bd = dist[open[0]];
      for (let k = 1; k < open.length; k++) { const dd = dist[open[k]]; if (dd < bd) { bd = dd; bi = k; } }
      const u = open[bi]; open[bi] = open[open.length - 1]; open.pop(); inq[u] = 0;
      const ux = u % cols, uy = (u / cols) | 0;
      for (let k = 0; k < 8; k++) {
        const dx = DIRS8[k][0], dy = DIRS8[k][1];
        const x = ux + dx, y = uy + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const v = y * cols + x;
        if (!walk[v]) continue;
        if (dx !== 0 && dy !== 0) { // 不允许穿墙角
          if (!walk[uy * cols + x] || !walk[y * cols + ux]) continue;
        }
        const nd = bd + (dx !== 0 && dy !== 0 ? 1.4142 : 1);
        if (nd < dist[v] - 1e-6) { dist[v] = nd; if (!inq[v]) { inq[v] = 1; open.push(v); } }
      }
      // 传送：u 是出口 → 松弛同 id 的入口
      if (map.type[u] === 5) {
        const ins = map.teleIn[map.teleId[u]] || [];
        for (const v of ins) { const nd = bd + 1; if (walk[v] && nd < dist[v] - 1e-6) { dist[v] = nd; if (!inq[v]) { inq[v] = 1; open.push(v); } } }
      }
    }
    // 生成下一跳
    for (let u = 0; u < n; u++) {
      if (!walk[u] || dist[u] === Infinity || dist[u] === 0) continue;
      if (map.type[u] === 4) { // 传送入口：下一跳为最近的出口
        const outs = map.teleOut[map.teleId[u]] || [];
        let best = -1, bd2 = Infinity;
        for (const o of outs) if (walk[o] && dist[o] < bd2) { bd2 = dist[o]; best = o; }
        if (best >= 0 && bd2 + 1 <= dist[u] + 1e-3) { nxt[u] = best; continue; }
      }
      const ux = u % cols, uy = (u / cols) | 0;
      let best = -1, bs = Infinity;
      for (let k = 0; k < 8; k++) {
        const dx = DIRS8[k][0], dy = DIRS8[k][1];
        const x = ux + dx, y = uy + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const v = y * cols + x;
        if (!walk[v]) continue;
        if (dx !== 0 && dy !== 0 && (!walk[uy * cols + x] || !walk[y * cols + ux])) continue;
        const s = dist[v] + (dx !== 0 && dy !== 0 ? 1.4142 : 1);
        if (s < bs - 1e-6) { bs = s; best = v; }
      }
      nxt[u] = best;
    }
    return { dist, nxt, walk };
  };

  /* ---------- 飞行狼的空中路线 ----------
   * 原作的飞行狼不是直线飞向羊村，而是在高度 1100 的「空中层」上按格子横竖飞（社区布阵工具按技能表 Fly_Z6
   * 整理的模型，见 tdsheep_swf/community/README.md「路线怎么算」）：
   *  · 每格的空中高度 = 地形 + 建筑，超过 1100 就飞不过去：贴着地图边缘的不可通行地形是外围高山（飞不过去），
   *    地图内部的矮障碍（200）直接飞过；火山 / 反应炉 / 核电厂飞不过去；特殊塔位垫高 400，
   *    上面放散弹 / 炮 / 镶嵌塔（750~800）就挡住飞狼，哨塔 600、波动塔 200、墙和雕像挡不住
   *  · 先取最短路（直飞与走传送阵取短的），再塑成游戏里的折线：拐 2~4 次、两次拐弯之间至少直飞 2 格，
   *    出狼口和村口在一条直线上时也会侧移一下再回来；一样长的几条里优先从塔多的地方飞、贴着出狼口→村口那条线
   *  · 每只飞狼在最好的几条里随机挑一条，所以不是每只都走同一条 */
  const AIR_H = 1100, AIR_PLATFORM = 400, AIR_BAND = 2;
  const TOWER_H = { sentry: 600, scatter: 800, cannon: 750, pulse: 200, inlay: 800 };
  const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  // 飞不过去的格子（1 = 挡住）
  SV.airBlocked = function (map, occ) {
    const cols = map.cols, rows = map.rows, n = cols * rows;
    if (!map._outer) {
      // 外围高山：与地图边缘 2 格宽的带子连成一片的不可通行地形（只在带子里往外扩，地图内部的细墙不算）
      const outer = new Uint8Array(n), q = [];
      const push = (x, y) => { if (x < 0 || y < 0 || x >= cols || y >= rows) return; const i = y * cols + x; if (outer[i] || map.type[i] !== 0) return; outer[i] = 1; q.push(i); };
      for (let d = 0; d <= AIR_BAND; d++) {
        for (let x = 0; x < cols; x++) { push(x, d); push(x, rows - 1 - d); }
        for (let y = 0; y < rows; y++) { push(d, y); push(cols - 1 - d, y); }
      }
      for (let k = 0; k < q.length; k++) {
        const x = q[k] % cols, y = (q[k] / cols) | 0;
        if (y <= AIR_BAND || x <= AIR_BAND || y >= rows - 1 - AIR_BAND || x >= cols - 1 - AIR_BAND) { push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
      }
      map._outer = outer;
    }
    const blocked = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const f = map.feat[i], o = occ && occ[i];
      if (map._outer[i] || f === '火山' || f === '反应炉' || f === '核电厂') blocked[i] = 1;
      else if (map.type[i] === 6 && o && o.kind === 'tower' && AIR_PLATFORM + (TOWER_H[o.type] || 600) > AIR_H) blocked[i] = 1;
    }
    return blocked;
  };

  // 到最近羊村入口的空中步数（横竖走）。tele = false：直飞，绕开传送入口；tele = true：踩上传送入口就被送到出口
  function airDist(map, blocked, tele) {
    const cols = map.cols, rows = map.rows, dist = new Float32Array(cols * rows).fill(Infinity), dq = [];
    for (const g of map.goals) { dist[g] = 0; dq.push(g); }
    while (dq.length) {
      const v = dq.shift(), d = dist[v];
      if (tele && map.type[v] === 5) {
        for (const a of map.teleIn[map.teleId[v]] || []) if (!blocked[a] && d < dist[a]) { dist[a] = d; dq.unshift(a); }
      }
      const vx = v % cols, vy = (v / cols) | 0;
      for (const [dx, dy] of DIRS4) {
        const x = vx + dx, y = vy + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const u = y * cols + x, t = map.type[u];
        if (blocked[u] || t === 3 || t === 4) continue;   // 传送入口只能从出口那边算过来（直飞时干脆绕开）
        if (d + 1 < dist[u]) { dist[u] = d + 1; dq.push(u); }
      }
    }
    return dist;
  }

  // 一条最短的格子路线（-1 表示在这里瞬移到下一格）
  function airCells(map, blocked, dist, tele, s, rng) {
    if (!isFinite(dist[s])) return null;
    const cols = map.cols, rows = map.rows, out = [s];
    let c = s;
    for (let guard = 0; dist[c] > 0 && guard < 4000; guard++) {
      if (tele && map.type[c] === 4) {
        const outs = (map.teleOut[map.teleId[c]] || []).filter(o => !blocked[o] && dist[o] === dist[c]);
        if (!outs.length) return null;
        c = rng.pick(outs); out.push(-1, c); continue;
      }
      const cx = c % cols, cy = (c / cols) | 0, nb = [];
      for (const [dx, dy] of DIRS4) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const u = y * cols + x;
        if (dist[u] === dist[c] - 1) nb.push(u);
      }
      if (!nb.length) return null;
      c = rng.pick(nb); out.push(c);
    }
    return out;
  }

  // S → T 的折线：状态 = 格子 + 朝向 + 这段飞了几格（够 runCap 就封顶）+ 拐了几次；按步数一层层搜，所以先找到的都是最短的
  function shapeSearch(map, ok, S, T, runCap, maxTurns) {
    const cols = map.cols, rows = map.rows, mod = maxTurns + 1;
    const key = (c, d, run, t) => ((c * 4 + d) * (runCap + 1) + run) * mod + t;
    const steps = new Map(), preds = new Map(), q = [], goal = [];
    const add = (c, d, run, t, from, st) => {
      const k = key(c, d, run, t), s0 = steps.get(k);
      if (s0 !== undefined) {
        const a = preds.get(k);
        if (s0 === st && from >= 0 && a.length < 3 && a.indexOf(from) < 0) a.push(from);   // 同样短的才留作备选
        return;
      }
      steps.set(k, st); preds.set(k, from >= 0 ? [from] : []); q.push(k);
      if (c === T) goal.push({ k, st, t });
    };
    const nbr = (c, d) => { const x = c % cols + DIRS4[d][0], y = ((c / cols) | 0) + DIRS4[d][1]; return x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x; };
    const cellOf = k => Math.floor(Math.floor(k / mod) / (runCap + 1) / 4);
    for (let d = 0; d < 4; d++) { const u = nbr(S, d); if (u >= 0 && ok(u)) add(u, d, 1, 0, -1, 1); }
    for (let h = 0; h < q.length; h++) {
      const k = q[h], t = k % mod, x = (k - t) / mod, run = x % (runCap + 1), x2 = (x - run) / (runCap + 1), d = x2 % 4, c = (x2 - d) / 4;
      if (c === T) continue;
      const st = steps.get(k);
      const u = nbr(c, d);
      if (u >= 0 && ok(u)) add(u, d, Math.min(runCap, run + 1), t, k, st + 1);
      if (run >= runCap && t < maxTurns) {                     // 拐弯：这一段要够长，也不许原路折回
        for (let d2 = 0; d2 < 4; d2++) {
          if (d2 === d || (DIRS4[d2][0] === -DIRS4[d][0] && DIRS4[d2][1] === -DIRS4[d][1])) continue;
          const v = nbr(c, d2);
          if (v >= 0 && ok(v)) add(v, d2, 1, t + 1, k, st + 1);
        }
      }
    }
    return { goal, preds, cellOf, S };
  }
  // 从搜索结果里挑几条：只要最短的，按拐弯次数的偏好（prefs 依次放宽）
  function shapePick(sr, prefs, limit, rng) {
    if (!sr.goal.length) return [];
    let best = Infinity;
    for (const g of sr.goal) best = Math.min(best, g.st);
    const short = sr.goal.filter(g => g.st === best);
    for (const pref of prefs) {
      const cands = short.filter(g => pref.indexOf(g.t) >= 0).sort((a, b) => a.t - b.t);
      if (!cands.length) continue;
      const out = [], seen = new Set();
      for (let i = 0; i < 40 && out.length < limit; i++) {
        let k = (i === 0 ? cands[0] : rng.pick(cands)).k;
        const rev = [];
        for (let guard = 0; guard < 4000; guard++) { rev.push(sr.cellOf(k)); const a = sr.preds.get(k); if (!a.length) break; k = rng.pick(a); }
        rev.push(sr.S); rev.reverse();
        const sig = rev.join(',');
        if (!seen.has(sig)) { seen.add(sig); out.push(rev); }
      }
      if (out.length) return out;
    }
    return [];
  }
  // 出狼口和村口在一条直线上：游戏里也会拐两次，侧移出去再回来
  function shapeArc(map, ok, S, T) {
    const cols = map.cols, sx = S % cols, sy = (S / cols) | 0, tx = T % cols, ty = (T / cols) | 0;
    const vert = sx === tx, mainLen = Math.abs(vert ? ty - sy : tx - sx);
    if (mainLen < 2) return [];
    const md = vert ? [0, Math.sign(ty - sy)] : [Math.sign(tx - sx), 0], side = vert ? [1, 0] : [0, 1];
    const found = [], seen = new Set();
    const walk = legs => {
      let x = sx, y = sy; const cells = [S];
      for (const [dx, dy, len] of legs) for (let k = 0; k < len; k++) {
        x += dx; y += dy;
        if (x < 0 || y < 0 || x >= cols || y >= map.rows) return;
        const c = y * cols + x; if (!ok(c)) return; cells.push(c);
      }
      if (x !== tx || y !== ty) return;
      const sig = cells.join(','); if (!seen.has(sig)) { seen.add(sig); found.push(cells); }
    };
    for (const sg of [1, -1]) {
      const sd = [side[0] * sg, side[1] * sg];
      // 游戏里最常见：先飞 1~2 格 → 侧移 1~2 格 → 长长一段 → 侧移回来 → 收尾
      for (const sl of [1, 2]) for (let a = 1; a <= 2 && a < mainLen; a++) for (let b = mainLen - a - 1; b >= 1; b--) {
        walk([[md[0], md[1], a], [sd[0], sd[1], sl], [md[0], md[1], b], [-sd[0], -sd[1], sl], [md[0], md[1], mainLen - a - b]]);
      }
      // 起点贴着墙时：一出来就侧移
      for (const sl of [2, 3]) for (let m1 = 2; m1 <= mainLen - 2; m1++) {
        walk([[sd[0], sd[1], sl], [md[0], md[1], m1], [-sd[0], -sd[1], sl], [md[0], md[1], mainLen - m1]]);
      }
    }
    return found;
  }
  // 一段直飞的路 → 拐 2~4 次的几条折线；迷宫图绕不开时先放宽拐弯次数，再放宽每段至少几格
  function shapeStair(map, ok, S, T, rng) {
    const cols = map.cols, sx = S % cols, sy = (S / cols) | 0, tx = T % cols, ty = (T / cols) | 0;
    if (Math.abs(tx - sx) + Math.abs(ty - sy) < 2) return [];
    if (sx === tx || sy === ty) { const arc = shapeArc(map, ok, S, T); if (arc.length) return arc; }
    const prefs = [[2, 3, 4], [0, 1], [5, 6]];
    let fallback = null;
    for (const [runCap, maxTurns] of [[2, 4], [2, 6], [2, 8], [1, 6], [1, 8], [1, 10], [1, 12]]) {
      const out = shapePick(shapeSearch(map, ok, S, T, runCap, maxTurns), prefs, 6, rng);
      if (out.length >= 3) return out;
      if (out.length && !fallback) fallback = out;
    }
    return fallback || [];
  }
  // 有传送阵的路线：每段只求尽量少拐弯
  function shapeSmooth(map, ok, S, T, rng) {
    for (const [runCap, maxTurns] of [[2, 6], [2, 8], [1, 12]]) {
      const few = shapePick(shapeSearch(map, ok, S, T, runCap, maxTurns), [[0, 1], [2, 3, 4], [5, 6, 7, 8]], 1, rng);
      if (few.length) return few[0];
    }
    return null;
  }
  // 几条候选按原作的偏好排：不许为了绕塔多飞，一样长时经过的塔越多越好（出狼口那半程更看重），贴着出狼口→村口那条直线
  function scoreRoutes(map, occ, list, rng) {
    const cols = map.cols, minLen = Math.min(...list.map(c => c.length));
    const tower = c => { const o = occ && occ[c]; return o && o.kind === 'tower'; };
    const scored = list.map(cells => {
      const n = cells.length, A = cells[0], B = cells[n - 1];
      const ax = A % cols, ay = (A / cols) | 0, bx = B % cols, by = (B / cols) | 0, dx = Math.sign(bx - ax), dy = Math.sign(by - ay);
      let all = 0, first = 0, dev = 0;
      cells.forEach((c, i) => {
        if (tower(c)) { all++; if (i < Math.max(2, n / 3)) first++; }
        const cx = c % cols, cy = (c / cols) | 0;
        dev = Math.max(dev, Math.abs((cx - ax) * dy - (cy - ay) * dx) / Math.max(1, Math.abs(dx) + Math.abs(dy)));
      });
      const devScore = dev <= 1.2 ? 1.6 : dev <= 2.2 ? 0.4 : -dev;
      return { cells, score: all + first * 1.5 + devScore - Math.max(0, n - minLen) * 3 + rng.next() * 0.5 };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 4).map(s => s.cells);
  }
  // 格子路线 → 拐点（pts[k].tp = 瞬移到这一点；rem[k] = 从这一点飞到终点还有多远）
  function toRoute(map, cells) {
    const cols = map.cols, raw = [];
    let tp = false;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k];
      if (c === -1) { tp = true; if (raw.length) raw[raw.length - 1].keep = true; continue; }
      raw.push({ x: c % cols + 0.5, y: ((c / cols) | 0) + 0.5, c, ci: k, tp, keep: tp });
      tp = false;
    }
    const pts = [];
    raw.forEach((p, i) => {
      const a = pts[pts.length - 1], b = raw[i + 1];
      if (a && b && !p.keep && !b.tp && ((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y))) return;   // 直线中间的点省掉
      pts.push(p);
    });
    const rem = new Array(pts.length).fill(0);
    for (let k = pts.length - 2; k >= 0; k--) rem[k] = rem[k + 1] + (pts[k + 1].tp ? 0 : Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].y - pts[k].y));
    return { pts, rem, cells };
  }

  // 一张图当前布阵下的空中层（建造 / 出售 / 搬迁后要重算）
  SV.airPlan = function (map, occ) {
    const blocked = SV.airBlocked(map, occ);
    return { blocked, dD: airDist(map, blocked, false), dT: airDist(map, blocked, true), cache: new Map() };
  };
  // 从格子 start 出发的几条候选飞行路线（好的在前）；飞不到村口返回 []
  SV.airRoutes = function (map, plan, occ, start, rng) {
    const { blocked, dD, dT } = plan;
    const tele = dT[start] < dD[start];
    const cells = airCells(map, blocked, tele ? dT : dD, tele, start, rng);
    if (!cells) return [];
    const segs = [[]];
    for (const c of cells) { if (c === -1) segs.push([]); else segs[segs.length - 1].push(c); }
    const okTo = T => c => c === T || (!blocked[c] && map.type[c] !== 3 && map.type[c] !== 4);
    let list;
    if (segs.length === 1) {
      const seg = segs[0];
      if (seg.length < 3) list = [seg];
      else {
        // 进村那一步不动（进村方向还是原来的），前面的塑成折线
        const head = seg.slice(0, -1), S = head[0], T = head[head.length - 1];
        list = shapeStair(map, okTo(T), S, T, rng).map(c => c.concat(seg[seg.length - 1]));
        if (!list.length) list = [seg];
        list = scoreRoutes(map, occ, list, rng);
      }
    } else {
      const joined = [];
      segs.forEach((seg, i) => {
        if (i) joined.push(-1);
        const S = seg[0], T = seg[seg.length - 1];
        joined.push(...(seg.length >= 3 && shapeSmooth(map, okTo(T), S, T, rng) || seg));
      });
      list = [joined];
    }
    return list.map(c => toRoute(map, c));
  };

  /* ---------- 存档辅助 ---------- */
  SV.store = {
    get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } }
  };
})(typeof window !== 'undefined' ? window : globalThis);
