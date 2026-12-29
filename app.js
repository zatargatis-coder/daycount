"use strict";

/* 倒數 v1.2.0 — PecoFence 網頁外掛 / 手機網頁（同一份程式）
   上方常駐小月曆速查（點日期填進輸入列），下面一行一個項目。
   直接打字新增、日期可省略；沒有日期的項目從建立那天起算。
   打勾＝完成，停止倒數並收起（右上「✓ N」可查閱）。
   日期一律完整顯示 YYYY-MM-DD。

   資料：
   - 一律先存在本機 localStorage（斷網也能看、能改）
   - 若設定了 GitHub 存取權杖，就與私有倉庫的 items.json 雙向同步
     （手機與電腦看到同一份清單；以每筆的更新時間 u 判斷誰較新） */

/* ---------------- 語系 ---------------- */

var I18N = {
  "zh-TW": {
    ph: "＋ 名稱 日期（日期可省略）按 Enter",
    empty: "還沒有項目，在上面打一個名字就好",
    started: "今天開始",
    passed: "已 ",
    days: " 天",
    left: "還有 ",
    today: "就是今天",
    overdue: "已過 ",
    done: "已完成",
    noDate: "＋日期",
    dueToday: "今天到期：",
    dueTomorrow: "明天：",
    sepDone: "已完成的項目"
  },
  "en": {
    ph: "+ name  date (optional)  then Enter",
    empty: "No items yet — type a name above",
    started: "started today",
    passed: "",
    days: " d",
    left: "",
    today: "today",
    overdue: "overdue ",
    done: "done",
    noDate: "+date",
    dueToday: "due today: ",
    dueTomorrow: "tomorrow: ",
    sepDone: "completed"
  }
};

var T = pickTexts();

function pickTexts() {
  var lang = (typeof pf !== "undefined" && pf && pf.lang) || "zh-TW";
  return I18N[lang] || I18N[String(lang).split("-")[0]] || I18N["zh-TW"];
}

/* ---------------- 日期工具 ---------------- */

function pad2(n) { return (n < 10 ? "0" : "") + n; }
function iso(y, m, d) { return y + "-" + pad2(m) + "-" + pad2(d); }

