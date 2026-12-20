// 不需安裝任何套件：node server.js
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const { handle } = require("./public/logic.js");
const PORT = process.env.PORT || 3000;
const PASS = process.env.ADMIN_PASSWORD || "";
const DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const FILE = path.join(DIR, "state.json");
fs.mkdirSync(DIR, { recursive: true });
const base = JSON.parse(fs.readFileSync(path.join(__dirname, "store.json"), "utf8"));
const saved = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};
// 店家資料與分類以 store.json 為準；菜單與訂單以後台存檔為準
const state = { ...base, menu: saved.menu || base.menu, orders: saved.orders || [], paused: !!saved.paused };
const save = () => {
  fs.writeFileSync(FILE + ".tmp", JSON.stringify({ menu: state.menu, orders: state.orders, paused: state.paused }));
  fs.renameSync(FILE + ".tmp", FILE);
};
const newId = () => crypto.randomBytes(9).toString("hex");
const sessions = new Map();
let fails = [];
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
const files = { "/": "index.html", "/admin": "index.html", "/logic.js": "logic.js" };

http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  const send = (code, data, extra) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
    res.end(JSON.stringify(data));
  };
  if (!url.startsWith("/api/")) {
    const f = files[url];
    if (!f || req.method !== "GET") { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": (f.endsWith(".js") ? "text/javascript" : "text/html") + "; charset=utf-8", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff" });
    return fs.createReadStream(path.join(__dirname, "public", f)).pipe(res);
  }
  const chunks = []; let size = 0;
  req.on("data", (c) => { size += c.length; if (size > 20000) req.destroy(); else chunks.push(c); });
  req.on("end", () => {
    let body = {};
    try { if (size) body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(400, { error: "格式錯誤" }); }
    const now = Date.now();
    if (url === "/api/login" && req.method === "POST") {
      if (!PASS) return send(503, { error: "尚未設定 ADMIN_PASSWORD，後台未啟用" });
      fails = fails.filter((t) => now - t < 600e3);
      if (fails.length >= 10) return send(429, { error: "錯誤次數過多，請 10 分鐘後再試" });
      if (!crypto.timingSafeEqual(hash(body && body.password), hash(PASS))) { fails.push(now); return send(401, { error: "密碼不正確" }); }
      const t = crypto.randomBytes(24).toString("hex");
      sessions.set(t, now + 12 * 3600e3);
      const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
      return send(200, {}, { "Set-Cookie": `sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}` });
    }
    for (const [t, exp] of sessions) if (exp <= now) sessions.delete(t); // 清掉過期的登入
    const sid = (/(?:^|;\s*)sid=([0-9a-f]+)/.exec(req.headers.cookie || "") || [])[1];
    const admin = (sessions.get(sid) || 0) > now;
    // 任何一筆請求出錯都只回 500，不讓整個伺服器當掉（當掉重啟在免費方案會把訂單清空）
    try {
      const r = handle(state, req.method, url, body, admin, now, newId);
      if (req.method === "POST" && r.status === 200) save();
      send(r.status, r.data);
    } catch (e) {
      console.error("request failed:", req.method, url, e && e.stack || e);
      send(500, { error: "系統忙碌，請稍後再試" });
    }
  });
}).listen(PORT, () => console.log("http://localhost:" + PORT));
