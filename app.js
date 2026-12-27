const $ = (id) => document.getElementById(id);
const fmt = (n, d = 2) => n.toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (a, b) => ((b - a) / a) * 100;
const signed = (p) => `${p >= 0 ? "▲" : "▼"} %${fmt(Math.abs(p))}`;
const series = () => (cur === "btc" ? btc : data);
const digits = (d) => (cur === "btc" ? 0 : d);
const day = (s) => new Date(s + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });

let data = null; // [{date, usd, eur}]
let btc = null; // [{date, btc}], TL
let cur = "usd", days = 30, points = [];

function load() {
  try { data = JSON.parse(localStorage.getItem("kur")); } catch { data = null; }
  try { btc = JSON.parse(localStorage.getItem("btc")); } catch { btc = null; }
}

async function fetchBitcoin() {
  try {
    const res = await fetch("https://data-api.binance.vision/api/v3/klines?symbol=BTCTRY&interval=1d&limit=370", { cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(res.status);
    const list = (await res.json()).map((k) => ({ date: new Date(k[0]).toISOString().slice(0, 10), btc: Number(k[4]) })).filter((r) => r.btc > 0);
    if (list.length < 2) throw new Error("veri yok");
    btc = list;
    try { localStorage.setItem("btc", JSON.stringify(btc)); } catch {}
    return true;
  } catch {
    return false;
  }
}

let btcOk = true, fiatOk = true;

async function fetchRates() {
  $("reload").classList.add("spin");
  const bitcoin = fetchBitcoin().then((ok) => { btcOk = ok; render(); });
  fiatOk = true;
  try {
    const start = new Date(Date.now() - 370 * 864e5).toISOString().slice(0, 10);
    const res = await fetch(`https://api.frankfurter.dev/v1/${start}..?base=USD&symbols=TRY,EUR`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(res.status);
    const json = await res.json();
    const list = Object.keys(json.rates).sort().map((date) => {
      const r = json.rates[date];
      return { date, usd: r.TRY, eur: r.TRY / r.EUR };
    }).filter((r) => r.usd > 0 && r.eur > 0);
    if (list.length < 2) throw new Error("veri yok");
    data = list;
    try { localStorage.setItem("kur", JSON.stringify(data)); } catch {}
  } catch {
    fiatOk = false;
  }
  render();
  await bitcoin;
  $("reload").classList.remove("spin");
}

function render() {
  convert();
  const all = series();
  const ok = cur === "btc" ? btcOk : fiatOk;
  if (!all) {
    $("status").textContent = ok ? "Yükleniyor…" : "Kur alınamadı, tekrar deneyin";
    $("pair").textContent = "1 " + cur.toUpperCase();
    for (const id of ["price", "change", "min", "max", "period"]) $(id).textContent = "—";
    $("change").className = $("period").className = "";
    $("chart").innerHTML = "";
    points = [];
    return;
  }
  const last = all[all.length - 1], prev = all[all.length - 2];
  const from = new Date(last.date).getTime() - days * 864e5;
  points = all.filter((r) => new Date(r.date).getTime() >= from);
  if (points.length < 2) points = all.slice(-2);
  const values = points.map((r) => r[cur]);
  const period = pct(values[0], values[values.length - 1]);
  $("status").textContent = ok ? "Son veri: " + day(last.date) : "Bağlantı yok, kayıtlı kur gösteriliyor";
  showPoint(last, pct(prev[cur], last[cur]), "günlük");
  $("min").textContent = fmt(Math.min(...values), digits(2));
  $("max").textContent = fmt(Math.max(...values), digits(2));
  $("period").textContent = signed(period);
  $("period").className = period >= 0 ? "up" : "down";
  draw(values);
}

function showPoint(point, change, note) {
  $("pair").textContent = `1 ${cur.toUpperCase()} · ${day(point.date)}`;
  $("price").textContent = "₺" + fmt(point[cur], digits(4));
  $("change").textContent = `${signed(change)} ${note}`;
  $("change").className = change >= 0 ? "up" : "down";
}

let W = 360, H = 190;
let xs = [], ys = [];

function draw(values) {
  W = $("chart").clientWidth || 360;
  H = $("chart").clientHeight || 190;
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  xs = values.map((_, i) => 6 + (i * (W - 12)) / (values.length - 1));
  ys = values.map((v) => H - 14 - ((v - min) / span) * (H - 30));
  const line = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)} ${ys[i].toFixed(1)}`).join("");
  const n = xs.length - 1;
  const grid = [0, 1, 2, 3, 4].map((i) => 16 + (i * (H - 30)) / 4).map((y) => `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.06)"/>`).join("");
  $("chart").setAttribute("viewBox", `0 0 ${W} ${H}`);
  $("chart").setAttribute("preserveAspectRatio", "none");
  $("chart").innerHTML = `<defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--a);stop-opacity:.45"/><stop offset="1" style="stop-color:var(--a);stop-opacity:0"/></linearGradient></defs>${grid}
    <path d="${line}L${xs[n]} ${H}L${xs[0]} ${H}Z" fill="url(#fill)"/>
    <path d="${line}" fill="none" style="stroke:var(--a)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <line id="cursor" y1="0" y2="${H}" stroke="rgba(255,255,255,.35)" x1="${xs[n]}" x2="${xs[n]}" opacity="0"/>
    <circle id="dot" r="5" fill="#fff" style="stroke:var(--a)" stroke-width="3" cx="${xs[n]}" cy="${ys[n]}"/>`;
}