function todayParts() {
  var n = new Date();
  return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() };
}
function todayIso() { var t = todayParts(); return iso(t.y, t.m, t.d); }
function shiftIso(isoStr, days) {
  var p = isoStr.split("-");
  var dt = new Date(+p[0], +p[1] - 1, +p[2] + days);
  return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

function diffDays(aIso, bIso) {
  var a = aIso.split("-"), b = bIso.split("-");
  var ua = Date.UTC(+a[0], +a[1] - 1, +a[2]);
  var ub = Date.UTC(+b[0], +b[1] - 1, +b[2]);
  return Math.round((ub - ua) / 86400000);
}

function makeIso(y, m, d) {
  if (!(y >= 1900 && y <= 2200) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return null;
  var dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return iso(y, m, d);
}

function normText(s) {
  return String(s == null ? "" : s)
    .replace(/[\uFF10-\uFF19]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .replace(/[／‧・]/g, "/").replace(/[．。]/g, ".").replace(/[－—–]/g, "-")
    .replace(/　/g, " ").replace(/＋/g, "+").replace(/[\uFF0D]/g, "-");
}

/* 只有月日：先算今年；若那天已經過去超過 60 天，就當明年 */
function mdIso(t, m, d) {
  var cur = makeIso(t.y, m, d);
  if (!cur) return null;
  if (diffDays(cur, iso(t.y, t.m, t.d)) > 60) {
    var nxt = makeIso(t.y + 1, m, d);
    if (nxt) return nxt;
  }
  return cur;
}

var REL = {
  "今天": 0, "今日": 0, "明天": 1, "明日": 1, "後天": 2, "后天": 2, "大後天": 3, "大后天": 3,
  "today": 0, "tomorrow": 1
};

function parseDate(token) {
  var s = normText(token).trim().toLowerCase();
  if (!s) return null;
  var t = todayParts(), m, n;

  if (REL[s] !== undefined) return shiftIso(todayIso(), REL[s]);

  if ((m = /^\+?(\d{1,3})\s*(天|日|週|周|d|days?|w|weeks?)$/.exec(s)) || (m = /^\+(\d{1,3})$/.exec(s))) {
    n = +m[1];
    if (/週|周|w/.test(m[2] || "")) n *= 7;
    return shiftIso(todayIso(), n);
  }
  if ((m = /^-(\d{1,3})\s*(天|日|週|周|d|days?|w|weeks?)?$/.exec(s))) {
    n = +m[1];
    if (/週|周|w/.test(m[2] || "")) n *= 7;
    return shiftIso(todayIso(), -n);
  }
  if ((m = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(s))) return makeIso(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) {
    var r = makeIso(+m[1], +m[2], +m[3]);
    if (r) return r;
  }
  if ((m = /^(\d{1,2})[-/.月](\d{1,2})日?$/.exec(s))) return mdIso(t, +m[1], +m[2]);
  if ((m = /^(\d{2})(\d{2})$/.exec(s))) return mdIso(t, +m[1], +m[2]);
  if ((m = /^(\d{4})$/.exec(s))) return makeIso(+m[1], 1, 1);
  return null;
}

var GLUED = [
  /^(.*?)(\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)$/,
  /^(.*?)(\d{1,2}[-/.月]\d{1,2}日?)$/,
  /^(.*?)(明天|明日|後天|后天|大後天|今天|今日)$/
];

function parseEntry(raw) {
  var s = normText(raw).replace(/\s+/g, " ").trim();
  if (!s) return null;

  var name = s, dateStr = "", m;

  if (/[|｜]/.test(s)) {
    var cut = s.lastIndexOf("|") > s.lastIndexOf("｜") ? s.lastIndexOf("|") : s.lastIndexOf("｜");
    name = s.slice(0, cut).trim();
    dateStr = s.slice(cut + 1).trim();
  } else {
    var toks = s.split(" ");
    if (toks.length > 1) {
      if (parseDate(toks[toks.length - 1])) {
        dateStr = toks.pop();
        name = toks.join(" ");
      } else if (parseDate(toks[0])) {
        dateStr = toks.shift();
        name = toks.join(" ");
      }
    }
    if (!dateStr) {
      for (var i = 0; i < GLUED.length; i++) {
        m = GLUED[i].exec(s);
        if (m && m[1].trim() && parseDate(m[2])) {
          name = m[1].trim();
          dateStr = m[2];
          break;
        }
      }
      if (!dateStr) {
        m = /^(.*?[^\d])(\d{2})(\d{2})$/.exec(s);
        if (m && m[1].trim() && parseDate(m[2] + m[3])) {
          name = m[1].trim();
          dateStr = m[2] + m[3];
        }
      }
    }
  }

  var date = dateStr ? parseDate(dateStr) : null;
  if (!name) name = date ? dateStr : s;
  if (!date && dateStr) return null;
  name = name.replace(/\s+/g, " ").trim();
  if (!name) return null;
  return { name: name.slice(0, 60), date: date };
}

/* ---------------- 狀態 ---------------- */

var items = [];
var remindSent = {};        /* { on: "YYYY-MM-DD", before: "YYYY-MM-DD" } */
var showDone = false;

function nowMs() { return Date.now(); }

function storageKey() {
  var id = (typeof pf !== "undefined" && pf && pf.fence) ? String(pf.fence.id) : "default";
  return "daycount:" + id;
}

function normItem(it) {
  if (!it || !it.name) return null;
  return {
    id: String(it.id || ("i" + Math.random().toString(36).slice(2))),
    name: String(it.name),
    date: it.date ? String(it.date) : null,
    created: it.created ? String(it.created) : todayIso(),
    done: !!it.done,
    doneAt: it.doneAt ? String(it.doneAt) : null,
    u: it.u ? +it.u : 0,
    del: !!it.del
  };
}

function loadState() {
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey()) || "null"); } catch (e) { saved = null; }
  items = [];
  remindSent = (saved && saved.remindSent) || {};
  if (saved && Object.prototype.toString.call(saved.items) === "[object Array]") {
    saved.items.forEach(function (it) {
      var n = normItem(it);
      if (!n) return;
      if (!n.u) {
        var t = Date.parse(n.created + "T00:00:00");
        n.u = isNaN(t) ? 1 : t;
      }
      items.push(n);
    });
  }
}

