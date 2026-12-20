const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pyRepr = l => "[" + l.map(x => "'" + x + "'").join(", ") + "]";
const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });

// ---------- Theme toggle ----------
const root = document.documentElement;
const paintTheme = () => {
  const button = $("themeBtn");
  const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
  button.textContent = nextTheme === "dark" ? "🌙" : "☀️";
  button.title = `Switch to ${nextTheme} theme`;
  button.setAttribute("aria-label", `Switch to ${nextTheme} theme`);
};
$("themeBtn").onclick = () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("theme", root.dataset.theme);
  paintTheme();
};
paintTheme();

// ---------- Floating background symbols ----------
const symbols = ["[ ]", "0", "1", "2", ":", "[:]", "3", "4"];
for (let i = 0; i < 16; i++) {
  const s = document.createElement("span");
  s.textContent = symbols[Math.floor(Math.random() * symbols.length)];
  s.style.left = Math.random() * 100 + "%";
  s.style.fontSize = 20 + Math.random() * 46 + "px";
  s.style.animationDuration = 12 + Math.random() * 18 + "s";
  s.style.animationDelay = -Math.random() * 20 + "s";
  $("bg").appendChild(s);
}

function makeCell(value, topText, cls) {
  const c = document.createElement("div");
  c.className = "cell " + (cls || "");
  const ix = document.createElement("div"); ix.className = "ix"; ix.textContent = topText;
  const b = document.createElement("div"); b.className = "box"; b.textContent = value;
  c.append(ix, b);
  return c;
}

// ---------- List basics page ----------
if ($("boxes")) {
  const say = (t, err) => { $("explain").textContent = t; $("explain").classList.toggle("err", !!err); };
  function render(list, cls = {}) {
    const wrap = $("boxes");
    wrap.innerHTML = "";
    if (!list.length) wrap.innerHTML = '<div class="empty">[ ]  empty list</div>';
    list.forEach((v, i) => {
      const c = document.createElement("div");
      c.className = "cell " + (cls[i] || "");
      const b = document.createElement("div"); b.className = "box"; b.textContent = v;
      const ix = document.createElement("div"); ix.className = "ix"; ix.textContent = i;
      c.append(b, ix);
      wrap.appendChild(c);
    });
    $("len").textContent = list.length;
  }
  async function run(op) {
    const res = await post("/api/basics/" + op, { value: $("val").value, index: $("idx").value });
    const d = await res.json();
    if (!res.ok) { say("⚠️ " + d.error, true); return; }
    if (op === "remove" || op === "pop") { render(d.before, { [d.idx]: "out" }); await sleep(500); }
    const cls = {};
    if (op === "append" || op === "insert") cls[d.idx] = "pop";
    if (["sort", "reverse", "reset"].includes(op)) d.after.forEach((_, i) => cls[i] = "flip");
    render(d.after, cls);
    say(d.explain);
    $("code").textContent = `${d.code}\n\n# before: ${pyRepr(d.before)}\n# after:  ${pyRepr(d.after)}`;
    $("val").value = ""; $("idx").value = "";
  }
  document.querySelectorAll("[data-op]").forEach(b => b.onclick = () => run(b.dataset.op));
  $("val").addEventListener("keydown", e => { if (e.key === "Enter") run("append"); });
  fetch("/api/basics").then(r => r.json()).then(d => render(d.list));
}