function scrub(e) {
  if (!points.length) return;
  const box = $("chart").getBoundingClientRect();
  const x = ((e.clientX - box.left) / box.width) * W;
  let i = Math.round(((x - 6) / (W - 12)) * (points.length - 1));
  i = Math.max(0, Math.min(points.length - 1, i));
  for (const [k, v] of [["x1", xs[i]], ["x2", xs[i]], ["opacity", 1]]) $("cursor").setAttribute(k, v);
  $("dot").setAttribute("cx", xs[i]);
  $("dot").setAttribute("cy", ys[i]);
  showPoint(points[i], pct(points[0][cur], points[i][cur]), "dönem başından");
}

function parseAmount(text) {
  let s = text.replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return s === "" ? NaN : Number(s);
}

function convert() {
  const amount = parseAmount($("amount").value);
  const inTry = {
    try: 1,
    usd: data?.[data.length - 1].usd,
    eur: data?.[data.length - 1].eur,
    btc: btc?.[btc.length - 1].btc,
  };
  const to = $("to").value;
  const value = (amount * inTry[$("from").value]) / inTry[to];
  if (!Number.isFinite(value)) { $("result").value = ""; return; }
  $("result").value = to === "btc" ? value.toLocaleString("tr-TR", { maximumFractionDigits: 8 }) : fmt(value);
}

function select(button, group) {
  document.querySelectorAll(group + " button").forEach((b) => b.classList.toggle("on", b === button));
}

document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
  cur = b.dataset.cur;
  document.body.className = cur;
  select(b, ".tabs");
  if ($("from").value !== "try") $("from").value = cur;
  else $("to").value = cur;
  render();
}));
document.querySelectorAll(".ranges button").forEach((b) => b.addEventListener("click", () => {
  days = Number(b.dataset.days);
  select(b, ".ranges");
  render();
}));
window.addEventListener("resize", render);
$("chart").addEventListener("pointerdown", scrub);
$("chart").addEventListener("pointermove", scrub);
["pointerup", "pointerleave", "pointercancel"].forEach((t) => $("chart").addEventListener(t, render));
$("amount").addEventListener("input", convert);
$("from").addEventListener("change", convert);
$("to").addEventListener("change", convert);
$("swap").addEventListener("click", () => {
  [$("from").value, $("to").value] = [$("to").value, $("from").value];
  convert();
});
$("clear").addEventListener("click", () => {
  $("amount").value = "";
  convert();
  $("amount").focus();
});
$("reload").addEventListener("click", fetchRates);
document.addEventListener("visibilitychange", () => { if (!document.hidden) fetchRates(); });

load();
render();
fetchRates();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