/* 只寫本機（不觸發上傳） */
function saveLocal() {
  try {
    localStorage.setItem(storageKey(), JSON.stringify({ v: 3, items: items, remindSent: remindSent }));
  } catch (e) {}
}

/* 寫本機 + 排程上傳 */
function saveState() {
  saveLocal();
  schedulePush();
}

function addItem(name, date) {
  items.push({
    id: "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: name,
    date: date || null,
    created: todayIso(),
    done: false,
    doneAt: null,
    u: nowMs(),
    del: false
  });
  saveState();
  renderAll();
}

/* ---------------- 顯示：日期與天數 ---------------- */

function daysOf(it) {
  if (it.done) return { text: T.done, cls: "green" };
  var today = todayIso();
  if (!it.date) {
    var n0 = diffDays(it.created, today);
    if (n0 <= 0) return { text: T.started, cls: "purple" };
    return { text: T.passed + n0 + T.days, cls: "purple" };
  }
  var n = diffDays(today, it.date);
  if (n > 0) return { text: T.left + n + T.days, cls: n <= 3 ? "red" : (n <= 7 ? "orange" : "blue") };
  if (n === 0) return { text: T.today, cls: "red" };
  return { text: T.overdue + (-n) + T.days, cls: "gray" };
}

function fmtDate(d) { return d ? d : ""; }

/* 未完成：未來最近 → 已過期 → 沒有日期；已完成：最近完成的在上面 */
function sorted() {
  var today = todayIso();
  var future = [], past = [], none = [], done = [];
  items.forEach(function (it) {
    if (it.del) return;
    if (it.done) { done.push(it); return; }
    if (!it.date) none.push(it);
    else if (it.date >= today) future.push(it);
    else past.push(it);
  });
  future.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  past.sort(function (a, b) { return a.date > b.date ? -1 : (a.date < b.date ? 1 : 0); });
  none.sort(function (a, b) { return a.created < b.created ? -1 : (a.created > b.created ? 1 : 0); });
  done.sort(function (a, b) { return (a.doneAt || "") > (b.doneAt || "") ? -1 : 1; });
  return { active: future.concat(past, none), done: done };
}

var listEl = document.getElementById("list");
var emptyEl = document.getElementById("empty");
var addEl = document.getElementById("addInput");
var remindEl = document.getElementById("remind");
var doneToggle = document.getElementById("doneToggle");

function makeRow(it) {
  var row = document.createElement("div");
  row.className = "row" + (it.done ? " done" : "");

  var chk = document.createElement("span");
  chk.className = "chk";
  chk.textContent = "✓";
  chk.title = it.done ? "取消完成，恢復倒數" : "打勾：完成，停止倒數";
  chk.addEventListener("click", function () {
    it.done = !it.done;
    it.doneAt = it.done ? todayIso() : null;
    it.u = nowMs();
    saveState();
    renderAll();
  });

  var name = document.createElement("span");
  name.className = "name";
  name.textContent = it.name;
  name.title = it.name;

  var date = document.createElement("span");
  date.className = "date" + (it.date ? "" : " none");
  date.textContent = it.date ? fmtDate(it.date) : T.noDate;
  date.title = it.date ? it.date + "（點一下改日期）" : "點一下加日期";

  var days = document.createElement("span");
  var d = daysOf(it);
  days.className = "days " + d.cls;
  days.textContent = d.text;

  var del = document.createElement("button");
  del.className = "del";
  del.type = "button";
  del.textContent = "✕";
  del.title = "刪除";

  name.addEventListener("click", function () { if (!it.done) editName(row, it, name); });
  date.addEventListener("click", function () { editDate(row, it, date); });
  del.addEventListener("click", function () {
    it.del = true;
    it.u = nowMs();
    saveState();
    renderAll();
  });

  row.appendChild(chk);
  row.appendChild(name);
  row.appendChild(date);
  row.appendChild(days);
  row.appendChild(del);
  return row;
}