// ---------- Slicing page ----------
if ($("sliceRow")) {
  const st = { start: null, stop: null, step: null };
  const keys = ["start", "stop", "step"];
  const cap = k => k[0].toUpperCase() + k.slice(1);
  let n = 8;
  const showVals = () => keys.forEach(k => {
    $("v" + cap(k)).textContent = st[k] === null ? "omitted" : st[k];
    $("s" + cap(k)).value = st[k] === null ? 0 : st[k];
  });
  const setRange = () => keys.forEach(k => { $("s" + cap(k)).min = -n; $("s" + cap(k)).max = n; });

  async function update() {
    const res = await post("/api/slice", { items: $("items").value, ...st });
    const d = await res.json();
    if (!res.ok) { $("explain").textContent = "⚠️ " + d.error; $("explain").classList.add("err"); return; }
    $("explain").classList.remove("err");
    if (d.items.length !== n) { n = d.items.length; setRange(); showVals(); }
    const sel = {};
    d.indices.forEach((ix, o) => sel[ix] = o + 1);
    const row = $("sliceRow");
    row.innerHTML = "";
    d.items.forEach((v, i) => {
      const picked = i in sel;
      const c = makeCell(v, i, picked ? "sel" : "dim");
      const nx = document.createElement("div"); nx.className = "ix nx"; nx.textContent = i - d.items.length;
      c.appendChild(nx);
      if (picked) { const bd = document.createElement("div"); bd.className = "badge"; bd.textContent = sel[i]; c.appendChild(bd); }
      row.appendChild(c);
    });
    $("res").textContent = pyRepr(d.result);
    $("explain").textContent = d.explain;
    $("code").textContent = `items = ${pyRepr(d.items)}\nresult = ${d.code}\nprint(result)   # ${pyRepr(d.result)}`;
  }
  keys.forEach(k => $("s" + cap(k)).addEventListener("input", e => { st[k] = +e.target.value; showVals(); update(); }));
  document.querySelectorAll("[data-omit]").forEach(b => b.onclick = () => { st[b.dataset.omit] = null; showVals(); update(); });
  document.querySelectorAll("[data-p]").forEach(b => b.onclick = () => {
    const p = b.dataset.p.split(":");
    keys.forEach((k, i) => st[k] = (p[i] === undefined || p[i] === "") ? null : +p[i]);
    showVals(); update();
  });
  $("items").addEventListener("input", update);
  showVals(); update();
}

