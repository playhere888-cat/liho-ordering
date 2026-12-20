// 訂單規則：伺服器與預覽版共用同一份
(function (root) {
  const FLOW = ["新訂單", "製作中", "可取餐", "已完成", "已取消"];
  const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const tw = (ms) => new Date(ms + 8 * 3600e3); // 台北時間，用 getUTC* 讀取
  const mins = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  const bad = (msg, status) => ({ status: status || 400, data: { error: msg } });
  const ok = (data) => ({ status: 200, data });

  function openState(s, now) {
    const t = tw(now), m = t.getUTCHours() * 60 + t.getUTCMinutes();
    if (s.paused) return { open: false, text: "暫停接單" };
    if (s.shop.closedDays.includes(t.getUTCDay())) return { open: false, text: "今日公休" };
    if (m < mins(s.shop.open) || m >= mins(s.shop.close)) return { open: false, text: "非營業時間" };
    return { open: true, text: "營業中" };
  }

  // 單價：內用或外帶價，冰的另加
  const unit = (m, type, temp) => (type === "外帶" ? m.takeout : m.price) + (temp === "冰" ? m.ice || 0 : 0);
  const optsOf = (s, m) => m.optsFrom ? s.menu.filter((x) => m.optsFrom.includes(x.cat) && x.on).map((x) => x.name) : m.opts || [];
  function served(m, now) {
    if (!m.hours) return true;
    const t = tw(now), n = t.getUTCHours() * 60 + t.getUTCMinutes();
    return n >= mins(m.hours[0]) && n < mins(m.hours[1]);
  }
  // lines: [{m, temp, qty}]；people 為 0 代表同桌加點
  function quote(s, type, people, lines) {
    const sum = (a) => a.reduce((n, l) => n + unit(l.m, type, l.temp) * l.qty, 0);
    const beans = sum(lines.filter((l) => l.m.bean)), dine = type === "內用" && (people === 0 || lines.some((l) => !l.m.bean));
    const discount = dine ? Math.round(beans * (s.shop.beanOff || 0) / 100) : 0;
    return { subtotal: sum(lines), discount, total: sum(lines) - discount, drinks: lines.reduce((n, l) => n + (l.m.drink ? l.qty : 0), 0) };
  }

  function place(s, b, now, newId) {
    const st = openState(s, now);
    if (s.paused || (!s.demo && !st.open)) return bad(st.text + "，目前無法點餐");
    const type = b.type;
    if (type !== "內用" && type !== "外帶") return bad("請選擇內用或外帶");
    const table = str(b.table, 10), name = str(b.name, 20), tail = str(b.tail, 3);
    if (type === "內用" && !s.shop.tables.includes(table)) return bad("請選擇桌號");
    if (type === "外帶" && !name) return bad("請填寫稱呼");
    if (type === "外帶" && !/^\d{3}$/.test(tail)) return bad("請填寫手機末三碼");
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 40) return bad("還沒有選擇品項");
    const people = Number(b.people);
    if (type === "內用" && (b.people === "" || b.people == null || !Number.isInteger(people) || people < 0 || people > 20)) return bad("請選擇人數");
    const items = [], lines = [];
    for (const i of b.items) {
      const m = i && s.menu.find((x) => x.id === i.id);
      if (!m) return bad("有品項已下架，請重新選擇");
      if (!m.on) return bad("「" + m.name + "」剛剛售完了，請移除後再送出");
      if (!Number.isInteger(i.qty) || i.qty < 1 || i.qty > 20) return bad("數量不正確");
      if (m.temps.length && !m.temps.includes(i.temp)) return bad("請選擇「" + m.name + "」的冰熱");
      if (!served(m, now)) return bad("「" + m.name + "」供應時間為 " + m.hours.join("–"));
      const opts = optsOf(s, m);
      if ((opts.length || m.optsFrom) && !opts.includes(i.opt)) return bad("請重新選擇「" + m.name + "」的內容");
      const temp = m.temps.length ? i.temp : "";
      lines.push({ m, temp, qty: i.qty });
      items.push({ name: m.name, temp, opt: opts.length ? i.opt : "", bean: !!m.bean, qty: i.qty, price: unit(m, type, temp) });
    }
    const q = quote(s, type, people, lines);
    if (type === "內用" && q.drinks < people) return bad("低消每人一杯飲品，還差 " + (people - q.drinks) + " 杯");
    const day = tw(now).toISOString().slice(0, 10);
    const no = s.orders.reduce((n, o) => (o.day === day ? Math.max(n, o.no) : n), 0) + 1;
    const o = { id: newId(), no, day, at: now, type, table: type === "內用" ? table : "", name: type === "外帶" ? name : "",
      tail: type === "外帶" ? tail : "", note: str(b.note, 100), people: type === "內用" ? people : null, items, discount: q.discount, total: q.total, status: "新訂單" };
    s.orders.push(o);
    return ok(o);
  }

  function cleanItem(s, b) {
    const price = Number(b.price), takeout = Number(b.takeout), name = str(b.name, 40);
    if (!name) return "請填寫品名";
    if (![price, takeout].every((n) => Number.isInteger(n) && n >= 0 && n <= 100000)) return "價格請填整數";
    const ice = Number(b.ice || 0);
    if (!Number.isInteger(ice) || ice < 0 || ice > 1000) return "冰的加價請填整數";
    if (!s.categories.includes(b.cat)) return "請選擇分類";
    return { cat: b.cat, name, desc: str(b.desc, 60), price, takeout, temps: ["熱", "冰"].filter((t) => Array.isArray(b.temps) && b.temps.includes(t)), on: b.on !== false,
      en: str(b.en, 60), ice, drink: !!b.drink, bean: !!b.bean, opts: (Array.isArray(b.opts) ? b.opts : []).map((o) => str(o, 30)).filter(Boolean).slice(0, 20) };
  }

  function handle(s, method, path, b, admin, now, newId) {
    b = b && typeof b === "object" ? b : {};
    const p = path.split("/").filter(Boolean); // api, ...
    if (method === "GET" && path === "/api/menu")
      return ok({ demo: s.demo, shop: s.shop, categories: s.categories, menu: s.menu, state: openState(s, now) });
    if (method === "POST" && path === "/api/orders") return place(s, b, now, newId);
    if (method === "GET" && p[1] === "orders" && p[2]) {
      const o = s.orders.find((x) => x.id === p[2]);
      return o ? ok(o) : bad("找不到訂單", 404);
    }
    if (p[1] !== "admin") return bad("找不到", 404);
    if (!admin) return bad("請先登入", 401);
    if (method === "GET" && p[2] === "data") {
      const day = tw(now).toISOString().slice(0, 10);
      return ok({ orders: s.orders.filter((o) => o.day === day || !["已完成", "已取消"].includes(o.status)), paused: !!s.paused, day });
    }
    if (method === "POST" && p[2] === "pause") { s.paused = !!b.paused; return ok({}); }
    if (method === "POST" && p[2] === "status") {
      const o = s.orders.find((x) => x.id === b.id);
      if (!o || !FLOW.includes(b.status)) return bad("訂單資料不正確");
      o.status = b.status; return ok(o);
    }
    if (method === "POST" && p[2] === "toggle") {
      const m = s.menu.find((x) => x.id === b.id);
      if (!m) return bad("找不到品項", 404);
      m.on = !m.on; return ok(m);
    }
    if (method === "POST" && p[2] === "item") {
      const c = cleanItem(s, b);
      if (typeof c === "string") return bad(c);
      if (b.id) {
        const m = s.menu.find((x) => x.id === b.id);
        if (!m) return bad("找不到品項", 404);
        return ok(Object.assign(m, c));
      }
      c.id = newId(); s.menu.push(c); return ok(c);
    }
    if (method === "POST" && p[2] === "remove") { s.menu = s.menu.filter((x) => x.id !== b.id); return ok({}); }
    return bad("找不到", 404);
  }
  const api = { handle, openState, unit, optsOf, served, quote };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Logic = api;
})(this);