function renderList() {
  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
  var s = sorted();
  s.active.forEach(function (it) { listEl.appendChild(makeRow(it)); });

  if (showDone && s.done.length) {
    var sep = document.createElement("div");
    sep.className = "sep";
    sep.textContent = T.sepDone + "（" + s.done.length + "）";
    listEl.appendChild(sep);
    s.done.forEach(function (it) { listEl.appendChild(makeRow(it)); });
  }

  var total = s.active.length + (showDone ? s.done.length : 0);
  emptyEl.className = total ? "hide" : "";

  doneToggle.textContent = s.done.length ? "✓ " + s.done.length : "";
  doneToggle.className = (s.done.length ? "" : "hide") + (showDone ? " on" : "");
}

function renderAll() {
  renderCal();
  renderList();
  renderRemind();
  addEl.placeholder = T.ph;
  emptyEl.textContent = T.empty;
}

/* ---------------- 原地編輯 ---------------- */

function editName(row, it, span) {
  var input = document.createElement("input");
  input.className = "editor";
  input.type = "text";
  input.value = it.name;
  input.spellcheck = false;
  row.replaceChild(input, span);
  input.focus();
  try { input.setSelectionRange(0, input.value.length); } catch (e) {}

  var done = false;
  function commit(keep) {
    if (done) return;
    done = true;
    var v = input.value.replace(/\s+/g, " ").trim();
    if (keep && v && v !== it.name) { it.name = v.slice(0, 60); it.u = nowMs(); saveState(); }
    renderAll();
  }
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); commit(true); }
    else if (e.key === "Escape") { e.preventDefault(); commit(false); }
  });
  input.addEventListener("blur", function () { commit(true); });
}

function editDate(row, it, span) {
  var input = document.createElement("input");
  input.className = "editor";
  input.type = "text";
  input.value = it.date ? it.date : "";
  input.placeholder = "2027-01-27 / 1225 / 明天 / +30";
  input.spellcheck = false;
  row.replaceChild(input, span);
  input.focus();
  try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}

  var done = false;
  function commit(keep) {
    if (done) return;
    done = true;
    if (keep) {
      var raw = normText(input.value).trim();
      if (!raw) { if (it.date) { it.date = null; it.u = nowMs(); saveState(); } }
      else {
        var nd = parseDate(raw);
        if (nd) { if (nd !== it.date) { it.date = nd; it.u = nowMs(); saveState(); } }
        else { input.classList.add("bad"); done = false; return; }
      }
    }
    renderAll();
  }
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); commit(true); }
    else if (e.key === "Escape") { e.preventDefault(); commit(false); }
  });
  input.addEventListener("blur", function () { commit(true); });
}

/* ---------------- 新增 ---------------- */

addEl.addEventListener("keydown", function (e) {
  if (e.key === "Escape") { addEl.value = ""; addEl.blur(); return; }
  if (e.key !== "Enter") return;
  e.preventDefault();
  submitAdd();
});

var addBtn = document.getElementById("addBtn");
if (addBtn) {
  addBtn.addEventListener("click", function () {
    if (!addEl.value.trim()) { addEl.focus(); return; }
    submitAdd();
  });
}

function submitAdd() {
  var raw = addEl.value;
  if (!raw.trim()) return;

  var ok = 0, bad = 0;
  raw.split(/\r?\n/).forEach(function (line) {
    if (!line.trim()) return;
    var r = parseEntry(line);
    if (!r) { bad++; return; }
    items.push({
      id: "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: r.name,
      date: r.date,
      created: todayIso(),
      done: false,
      doneAt: null,
      u: nowMs(),
      del: false
    });
    ok++;
  });

  if (ok) {
    saveState();
    addEl.value = "";
    addEl.classList.remove("bad");
    showDone = false;
    renderAll();
    listEl.scrollTop = 0;
    addEl.focus();
  }
  if (bad) {
    addEl.classList.add("bad");
    window.setTimeout(function () { addEl.classList.remove("bad"); }, 900);
  }
}

addEl.addEventListener("paste", function (e) {
  var txt = (e.clipboardData || window.clipboardData).getData("text");
  if (txt && /\n/.test(txt)) {
    e.preventDefault();
    addEl.value = txt;
    submitAdd();
  }
});