// ---------- To-do page ----------
if ($("todoList")) {
  let state = { list: [], repr: "[]" };
  let filter = "all";
  let activeAlarmIdx = null;
  let alarmInterval = null;
  const firedAlarms = new Set();

  const note = (t, err) => {
    const m = $("msg");
    m.style.display = t ? "block" : "none";
    m.textContent = t || "";
    m.classList.toggle("err", !!err);
  };
  const act = code => $("act").textContent = code;

  // Live Day / Date / Month / Year / Time clock
  const todayISO = () => {
    const n = new Date();
    const pad = x => String(x).padStart(2, "0");
    return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
  };
  $("taskDate").value = todayISO();

  const updateClock = () => {
    const now = new Date();
    $("liveClock").textContent = now.toLocaleString(undefined, {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    });
  };
  updateClock();
  setInterval(updateClock, 1000);

  // Notification permission UI
  const updateNotifBtn = () => {
    if (!("Notification" in window)) {
      $("notifBtn").textContent = "🔕 Notifications Unsupported";
      $("notifBtn").disabled = true;
      return;
    }
    if (Notification.permission === "granted") $("notifBtn").textContent = "🔔 Notifications On";
    else if (Notification.permission === "denied") $("notifBtn").textContent = "🔕 Notifications Blocked";
    else $("notifBtn").textContent = "🔔 Enable Notifications";
  };
  updateNotifBtn();
  $("notifBtn").onclick = async () => {
    if ("Notification" in window) {
      await Notification.requestPermission();
      updateNotifBtn();
    }
  };

  // Web Audio API alarm chime
  function playChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const t = ctx.currentTime + idx * 0.14;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.22, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } catch (_) {}
  }

  function stopAlarmUI() {
    $("alarmBanner").style.display = "none";
    if (alarmInterval) { clearInterval(alarmInterval); alarmInterval = null; }
    activeAlarmIdx = null;
  }

  function triggerAlarm(idx, title, subtitle) {
    activeAlarmIdx = idx;
    $("alarmTitle").textContent = "⏰ " + title;
    $("alarmSub").textContent = subtitle || "Scheduled reminder is due now!";
    $("alarmBanner").style.display = "flex";
    $("alarmCompleteBtn").style.display = idx === null ? "none" : "inline-block";
    $("alarmSnoozeBtn").style.display = idx === null ? "none" : "inline-block";
    playChime();
    if (alarmInterval) clearInterval(alarmInterval);
    alarmInterval = setInterval(playChime, 4000);
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("BST Workspace Reminder", { body: title + (subtitle ? " — " + subtitle : "") });
    }
  }

  $("testAlarmBtn").onclick = () => triggerAlarm(null, "Test Notification Alarm", "Your reminder alarm and sound are working!");
  $("alarmDismissBtn").onclick = stopAlarmUI;
  $("alarmCompleteBtn").onclick = async () => {
    if (activeAlarmIdx === null) return;
    const idx = activeAlarmIdx;
    stopAlarmUI();
    const r = await fetch(`/api/todo/${idx}/toggle`, { method: "PATCH" });
    const j = await r.json();
    if (r.ok) { render(j); act(j.code); }
  };
  $("alarmSnoozeBtn").onclick = async () => {
    if (activeAlarmIdx === null) return;
    const idx = activeAlarmIdx;
    const item = state.list[idx];
    stopAlarmUI();
    if (!item) return;
    const snoozeAt = new Date(Date.now() + 5 * 60000);
    const pad = x => String(x).padStart(2, "0");
    const date = `${snoozeAt.getFullYear()}-${pad(snoozeAt.getMonth() + 1)}-${pad(snoozeAt.getDate())}`;
    const time = `${pad(snoozeAt.getHours())}:${pad(snoozeAt.getMinutes())}`;
    const r = await fetch(`/api/todo/${idx}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, time, alarm: true })
    });
    const j = await r.json();
    if (r.ok) { render(j); act(j.code); note(`💤 Snoozed "${item.task}" for 5 minutes (${time}).`); }
  };

  function formatSchedule(item) {
    if (!item.date && !item.time) return { text: "", badge: "", cls: "" };
    const parts = [];
    let badge = "", cls = "";
    if (item.date) {
      const [y, m, d] = item.date.split("-").map(Number);
      const dt = new Date(y, m - 1, d);
      parts.push(dt.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }));
      if (item.date === todayISO()) { badge = "Today"; cls = "today"; }
    }
    if (item.time) {
      const [hh, mm] = item.time.split(":").map(Number);
      const tdt = new Date(2000, 0, 1, hh, mm);
      parts.push(tdt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }));
    }
    if (!item.completed && item.date && item.time) {
      const due = new Date(`${item.date}T${item.time}:00`);
      if (due < new Date()) { badge = "Overdue"; cls = "overdue"; }
    }
    return { text: parts.join(" • "), badge, cls };
  }

  function checkAlarms() {
    const now = new Date();
    state.list.forEach((item, i) => {
      if (item.completed || !item.alarm || !item.date || !item.time) return;
      const due = new Date(`${item.date}T${item.time}:00`);
      const key = `${i}|${item.task}|${item.date}|${item.time}`;
      if (now >= due && !firedAlarms.has(key)) {
        firedAlarms.add(key);
        const sched = formatSchedule(item);
        triggerAlarm(i, item.task, sched.text);
      }
    });
  }
  setInterval(checkAlarms, 5000);

  function render(d, newIdx = -1) {
    state = d;
    const ul = $("todoList");
    ul.innerHTML = "";
    const doneCount = d.list.filter(x => x.completed).length;
    const activeCount = d.list.length - doneCount;
    $("cAll").textContent = d.list.length;
    $("cActive").textContent = activeCount;
    $("cDone").textContent = doneCount;
    $("count").textContent = d.list.length;
    $("mem").textContent = "todos = " + d.repr;

    const visible = d.list
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => filter === "all" || (filter === "done" ? item.completed : !item.completed));

    if (!visible.length) {
      ul.innerHTML = `<li class="empty-msg">${d.list.length ? "No tasks in this view." : "No tasks yet. Add one above 👆"}</li>`;
      return;
    }

    visible.forEach(({ item, idx }) => {
      const li = document.createElement("li");
      li.className = "task" + (item.completed ? " done" : "");

      const main = document.createElement("div"); main.className = "task-main";
      const chk = document.createElement("button");
      chk.type = "button";
      chk.className = "chk-btn";
      chk.title = item.completed ? "Mark active" : "Complete";
      chk.textContent = item.completed ? "✓" : "";

      const toggleComplete = async () => {
        const r = await fetch(`/api/todo/${idx}/toggle`, { method: "PATCH" });
        const j = await r.json();
        if (!r.ok) { note("⚠️ " + j.error, true); return; }
        note(""); render(j); act(j.code);
      };
      chk.onclick = toggleComplete;

      const body = document.createElement("div"); body.className = "task-body";
      const title = document.createElement("div"); title.className = "task-title";
      const num = document.createElement("span"); num.className = "num"; num.textContent = idx + ".";
      title.append(num, document.createTextNode(item.task));
      body.appendChild(title);

      const sched = formatSchedule(item);
      if (sched.text || item.alarm) {
        const meta = document.createElement("div"); meta.className = "task-meta";
        if (sched.text) {
          const sp = document.createElement("span"); sp.className = "pill"; sp.textContent = "🗓️ " + sched.text;
          meta.appendChild(sp);
        }
        if (sched.badge) {
          const b = document.createElement("span"); b.className = "pill " + sched.cls; b.textContent = sched.badge;
          meta.appendChild(b);
        }
        if (item.alarm && !item.completed) {
          const al = document.createElement("span"); al.className = "pill"; al.textContent = "🔔 Alarm";
          meta.appendChild(al);
        }
        body.appendChild(meta);
      }

      main.append(chk, body);

      const btns = document.createElement("div"); btns.className = "task-btns";
      const compBtn = document.createElement("button");
      compBtn.type = "button";
      compBtn.className = "complete-pill";
      compBtn.textContent = item.completed ? "Completed" : "Complete";
      compBtn.onclick = toggleComplete;

      const alarmBtn = document.createElement("button");
      alarmBtn.type = "button";
      alarmBtn.className = "icon-btn";
      alarmBtn.title = item.alarm ? "Mute alarm" : "Enable alarm";
      alarmBtn.textContent = item.alarm ? "🔔" : "🔕";
      alarmBtn.onclick = async () => {
        const r = await fetch(`/api/todo/${idx}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ alarm: !item.alarm })
        });
        const j = await r.json();
        if (r.ok) { render(j); act(j.code); }
      };

      const del = document.createElement("button");
      del.type = "button";
      del.className = "icon-btn";
      del.textContent = "🗑️";
      del.title = "Remove";
      del.onclick = async () => {
        li.classList.add("out");
        await sleep(350);
        const r = await fetch("/api/todo/" + idx, { method: "DELETE" });
        const j = await r.json();
        if (!r.ok) { note("⚠️ " + j.error, true); return; }
        note(""); render(j); act(j.code);
      };

      btns.append(compBtn, alarmBtn, del);
      li.append(main, btns);
      ul.appendChild(li);
      if (idx === newIdx) li.style.animation = "slide .35s";
    });
  }

  document.querySelectorAll(".filter-tabs .tab").forEach(btn => {
    btn.onclick = () => {
      filter = btn.dataset.filter;
      document.querySelectorAll(".filter-tabs .tab").forEach(b => b.classList.toggle("active", b === btn));
      render(state);
    };
  });

  async function add() {
    const res = await post("/api/todo", {
      task: $("task").value,
      date: $("taskDate").value,
      time: $("taskTime").value,
      alarm: $("taskAlarm").checked
    });
    const d = await res.json();
    if (!res.ok) { note("⚠️ " + d.error, true); return; }
    note(""); render(d, d.list.length - 1); act(d.code);
    $("task").value = ""; $("task").focus();
  }
  $("addBtn").onclick = add;
  $("task").addEventListener("keydown", e => { if (e.key === "Enter") add(); });
  $("clearBtn").onclick = async () => {
    stopAlarmUI();
    firedAlarms.clear();
    const d = await (await post("/api/todo/clear")).json();
    note(""); render(d); act(d.code);
  };
  fetch("/api/todo").then(r => r.json()).then(d => render(d));
}