/* ---------------- 小月曆 ---------------- */

var calY, calM;
var calTitle = document.getElementById("calTitle");
var calGrid = document.getElementById("calGrid");

function calStart() {
  var t = todayParts();
  calY = t.y; calM = t.m;
}

function markDates() {
  var set = {};
  items.forEach(function (it) {
    if (!it.del && !it.done && it.date) set[it.date] = 1;
  });
  return set;
}

function renderCal() {
  calTitle.textContent = calY + "年" + calM + "月";
  while (calGrid.firstChild) calGrid.removeChild(calGrid.firstChild);

  var dows = ["日", "一", "二", "三", "四", "五", "六"];
  dows.forEach(function (w, i) {
    var c = document.createElement("div");
    c.className = "calDow";
    c.textContent = w;
    calGrid.appendChild(c);
  });

  var first = new Date(calY, calM - 1, 1);
  var lead = first.getDay();
  var total = new Date(calY, calM, 0).getDate();
  var marked = markDates();
  var t = todayParts();

  for (var i = 0; i < lead; i++) {
    var b = document.createElement("div");
    b.className = "calDay blank";
    calGrid.appendChild(b);
  }

  for (var d = 1; d <= total; d++) {
    var cell = document.createElement("div");
    var isToday = (t.y === calY && t.m === calM && t.d === d);
    var dayIso = iso(calY, calM, d);
    cell.className = "calDay"
      + (isToday ? " today" : "")
      + (((lead + d - 1) % 7) === 0 ? " sun" : "")
      + (marked[dayIso] ? " has" : "");
    cell.textContent = String(d);
    cell.title = dayIso + "（點一下填進輸入列）";
    (function (isoStr) {
      cell.addEventListener("click", function () { putDate(isoStr); });
    })(dayIso);
    calGrid.appendChild(cell);
  }

  /* 補滿最後一列，避免格子被拉高 */
  var cells = lead + total;
  var rest = (7 - (cells % 7)) % 7;
  for (var j = 0; j < rest; j++) {
    var e = document.createElement("div");
    e.className = "calDay blank";
    calGrid.appendChild(e);
  }
}

/* 點月曆：把日期放進輸入列。輸入列裡已經有日期就「換掉」，不會多接一個。 */
function putDate(isoStr) {
  var v = addEl.value.replace(/\s+/g, " ").trim();
  var had = /(\d{4}-\d{2}-\d{2})/;

  if (!v) {
    addEl.value = isoStr + " ";
  } else if (had.test(v)) {
    addEl.value = v.replace(had, isoStr).replace(/\s+/g, " ").trim() + " ";
  } else {
    /* 只有名稱：接在後面（解析器前後都認得） */
    addEl.value = v + " " + isoStr + " ";
  }

  addEl.classList.remove("bad");
  addEl.focus();
  try { addEl.setSelectionRange(addEl.value.length, addEl.value.length); } catch (e) {}
}

document.getElementById("calPrev").addEventListener("click", function () {
  calM--;
  if (calM < 1) { calM = 12; calY--; }
  renderCal();
});
document.getElementById("calNext").addEventListener("click", function () {
  calM++;
  if (calM > 12) { calM = 1; calY++; }
  renderCal();
});
document.getElementById("calToday").addEventListener("click", function () {
  calStart();
  renderCal();
});
doneToggle.addEventListener("click", function () {
  showDone = !showDone;
  renderList();
});

/* ---------------- 到期提示 ---------------- */

function dueLists() {
  var t = todayIso(), tm = shiftIso(t, 1);
  var todayArr = [], tmArr = [];
  items.forEach(function (it) {
    if (it.del || it.done || !it.date) return;
    if (it.date === t) todayArr.push(it.name);
    else if (it.date === tm) tmArr.push(it.name);
  });
  return { today: todayArr, tomorrow: tmArr };
}

function renderRemind() {
  var d = dueLists();
  var parts = [];
  if (d.today.length) parts.push("<b>" + T.dueToday + "</b>" + d.today.join("、"));
  if (d.tomorrow.length) parts.push("<b>" + T.dueTomorrow + "</b>" + d.tomorrow.join("、"));
  if (!parts.length) {
    remindEl.className = "";
    remindEl.innerHTML = "";
    return;
  }
  remindEl.className = "on";
  remindEl.innerHTML = parts.join("<br>");
}

/* 桌面通知（WebView2 會由 PecoFence 顯示成卡片）；做不到就只留圍欄裡的提示列 */
function notify(title, body) {
  try {
    if (typeof Notification === "undefined") return;
    if (Notification.permission === "granted") {
      new Notification(title, { body: body, tag: "daycount-" + title });
    } else if (Notification.permission !== "denied") {
      Notification.requestPermission().then(function (p) {
        if (p === "granted") new Notification(title, { body: body, tag: "daycount-" + title });
      }, function () {});
    }
  } catch (e) {}
}

function fireReminders() {
  var t = todayIso(), tm = shiftIso(t, 1);
  var d = dueLists();
  var changed = false;
  var sent = remindSent || (remindSent = {});

  if (d.tomorrow.length && sent.before !== t) {
    sent.before = t;
    changed = true;
    notify("明天到期", d.tomorrow.join("、"));
  }
  if (d.today.length && sent.on !== t) {
    sent.on = t;
    changed = true;
    notify("今天到期", d.today.join("、"));
  }
  if (changed) saveState();
}

/* ---------------- 字級 A－ / A＋ ---------------- */

var FS_KEY = "daycount:font";
var FS_MIN = 11, FS_MAX = 26;
var fontSize = 14;

function defaultFont() {
  var w = window.innerWidth || 400;
  if (w >= 520) return 14;      /* 桌面上圍欄 */
  if (w >= 400) return 16;
  return 17;                    /* 手機 */
}

function setFont(px) {
  fontSize = Math.min(FS_MAX, Math.max(FS_MIN, px));
  document.documentElement.style.setProperty("--fs", fontSize + "px");
  try { localStorage.setItem(FS_KEY, String(fontSize)); } catch (e) {}
}

function loadFont() {
  var v = 0;
  try { v = parseInt(localStorage.getItem(FS_KEY) || "", 10); } catch (e) { v = 0; }
  if (!(v >= FS_MIN && v <= FS_MAX)) v = defaultFont();
  fontSize = v;
  document.documentElement.style.setProperty("--fs", v + "px");
}

var fsMinusEl = document.getElementById("fsMinus");
var fsPlusEl = document.getElementById("fsPlus");
if (fsMinusEl) fsMinusEl.addEventListener("click", function () { setFont(fontSize - 1); });
if (fsPlusEl) fsPlusEl.addEventListener("click", function () { setFont(fontSize + 1); });

/* ---------------- 主題 / 換日 ---------------- */

function applyTheme() {
  var t = (typeof pf !== "undefined" && pf && pf.theme) === "dark" ? "dark" : "light";
  document.body.dataset.theme = t;
}

var midnightTimer = 0;
function armMidnight() {
  if (midnightTimer) window.clearTimeout(midnightTimer);
  var n = new Date();
  var next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 5);
  var ms = Math.max(5000, next.getTime() - n.getTime());
  midnightTimer = window.setTimeout(function () {
    calStart();
    renderAll();
    fireReminders();
    armMidnight();
  }, ms);
}

/* ================= 雲端同步（GitHub 私有倉庫） ================= */

var SYNC_KEY = "daycount:sync";
var SYNC_REPO = "zatargatis-coder/daycount-data";
var SYNC_PATH = "items.json";

var syncCfg = { token: "" };
var syncStatus = "off";      /* off | syncing | ok | err */
var syncNote = "";
var syncBusy = false;
var pushTimer = 0;
var pollTimer = 0;

function loadSyncCfg() {
  var s = null;
  try { s = JSON.parse(localStorage.getItem(SYNC_KEY) || "null"); } catch (e) { s = null; }
  syncCfg = { token: (s && s.token) ? String(s.token) : "" };
}
function saveSyncCfg() {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); } catch (e) {}
}
function syncOn() { return !!syncCfg.token; }

function b64enc(str) {
  var bytes = new TextEncoder().encode(str);
  var bin = "", i;
  for (i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(bin);
}
function b64dec(b64) {
  var bin = atob(String(b64 || "").replace(/\s+/g, ""));
  var bytes = new Uint8Array(bin.length), i;
  for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function ghUrl() {
  return "https://api.github.com/repos/" + SYNC_REPO + "/contents/" + SYNC_PATH;
}
function ghHeaders() {
  return {
    "Authorization": "Bearer " + syncCfg.token,
    "Accept": "application/vnd.github+json"
  };
}

function ghPull() {
  return fetch(ghUrl() + "?ref=main&t=" + nowMs(), { headers: ghHeaders(), cache: "no-store" })
    .then(function (r) {
      if (r.status === 404) return { sha: null, data: null };
      if (!r.ok) throw new Error("GitHub " + r.status);
      return r.json().then(function (j) {
        var d = null;
        try { d = JSON.parse(b64dec(j.content) || "null"); } catch (e) { d = null; }
        return { sha: j.sha || null, data: d };
      });
    });
}

function ghPush(data, sha) {
  var body = {
    message: "sync " + new Date().toISOString(),
    content: b64enc(JSON.stringify(data))
  };
  if (sha) body.sha = sha;
  var h = ghHeaders();
  h["Content-Type"] = "application/json";
  return fetch(ghUrl(), { method: "PUT", headers: h, body: JSON.stringify(body) })
    .then(function (r) {
      if (r.status === 409 || r.status === 422) throw new Error("conflict");
      if (!r.ok) throw new Error("GitHub " + r.status);
      return r.json();
    });
}

function mergeRemind(a, b) {
  var out = {};
  var ka = Object.keys(a || {}), kb = Object.keys(b || {}), i, k;
  for (i = 0; i < ka.length; i++) out[ka[i]] = a[ka[i]];
  for (i = 0; i < kb.length; i++) {
    k = kb[i];
    if (!out[k] || String(b[k]) > String(out[k])) out[k] = b[k];
  }
  return out;
}

function mergeItems(localArr, remoteArr) {
  var map = {}, order = [], i, it;
  for (i = 0; i < localArr.length; i++) {
    it = localArr[i];
    if (!it || !it.id) continue;
    if (!map[it.id]) order.push(it.id);
    map[it.id] = it;
  }
  for (i = 0; i < (remoteArr || []).length; i++) {
    it = normItem(remoteArr[i]);
    if (!it) continue;
    var cur = map[it.id];
    if (!cur) { order.push(it.id); map[it.id] = it; }
    else if ((it.u || 0) > (cur.u || 0)) map[it.id] = it;
  }
  /* 超過 45 天的墓碑不再保留 */
  var cut = nowMs() - 45 * 86400000;
  var out = [];
  for (i = 0; i < order.length; i++) {
    var x = map[order[i]];
    if (x.del && (x.u || 0) < cut) continue;
    out.push(x);
  }
  return out;
}

function setSyncStatus(s, note) {
  syncStatus = s;
  syncNote = note || "";
  var b = document.getElementById("syncBtn");
  if (b) {
    b.className = "nav sync " + s;
    b.title = s === "off" ? "同步：未設定（點一下設定）"
      : s === "syncing" ? "同步中…"
      : s === "ok" ? "已同步" + (syncNote ? "（" + syncNote + "）" : "")
      : "同步失敗：" + syncNote;
  }
  setBanner();
}

/* 清單上方的提示條：沒鑰匙 / 同步失敗時提醒，點一下就開設定 */
function setBanner() {
  var el = document.getElementById("banner");
  if (!el) return;
  var hasToken = !!(syncCfg && syncCfg.token);
  if (!hasToken) {
    el.className = "";
    el.textContent = "尚未開啟同步：這台裝置要先貼一次鑰匙 → 點這裡";
  } else if (syncStatus === "err") {
    el.className = "err";
    el.textContent = "同步失敗：" + (syncNote || "請檢查網路或權杖") + " → 點這裡";
  } else {
    el.className = "hide";
    el.textContent = "";
  }
}

function syncNow() {
  if (!syncOn() || syncBusy) return;
  syncBusy = true;
  setSyncStatus("syncing");

  var remote = null;
  ghPull().then(function (res) {
    remote = res;
    if (!res.data) {
      /* 遠端還沒有檔案：把本機的推上去 */
      return ghPush({ v: 3, items: items, remindSent: remindSent }, null)
        .then(function () { return true; });
    }
    var before = JSON.stringify(items) + JSON.stringify(remindSent);
    items = mergeItems(items, res.data.items || []);
    remindSent = mergeRemind(remindSent, res.data.remindSent || {});
    var after = JSON.stringify(items) + JSON.stringify(remindSent);
    saveLocal();

    var remoteStr = JSON.stringify(res.data.items || []) + JSON.stringify(res.data.remindSent || {});
    if (after !== remoteStr) {
      return ghPush({ v: 3, items: items, remindSent: remindSent }, res.sha).then(function () { return true; });
    }
    return before !== after;
  }).then(function (changed) {
    setSyncStatus("ok", "");
    if (changed) renderAll();
  }).catch(function (e) {
    var msg = (e && e.message) ? e.message : "失敗";
    if (msg === "conflict") schedulePush(800);
    setSyncStatus("err", msg);
  }).then(function () {
    syncBusy = false;
  });
}

function schedulePush(delay) {
  if (!syncOn()) return;
  if (pushTimer) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(function () {
    pushTimer = 0;
    syncNow();
  }, delay || 1200);
}

function armPoll() {
  if (pollTimer) window.clearInterval(pollTimer);
  pollTimer = window.setInterval(function () {
    if (document.hidden) return;
    if (document.activeElement === addEl && addEl.value.trim()) return;
    syncNow();
  }, 30000);
}

document.addEventListener("visibilitychange", function () {
  if (!document.hidden) syncNow();
});

/* ---- 同步設定面板 ---- */

var gateEl = document.getElementById("gate");
var gateTokenEl = document.getElementById("gateToken");
var gateMsgEl = document.getElementById("gateMsg");

function openGate() {
  if (!gateEl) return;
  if (gateTokenEl) gateTokenEl.value = syncCfg.token;
  if (gateMsgEl) gateMsgEl.textContent = "";
  gateEl.className = "";
  if (gateTokenEl) gateTokenEl.focus();
}
function closeGate() {
  if (gateEl) gateEl.className = "hide";
}

var syncBtnEl = document.getElementById("syncBtn");
if (syncBtnEl) syncBtnEl.addEventListener("click", function (e) {
  e.preventDefault();
  openGate();
});

var bannerEl = document.getElementById("banner");
if (bannerEl) bannerEl.addEventListener("click", function (e) {
  e.preventDefault();
  openGate();
});
var gateCloseEl = document.getElementById("gateClose");
if (gateCloseEl) gateCloseEl.addEventListener("click", closeGate);
var gateSaveEl = document.getElementById("gateSave");
if (gateSaveEl) gateSaveEl.addEventListener("click", function () {
  var v = gateTokenEl ? gateTokenEl.value.trim() : "";
  syncCfg.token = v;
  saveSyncCfg();
  if (!v) {
    setSyncStatus("off");
    if (gateMsgEl) gateMsgEl.textContent = "已清除，只用這台裝置。";
    return;
  }
  if (gateMsgEl) gateMsgEl.textContent = "正在測試連線…";
  setSyncStatus("syncing");
  ghPull().then(function () {
    if (gateMsgEl) gateMsgEl.textContent = "連線成功，開始同步。";
    closeGate();
    syncNow();
  }).catch(function (e) {
    if (gateMsgEl) gateMsgEl.textContent = "連線失敗：" + ((e && e.message) || "請檢查權杖");
    setSyncStatus("err", (e && e.message) || "連線失敗");
  });
});

/* ================= 啟動 ================= */

if (typeof pf !== "undefined" && pf && typeof pf.on === "function") {
  try {
    pf.on("theme", applyTheme);
    pf.on("lang", function () { T = pickTexts(); applyTheme(); renderAll(); });
  } catch (e) {}
}

applyTheme();
loadFont();
calStart();
loadSyncCfg();
loadState();
renderAll();
fireReminders();
armMidnight();
setSyncStatus(syncOn() ? "ok" : "off");
if (syncOn()) {
  syncNow();
  armPoll();
} else {
  setSyncStatus("off");
}
addEl.focus();
