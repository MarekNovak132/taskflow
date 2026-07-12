"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

/* ============================================================
   TaskFlow 4.0 — úkoly, tým, čas, schůzky s AI, analytika,
   kalendář, šablony projektů a dokumentace
   ============================================================ */

/* ============================================================
   Úložiště: server (Postgres přes /api/kv) s fallbackem na
   localStorage, když databáze není nakonfigurovaná (demo režim).
   ============================================================ */
let _mode = null; // "server" | "local"
async function initStorageMode() {
  if (_mode) return _mode;
  try {
    const r = await fetch("/api/health", { cache: "no-store" });
    const j = await r.json();
    _mode = j.db ? "server" : "local";
  } catch (e) { _mode = "local"; }
  return _mode;
}
const isDemo = () => _mode !== "server";
const storage = {
  async get(key) {
    if (_mode === "server") {
      const r = await fetch(`/api/kv/${encodeURIComponent(key)}`, { cache: "no-store" });
      if (!r.ok) throw new Error("not found");
      return await r.json();
    }
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
    if (v === null) throw new Error("not found");
    return { key, value: v };
  },
  async set(key, value) {
    if (_mode === "server") {
      const r = await fetch(`/api/kv/${encodeURIComponent(key)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value }),
      });
      if (!r.ok) throw new Error("save failed");
      return { key, value };
    }
    localStorage.setItem(key, value);
    return { key, value };
  },
  async delete(key) {
    if (_mode === "server") {
      await fetch(`/api/kv/${encodeURIComponent(key)}`, { method: "DELETE" });
      return { key };
    }
    localStorage.removeItem(key);
    return { key };
  },
};

const STORAGE_KEY = "taskflow-data-v2"; // stejný klíč = data zůstávají
const OLD_KEY = "taskflow-data-v1";

const COLUMNS = [
  { id: "todo", label: "K udělání", accent: "#8B93A7" },
  { id: "progress", label: "Rozpracováno", accent: "#4573D2" },
  { id: "review", label: "Ke kontrole", accent: "#E8A33D" },
  { id: "done", label: "Hotovo", accent: "#5DA283" },
];

const PRIORITIES = {
  high: { label: "Vysoká", bg: "#FDE8E8", fg: "#C0392B" },
  medium: { label: "Střední", bg: "#FFF3DC", fg: "#B07818" },
  low: { label: "Nízká", bg: "#E7F1EC", fg: "#3E7A5E" },
};

const PROJECT_COLORS = ["#E8604C","#4573D2","#5DA283","#E8A33D","#9B6DD7","#D75C9B","#2BAFA4","#7A8699"];
const MEMBER_COLORS = ["#4573D2","#E8604C","#5DA283","#9B6DD7","#E8A33D","#D75C9B","#2BAFA4"];

/* ---------- vestavěné šablony projektů ---------- */
const BUILTIN_TEMPLATES = [
  {
    id: "tpl-web", name: "🌐 Web pro klienta", builtin: true,
    tasks: [
      { title: "Úvodní schůzka a zadání", priority: "high", tags: ["klient"] },
      { title: "Wireframy a struktura webu", priority: "high", tags: ["design"] },
      { title: "Grafický návrh", priority: "medium", tags: ["design"] },
      { title: "Texty a obsah", priority: "medium", tags: ["copy"] },
      { title: "Vývoj / sestavení webu", priority: "high", tags: ["dev"] },
      { title: "Testování a revize s klientem", priority: "medium", tags: ["klient"] },
      { title: "Nasazení na produkci (doména, SSL, analytika)", priority: "high", tags: ["dev"] },
      { title: "Předání a fakturace", priority: "medium", tags: ["admin"] },
    ],
  },
  {
    id: "tpl-mkt", name: "📣 Marketingová kampaň", builtin: true,
    tasks: [
      { title: "Definovat cíl a cílovou skupinu", priority: "high", tags: ["strategie"] },
      { title: "Rozpočet a kanály", priority: "high", tags: ["strategie"] },
      { title: "Kreativa a vizuály", priority: "medium", tags: ["design"] },
      { title: "Texty reklam a příspěvků", priority: "medium", tags: ["copy"] },
      { title: "Nastavení kampaní", priority: "high", tags: ["ads"] },
      { title: "Spuštění a monitoring", priority: "medium", tags: ["ads"] },
      { title: "Vyhodnocení a report", priority: "medium", tags: ["report"] },
    ],
  },
  {
    id: "tpl-onb", name: "🤝 Onboarding klienta", builtin: true,
    tasks: [
      { title: "Podpis smlouvy / objednávky", priority: "high", tags: ["admin"] },
      { title: "Zřízení přístupů a nástrojů", priority: "high", tags: ["admin"] },
      { title: "Kick-off schůzka", priority: "high", tags: ["klient"] },
      { title: "Sběr podkladů od klienta", priority: "medium", tags: ["klient"] },
      { title: "Plán spolupráce a milníky", priority: "medium", tags: ["strategie"] },
    ],
  },
  {
    id: "tpl-event", name: "🎤 Akce / event", builtin: true,
    tasks: [
      { title: "Termín, místo, rozpočet", priority: "high", tags: ["plán"] },
      { title: "Program a řečníci", priority: "high", tags: ["plán"] },
      { title: "Pozvánky a registrace", priority: "medium", tags: ["marketing"] },
      { title: "Catering a technika", priority: "medium", tags: ["logistika"] },
      { title: "Propagace akce", priority: "medium", tags: ["marketing"] },
      { title: "Realizace akce", priority: "high", tags: [] },
      { title: "Poděkování a follow-up", priority: "low", tags: ["klient"] },
    ],
  },
];

const uid = () => Math.random().toString(36).slice(2, 10);
const todayISO = () => new Date().toISOString().slice(0, 10);

const DEMO = {
  projects: [
    { id: "p1", name: "Webová prezentace", color: "#4573D2" },
    { id: "p2", name: "Marketing Q3", color: "#E8604C" },
  ],
  members: [{ id: "m1", name: "Já", email: "ja@firma.cz", color: "#4573D2" }],
  tasks: [
    { id: uid(), projectId: "p1", title: "Wireframy hlavní stránky", desc: "Navrhnout rozložení hero sekce a navigace.", status: "done", priority: "high", tags: ["design"], due: "", assignees: ["m1"], timeEntries: [], createdAt: todayISO(), completedAt: todayISO() },
    { id: uid(), projectId: "p1", title: "Nasazení na produkci", desc: "Doména, SSL, analytika.", status: "todo", priority: "high", tags: ["dev"], due: todayISO(), assignees: [], timeEntries: [], createdAt: todayISO(), completedAt: null },
    { id: uid(), projectId: "p2", title: "Plán příspěvků na červen", desc: "", status: "review", priority: "low", tags: ["social"], due: "", assignees: ["m1"], timeEntries: [], createdAt: todayISO(), completedAt: null },
  ],
  meetings: [],
  templates: [],
  docs: [],
};

export default function TaskFlow() {
  const [data, setData] = useState(null);
  const [demoMode, setDemoMode] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [currentEmail, setCurrentEmail] = useState(null);
  const [loginInput, setLoginInput] = useState("");
  const [page, setPage] = useState("dashboard"); // dashboard | mine | tasks | team | meetings | analytics | docs
  const [activeProject, setActiveProject] = useState("all");
  const [view, setView] = useState("board"); // board | list | calendar
  const [search, setSearch] = useState("");
  const [filterPriority, setFilterPriority] = useState("all");
  const [filterMember, setFilterMember] = useState("all");
  const [modal, setModal] = useState(null);
  const [projectModal, setProjectModal] = useState(false);
  const [memberModal, setMemberModal] = useState(false);
  const [dragOver, setDragOver] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const dragId = useRef(null);
  const saveTimer = useRef(null);

  /* ---------- inicializace: režim úložiště + přihlášení ---------- */
  useEffect(() => {
    (async () => {
      await initStorageMode();
      setDemoMode(isDemo());
      if (isDemo()) {
        try {
          const l = await storage.get("taskflow-login");
          if (l?.value) setCurrentEmail(l.value);
        } catch (e) {}
      } else {
        try {
          const r = await fetch("/api/auth/me", { cache: "no-store" });
          if (r.ok) {
            const j = await r.json();
            if (j.email) setCurrentEmail(j.email);
          }
        } catch (e) {}
      }
      setAuthChecked(true);
    })();
  }, []);

  /* ---------- načtení dat (po přihlášení) ---------- */
  useEffect(() => {
    if (!currentEmail) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await storage.get(STORAGE_KEY);
        if (!cancelled && res && res.value) { setData(normalize(JSON.parse(res.value))); return; }
      } catch (e) {}
      try {
        const old = await storage.get(OLD_KEY);
        if (!cancelled && old && old.value) { setData(normalize(JSON.parse(old.value))); return; }
      } catch (e) {}
      if (!cancelled) setData(DEMO);
    })();
    return () => { cancelled = true; };
  }, [currentEmail]);

  /* ---------- refresh při návratu do okna (sdílený režim) ---------- */
  const dataRef = useRef(null);
  const savingRef = useRef(false);
  useEffect(() => { dataRef.current = data; }, [data]);
  useEffect(() => { savingRef.current = saving; }, [saving]);
  useEffect(() => {
    if (!currentEmail || isDemo()) return;
    const refresh = async () => {
      if (savingRef.current || !dataRef.current) return;
      try {
        const res = await storage.get(STORAGE_KEY);
        if (res?.value) {
          const incoming = normalize(JSON.parse(res.value));
          if (JSON.stringify(incoming) !== JSON.stringify(dataRef.current)) setData(incoming);
        }
      } catch (e) {}
    };
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    const iv = setInterval(refresh, 30000);
    return () => { window.removeEventListener("focus", onFocus); clearInterval(iv); };
  }, [currentEmail]);

  /* ---------- ukládání ---------- */
  useEffect(() => {
    if (!data) return;
    setSaving(true);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try { await storage.set(STORAGE_KEY, JSON.stringify(data)); }
      catch (e) { console.error("Uložení selhalo", e); }
      setSaving(false);
    }, 500);
    return () => clearTimeout(saveTimer.current);
  }, [data]);

  /* ---------- toast ---------- */
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const projects = data?.projects || [];
  const tasks = data?.tasks || [];
  const members = data?.members || [];
  const meetings = data?.meetings || [];
  const templates = data?.templates || [];
  const docs = data?.docs || [];

  const currentUser = members.find((m) => m.email.toLowerCase() === (currentEmail || "").toLowerCase()) || null;

  const doLogin = async (emailArg) => {
    const email = (emailArg ?? loginInput).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    if (isDemo()) {
      storage.set("taskflow-login", email).catch(() => {});
    } else {
      try {
        const r = await fetch("/api/auth/login", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        if (!r.ok) { alert("Přihlášení se nepovedlo, zkuste to znovu."); return; }
      } catch (e) { alert("Přihlášení se nepovedlo, zkuste to znovu."); return; }
    }
    setCurrentEmail(email);
    setPage("dashboard");
  };
  const doLogout = async () => {
    if (isDemo()) storage.delete("taskflow-login").catch(() => {});
    else await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setCurrentEmail(null); setLoginInput(""); setData(null);
  };

  /* přihlášený e-mail zajistíme jako člena týmu */
  useEffect(() => {
    if (!data || !currentEmail) return;
    if (!(data.members || []).some((m) => m.email.toLowerCase() === currentEmail)) {
      const name = currentEmail.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      setData((d) => ({ ...d, members: [...d.members, { id: uid(), name, email: currentEmail, color: MEMBER_COLORS[d.members.length % MEMBER_COLORS.length] }] }));
    }
  }, [data, currentEmail]);

  const projectOf = (id) => projects.find((p) => p.id === id);
  const isMine = (t, memberId) => (t.assignees || []).includes(memberId) || (t.subtasks || []).some((sb) => (sb.assignees || []).includes(memberId));

  const visibleTasks = useMemo(() => tasks.filter((t) => {
    if (activeProject !== "all" && t.projectId !== activeProject) return false;
    if (filterPriority !== "all" && t.priority !== filterPriority) return false;
    if (filterMember !== "all" && !(t.assignees || []).includes(filterMember)) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!(t.title.toLowerCase().includes(q) || (t.desc || "").toLowerCase().includes(q) ||
        (t.tags || []).some((tag) => tag.toLowerCase().includes(q)))) return false;
    }
    return true;
  }), [tasks, activeProject, filterPriority, filterMember, search]);

  /* ---------- akce: úkoly ---------- */
  const withCompletion = (task, prevStatus) => {
    if (task.status === "done" && prevStatus !== "done") return { ...task, completedAt: todayISO() };
    if (task.status !== "done") return { ...task, completedAt: null };
    return task;
  };
  const saveTask = (task, keepOpen) => {
    setData((d) => {
      const prev = d.tasks.find((t) => t.id === task.id);
      let merged = { ...task };
      if (prev) {
        const acts = [...(task.activity || [])];
        const now = new Date().toISOString();
        const known = (task.activity || []).length;
        // logujeme jen změny, které přišly z tohoto uložení (porovnání s prev)
        if (prev.status !== task.status) acts.push({ text: `Stav změněn na „${(COLUMNS.find((c) => c.id === task.status) || {}).label || task.status}"`, at: now });
        if ((prev.due || "") !== (task.due || "")) acts.push({ text: task.due ? `Termín nastaven na ${task.due}` : "Termín odebrán", at: now });
        if ((prev.priority) !== task.priority) acts.push({ text: `Priorita: ${(PRIORITIES[task.priority] || {}).label || task.priority}`, at: now });
        if ((prev.assignees || []).length !== (task.assignees || []).length) acts.push({ text: "Změněno přiřazení", at: now });
        if ((prev.attachments || []).length < (task.attachments || []).length) acts.push({ text: "Přidána příloha", at: now });
        // omezíme historii na posledních 40 záznamů
        merged.activity = acts.slice(-40);
        // pokud se nezměnilo nic loggovatelného, zachovej původní počet (žádný šum)
        if (merged.activity.length === known && (task.activity || []).length !== merged.activity.length) merged.activity = task.activity || [];
      }
      const next = withCompletion({ createdAt: prev?.createdAt || todayISO(), completedAt: prev?.completedAt || null, ...merged }, prev?.status);
      return { ...d, tasks: prev ? d.tasks.map((t) => (t.id === task.id ? next : t)) : [...d.tasks, { ...next, createdAt: todayISO() }] };
    });
    if (!keepOpen) setModal(null);
  };
  /* ---- přílohy: malé soubory v odděleném úložišti (aby nezvětšovaly hlavní data) ---- */
  const saveAttachmentBlob = async (attId, dataUrl) => {
    try { await storage.set("taskflow-att-" + attId, dataUrl); return true; }
    catch (e) { console.error("Uložení přílohy selhalo", e); return false; }
  };
  const loadAttachmentBlob = async (attId) => {
    try { const r = await storage.get("taskflow-att-" + attId); return r?.value || null; }
    catch (e) { return null; }
  };
  const deleteAttachmentBlob = (attId) => { storage.delete("taskflow-att-" + attId).catch(() => {}); };
  const deleteTask = (id) => {
    setData((d) => ({
      ...d,
      tasks: d.tasks.filter((t) => t.id !== id),
    }));
    setModal(null);
  };
  const moveTask = (id, status) =>
    setData((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? withCompletion({ ...t, status }, t.status) : t)) }));


  /* ---------- akce: projekty / šablony ---------- */
  const addProject = (name, color, templateId) => {
    const p = { id: uid(), name, color };
    const tpl = [...BUILTIN_TEMPLATES, ...templates].find((t) => t.id === templateId);
    const newTasks = tpl
      ? tpl.tasks.map((t, i) => ({
          id: uid(), projectId: p.id, title: t.title, desc: t.desc || "",
          status: "todo", priority: t.priority || "medium", tags: t.tags || [],
          due: "", assignees: [], timeEntries: [], subtasks: [], createdAt: todayISO(), completedAt: null,
          order: i,
        }))
      : [];
    setData((d) => ({ ...d, projects: [...d.projects, p], tasks: [...d.tasks, ...newTasks] }));
    setActiveProject(p.id); setPage("tasks"); setProjectModal(false);
    if (tpl) setToast(`Projekt vytvořen ze šablony (${newTasks.length} úkolů)`);
  };
  const deleteProject = (pid) => {
    setData((d) => ({ ...d, projects: d.projects.filter((p) => p.id !== pid), tasks: d.tasks.filter((t) => t.projectId !== pid) }));
    setActiveProject("all");
  };
  const saveAsTemplate = (pid) => {
    const p = projectOf(pid);
    if (!p) return;
    const tplTasks = tasks.filter((t) => t.projectId === pid).map((t) => ({ title: t.title, desc: t.desc, priority: t.priority, tags: t.tags || [] }));
    if (!tplTasks.length) { setToast("Projekt nemá žádné úkoly — šablona by byla prázdná."); return; }
    setData((d) => ({ ...d, templates: [...d.templates, { id: uid(), name: "📋 " + p.name, builtin: false, tasks: tplTasks }] }));
    setToast(`Šablona "${p.name}" uložena (${tplTasks.length} úkolů)`);
  };
  const deleteTemplate = (tid) => setData((d) => ({ ...d, templates: d.templates.filter((t) => t.id !== tid) }));

  /* ---------- akce: členové / schůzky / dokumenty ---------- */
  const addMember = (name, email) => {
    setData((d) => ({ ...d, members: [...d.members, { id: uid(), name, email, color: MEMBER_COLORS[d.members.length % MEMBER_COLORS.length] }] }));
    setMemberModal(false);
  };
  const deleteMember = (mid) =>
    setData((d) => ({
      ...d,
      members: d.members.filter((m) => m.id !== mid),
      tasks: d.tasks.map((t) => ({ ...t, assignees: (t.assignees || []).filter((a) => a !== mid) })),
    }));
  const saveMeeting = (m) =>
    setData((d) => {
      const exists = d.meetings.some((x) => x.id === m.id);
      return { ...d, meetings: exists ? d.meetings.map((x) => (x.id === m.id ? m : x)) : [m, ...d.meetings] };
    });
  const deleteMeeting = (id) => setData((d) => ({ ...d, meetings: d.meetings.filter((m) => m.id !== id) }));
  const importTasks = (newTasks, projectId) =>
    setData((d) => ({ ...d, tasks: [...d.tasks, ...newTasks.map((nt) => ({ ...nt, id: uid(), projectId, status: "todo", timeEntries: [], subtasks: [], tags: nt.tags || [], createdAt: todayISO(), completedAt: null }))] }));
  const saveDoc = (doc) =>
    setData((d) => {
      const exists = d.docs.some((x) => x.id === doc.id);
      const next = { ...doc, updatedAt: todayISO() };
      return { ...d, docs: exists ? d.docs.map((x) => (x.id === doc.id ? next : x)) : [next, ...d.docs] };
    });
  const deleteDoc = (id) => setData((d) => ({ ...d, docs: d.docs.filter((x) => x.id !== id) }));

  /* ---------- export CSV ---------- */
  const exportCSV = () => {
    const rows = [["Projekt", "Úkol", "Stav", "Priorita", "Termín", "Přiřazeno", "Podúkoly hotové", "Podúkoly celkem"]];
    tasks.forEach((t) => {
      rows.push([
        projectOf(t.projectId)?.name || "", t.title,
        (COLUMNS.find((c) => c.id === t.status) || {}).label || t.status,
        (PRIORITIES[t.priority] || {}).label || t.priority,
        t.due || "",
        (t.assignees || []).map((id) => members.find((m) => m.id === id)?.name).filter(Boolean).join(", "),
        String((t.subtasks || []).filter((sb) => sb.done).length),
        String((t.subtasks || []).length),
      ]);
    });
    const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `ukoly-${todayISO()}.csv`;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  const loadingScreen = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", fontFamily: "Inter,sans-serif", color: "#7A8699" }}>Načítám…</div>
  );
  if (!authChecked) return loadingScreen;

  if (!currentEmail) {
    return (
      <div className="tf-login">
        <style>{CSS}</style>
        <div className="tf-login-card">
          <div className="tf-logo" style={{ color: "#1E2330", justifyContent: "center", padding: "0 0 6px" }}>
            <span className="tf-logo-mark">◳</span> TaskFlow
          </div>
          <p className="tf-login-sub">Přihlaste se e-mailem a uvidíte svůj vlastní přehled úkolů.</p>
          <input className="tf-login-input" type="email" autoFocus placeholder="vas@email.cz"
            value={loginInput} onChange={(e) => setLoginInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") doLogin(); }} />
          <button className="tf-primary" style={{ width: "100%", padding: 12 }}
            disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginInput.trim())} onClick={() => doLogin()}>
            Přihlásit se
          </button>
          {members.length > 0 && (
            <div className="tf-login-quick">
              <span className="tf-muted">Rychlé přihlášení:</span>
              {members.map((m) => (
                <button key={m.id} className="tf-login-chip" onClick={() => doLogin(m.email)}>
                  <span className="tf-avatar" style={{ background: m.color, margin: 0, border: "none" }}>{initials(m.name)}</span>
                  {m.name}
                </button>
              ))}
            </div>
          )}
          <p className="tf-login-note">Nový e-mail? Automaticky vám vytvoříme účet a přidáme vás do týmu.{demoMode ? " (Demo režim — data zůstávají jen v tomto prohlížeči.)" : ""}</p>
        </div>
      </div>
    );
  }

  if (!data || !currentUser) return loadingScreen;

  const headerTitle =
    page === "dashboard" ? `Vítejte, ${currentUser.name.split(" ")[0]}` :
    page === "mine" ? "Moje úkoly" :
    page === "analytics" ? "Přehled týmu" : page === "team" ? "Tým" : page === "meetings" ? "Schůzky" : page === "docs" ? "Dokumentace"
    : activeProject === "all" ? "Všechny úkoly" : projectOf(activeProject)?.name || "Projekt";
  const headerColor = page !== "tasks" ? "#1E2330" : activeProject === "all" ? "#1E2330" : projectOf(activeProject)?.color;

  return (
    <div className="tf-root">
      <style>{CSS}</style>

      {/* ============ SIDEBAR ============ */}
      <aside className="tf-side">
        <div className="tf-logo"><span className="tf-logo-mark">◳</span> TaskFlow</div>

        <button className={"tf-nav" + (page === "dashboard" ? " active" : "")} onClick={() => setPage("dashboard")}>
          <span className="tf-nav-ico">🏠</span> Můj dashboard
        </button>
        <button className={"tf-nav" + (page === "mine" ? " active" : "")} onClick={() => setPage("mine")}>
          <span className="tf-nav-ico">✅</span> Moje úkoly <span className="tf-count">{tasks.filter((t) => isMine(t, currentUser.id) && t.status !== "done").length}</span>
        </button>
        <button className={"tf-nav" + (page === "analytics" ? " active" : "")} onClick={() => setPage("analytics")}>
          <span className="tf-nav-ico">📊</span> Přehled týmu
        </button>
        <button className={"tf-nav" + (page === "tasks" && activeProject === "all" ? " active" : "")}
          onClick={() => { setPage("tasks"); setActiveProject("all"); }}>
          <span className="tf-dot" style={{ background: "linear-gradient(135deg,#4573D2,#E8604C)" }} />
          Všechny úkoly <span className="tf-count">{tasks.length}</span>
        </button>
        <button className={"tf-nav" + (page === "meetings" ? " active" : "")} onClick={() => setPage("meetings")}>
          <span className="tf-nav-ico">🎙</span> Schůzky <span className="tf-count">{meetings.length}</span>
        </button>
        <button className={"tf-nav" + (page === "docs" ? " active" : "")} onClick={() => setPage("docs")}>
          <span className="tf-nav-ico">📄</span> Dokumentace <span className="tf-count">{docs.length}</span>
        </button>
        <button className={"tf-nav" + (page === "team" ? " active" : "")} onClick={() => setPage("team")}>
          <span className="tf-nav-ico">👥</span> Tým <span className="tf-count">{members.length}</span>
        </button>

        <div className="tf-side-label">Projekty</div>
        {projects.map((p) => {
          const total = tasks.filter((t) => t.projectId === p.id).length;
          const done = tasks.filter((t) => t.projectId === p.id && t.status === "done").length;
          return (
            <button key={p.id} className={"tf-nav" + (page === "tasks" && activeProject === p.id ? " active" : "")}
              onClick={() => { setPage("tasks"); setActiveProject(p.id); }}>
              <span className="tf-dot" style={{ background: p.color }} />
              <span className="tf-nav-name">{p.name}</span>
              <span className="tf-count">{done}/{total}</span>
              <span className="tf-progress"><span style={{ width: total ? (done / total) * 100 + "%" : 0, background: p.color }} /></span>
            </button>
          );
        })}
        <button className="tf-add-project" onClick={() => setProjectModal(true)}>+ Nový projekt</button>

        <div className="tf-side-user">
          <span className="tf-avatar" style={{ background: currentUser.color, margin: 0, border: "none" }}>{initials(currentUser.name)}</span>
          <div className="tf-side-user-info">
            <div className="tf-side-user-name">{currentUser.name}</div>
            <div className="tf-side-user-email">{currentUser.email}</div>
          </div>
          <button className="tf-side-logout" onClick={doLogout} title="Odhlásit se">⎋</button>
        </div>
        <div className="tf-side-foot">{saving ? "Ukládám…" : "Vše uloženo ✓"}</div>
      </aside>

      {/* ============ MAIN ============ */}
      <main className="tf-main">
        {demoMode && (
          <div className="tf-demo-banner">
            ⚠ Demo režim — data se ukládají jen v tomto prohlížeči. Pro sdílený týmový režim přidejte ve Vercelu proměnnou <b>DATABASE_URL</b> (Postgres/Neon) a znovu nasaďte.
          </div>
        )}
        <header className="tf-head">
          <div>
            <h1 style={{ color: headerColor }}>{headerTitle}</h1>
            {page === "tasks" && (
              <div className="tf-sub">
                {visibleTasks.length} {plural(visibleTasks.length, "úkol", "úkoly", "úkolů")}
                {activeProject !== "all" && (
                  <>
                    <button className="tf-link-btn" onClick={() => saveAsTemplate(activeProject)}>Uložit jako šablonu</button>
                    <button className="tf-del-project" onClick={() => { if (confirm("Smazat projekt včetně všech úkolů?")) deleteProject(activeProject); }}>
                      Smazat projekt
                    </button>
                  </>
                )}
              </div>
            )}
            {page === "dashboard" && <div className="tf-sub">Váš osobní přehled — jen vaše úkoly a co vás čeká</div>}
            {page === "mine" && <div className="tf-sub">Úkoly přiřazené vám (i přes podúkoly)</div>}
            {page === "analytics" && <div className="tf-sub">Statistiky napříč projekty a týmem</div>}
            {page === "docs" && <div className="tf-sub">Poznámky, zadání a know-how k projektům</div>}
          </div>

          {page === "tasks" && (
            <div className="tf-head-tools">
              <input className="tf-search" placeholder="Hledat úkoly…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select className="tf-select" value={filterMember} onChange={(e) => setFilterMember(e.target.value)}>
                <option value="all">Všichni lidé</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <select className="tf-select" value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)}>
                <option value="all">Všechny priority</option>
                <option value="high">Vysoká</option><option value="medium">Střední</option><option value="low">Nízká</option>
              </select>
              <div className="tf-toggle">
                <button className={view === "board" ? "on" : ""} onClick={() => setView("board")}>Nástěnka</button>
                <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}>Seznam</button>
                <button className={view === "calendar" ? "on" : ""} onClick={() => setView("calendar")}>Kalendář</button>
              </div>
              <button className="tf-primary" onClick={() => setModal({ mode: "new" })}>+ Nový úkol</button>
            </div>
          )}
          {page === "team" && <button className="tf-primary" onClick={() => setMemberModal(true)}>+ Přidat člena</button>}
          {page === "analytics" && <button className="tf-ghost" onClick={exportCSV}>⬇ Export úkolů (CSV)</button>}
        </header>

        {page === "dashboard" && (
          <Dashboard tasks={tasks} projects={projects} members={members} currentUser={currentUser} isMine={isMine}
            onOpenTask={(t) => setModal({ mode: "edit", task: t })} onGoMine={() => setPage("mine")} />
        )}

        {page === "mine" && (
          <MyTasks tasks={tasks} projects={projects} members={members} currentUser={currentUser} isMine={isMine}
            onOpenTask={(t) => setModal({ mode: "edit", task: t })} onToggle={(id, st) => moveTask(id, st)} />
        )}

        {page === "analytics" && (
          <Analytics tasks={tasks} projects={projects} members={members}
            onOpenTask={(t) => setModal({ mode: "edit", task: t })} />
        )}

        {/* ============ ÚKOLY: BOARD ============ */}
        {page === "tasks" && view === "board" && (
          <div className="tf-board">
            {COLUMNS.map((col) => {
              const colTasks = visibleTasks.filter((t) => t.status === col.id);
              return (
                <div key={col.id} className={"tf-col" + (dragOver === col.id ? " over" : "")}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(col.id); }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={() => { if (dragId.current) moveTask(dragId.current, col.id); setDragOver(null); dragId.current = null; }}>
                  <div className="tf-col-head">
                    <span className="tf-col-dot" style={{ background: col.accent }} />{col.label}
                    <span className="tf-col-count" style={{ color: col.accent, borderColor: col.accent }}>{colTasks.length}</span>
                  </div>
                  <div className="tf-col-body">
                    {colTasks.map((t) => (
                      <TaskCard key={t.id} task={t} project={projectOf(t.projectId)} members={members}
                        showProject={activeProject === "all"}
                        onDragStart={() => (dragId.current = t.id)} onClick={() => setModal({ mode: "edit", task: t })} />
                    ))}
                    {colTasks.length === 0 && <div className="tf-empty">Přetáhněte sem úkol</div>}
                    <button className="tf-col-add" onClick={() => setModal({ mode: "new", status: col.id })}>+ Přidat úkol</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ============ ÚKOLY: SEZNAM ============ */}
        {page === "tasks" && view === "list" && (
          <div className="tf-list">
            {COLUMNS.map((col) => {
              const colTasks = visibleTasks.filter((t) => t.status === col.id);
              if (!colTasks.length) return null;
              return (
                <div key={col.id} className="tf-list-group">
                  <div className="tf-list-group-head">
                    <span className="tf-col-dot" style={{ background: col.accent }} />{col.label} <span className="tf-muted">({colTasks.length})</span>
                  </div>
                  {colTasks.map((t) => (
                    <div key={t.id} className="tf-row" onClick={() => setModal({ mode: "edit", task: t })}>
                      <button className={"tf-check" + (t.status === "done" ? " done" : "")}
                        onClick={(e) => { e.stopPropagation(); moveTask(t.id, t.status === "done" ? "todo" : "done"); }}>✓</button>
                      <span className={"tf-row-title" + (t.status === "done" ? " strike" : "")}>{t.title}</span>
                      {(t.subtasks || []).length > 0 && <span className="tf-sub-count">☑ {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length}</span>}
                      <Avatars ids={t.assignees} members={members} />
                      {t.due && <span className={"tf-due" + (isOverdue(t) ? " late" : "")}>{fmtDue(t.due)}</span>}
                      <span className="tf-pill" style={{ background: PRIORITIES[t.priority].bg, color: PRIORITIES[t.priority].fg }}>{PRIORITIES[t.priority].label}</span>
                    </div>
                  ))}
                </div>
              );
            })}
            {visibleTasks.length === 0 && <div className="tf-empty big">Žádné úkoly neodpovídají filtru.</div>}
          </div>
        )}

        {/* ============ ÚKOLY: KALENDÁŘ ============ */}
        {page === "tasks" && view === "calendar" && (
          <CalendarView tasks={visibleTasks} projects={projects}
            onOpenTask={(t) => setModal({ mode: "edit", task: t })}
            onNewTask={(dateISO) => setModal({ mode: "new", due: dateISO })} />
        )}

        {/* ============ TÝM ============ */}
        {page === "team" && (
          <div className="tf-team">
            {members.map((m) => {
              const assigned = tasks.filter((t) => isMine(t, m.id));
              const open = assigned.filter((t) => t.status !== "done");
              const isYou = m.id === currentUser.id;
              return (
                <div key={m.id} className="tf-member-card">
                  <div className="tf-avatar lg" style={{ background: m.color }}>{initials(m.name)}</div>
                  <div className="tf-member-info">
                    <div className="tf-member-name">{m.name} {isYou && <span className="tf-you-badge">vy</span>}</div>
                    <div className="tf-member-email">{m.email}</div>
                    <div className="tf-member-stats">
                      <span>{open.length} {plural(open.length, "otevřený úkol", "otevřené úkoly", "otevřených úkolů")}</span>
                      <span>· {assigned.length} celkem</span>
                    </div>
                  </div>
                  {!isYou && <button className="tf-danger" onClick={() => { if (confirm(`Odebrat člena ${m.name}? Úkoly zůstanou, jen se zruší přiřazení.`)) deleteMember(m.id); }}>Odebrat</button>}
                </div>
              );
            })}
            {members.length === 0 && <div className="tf-empty big">Zatím žádní spolupracovníci. Přidejte prvního člena týmu.</div>}
          </div>
        )}

        {/* ============ SCHŮZKY ============ */}
        {page === "meetings" && (
          <MeetingsPage meetings={meetings} projects={projects} members={members}
            onSave={saveMeeting} onDelete={deleteMeeting} onImport={importTasks} />
        )}

        {/* ============ DOKUMENTACE ============ */}
        {page === "docs" && (
          <DocsPage docs={docs} projects={projects} onSave={saveDoc} onDelete={deleteDoc} />
        )}
      </main>

      {/* ============ MODALY ============ */}
      {modal && (
        <TaskModal modal={modal} projects={projects} members={members}
          defaultProject={activeProject !== "all" ? activeProject : projects[0]?.id}
          currentUser={currentUser}
          onSaveAttachment={saveAttachmentBlob} onLoadAttachment={loadAttachmentBlob} onDeleteAttachment={deleteAttachmentBlob}
          tasks={tasks} onOpenTask={(t) => setModal({ mode: "edit", task: t })}
          onSave={saveTask} onDelete={deleteTask} onClose={() => setModal(null)} />
      )}
      {projectModal && (
        <ProjectModal templates={[...BUILTIN_TEMPLATES, ...templates]} onDeleteTemplate={deleteTemplate}
          onSave={addProject} onClose={() => setProjectModal(false)} />
      )}
      {memberModal && <MemberModal onSave={addMember} onClose={() => setMemberModal(false)} />}

      {toast && <div className="tf-toast">{toast}</div>}
    </div>
  );
}

/* ================= KALENDÁŘ ================= */
function CalendarView({ tasks, projects, onOpenTask, onNewTask }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const today = todayISO();

  const first = new Date(month.y, month.m, 1);
  const offset = (first.getDay() + 6) % 7; // pondělí = 0
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const dayNum = i - offset + 1;
    if (dayNum < 1 || dayNum > daysInMonth) { cells.push(null); continue; }
    const iso = `${month.y}-${String(month.m + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
    cells.push({ dayNum, iso });
  }
  const weeks = [];
  for (let i = 0; i < 6; i++) {
    const w = cells.slice(i * 7, i * 7 + 7);
    if (w.some(Boolean)) weeks.push(w);
  }

  const tasksByDay = {};
  tasks.forEach((t) => { if (t.due) (tasksByDay[t.due] = tasksByDay[t.due] || []).push(t); });

  const monthName = new Date(month.y, month.m, 1).toLocaleDateString("cs-CZ", { month: "long", year: "numeric" });
  const shift = (delta) => setMonth(({ y, m }) => {
    const d = new Date(y, m + delta, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const noDue = tasks.filter((t) => !t.due && t.status !== "done").length;

  return (
    <div className="tf-calendar">
      <div className="tf-cal-bar">
        <button className="tf-ghost" onClick={() => shift(-1)}>‹</button>
        <div className="tf-cal-month">{monthName}</div>
        <button className="tf-ghost" onClick={() => shift(1)}>›</button>
        <button className="tf-ghost" onClick={() => { const d = new Date(); setMonth({ y: d.getFullYear(), m: d.getMonth() }); }}>Dnes</button>
        {noDue > 0 && <span className="tf-muted" style={{ marginLeft: "auto" }}>{noDue} {plural(noDue, "otevřený úkol nemá", "otevřené úkoly nemají", "otevřených úkolů nemá")} termín — v kalendáři nejsou vidět</span>}
      </div>

      <div className="tf-cal-grid tf-cal-headrow">
        {["Po", "Út", "St", "Čt", "Pá", "So", "Ne"].map((d) => <div key={d} className="tf-cal-dayname">{d}</div>)}
      </div>

      {weeks.map((w, wi) => (
        <div key={wi} className="tf-cal-grid">
          {w.map((cell, ci) => {
            if (!cell) return <div key={ci} className="tf-cal-cell off" />;
            const dayTasks = (tasksByDay[cell.iso] || []).sort((a, b) => (a.status === "done") - (b.status === "done"));
            const isToday = cell.iso === today;
            return (
              <div key={ci} className={"tf-cal-cell" + (isToday ? " today" : "")}
                onClick={() => onNewTask(cell.iso)} title="Kliknutím přidáte úkol s tímto termínem">
                <div className="tf-cal-daynum">{isToday ? <span className="tf-cal-today-badge">{cell.dayNum}</span> : cell.dayNum}</div>
                {dayTasks.slice(0, 3).map((t) => {
                  const p = projects.find((x) => x.id === t.projectId);
                  const late = isOverdue(t);
                  return (
                    <button key={t.id}
                      className={"tf-cal-task" + (t.status === "done" ? " done" : "") + (late ? " late" : "")}
                      style={{ borderLeftColor: p?.color || "#7A8699" }}
                      onClick={(e) => { e.stopPropagation(); onOpenTask(t); }}>
                      {t.title}
                    </button>
                  );
                })}
                {dayTasks.length > 3 && <div className="tf-cal-more">+{dayTasks.length - 3} další</div>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ================= DOKUMENTACE ================= */
function DocsPage({ docs, projects, onSave, onDelete }) {
  const [openId, setOpenId] = useState(null);
  const [projFilter, setProjFilter] = useState("all");
  const open = docs.find((d) => d.id === openId);

  const newDoc = () => {
    const d = { id: uid(), title: "", projectId: "", content: "", updatedAt: todayISO() };
    onSave(d);
    setOpenId(d.id);
  };

  /* ---- editor ---- */
  if (open) {
    return (
      <div className="tf-docs-editor">
        <div className="tf-meeting-paper">
          <div className="tf-docs-editor-bar">
            <button className="tf-ghost" onClick={() => setOpenId(null)}>‹ Zpět na seznam</button>
            <span style={{ flex: 1 }} />
            <button className="tf-danger" onClick={() => { if (confirm("Smazat dokument?")) { onDelete(open.id); setOpenId(null); } }}>Smazat</button>
          </div>
          <input className="tf-doc-title" value={open.title} placeholder="Název dokumentu…"
            onChange={(e) => onSave({ ...open, title: e.target.value })} />
          <div className="tf-grid2" style={{ marginTop: 4 }}>
            <div>
              <label>Projekt</label>
              <select value={open.projectId} onChange={(e) => onSave({ ...open, projectId: e.target.value })}>
                <option value="">— bez projektu (obecné) —</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label>Naposledy upraveno</label>
              <div className="tf-muted" style={{ padding: "10px 2px" }}>{fmtDate(open.updatedAt)}</div>
            </div>
          </div>
          <label>Obsah</label>
          <textarea className="tf-doc-content" rows={16} value={open.content}
            placeholder={"Zadání, přístupy, poznámky, postupy, kontakty…\n\nTip: dokument se ukládá automaticky při psaní."}
            onChange={(e) => onSave({ ...open, content: e.target.value })} />
        </div>
      </div>
    );
  }

  /* ---- seznam ---- */
  const filtered = projFilter === "all" ? docs : docs.filter((d) => (d.projectId || "") === projFilter);
  return (
    <div className="tf-docs">
      <div className="tf-docs-bar">
        <button className="tf-new-meeting" style={{ flex: 1 }} onClick={newDoc}>📄 Nový dokument</button>
        <select className="tf-select" value={projFilter} onChange={(e) => setProjFilter(e.target.value)}>
          <option value="all">Všechny projekty</option>
          <option value="">Obecné (bez projektu)</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {filtered.map((d) => {
        const p = projects.find((x) => x.id === d.projectId);
        return (
          <button key={d.id} className="tf-doc-card" onClick={() => setOpenId(d.id)}>
            <div className="tf-doc-card-head">
              <b>{d.title || "Bez názvu"}</b>
              {p && <span className="tf-proj-chip"><span className="tf-dot sm" style={{ background: p.color }} />{p.name}</span>}
              <span style={{ flex: 1 }} />
              <span className="tf-muted">{fmtDate(d.updatedAt)}</span>
            </div>
            {d.content && <div className="tf-doc-preview">{d.content.slice(0, 160)}{d.content.length > 160 ? "…" : ""}</div>}
          </button>
        );
      })}
      {filtered.length === 0 && (
        <div className="tf-empty big">Zatím žádné dokumenty.<br />Ukládejte sem zadání projektů, přístupy, postupy a know-how.</div>
      )}
    </div>
  );
}

/* ================= ANALYTIKA ================= */
function Analytics({ tasks, projects, members, onOpenTask }) {
  const now = new Date();
  const inLastDays = (iso, days) => {
    if (!iso) return false;
    const d = new Date(iso + "T12:00:00");
    const from = new Date(now); from.setDate(now.getDate() - days);
    return d >= from && d <= now;
  };

  const open = tasks.filter((t) => t.status !== "done");
  const overdue = tasks.filter(isOverdue);
  const doneWeek = tasks.filter((t) => t.completedAt && inLastDays(t.completedAt, 7));
  const completion = tasks.length ? Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100) : 0;

  const statusData = COLUMNS.map((c) => ({
    name: c.label, value: tasks.filter((t) => t.status === c.id).length, color: c.accent,
  })).filter((d) => d.value > 0);

  const projectLoad = projects.map((p) => ({
    name: p.name.length > 14 ? p.name.slice(0, 13) + "…" : p.name,
    počet: tasks.filter((t) => t.projectId === p.id && t.status !== "done").length,
    color: p.color,
  })).filter((d) => d.počet > 0);

  const last14 = [...Array(14)].map((_, i) => {
    const d = new Date(now); d.setDate(now.getDate() - (13 - i));
    const iso = d.toISOString().slice(0, 10);
    return { name: d.toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" }), hotovo: tasks.filter((t) => t.completedAt === iso).length };
  });
  const anyTrend = last14.some((d) => d.hotovo > 0);

  const memberLoad = members.map((m) => {
    const assigned = tasks.filter((t) => (t.assignees || []).includes(m.id) || (t.subtasks || []).some((sb) => (sb.assignees || []).includes(m.id)));
    return { m, open: assigned.filter((t) => t.status !== "done").length };
  });
  const maxOpen = Math.max(1, ...memberLoad.map((x) => x.open));

  const agenda = open
    .filter((t) => t.due && new Date(t.due + "T23:59:59") <= new Date(new Date().setHours(23, 59, 59)))
    .sort((a, b) => (a.due < b.due ? -1 : 1));

  const prioOpen = ["high", "medium", "low"].map((p) => ({ p, n: open.filter((t) => t.priority === p).length }));

  return (
    <div className="tf-analytics">
      <div className="tf-kpis">
        <KPI label="Otevřené úkoly" value={open.length} accent="#4573D2" />
        <KPI label="Po termínu" value={overdue.length} accent={overdue.length ? "#C0392B" : "#5DA283"} />
        <KPI label="Hotovo za 7 dní" value={doneWeek.length} accent="#5DA283" />
        <KPI label="Členů týmu" value={members.length} accent="#E8604C" />
        <KPI label="Dokončenost" value={completion + " %"} accent="#9B6DD7" sub={<span className="tf-kpi-bar"><span style={{ width: completion + "%", background: "#9B6DD7" }} /></span>} />
      </div>

      <div className="tf-ana-grid">
        <div className="tf-panel">
          <div className="tf-panel-title">🔥 Dnešní agenda <span className="tf-muted">(termín dnes nebo po termínu)</span></div>
          {agenda.length === 0 && <div className="tf-muted" style={{ padding: "8px 0" }}>Nic nehoří — žádné úkoly s termínem do dneška. 🎉</div>}
          {agenda.slice(0, 6).map((t) => (
            <button key={t.id} className="tf-agenda-row" onClick={() => onOpenTask(t)}>
              <span className="tf-dot sm" style={{ background: projects.find((p) => p.id === t.projectId)?.color || "#7A8699" }} />
              <span className="tf-agenda-title">{t.title}</span>
              <span className={"tf-due" + (isOverdue(t) ? " late" : "")}>{fmtDue(t.due)}</span>
            </button>
          ))}
          {agenda.length > 6 && <div className="tf-muted">…a dalších {agenda.length - 6}</div>}
        </div>

        <div className="tf-panel">
          <div className="tf-panel-title">Rozložení úkolů podle stavu</div>
          {statusData.length === 0 ? <div className="tf-muted">Zatím žádné úkoly.</div> : (
            <div className="tf-donut-wrap">
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie data={statusData} dataKey="value" innerRadius={48} outerRadius={75} paddingAngle={3} strokeWidth={0}>
                    {statusData.map((d, i) => <Cell key={i} fill={d.color} />)}
                  </Pie>
                  <Tooltip formatter={(v, n) => [v, n]} />
                </PieChart>
              </ResponsiveContainer>
              <div className="tf-legend">
                {statusData.map((d) => (
                  <span key={d.name}><span className="tf-col-dot" style={{ background: d.color }} /> {d.name} ({d.value})</span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="tf-panel">
          <div className="tf-panel-title">Otevřené úkoly podle projektů</div>
          {projectLoad.length === 0 ? <div className="tf-muted">Zatím žádné otevřené úkoly.</div> : (
            <ResponsiveContainer width="100%" height={Math.max(120, projectLoad.length * 46)}>
              <BarChart data={projectLoad} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11.5 }} />
                <Tooltip formatter={(v) => [v, "Úkolů"]} />
                <Bar dataKey="počet" radius={[0, 6, 6, 0]} barSize={18}>
                  {projectLoad.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="tf-panel">
          <div className="tf-panel-title">Dokončené úkoly — posledních 14 dní</div>
          {!anyTrend ? <div className="tf-muted">Graf se naplní, jakmile začnete dokončovat úkoly.</div> : (
            <ResponsiveContainer width="100%" height={170}>
              <BarChart data={last14} margin={{ left: -22, right: 6 }}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={1} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => [v, "Hotovo"]} />
                <Bar dataKey="hotovo" fill="#5DA283" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="tf-panel">
          <div className="tf-panel-title">Vytížení týmu <span className="tf-muted">(otevřené úkoly)</span></div>
          {memberLoad.length === 0 && <div className="tf-muted">Přidejte členy týmu v sekci Tým.</div>}
          {memberLoad.map(({ m, open: o }) => (
            <div key={m.id} className="tf-load-row">
              <span className="tf-avatar" style={{ background: m.color, margin: 0, border: "none" }}>{initials(m.name)}</span>
              <span className="tf-load-name">{m.name}</span>
              <span className="tf-load-bar"><span style={{ width: (o / maxOpen) * 100 + "%", background: m.color }} /></span>
              <span className="tf-load-num">{o}</span>
            </div>
          ))}
        </div>

        <div className="tf-panel">
          <div className="tf-panel-title">Otevřené úkoly podle priority</div>
          {prioOpen.map(({ p, n }) => (
            <div key={p} className="tf-load-row">
              <span className="tf-pill" style={{ background: PRIORITIES[p].bg, color: PRIORITIES[p].fg, width: 64, textAlign: "center" }}>{PRIORITIES[p].label}</span>
              <span className="tf-load-bar"><span style={{ width: open.length ? (n / Math.max(1, open.length)) * 100 + "%" : 0, background: PRIORITIES[p].fg }} /></span>
              <span className="tf-load-num">{n}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= MŮJ DASHBOARD ================= */
function Dashboard({ tasks, projects, members, currentUser, isMine, onOpenTask, onGoMine }) {
  const mine = tasks.filter((t) => isMine(t, currentUser.id));
  const open = mine.filter((t) => t.status !== "done");
  const overdue = mine.filter(isOverdue);
  const t0 = todayISO();
  const tom = new Date(); tom.setDate(tom.getDate() + 1); const tomISO = tom.toISOString().slice(0, 10);
  const dueToday = open.filter((t) => t.due === t0);
  const dueTomorrow = open.filter((t) => t.due === tomISO);
  const doneWeek = mine.filter((t) => t.completedAt && (new Date(t.completedAt) >= new Date(Date.now() - 7 * 864e5)));

  // moje podúkoly s termínem
  const mySubs = [];
  tasks.forEach((t) => (t.subtasks || []).forEach((sb) => {
    if ((sb.assignees || []).includes(currentUser.id) && !sb.done) mySubs.push({ parent: t, sub: sb });
  }));

  const projectOf = (id) => projects.find((p) => p.id === id);
  const soon = open.filter((t) => t.due).sort((a, b) => (a.due < b.due ? -1 : 1)).slice(0, 6);

  return (
    <div className="tf-analytics">
      <div className="tf-kpis">
        <KPI label="Moje otevřené úkoly" value={open.length} accent="#4573D2" />
        <KPI label="Po termínu" value={overdue.length} accent={overdue.length ? "#C0392B" : "#5DA283"} />
        <KPI label="Termín dnes" value={dueToday.length} accent="#E8A33D" />
        <KPI label="Hotovo za 7 dní" value={doneWeek.length} accent="#5DA283" />
      </div>

      <div className="tf-ana-grid">
        <div className="tf-panel">
          <div className="tf-panel-title">🔥 Dnes &amp; po termínu</div>
          {[...overdue, ...dueToday.filter((t) => !overdue.includes(t))].length === 0 && <div className="tf-muted" style={{ padding: "8px 0" }}>Nic nehoří. Užijte si den 🎉</div>}
          {[...overdue, ...dueToday.filter((t) => !overdue.includes(t))].slice(0, 8).map((t) => (
            <button key={t.id} className="tf-agenda-row" onClick={() => onOpenTask(t)}>
              <span className="tf-dot sm" style={{ background: projectOf(t.projectId)?.color || "#7A8699" }} />
              <span className="tf-agenda-title">{t.title}</span>
              <span className={"tf-due" + (isOverdue(t) ? " late" : "")}>{fmtDue(t.due)}</span>
            </button>
          ))}
        </div>

        <div className="tf-panel">
          <div className="tf-panel-title">📌 Podúkoly přiřazené mně <span className="tf-muted">({mySubs.length})</span></div>
          {mySubs.length === 0 && <div className="tf-muted" style={{ padding: "8px 0" }}>Žádné otevřené podúkoly pro vás.</div>}
          {mySubs.slice(0, 8).map(({ parent, sub }) => (
            <button key={sub.id} className="tf-agenda-row" onClick={() => onOpenTask(parent)}>
              <span className="tf-subicon" style={{ fontSize: 13 }}>☑</span>
              <span className="tf-agenda-title">{sub.title}</span>
              <span className="tf-muted" style={{ fontSize: 11.5 }}>v „{parent.title.length > 20 ? parent.title.slice(0, 19) + "…" : parent.title}"</span>
              {sub.due && <span className={"tf-due" + (new Date(sub.due + "T23:59:59") < new Date() ? " late" : "")}>{fmtDue(sub.due)}</span>}
            </button>
          ))}
        </div>

        <div className="tf-panel">
          <div className="tf-panel-title">📅 Nejbližší termíny</div>
          {soon.length === 0 && <div className="tf-muted" style={{ padding: "8px 0" }}>Žádné nadcházející termíny.</div>}
          {soon.map((t) => (
            <button key={t.id} className="tf-agenda-row" onClick={() => onOpenTask(t)}>
              <span className="tf-dot sm" style={{ background: projectOf(t.projectId)?.color || "#7A8699" }} />
              <span className="tf-agenda-title">{t.title}</span>
              <span className={"tf-due" + (isOverdue(t) ? " late" : "")}>{fmtDue(t.due)}</span>
            </button>
          ))}
          <button className="tf-link-btn" style={{ marginTop: 8 }} onClick={onGoMine}>Zobrazit všechny mé úkoly →</button>
        </div>
      </div>
    </div>
  );
}

/* ================= MOJE ÚKOLY ================= */
function MyTasks({ tasks, projects, members, currentUser, isMine, onOpenTask, onToggle }) {
  const projectOf = (id) => projects.find((p) => p.id === id);
  const mine = tasks.filter((t) => isMine(t, currentUser.id));
  const groups = COLUMNS.map((col) => ({ col, items: mine.filter((t) => t.status === col.id) })).filter((g) => g.items.length);

  const subReason = (t) => {
    const direct = (t.assignees || []).includes(currentUser.id);
    const mySubs = (t.subtasks || []).filter((sb) => (sb.assignees || []).includes(currentUser.id));
    return { direct, mySubs };
  };

  return (
    <div className="tf-list">
      {mine.length === 0 && <div className="tf-empty big">Zatím vám není přiřazený žádný úkol ani podúkol.</div>}
      {groups.map(({ col, items }) => (
        <div key={col.id} className="tf-list-group">
          <div className="tf-list-group-head">
            <span className="tf-col-dot" style={{ background: col.accent }} />{col.label} <span className="tf-muted">({items.length})</span>
          </div>
          {items.map((t) => {
            const { direct, mySubs } = subReason(t);
            const p = projectOf(t.projectId);
            return (
              <div key={t.id} className="tf-row" onClick={() => onOpenTask(t)}>
                <button className={"tf-check" + (t.status === "done" ? " done" : "")}
                  onClick={(e) => { e.stopPropagation(); onToggle(t.id, t.status === "done" ? "todo" : "done"); }}>✓</button>
                <span className={"tf-row-title" + (t.status === "done" ? " strike" : "")}>{t.title}</span>
                {!direct && mySubs.length > 0 && <span className="tf-sub-badge">podúkol pro vás</span>}
                {mySubs.length > 0 && <span className="tf-sub-count">☑ {mySubs.filter((s) => s.done).length}/{mySubs.length} mých</span>}
                {p && <span className="tf-proj-chip"><span className="tf-dot sm" style={{ background: p.color }} />{p.name}</span>}
                {t.due && <span className={"tf-due" + (isOverdue(t) ? " late" : "")}>{fmtDue(t.due)}</span>}
                <span className="tf-pill" style={{ background: PRIORITIES[t.priority].bg, color: PRIORITIES[t.priority].fg }}>{PRIORITIES[t.priority].label}</span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function KPI({ label, value, accent, sub }) {
  return (
    <div className="tf-kpi" style={{ borderTopColor: accent }}>
      <div className="tf-kpi-value" style={{ color: accent }}>{value}</div>
      <div className="tf-kpi-label">{label}</div>
      {sub}
    </div>
  );
}

/* ================= karta úkolu ================= */
function TaskCard({ task, project, members, showProject, onDragStart, onClick }) {
  const pr = PRIORITIES[task.priority];
  return (
    <div className="tf-card" draggable onDragStart={onDragStart} onClick={onClick}>
      <div className="tf-card-top">
        <span className="tf-pill" style={{ background: pr.bg, color: pr.fg }}>{pr.label}</span>
        {task.due && <span className={"tf-due" + (isOverdue(task) ? " late" : "")}>{fmtDue(task.due)}</span>}
      </div>
      <div className="tf-card-title">{task.title}</div>
      {task.desc && <div className="tf-card-desc">{task.desc}</div>}
      {(task.subtasks || []).length > 0 && (
        <div className="tf-card-subs">
          <span className="tf-subicon">☑</span>
          {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
          <span className="tf-card-subbar"><span style={{ width: (task.subtasks.filter((s) => s.done).length / task.subtasks.length) * 100 + "%" }} /></span>
        </div>
      )}
      <div className="tf-card-foot">
        <Avatars ids={task.assignees} members={members} />
        {(task.tags || []).map((t) => <span key={t} className="tf-tag">{t}</span>)}
        {showProject && project && (
          <span className="tf-proj-chip"><span className="tf-dot sm" style={{ background: project.color }} />{project.name}</span>
        )}
        <span style={{ flex: 1 }} />
        {(task.attachments || []).length > 0 && <span className="tf-card-meta" title="Přílohy">📎 {task.attachments.length}</span>}
        {(task.comments || []).length > 0 && <span className="tf-card-meta" title="Komentáře">💬 {task.comments.length}</span>}
      </div>
    </div>
  );
}

function Avatars({ ids = [], members }) {
  const list = ids.map((id) => members.find((m) => m.id === id)).filter(Boolean);
  if (!list.length) return null;
  return (
    <span className="tf-avatars">
      {list.slice(0, 3).map((m) => (
        <span key={m.id} className="tf-avatar" style={{ background: m.color }} title={`${m.name} (${m.email})`}>{initials(m.name)}</span>
      ))}
      {list.length > 3 && <span className="tf-avatar more">+{list.length - 3}</span>}
    </span>
  );
}

/* ================= modal úkolu ================= */
function TaskModal({ modal, projects, members, defaultProject, tasks, currentUser, onSaveAttachment, onLoadAttachment, onDeleteAttachment, onOpenTask, onSave, onDelete, onClose }) {
  const original = modal.task ? tasks.find((x) => x.id === modal.task.id) || modal.task : null;
  const isNew = !original;

  const [title, setTitle] = useState(original?.title || "");
  const [desc, setDesc] = useState(original?.desc || "");
  const [projectId, setProjectId] = useState(original?.projectId || defaultProject || "");
  const [status, setStatus] = useState(original?.status || modal.status || "todo");
  const [priority, setPriority] = useState(original?.priority || "medium");
  const [due, setDue] = useState(original?.due || modal.due || "");
  const [tags, setTags] = useState((original?.tags || []).join(", "));
  const [assignees, setAssignees] = useState(original?.assignees || []);
  const [subtasks, setSubtasks] = useState(original?.subtasks || []);
  const [comments, setComments] = useState(original?.comments || []);
  const activity = original?.activity || [];
  const [attachments, setAttachments] = useState(original?.attachments || []);
  const [newSub, setNewSub] = useState("");
  const [comment, setComment] = useState("");
  const [tab, setTab] = useState("comments"); // comments | activity
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkName, setLinkName] = useState("");
  const [uploadWarn, setUploadWarn] = useState("");
  const [preview, setPreview] = useState(null); // {name, dataUrl, type}
  const fileRef = useRef(null);

  const authorName = currentUser?.name || "Já";
  const toggleAssignee = (id) => setAssignees((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  const addSub = () => {
    if (!newSub.trim()) return;
    setSubtasks((s) => [...s, { id: uid(), title: newSub.trim(), done: false, due: "", assignees: [] }]);
    setNewSub("");
  };
  const updateSub = (id, patch) => setSubtasks((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const removeSub = (id) => setSubtasks((s) => s.filter((x) => x.id !== id));
  const toggleSubAssignee = (id, mid) =>
    setSubtasks((s) => s.map((x) => (x.id === id ? { ...x, assignees: (x.assignees || []).includes(mid) ? x.assignees.filter((a) => a !== mid) : [...(x.assignees || []), mid] } : x)));
  const subDone = subtasks.filter((s) => s.done).length;

  // úkoly, kde je aktuální uživatel v subtasku – pro proklik "můj subtask"
  const promoteSubToTask = (sb) => {
    // vytvoří samostatný úkol z podúkolu a otevře ho
    const nt = {
      id: uid(), projectId, title: sb.title, desc: "", status: "todo", priority,
      due: sb.due || "", tags: [], assignees: sb.assignees || [], subtasks: [], comments: [], activity: [], attachments: [], createdAt: todayISO(), completedAt: null,
    };
    // odebereme subtask z tohoto úkolu a uložíme oba
    const remaining = subtasks.filter((x) => x.id !== sb.id);
    setSubtasks(remaining);
    onSave(buildTask({ subtasks: remaining }), true);
    onSave(nt, true);
    setTimeout(() => onOpenTask(nt), 0);
  };

  const buildTask = (extra = {}) => ({
    id: original?.id || uid(), projectId,
    title: title.trim() || "Bez názvu", desc: desc.trim(), status, priority, due,
    tags: tags.split(",").map((s) => s.trim()).filter(Boolean),
    assignees, subtasks, comments, activity, attachments,
    ...extra,
  });

  // živé ukládání (jen u existujícího úkolu) – panel zůstává otevřený
  const persist = (extra) => { if (original) onSave(buildTask(extra), true); };

  const submit = () => {
    if (!title.trim() || !projectId) return;
    onSave(buildTask(), false);
  };

  const addComment = () => {
    if (!comment.trim()) return;
    const c = { id: uid(), author: authorName, text: comment.trim(), at: new Date().toISOString() };
    const next = [...comments, c];
    setComments(next);
    setComment("");
    persist({ comments: next });
  };
  const deleteComment = (id) => {
    const next = comments.filter((c) => c.id !== id);
    setComments(next);
    persist({ comments: next });
  };

  const MAX_INLINE = 3 * 1024 * 1024; // 3 MB
  const onPickFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadWarn("");
    if (file.size > MAX_INLINE) {
      setUploadWarn(`Soubor „${file.name}" má ${(file.size / 1024 / 1024).toFixed(1)} MB — pro nahrání přímo do appky je limit 3 MB. Vložte ho radši jako odkaz (Google Drive / Dropbox).`);
      setLinkOpen(true); setLinkName(file.name);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const attId = uid();
      const att = { id: attId, kind: "file", name: file.name, size: file.size, type: file.type, at: new Date().toISOString() };
      const ok = await onSaveAttachment(attId, reader.result);
      if (!ok) { setUploadWarn("Uložení souboru se nepovedlo (možná je plné úložiště). Zkuste menší soubor nebo odkaz."); return; }
      const next = [...attachments, att];
      setAttachments(next);
      persist({ attachments: next });
    };
    reader.readAsDataURL(file);
  };
  const addLink = () => {
    let url = linkUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    const att = { id: uid(), kind: "link", name: linkName.trim() || url, url, at: new Date().toISOString() };
    const next = [...attachments, att];
    setAttachments(next);
    persist({ attachments: next });
    setLinkOpen(false); setLinkUrl(""); setLinkName(""); setUploadWarn("");
  };
  const removeAttachment = (att) => {
    if (att.kind === "file") onDeleteAttachment(att.id);
    const next = attachments.filter((a) => a.id !== att.id);
    setAttachments(next);
    persist({ attachments: next });
  };
  const openFile = async (att) => {
    const dataUrl = await onLoadAttachment(att.id);
    if (!dataUrl) { alert("Soubor se nepodařilo načíst."); return; }
    if ((att.type || "").startsWith("image/") || (att.type || "").includes("pdf")) {
      setPreview({ name: att.name, dataUrl, type: att.type });
    } else {
      const a = document.createElement("a");
      a.href = dataUrl; a.download = att.name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    }
  };

  const fileIcon = (att) => {
    if (att.kind === "link") return "🔗";
    const t = (att.type || "") + " " + att.name.toLowerCase();
    if (t.includes("pdf")) return "📕";
    if (t.match(/sheet|excel|xlsx|xls|csv/)) return "📊";
    if (t.match(/image|png|jpg|jpeg|gif|webp/)) return "🖼";
    if (t.match(/word|docx|doc/)) return "📘";
    if (t.match(/zip|rar|7z/)) return "🗜";
    return "📎";
  };

  return (
    <div className="tf-overlay right" onClick={onClose}>
      <div className="tf-panel-detail" onClick={(e) => e.stopPropagation()}>
        {/* horní lišta */}
        <div className="tf-pd-top">
          {original && (
            <button className={"tf-pd-complete" + (status === "done" ? " done" : "")}
              onClick={() => { const ns = status === "done" ? "todo" : "done"; setStatus(ns); persist({ status: ns }); }}>
              ✓ {status === "done" ? "Dokončeno" : "Označit jako hotové"}
            </button>
          )}
          <span style={{ flex: 1 }} />
          {original && <button className="tf-danger" onClick={() => onDelete(original.id)}>Smazat úkol</button>}
          <button className="tf-pd-close" onClick={onClose} title="Zavřít">×</button>
        </div>

        <div className="tf-pd-scroll">
          {/* název */}
          <textarea className="tf-pd-title" rows={1} value={title}
            onChange={(e) => setTitle(e.target.value)} onBlur={() => persist()}
            placeholder="Název úkolu" autoFocus={isNew} />

          {/* vlastnosti */}
          <div className="tf-pd-props">
            <div className="tf-pd-prop">
              <span className="tf-pd-plabel">Přiřazeno</span>
              <div className="tf-assignee-pick">
                {members.length === 0 && <span className="tf-muted">Přidejte členy v sekci Tým.</span>}
                {members.map((m) => (
                  <button key={m.id} className={"tf-assignee-chip" + (assignees.includes(m.id) ? " on" : "")}
                    onClick={() => { toggleAssignee(m.id); }} onBlur={() => persist()} title={m.email}>
                    <span className="tf-avatar" style={{ background: m.color }}>{initials(m.name)}</span>{m.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="tf-pd-prow">
              <div className="tf-pd-prop">
                <span className="tf-pd-plabel">Termín</span>
                <input type="date" value={due} onChange={(e) => setDue(e.target.value)} onBlur={() => persist()} />
              </div>
              <div className="tf-pd-prop">
                <span className="tf-pd-plabel">Projekt</span>
                <select value={projectId} onChange={(e) => { setProjectId(e.target.value); }} onBlur={() => persist()}>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            </div>

            <div className="tf-pd-prow">
              <div className="tf-pd-prop">
                <span className="tf-pd-plabel">Stav</span>
                <select value={status} onChange={(e) => { setStatus(e.target.value); }} onBlur={() => persist()}>
                  {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div className="tf-pd-prop">
                <span className="tf-pd-plabel">Priorita</span>
                <select value={priority} onChange={(e) => { setPriority(e.target.value); }} onBlur={() => persist()}>
                  <option value="high">Vysoká</option><option value="medium">Střední</option><option value="low">Nízká</option>
                </select>
              </div>
            </div>

            <div className="tf-pd-prop">
              <span className="tf-pd-plabel">Štítky</span>
              <input value={tags} onChange={(e) => setTags(e.target.value)} onBlur={() => persist()} placeholder="design, klient, faktura…" />
            </div>
          </div>

          {/* popis */}
          <div className="tf-pd-section">
            <div className="tf-pd-slabel">Popis</div>
            <textarea className="tf-pd-desc" rows={4} value={desc}
              onChange={(e) => setDesc(e.target.value)} onBlur={() => persist()}
              placeholder="Přidejte detailnější popis, kontext, odkazy…" />
          </div>

          {/* podúkoly */}
          <div className="tf-pd-section">
            <div className="tf-pd-slabel">
              Podúkoly {subtasks.length > 0 && <span className="tf-muted">· {subDone}/{subtasks.length} hotovo</span>}
            </div>
            {subtasks.length > 0 && <div className="tf-subprogress"><span style={{ width: (subDone / subtasks.length) * 100 + "%" }} /></div>}
            <div className="tf-subs">
              {subtasks.map((s) => {
                const mineSub = (s.assignees || []).includes(currentUser?.id);
                return (
                <div key={s.id} className={"tf-sub" + (mineSub ? " mine" : "")}>
                  <div className="tf-sub-main">
                    <button className={"tf-check sm" + (s.done ? " done" : "")} onClick={() => { updateSub(s.id, { done: !s.done }); persist(); }}>✓</button>
                    <input className={"tf-sub-title" + (s.done ? " strike" : "")} value={s.title}
                      onChange={(e) => updateSub(s.id, { title: e.target.value })} onBlur={() => persist()} placeholder="Název podúkolu" />
                    {mineSub && <span className="tf-sub-mine-badge">pro vás</span>}
                    <input className="tf-sub-date" type="date" value={s.due || ""} onChange={(e) => { updateSub(s.id, { due: e.target.value }); }} onBlur={() => persist()} title="Deadline podúkolu" />
                    {original && <button className="tf-sub-promote" onClick={() => promoteSubToTask(s)} title="Povýšit na samostatný úkol">↗</button>}
                    <button className="tf-x" onClick={() => { removeSub(s.id); persist(); }} title="Smazat podúkol">×</button>
                  </div>
                  {members.length > 0 && (
                    <div className="tf-sub-assignees">
                      <span className="tf-muted">Kdo:</span>
                      {members.map((m) => (
                        <button key={m.id} className={"tf-sub-chip" + ((s.assignees || []).includes(m.id) ? " on" : "")}
                          onClick={() => { toggleSubAssignee(s.id, m.id); persist(); }} title={m.email}>
                          <span className="tf-avatar" style={{ background: m.color }}>{initials(m.name)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                );
              })}
              <div className="tf-sub-add">
                <input value={newSub} onChange={(e) => setNewSub(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSub(); persist(); } }}
                  placeholder="Přidat podúkol a stisknout Enter…" />
                <button className="tf-ghost" onClick={() => { addSub(); persist(); }} disabled={!newSub.trim()}>Přidat</button>
              </div>
            </div>
          </div>

          {/* přílohy */}
          <div className="tf-pd-section">
            <div className="tf-pd-slabel">Přílohy <span className="tf-muted">· Excel, PDF, obrázky nebo odkaz</span></div>
            <div className="tf-att-list">
              {attachments.map((att) => (
                <div key={att.id} className="tf-att">
                  <span className="tf-att-ico">{fileIcon(att)}</span>
                  {att.kind === "file" ? (
                    <button className="tf-att-name" onClick={() => openFile(att)} title="Otevřít / stáhnout">{att.name}</button>
                  ) : (
                    <a className="tf-att-name" href={att.url} target="_blank" rel="noreferrer">{att.name}</a>
                  )}
                  <span className="tf-att-meta">{att.kind === "file" ? fmtSize(att.size) : "odkaz"}</span>
                  <button className="tf-x" onClick={() => removeAttachment(att)} title="Odebrat">×</button>
                </div>
              ))}
              {attachments.length === 0 && <div className="tf-muted" style={{ padding: "4px 0" }}>Zatím žádné přílohy.</div>}
            </div>
            {!original && <div className="tf-warn">Přílohy a komentáře můžete přidávat po prvním uložení úkolu.</div>}
            {original && (
              <div className="tf-att-actions">
                <input ref={fileRef} type="file" style={{ display: "none" }} onChange={onPickFile} />
                <button className="tf-ghost" onClick={() => fileRef.current?.click()}>⬆ Nahrát soubor</button>
                <button className="tf-ghost" onClick={() => setLinkOpen((v) => !v)}>🔗 Vložit odkaz</button>
              </div>
            )}
            {uploadWarn && <div className="tf-warn">{uploadWarn}</div>}
            {linkOpen && original && (
              <div className="tf-link-form">
                <input placeholder="Odkaz (https://…)" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
                <input placeholder="Název (volitelné)" value={linkName} onChange={(e) => setLinkName(e.target.value)} />
                <button className="tf-primary" onClick={addLink} disabled={!linkUrl.trim()}>Přidat</button>
              </div>
            )}
          </div>

          {/* komentáře + aktivita */}
          {original && (
            <div className="tf-pd-section">
              <div className="tf-pd-tabs">
                <button className={tab === "comments" ? "on" : ""} onClick={() => setTab("comments")}>Komentáře ({comments.length})</button>
                <button className={tab === "activity" ? "on" : ""} onClick={() => setTab("activity")}>Historie ({activity.length})</button>
              </div>

              {tab === "comments" && (
                <div className="tf-comments">
                  {comments.map((c) => (
                    <div key={c.id} className="tf-comment">
                      <span className="tf-avatar" style={{ background: colorFor(c.author, members), margin: 0, border: "none", flexShrink: 0 }}>{initials(c.author)}</span>
                      <div className="tf-comment-body">
                        <div className="tf-comment-head"><b>{c.author}</b> <span className="tf-muted">{fmtDateTime(c.at)}</span>
                          <button className="tf-x" onClick={() => deleteComment(c.id)} title="Smazat">×</button>
                        </div>
                        <div className="tf-comment-text">{c.text}</div>
                      </div>
                    </div>
                  ))}
                  {comments.length === 0 && <div className="tf-muted" style={{ padding: "6px 0" }}>Zatím žádné komentáře.</div>}
                  <div className="tf-comment-add">
                    <span className="tf-avatar" style={{ background: currentUser?.color || "#4573D2", margin: 0, border: "none", flexShrink: 0 }}>{initials(authorName)}</span>
                    <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) addComment(); }}
                      placeholder="Napište komentář… (Cmd/Ctrl+Enter odešle)" />
                    <button className="tf-primary" onClick={addComment} disabled={!comment.trim()}>Odeslat</button>
                  </div>
                </div>
              )}

              {tab === "activity" && (
                <div className="tf-activity">
                  {[...activity].reverse().map((a, i) => (
                    <div key={i} className="tf-act-row">
                      <span className="tf-act-dot" />
                      <span className="tf-act-text">{a.text}</span>
                      <span className="tf-muted">{fmtDateTime(a.at)}</span>
                    </div>
                  ))}
                  <div className="tf-act-row">
                    <span className="tf-act-dot" />
                    <span className="tf-act-text">Úkol vytvořen</span>
                    <span className="tf-muted">{fmtDate(original.createdAt)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* patička – jen u nového úkolu */}
        {!original && (
          <div className="tf-pd-foot">
            <button className="tf-ghost" onClick={onClose}>Zrušit</button>
            <span style={{ flex: 1 }} />
            <button className="tf-primary" onClick={submit} disabled={!title.trim()}>Vytvořit úkol</button>
          </div>
        )}
        {original && <div className="tf-pd-foot save"><span className="tf-muted">Změny se ukládají automaticky ✓</span></div>}
      </div>

      {/* náhled souboru */}
      {preview && (
        <div className="tf-preview-overlay" onClick={() => setPreview(null)}>
          <div className="tf-preview" onClick={(e) => e.stopPropagation()}>
            <div className="tf-preview-head"><b>{preview.name}</b><button className="tf-pd-close" onClick={() => setPreview(null)}>×</button></div>
            {(preview.type || "").startsWith("image/")
              ? <img src={preview.dataUrl} alt={preview.name} />
              : <iframe src={preview.dataUrl} title={preview.name} />}
          </div>
        </div>
      )}
    </div>
  );
}


/* ================= schůzky ================= */
function MeetingsPage({ meetings, projects, members, onSave, onDelete, onImport }) {
  const [draft, setDraft] = useState(null);
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const recRef = useRef(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const newMeeting = () => {
    setMicError(""); setAiError("");
    setDraft({ id: uid(), title: "", date: todayISO(), transcript: "", summary: "", extracted: null, projectId: projects[0]?.id || "" });
  };

  const startRec = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setMicError("Tento prohlížeč/prostředí neumožňuje přístup k mikrofonu. Vložte přepis schůzky jako text níže — AI souhrn bude fungovat stejně.");
      return;
    }
    try {
      const rec = new SR();
      rec.lang = "cs-CZ"; rec.continuous = true; rec.interimResults = false;
      rec.onresult = (ev) => {
        let chunk = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) chunk += ev.results[i][0].transcript + " ";
        }
        if (chunk && draftRef.current) setDraft((d) => ({ ...d, transcript: (d.transcript + " " + chunk).trim() }));
      };
      rec.onerror = (e) => {
        setRecording(false);
        setMicError("Mikrofon se nepodařilo spustit (" + (e.error || "blokováno") + "). Vložte přepis jako text — vše ostatní funguje.");
      };
      rec.onend = () => setRecording(false);
      rec.start();
      recRef.current = rec;
      setRecording(true); setMicError("");
    } catch (e) {
      setMicError("Nahrávání není v tomto prostředí dostupné. Vložte přepis jako text níže.");
    }
  };
  const stopRec = () => { try { recRef.current?.stop(); } catch (e) {} setRecording(false); };

  const runAI = async () => {
    if (!draft?.transcript.trim()) return;
    setAiBusy(true); setAiError("");
    const memberList = members.map((m) => `- ${m.name} (${m.email})`).join("\n") || "(žádní)";
    const prompt = `Jsi asistent pro zápisy ze schůzek. Níže je přepis schůzky v češtině.

Členové týmu, kterým lze úkoly přiřadit:
${memberList}

Přepis schůzky:
"""
${draft.transcript.slice(0, 12000)}
"""

Vrať POUZE validní JSON bez markdownu a bez jakéhokoli dalšího textu, v této struktuře:
{
  "summary": "stručný zápis ze schůzky v češtině (3-6 vět: hlavní body, rozhodnutí, závěry)",
  "tasks": [
    {"title": "krátký název úkolu", "desc": "1 věta detailu", "priority": "high|medium|low", "assigneeEmail": "email člena týmu nebo null", "tags": ["volitelný štítek"]}
  ]
}
Úkoly extrahuj jen ty, které ze schůzky skutečně vyplývají. Přiřazuj pouze emaily ze seznamu výše, jinak null.`;

    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000, messages: [{ role: "user", content: prompt }] }),
      });
      if (response.status === 503) {
        setAiError("AI zápisy zatím nejsou aktivní — přidejte ANTHROPIC_API_KEY v nastavení Vercel projektu (Settings → Environment Variables) a znovu nasaďte.");
        setAiBusy(false);
        return;
      }
      const data = await response.json();
      const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
      const clean = text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);
      const tasksOut = (parsed.tasks || []).map((t) => ({
        title: t.title || "Úkol", desc: t.desc || "",
        priority: ["high", "medium", "low"].includes(t.priority) ? t.priority : "medium",
        tags: Array.isArray(t.tags) ? t.tags : [],
        assignees: t.assigneeEmail ? members.filter((m) => m.email.toLowerCase() === String(t.assigneeEmail).toLowerCase()).map((m) => m.id) : [],
        due: "",
      }));
      setDraft((d) => ({ ...d, summary: parsed.summary || "", extracted: tasksOut }));
    } catch (e) {
      console.error(e);
      setAiError("Zpracování se nepovedlo. Zkuste to prosím znovu.");
    }
    setAiBusy(false);
  };

  const saveDraft = () => {
    if (!draft.title.trim() && !draft.transcript.trim()) return;
    stopRec();
    onSave({ ...draft, title: draft.title.trim() || "Schůzka " + fmtDate(draft.date) });
    setDraft(null);
  };

  const importExtracted = () => {
    if (!draft?.extracted?.length || !draft.projectId) return;
    onImport(draft.extracted, draft.projectId);
    saveDraft();
  };

  if (draft) {
    return (
      <div className="tf-meeting-editor">
        <div className="tf-meeting-paper">
          <div className="tf-grid2">
            <div><label>Název schůzky</label>
              <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Např. Týdenní porada" /></div>
            <div><label>Datum</label>
              <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></div>
          </div>

          <div className="tf-rec-bar">
            {!recording
              ? <button className="tf-rec-btn" onClick={startRec}>● Nahrávat (diktát)</button>
              : <button className="tf-rec-btn live" onClick={stopRec}>■ Zastavit nahrávání</button>}
            <span className="tf-muted">…nebo vložte přepis / poznámky ručně:</span>
          </div>
          {micError && <div className="tf-warn">{micError}</div>}

          <textarea className="tf-transcript" rows={9} value={draft.transcript}
            onChange={(e) => setDraft({ ...draft, transcript: e.target.value })}
            placeholder="Sem se zapisuje diktát, nebo vložte přepis schůzky (např. z Teams/Meet/Zoom)…" />

          <div className="tf-ai-bar">
            <button className="tf-primary" disabled={!draft.transcript.trim() || aiBusy} onClick={runAI}>
              {aiBusy ? "Zpracovávám…" : "✨ Vytvořit zápis a úkoly (AI)"}
            </button>
            {aiError && <span className="tf-warn inline">{aiError}</span>}
          </div>

          {draft.summary && (
            <div className="tf-summary">
              <div className="tf-summary-label">Zápis ze schůzky</div>
              <p>{draft.summary}</p>
            </div>
          )}

          {draft.extracted && (
            <div className="tf-extracted">
              <div className="tf-summary-label">Navržené úkoly ({draft.extracted.length})</div>
              {draft.extracted.length === 0 && <div className="tf-muted">Ze schůzky nevyplynuly žádné úkoly.</div>}
              {draft.extracted.map((t, i) => (
                <div key={i} className="tf-extracted-row">
                  <span className="tf-pill" style={{ background: PRIORITIES[t.priority].bg, color: PRIORITIES[t.priority].fg }}>{PRIORITIES[t.priority].label}</span>
                  <div>
                    <b>{t.title}</b>
                    {t.desc && <div className="tf-muted" style={{ fontSize: 12 }}>{t.desc}</div>}
                  </div>
                  <Avatars ids={t.assignees} members={members} />
                  <button className="tf-x" onClick={() => setDraft((d) => ({ ...d, extracted: d.extracted.filter((_, j) => j !== i) }))}>×</button>
                </div>
              ))}
              {draft.extracted.length > 0 && (
                <div className="tf-import-bar">
                  <span>Importovat do projektu:</span>
                  <select value={draft.projectId} onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button className="tf-primary" onClick={importExtracted}>Importovat {draft.extracted.length} {plural(draft.extracted.length, "úkol", "úkoly", "úkolů")} a uložit</button>
                </div>
              )}
            </div>
          )}

          <div className="tf-modal-actions">
            <button className="tf-ghost" onClick={() => { stopRec(); setDraft(null); }}>Zrušit</button>
            <span style={{ flex: 1 }} />
            <button className="tf-primary" onClick={saveDraft} disabled={!draft.title.trim() && !draft.transcript.trim()}>Uložit schůzku</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="tf-meetings">
      <button className="tf-new-meeting" onClick={newMeeting}>🎙 Nová schůzka — nahrát nebo vložit přepis</button>
      {meetings.map((m) => (
        <div key={m.id} className="tf-meeting-card">
          <div className="tf-meeting-card-head">
            <b>{m.title}</b>
            <span className="tf-muted">{fmtDate(m.date)}</span>
            <span style={{ flex: 1 }} />
            <button className="tf-x" onClick={() => { if (confirm("Smazat schůzku?")) onDelete(m.id); }}>×</button>
          </div>
          {m.summary ? <p className="tf-meeting-sum">{m.summary}</p> : <p className="tf-meeting-sum tf-muted">Bez AI zápisu — uložen pouze přepis.</p>}
          {m.transcript && (
            <details>
              <summary>Zobrazit přepis</summary>
              <div className="tf-meeting-transcript">{m.transcript}</div>
            </details>
          )}
        </div>
      ))}
      {meetings.length === 0 && (
        <div className="tf-empty big">
          Zatím žádné schůzky.<br />Nahrajte diktát nebo vložte přepis a AI z něj vytvoří zápis a navrhne úkoly.
        </div>
      )}
    </div>
  );
}

/* ================= modaly: projekt / člen ================= */
function ProjectModal({ templates, onDeleteTemplate, onSave, onClose }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(PROJECT_COLORS[0]);
  const [templateId, setTemplateId] = useState("");
  const tpl = templates.find((t) => t.id === templateId);

  return (
    <div className="tf-overlay" onClick={onClose}>
      <div className="tf-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Nový projekt</h2>
        <label>Název projektu</label>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Např. Web pro klienta X" />

        <label>Šablona <span className="tf-muted">(volitelné — předvyplní úkoly)</span></label>
        <div className="tf-tpl-list">
          <button className={"tf-tpl" + (templateId === "" ? " on" : "")} onClick={() => setTemplateId("")}>
            <b>Prázdný projekt</b>
            <span className="tf-muted">Bez předvyplněných úkolů</span>
          </button>
          {templates.map((t) => (
            <button key={t.id} className={"tf-tpl" + (templateId === t.id ? " on" : "")} onClick={() => setTemplateId(t.id)}>
              <b>{t.name}</b>
              <span className="tf-muted">{t.tasks.length} {plural(t.tasks.length, "úkol", "úkoly", "úkolů")}{!t.builtin && " · vlastní"}</span>
              {!t.builtin && (
                <span className="tf-tpl-del" onClick={(e) => { e.stopPropagation(); if (confirm("Smazat tuto šablonu?")) { onDeleteTemplate(t.id); if (templateId === t.id) setTemplateId(""); } }}>×</span>
              )}
            </button>
          ))}
        </div>
        {tpl && (
          <div className="tf-tpl-preview">
            {tpl.tasks.slice(0, 5).map((t, i) => <div key={i}>• {t.title}</div>)}
            {tpl.tasks.length > 5 && <div className="tf-muted">…a dalších {tpl.tasks.length - 5}</div>}
          </div>
        )}

        <label>Barva</label>
        <div className="tf-colors">
          {PROJECT_COLORS.map((c) => (
            <button key={c} className={"tf-swatch" + (c === color ? " on" : "")} style={{ background: c }} onClick={() => setColor(c)} />
          ))}
        </div>
        <div className="tf-modal-actions">
          <span style={{ flex: 1 }} />
          <button className="tf-ghost" onClick={onClose}>Zrušit</button>
          <button className="tf-primary" disabled={!name.trim()} onClick={() => onSave(name.trim(), color, templateId)}>Vytvořit projekt</button>
        </div>
      </div>
    </div>
  );
}

function MemberModal({ onSave, onClose }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const valid = name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  return (
    <div className="tf-overlay" onClick={onClose}>
      <div className="tf-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Přidat člena týmu</h2>
        <label>Jméno</label>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Jana Nováková" />
        <label>E-mail</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jana@firma.cz" />
        {email && !valid && name.trim() && <div className="tf-warn">Zadejte platný e-mail.</div>}
        <div className="tf-modal-actions">
          <span style={{ flex: 1 }} />
          <button className="tf-ghost" onClick={onClose}>Zrušit</button>
          <button className="tf-primary" disabled={!valid} onClick={() => onSave(name.trim(), email.trim())}>Přidat člena</button>
        </div>
      </div>
    </div>
  );
}

/* ================= pomocné funkce ================= */
function normalize(d) {
  return {
    projects: d.projects || [],
    members: d.members || [],
    tasks: (d.tasks || []).map((t) => ({ assignees: [], timeEntries: [], subtasks: [], comments: [], activity: [], attachments: [], createdAt: null, completedAt: null, ...t })),
    meetings: d.meetings || [],
    templates: d.templates || [],
    docs: d.docs || [],
  };
}
function initials(name) {
  return name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
}
function fmtSize(b) {
  if (!b) return "";
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + " kB";
  return (b / 1024 / 1024).toFixed(1) + " MB";
}
function fmtDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("cs-CZ", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
}
function colorFor(name, members) {
  const m = members.find((x) => x.name === name);
  return m?.color || "#7A8699";
}
function fmtDate(d) {
  if (!d) return "";
  const date = new Date(d + "T00:00:00");
  return date.toLocaleDateString("cs-CZ", { day: "numeric", month: "short" });
}
function fmtDue(d) {
  if (!d) return "";
  const t = todayISO();
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  if (d === t) return "Dnes";
  if (d === tomorrow.toISOString().slice(0, 10)) return "Zítra";
  return fmtDate(d);
}
function fmtDur(s) {
  if (!s || s < 1) return "0m";
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m`;
  return `${sec}s`;
}
function isOverdue(t) {
  if (!t.due || t.status === "done") return false;
  return new Date(t.due + "T23:59:59") < new Date();
}
function plural(n, one, few, many) {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

/* ================= styly ================= */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Manrope:wght@600;700;800&family=Inter:wght@400;500;600&display=swap');

.tf-root{display:flex;height:100vh;background:#F2F3F6;font-family:Inter,system-ui,sans-serif;color:#1E2330;overflow:hidden;}
.tf-root *{box-sizing:border-box;}
button{font-family:inherit;cursor:pointer;}

/* ---- sidebar ---- */
.tf-side{width:248px;min-width:248px;background:#1E2330;color:#C8CDDA;display:flex;flex-direction:column;padding:20px 12px;gap:2px;overflow-y:auto;}
.tf-logo{font-family:Manrope;font-weight:800;font-size:19px;color:#fff;padding:0 10px 18px;display:flex;align-items:center;gap:8px;letter-spacing:-.3px;}
.tf-logo-mark{color:#E8604C;font-size:22px;}
.tf-side-label{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#6B7388;padding:16px 10px 6px;}
.tf-nav{position:relative;display:flex;align-items:center;gap:10px;width:100%;background:none;border:none;color:#C8CDDA;padding:9px 10px 13px;border-radius:8px;font-size:13.5px;text-align:left;transition:background .15s;}
.tf-nav:hover{background:rgba(255,255,255,.06);}
.tf-nav.active{background:rgba(255,255,255,.1);color:#fff;}
.tf-nav-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.tf-nav-ico{width:10px;font-size:13px;}
.tf-dot{width:10px;height:10px;border-radius:3px;flex-shrink:0;}
.tf-dot.sm{width:7px;height:7px;border-radius:2px;}
.tf-count{font-size:11px;color:#8B93A7;}
.tf-progress{position:absolute;left:30px;right:10px;bottom:5px;height:3px;background:rgba(255,255,255,.08);border-radius:2px;overflow:hidden;}
.tf-progress span{display:block;height:100%;border-radius:2px;transition:width .3s;}
.tf-add-project{margin-top:8px;background:none;border:1px dashed #3A4154;color:#8B93A7;border-radius:8px;padding:9px;font-size:13px;transition:all .15s;}
.tf-add-project:hover{color:#fff;border-color:#6B7388;}
.tf-side-user{margin-top:14px;display:flex;align-items:center;gap:9px;background:rgba(255,255,255,.05);border-radius:10px;padding:9px 10px;}
.tf-side-user .tf-avatar{width:30px;height:30px;font-size:11px;}
.tf-side-user-info{flex:1;min-width:0;}
.tf-side-user-name{font-size:12.5px;color:#fff;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.tf-side-user-email{font-size:11px;color:#8B93A7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.tf-side-logout{background:none;border:none;color:#8B93A7;font-size:16px;padding:2px 6px;}
.tf-side-logout:hover{color:#fff;}
.tf-side-foot{margin-top:auto;padding:14px 10px 4px;font-size:11.5px;color:#6B7388;}

/* ---- main / header ---- */
.tf-main{flex:1;display:flex;flex-direction:column;overflow:hidden;}
.tf-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;padding:22px 26px 14px;flex-wrap:wrap;}
.tf-head h1{font-family:Manrope;font-weight:800;font-size:24px;margin:0;letter-spacing:-.4px;}
.tf-sub{font-size:13px;color:#7A8699;margin-top:4px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
.tf-sub-time{color:#9AA1B2;}
.tf-del-project{background:none;border:none;color:#C0392B;font-size:12px;text-decoration:underline;padding:0;}
.tf-link-btn{background:none;border:none;color:#4573D2;font-size:12px;text-decoration:underline;padding:0;}
.tf-head-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
.tf-search{border:1px solid #DCDFE7;border-radius:8px;padding:8px 12px;font-size:13px;width:150px;background:#fff;}
.tf-search:focus,.tf-select:focus{outline:2px solid #4573D2;outline-offset:1px;}
.tf-select{border:1px solid #DCDFE7;border-radius:8px;padding:8px 10px;font-size:13px;background:#fff;max-width:160px;}
.tf-toggle{display:flex;background:#E4E6EC;border-radius:8px;padding:3px;}
.tf-toggle button{border:none;background:none;padding:6px 11px;font-size:13px;border-radius:6px;color:#5B6373;}
.tf-toggle button.on{background:#fff;color:#1E2330;font-weight:600;box-shadow:0 1px 3px rgba(20,25,40,.12);}
.tf-primary{background:#E8604C;color:#fff;border:none;border-radius:8px;padding:9px 16px;font-size:13.5px;font-weight:600;transition:background .15s;}
.tf-primary:hover{background:#D14F3C;}
.tf-primary:disabled{opacity:.5;cursor:default;}

/* ---- kalendář ---- */
.tf-calendar{flex:1;overflow-y:auto;padding:6px 26px 26px;}
.tf-cal-bar{display:flex;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap;}
.tf-cal-month{font-family:Manrope;font-weight:800;font-size:17px;text-transform:capitalize;min-width:170px;text-align:center;}
.tf-cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-bottom:6px;}
.tf-cal-headrow{margin-bottom:2px;}
.tf-cal-dayname{font-size:11px;font-weight:600;color:#7A8699;text-align:center;text-transform:uppercase;letter-spacing:.05em;padding:4px 0;}
.tf-cal-cell{background:#fff;border:1px solid #E7E9EF;border-radius:10px;min-height:104px;padding:6px;cursor:pointer;transition:border-color .15s;display:flex;flex-direction:column;gap:3px;overflow:hidden;}
.tf-cal-cell:hover{border-color:#4573D2;}
.tf-cal-cell.off{background:transparent;border:none;cursor:default;}
.tf-cal-cell.today{border-color:#E8604C;border-width:1.5px;}
.tf-cal-daynum{font-size:12px;font-weight:600;color:#7A8699;margin-bottom:2px;}
.tf-cal-today-badge{background:#E8604C;color:#fff;border-radius:50%;width:21px;height:21px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;}
.tf-cal-task{display:block;width:100%;text-align:left;background:#F4F5F8;border:none;border-left:3px solid;border-radius:5px;padding:3px 6px;font-size:11px;font-weight:500;color:#1E2330;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.tf-cal-task:hover{background:#EAEDF3;}
.tf-cal-task.done{text-decoration:line-through;color:#9AA1B2;}
.tf-cal-task.late{background:#FDE8E8;color:#C0392B;}
.tf-cal-more{font-size:10.5px;color:#7A8699;padding-left:4px;}

/* ---- šablony ---- */
.tf-tpl-list{display:flex;flex-direction:column;gap:6px;max-height:210px;overflow-y:auto;}
.tf-tpl{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:2px;background:#FAFBFC;border:1px solid #E7E9EF;border-radius:10px;padding:9px 30px 9px 12px;font-size:13px;text-align:left;color:#1E2330;transition:all .12s;}
.tf-tpl:hover{border-color:#9AA1B2;}
.tf-tpl.on{border-color:#4573D2;background:#EDF2FC;}
.tf-tpl-del{position:absolute;right:8px;top:8px;color:#9AA1B2;font-size:15px;padding:0 4px;cursor:pointer;}
.tf-tpl-del:hover{color:#C0392B;}
.tf-tpl-preview{background:#F8F9FB;border-radius:8px;padding:10px 12px;font-size:12px;color:#5B6373;margin-top:8px;line-height:1.6;}

/* ---- dokumentace ---- */
.tf-docs{flex:1;overflow-y:auto;padding:6px 26px 26px;max-width:760px;display:flex;flex-direction:column;gap:10px;}
.tf-docs-bar{display:flex;gap:10px;align-items:stretch;}
.tf-doc-card{background:#fff;border:1px solid #E7E9EF;border-radius:12px;padding:14px 16px;text-align:left;transition:box-shadow .15s;}
.tf-doc-card:hover{box-shadow:0 4px 12px rgba(20,25,40,.1);}
.tf-doc-card-head{display:flex;align-items:center;gap:10px;font-size:14px;flex-wrap:wrap;}
.tf-doc-preview{font-size:12.5px;color:#7A8699;margin-top:6px;line-height:1.5;}
.tf-docs-editor{flex:1;overflow-y:auto;padding:6px 26px 26px;}
.tf-docs-editor-bar{display:flex;align-items:center;gap:10px;margin-bottom:10px;}
.tf-doc-title{width:100%;border:none!important;font-family:Manrope;font-weight:800;font-size:22px!important;padding:6px 2px!important;letter-spacing:-.4px;background:transparent!important;}
.tf-doc-title:focus{outline:none!important;border-bottom:2px solid #4573D2!important;border-radius:0!important;}
.tf-doc-content{width:100%;border:1px solid #DCDFE7;border-radius:10px;padding:14px;font-size:13.5px;font-family:inherit;line-height:1.6;resize:vertical;}
.tf-doc-content:focus{outline:2px solid #4573D2;outline-offset:1px;}

/* ---- toast ---- */
.tf-toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#1E2330;color:#fff;border-radius:10px;padding:11px 20px;font-size:13px;box-shadow:0 8px 24px rgba(20,25,40,.3);z-index:90;animation:tfup .25s ease;}
@keyframes tfup{from{opacity:0;transform:translateX(-50%) translateY(10px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}

/* ---- analytika ---- */
.tf-analytics{flex:1;overflow-y:auto;padding:6px 26px 26px;}
.tf-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:14px;}
.tf-kpi{background:#fff;border:1px solid #E7E9EF;border-top:3px solid;border-radius:12px;padding:14px 16px;}
.tf-kpi-value{font-family:Manrope;font-weight:800;font-size:24px;letter-spacing:-.4px;}
.tf-kpi-label{font-size:12px;color:#7A8699;margin-top:2px;}
.tf-kpi-bar{display:block;height:4px;background:#EEF0F5;border-radius:2px;margin-top:8px;overflow:hidden;}
.tf-kpi-bar span{display:block;height:100%;border-radius:2px;}
.tf-ana-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;}
.tf-panel{background:#fff;border:1px solid #E7E9EF;border-radius:12px;padding:16px;}
.tf-panel-title{font-family:Manrope;font-weight:700;font-size:13.5px;margin-bottom:10px;}
.tf-donut-wrap{display:flex;flex-direction:column;}
.tf-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:#5B6373;justify-content:center;}
.tf-legend .tf-col-dot{display:inline-block;margin-right:4px;}
.tf-agenda-row{display:flex;align-items:center;gap:10px;width:100%;background:none;border:none;border-bottom:1px solid #F2F3F6;padding:9px 2px;font-size:13px;text-align:left;color:#1E2330;}
.tf-agenda-row:hover{background:#F8F9FB;}
.tf-agenda-row:last-of-type{border-bottom:none;}
.tf-agenda-title{flex:1;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.tf-load-row{display:flex;align-items:center;gap:10px;padding:6px 0;font-size:13px;}
.tf-load-name{width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;}
.tf-load-bar{flex:1;height:8px;background:#EEF0F5;border-radius:4px;overflow:hidden;}
.tf-load-bar span{display:block;height:100%;border-radius:4px;transition:width .3s;}
.tf-load-num{font-size:12px;color:#7A8699;white-space:nowrap;min-width:70px;text-align:right;}

/* ---- board ---- */
.tf-board{flex:1;display:flex;gap:14px;padding:6px 26px 22px;overflow-x:auto;align-items:flex-start;}
.tf-col{background:#E9EBF0;border-radius:12px;width:286px;min-width:286px;display:flex;flex-direction:column;max-height:100%;border:2px solid transparent;transition:border-color .15s,background .15s;}
.tf-col.over{border-color:#4573D2;background:#E2E8F5;}
.tf-col-head{display:flex;align-items:center;gap:8px;padding:13px 14px 9px;font-family:Manrope;font-weight:700;font-size:13.5px;}
.tf-col-dot{width:8px;height:8px;border-radius:50%;}
.tf-col-count{margin-left:auto;font-size:11.5px;border:1px solid;border-radius:10px;padding:1px 8px;font-family:Inter;font-weight:600;}
.tf-col-body{padding:0 10px 10px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;}
.tf-col-add{background:none;border:none;color:#7A8699;font-size:12.5px;padding:8px;border-radius:8px;text-align:left;}
.tf-col-add:hover{background:rgba(0,0,0,.05);color:#1E2330;}
.tf-empty{border:1.5px dashed #C7CCD8;border-radius:10px;padding:18px;text-align:center;font-size:12.5px;color:#9AA1B2;}
.tf-empty.big{margin:40px auto;max-width:380px;padding:30px;line-height:1.5;}

/* ---- task card ---- */
.tf-card{background:#fff;border-radius:10px;padding:12px 13px;box-shadow:0 1px 2px rgba(20,25,40,.08);cursor:grab;transition:box-shadow .15s,transform .15s;border:1px solid #ECEEF3;}
.tf-card:hover{box-shadow:0 4px 12px rgba(20,25,40,.13);transform:translateY(-1px);}
.tf-card:active{cursor:grabbing;}
.tf-card-top{display:flex;align-items:center;gap:8px;margin-bottom:7px;}
.tf-card-title{font-weight:600;font-size:14px;line-height:1.35;}
.tf-card-desc{font-size:12.5px;color:#7A8699;margin-top:4px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.tf-card-foot{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;align-items:center;}
.tf-pill{font-size:11px;font-weight:600;border-radius:10px;padding:2px 9px;white-space:nowrap;}
.tf-tag{font-size:11px;background:#EEF0F5;color:#5B6373;border-radius:10px;padding:2px 9px;}
.tf-due{font-size:11.5px;color:#7A8699;margin-left:auto;}
.tf-due.late{color:#C0392B;font-weight:600;}
.tf-proj-chip{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#5B6373;background:#F4F5F8;border-radius:10px;padding:2px 8px;}

/* ---- avatary / čas ---- */
.tf-avatars{display:inline-flex;}
.tf-avatar{width:22px;height:22px;border-radius:50%;color:#fff;font-size:9.5px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;border:2px solid #fff;margin-left:-6px;letter-spacing:.02em;}
.tf-avatars .tf-avatar:first-child{margin-left:0;}
.tf-avatar.more{background:#7A8699;}
.tf-avatar.lg{width:44px;height:44px;font-size:15px;margin:0;border:none;}
.tf-time-chip{font-size:11px;font-weight:600;color:#5B6373;background:#EEF0F5;border-radius:10px;padding:2px 8px;white-space:nowrap;}
.tf-time-chip.live{background:#FDE8E8;color:#C0392B;animation:tfpulse 1.5s infinite;}
.tf-mini-timer{width:24px;height:24px;border-radius:50%;border:1px solid #DCDFE7;background:#fff;color:#5B6373;font-size:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
.tf-mini-timer:hover{border-color:#E8604C;color:#E8604C;}
.tf-mini-timer.live{background:#E8604C;border-color:#E8604C;color:#fff;}
@keyframes tfpulse{0%,100%{opacity:1}50%{opacity:.6}}

/* ---- list ---- */
.tf-list{flex:1;overflow-y:auto;padding:6px 26px 26px;}
.tf-list-group{background:#fff;border-radius:12px;margin-bottom:14px;overflow:hidden;border:1px solid #E7E9EF;}
.tf-list-group-head{display:flex;align-items:center;gap:8px;padding:11px 16px;font-family:Manrope;font-weight:700;font-size:13.5px;border-bottom:1px solid #EEF0F4;background:#FAFBFC;}
.tf-row{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid #F2F3F6;cursor:pointer;flex-wrap:wrap;}
.tf-row:last-child{border-bottom:none;}
.tf-row:hover{background:#F8F9FB;}
.tf-row-title{font-size:13.5px;font-weight:500;flex:1;min-width:140px;}
.tf-row-title.strike{text-decoration:line-through;color:#9AA1B2;}
.tf-check{width:20px;height:20px;border-radius:50%;border:1.5px solid #C7CCD8;background:#fff;color:transparent;font-size:11px;line-height:1;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all .15s;}
.tf-check:hover{border-color:#5DA283;color:#5DA283;}
.tf-check.done{background:#5DA283;border-color:#5DA283;color:#fff;}
.tf-muted{color:#9AA1B2;font-weight:400;font-size:12px;}

/* ---- tým ---- */
.tf-team{flex:1;overflow-y:auto;padding:6px 26px 26px;display:flex;flex-direction:column;gap:10px;max-width:680px;}
.tf-member-card{display:flex;align-items:center;gap:14px;background:#fff;border:1px solid #E7E9EF;border-radius:12px;padding:14px 16px;}
.tf-member-info{flex:1;}
.tf-member-name{font-weight:600;font-size:14.5px;}
.tf-member-email{font-size:12.5px;color:#4573D2;}
.tf-member-stats{font-size:12px;color:#7A8699;margin-top:3px;display:flex;gap:6px;}

/* ---- schůzky ---- */
.tf-meetings{flex:1;overflow-y:auto;padding:6px 26px 26px;max-width:760px;display:flex;flex-direction:column;gap:12px;}
.tf-new-meeting{background:#fff;border:1.5px dashed #C7CCD8;border-radius:12px;padding:18px;font-size:14px;font-weight:600;color:#5B6373;transition:all .15s;}
.tf-new-meeting:hover{border-color:#E8604C;color:#E8604C;}
.tf-meeting-card{background:#fff;border:1px solid #E7E9EF;border-radius:12px;padding:16px;}
.tf-meeting-card-head{display:flex;align-items:center;gap:10px;font-size:14.5px;}
.tf-meeting-sum{font-size:13.5px;line-height:1.55;color:#3A4154;margin:10px 0 6px;}
.tf-meeting-card details summary{font-size:12.5px;color:#4573D2;cursor:pointer;}
.tf-meeting-transcript{font-size:12.5px;color:#5B6373;background:#F8F9FB;border-radius:8px;padding:10px;margin-top:8px;white-space:pre-wrap;max-height:200px;overflow-y:auto;}
.tf-meeting-editor{flex:1;overflow-y:auto;padding:6px 26px 26px;}
.tf-meeting-paper{background:#fff;border:1px solid #E7E9EF;border-radius:14px;padding:22px;max-width:760px;}
.tf-meeting-paper label{display:block;font-size:12px;font-weight:600;color:#5B6373;margin:10px 0 5px;}
.tf-meeting-paper input,.tf-meeting-paper select{width:100%;border:1px solid #DCDFE7;border-radius:8px;padding:9px 11px;font-size:13.5px;background:#fff;}
.tf-rec-bar{display:flex;align-items:center;gap:12px;margin:14px 0 8px;flex-wrap:wrap;}
.tf-rec-btn{background:#fff;border:1.5px solid #E8604C;color:#E8604C;border-radius:20px;padding:8px 16px;font-size:13px;font-weight:600;}
.tf-rec-btn.live{background:#E8604C;color:#fff;animation:tfpulse 1.5s infinite;}
.tf-transcript{width:100%;border:1px solid #DCDFE7;border-radius:10px;padding:12px;font-size:13.5px;font-family:inherit;line-height:1.5;resize:vertical;}
.tf-transcript:focus{outline:2px solid #4573D2;outline-offset:1px;}
.tf-ai-bar{display:flex;align-items:center;gap:12px;margin-top:12px;flex-wrap:wrap;}
.tf-warn{background:#FFF3DC;color:#B07818;border-radius:8px;padding:9px 12px;font-size:12.5px;margin-top:8px;line-height:1.45;}
.tf-warn.inline{margin:0;}
.tf-summary{background:#F4F7F4;border:1px solid #DCE8DF;border-radius:10px;padding:14px;margin-top:16px;}
.tf-summary p{margin:6px 0 0;font-size:13.5px;line-height:1.55;}
.tf-summary-label{font-family:Manrope;font-weight:700;font-size:13px;}
.tf-extracted{margin-top:14px;}
.tf-extracted-row{display:grid;grid-template-columns:auto 1fr auto auto;align-items:center;gap:10px;background:#FAFBFC;border:1px solid #EEF0F4;border-radius:10px;padding:10px 12px;margin-top:8px;font-size:13.5px;}
.tf-x{background:none;border:none;color:#9AA1B2;font-size:16px;padding:0 4px;}
.tf-x:hover{color:#C0392B;}
.tf-import-bar{display:flex;align-items:center;gap:10px;margin-top:14px;flex-wrap:wrap;font-size:13px;}
.tf-import-bar select{width:auto;}

/* ---- modal ---- */
.tf-overlay{position:fixed;inset:0;background:rgba(20,25,40,.45);display:flex;align-items:center;justify-content:center;z-index:50;padding:16px;}
.tf-modal{background:#fff;border-radius:14px;padding:24px;width:100%;max-width:480px;max-height:90vh;overflow-y:auto;box-shadow:0 20px 50px rgba(20,25,40,.3);}
.tf-modal.wide{max-width:560px;}
.tf-modal h2{font-family:Manrope;font-weight:800;font-size:19px;margin:0 0 16px;letter-spacing:-.3px;}
.tf-modal label{display:block;font-size:12px;font-weight:600;color:#5B6373;margin:12px 0 5px;}
.tf-modal input,.tf-modal textarea,.tf-modal select{width:100%;border:1px solid #DCDFE7;border-radius:8px;padding:9px 11px;font-size:13.5px;font-family:inherit;background:#fff;}
.tf-modal input:focus,.tf-modal textarea:focus,.tf-modal select:focus{outline:2px solid #4573D2;outline-offset:1px;}
.tf-grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 14px;}
.tf-modal-actions{display:flex;gap:10px;margin-top:22px;align-items:center;}
.tf-ghost{background:#fff;border:1px solid #DCDFE7;border-radius:8px;padding:9px 14px;font-size:13px;color:#5B6373;white-space:nowrap;}
.tf-ghost:hover{border-color:#9AA1B2;color:#1E2330;}
.tf-danger{background:none;border:none;color:#C0392B;font-size:13px;padding:0;text-decoration:underline;}
.tf-colors{display:flex;gap:8px;flex-wrap:wrap;}
.tf-swatch{width:30px;height:30px;border-radius:8px;border:2px solid transparent;outline:2px solid transparent;transition:transform .1s;}
.tf-swatch.on{outline:2px solid #1E2330;outline-offset:2px;}
.tf-swatch:hover{transform:scale(1.1);}
.tf-assignee-pick{display:flex;flex-wrap:wrap;gap:8px;}
.tf-assignee-chip{display:inline-flex;align-items:center;gap:7px;border:1px solid #DCDFE7;background:#fff;border-radius:20px;padding:4px 12px 4px 4px;font-size:12.5px;color:#3A4154;transition:all .15s;}
.tf-assignee-chip .tf-avatar{margin:0;border:none;}
.tf-assignee-chip.on{border-color:#4573D2;background:#EDF2FC;font-weight:600;}

/* ---- podúkoly ---- */
.tf-check.sm{width:18px;height:18px;font-size:10px;}
.tf-subprogress{height:5px;background:#EEF0F5;border-radius:3px;overflow:hidden;margin:2px 0 8px;}
.tf-subprogress span{display:block;height:100%;background:#5DA283;border-radius:3px;transition:width .25s;}
.tf-subs{display:flex;flex-direction:column;gap:8px;}
.tf-sub{background:#F8F9FB;border:1px solid #EEF0F4;border-radius:10px;padding:8px 10px;}
.tf-sub-main{display:flex;align-items:center;gap:8px;}
.tf-sub-title{flex:1;border:none!important;background:transparent!important;padding:2px 4px!important;font-size:13px!important;outline:none;}
.tf-sub-title:focus{outline:none!important;box-shadow:none;}
.tf-sub-title.strike{text-decoration:line-through;color:#9AA1B2;}
.tf-sub-date{width:140px!important;border:1px solid #DCDFE7!important;border-radius:7px!important;padding:5px 8px!important;font-size:12px!important;color:#5B6373;}
.tf-sub-assignees{display:flex;align-items:center;gap:5px;margin-top:7px;padding-left:26px;flex-wrap:wrap;}
.tf-sub-chip{background:none;border:2px solid transparent;border-radius:50%;padding:0;opacity:.4;transition:opacity .15s,border-color .15s;line-height:0;}
.tf-sub-chip .tf-avatar{margin:0;border:none;width:24px;height:24px;}
.tf-sub-chip.on{opacity:1;border-color:#4573D2;}
.tf-sub-add{display:flex;gap:8px;margin-top:2px;}
.tf-sub-add input{flex:1;border:1px dashed #C7CCD8;border-radius:8px;padding:8px 11px;font-size:13px;font-family:inherit;}
.tf-sub-count{font-size:11px;font-weight:600;color:#3E7A5E;background:#E7F1EC;border-radius:10px;padding:2px 8px;white-space:nowrap;}
.tf-card-subs{display:flex;align-items:center;gap:6px;font-size:11px;color:#5B6373;margin-top:8px;}
.tf-subicon{font-size:11px;}
.tf-card-subbar{flex:1;height:4px;background:#EEF0F5;border-radius:2px;overflow:hidden;max-width:90px;}
.tf-card-subbar span{display:block;height:100%;background:#5DA283;border-radius:2px;}

/* ---- overlay varianta: pravý panel ---- */
.tf-overlay.right{justify-content:flex-end;padding:0;}
.tf-panel-detail{background:#fff;width:560px;max-width:94vw;height:100vh;display:flex;flex-direction:column;box-shadow:-8px 0 40px rgba(20,25,40,.22);animation:tfslide .22s ease;}
@keyframes tfslide{from{transform:translateX(30px);opacity:.6}to{transform:translateX(0);opacity:1}}
.tf-pd-top{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #EEF0F4;}
.tf-pd-complete{background:#fff;border:1px solid #DCDFE7;border-radius:8px;padding:7px 14px;font-size:13px;font-weight:600;color:#5B6373;transition:all .15s;}
.tf-pd-complete:hover{border-color:#5DA283;color:#5DA283;}
.tf-pd-complete.done{background:#5DA283;border-color:#5DA283;color:#fff;}
.tf-pd-close{background:none;border:none;font-size:24px;line-height:1;color:#9AA1B2;padding:0 6px;}
.tf-pd-close:hover{color:#1E2330;}
.tf-pd-scroll{flex:1;overflow-y:auto;padding:18px 22px 30px;}
.tf-pd-title{width:100%;border:none;font-family:Manrope;font-weight:800;font-size:22px;letter-spacing:-.4px;line-height:1.25;resize:none;padding:4px 6px;border-radius:8px;color:#1E2330;field-sizing:content;min-height:38px;}
.tf-pd-title:hover{background:#F6F7F9;}
.tf-pd-title:focus{outline:2px solid #4573D2;outline-offset:0;background:#fff;}
.tf-pd-props{margin:14px 0 6px;display:flex;flex-direction:column;gap:12px;}
.tf-pd-prop{display:flex;flex-direction:column;gap:5px;flex:1;}
.tf-pd-prow{display:flex;gap:16px;}
.tf-pd-plabel{font-size:11.5px;font-weight:600;color:#7A8699;text-transform:uppercase;letter-spacing:.04em;}
.tf-pd-prop input,.tf-pd-prop select{border:1px solid #DCDFE7;border-radius:8px;padding:8px 11px;font-size:13.5px;font-family:inherit;background:#fff;width:100%;}
.tf-pd-prop input:focus,.tf-pd-prop select:focus{outline:2px solid #4573D2;outline-offset:1px;}
.tf-pd-section{margin-top:22px;border-top:1px solid #F2F3F6;padding-top:16px;}
.tf-pd-slabel{font-family:Manrope;font-weight:700;font-size:13.5px;margin-bottom:8px;}
.tf-pd-desc{width:100%;border:1px solid #DCDFE7;border-radius:10px;padding:11px 12px;font-size:13.5px;font-family:inherit;line-height:1.55;resize:vertical;}
.tf-pd-desc:focus{outline:2px solid #4573D2;outline-offset:1px;}

/* přílohy */
.tf-att-list{display:flex;flex-direction:column;gap:6px;}
.tf-att{display:flex;align-items:center;gap:10px;background:#F8F9FB;border:1px solid #EEF0F4;border-radius:9px;padding:8px 11px;}
.tf-att-ico{font-size:17px;flex-shrink:0;}
.tf-att-name{flex:1;font-size:13px;font-weight:500;color:#2E4D8E;background:none;border:none;text-align:left;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;padding:0;}
.tf-att-name:hover{text-decoration:underline;}
.tf-att-meta{font-size:11.5px;color:#9AA1B2;white-space:nowrap;}
.tf-att-actions{display:flex;gap:8px;margin-top:10px;}
.tf-link-form{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;}
.tf-link-form input{flex:1;min-width:130px;border:1px solid #DCDFE7;border-radius:8px;padding:8px 11px;font-size:13px;}

/* komentáře / historie */
.tf-pd-tabs{display:flex;gap:4px;background:#F2F3F6;border-radius:9px;padding:3px;width:fit-content;margin-bottom:12px;}
.tf-pd-tabs button{border:none;background:none;padding:6px 14px;font-size:13px;border-radius:7px;color:#5B6373;font-weight:500;}
.tf-pd-tabs button.on{background:#fff;color:#1E2330;font-weight:600;box-shadow:0 1px 3px rgba(20,25,40,.1);}
.tf-comments{display:flex;flex-direction:column;gap:12px;}
.tf-comment{display:flex;gap:10px;}
.tf-comment-body{flex:1;}
.tf-comment-head{display:flex;align-items:center;gap:8px;font-size:12.5px;}
.tf-comment-head .tf-x{margin-left:auto;font-size:14px;}
.tf-comment-text{font-size:13.5px;line-height:1.5;color:#3A4154;margin-top:2px;white-space:pre-wrap;}
.tf-comment-add{display:flex;gap:10px;align-items:flex-start;margin-top:6px;border-top:1px solid #F2F3F6;padding-top:12px;}
.tf-comment-add textarea{flex:1;border:1px solid #DCDFE7;border-radius:10px;padding:9px 11px;font-size:13.5px;font-family:inherit;resize:vertical;}
.tf-comment-add textarea:focus{outline:2px solid #4573D2;outline-offset:1px;}
.tf-comment-add .tf-primary{align-self:stretch;}
.tf-activity{display:flex;flex-direction:column;gap:2px;}
.tf-act-row{display:flex;align-items:center;gap:10px;font-size:12.5px;color:#5B6373;padding:6px 0;}
.tf-act-dot{width:7px;height:7px;border-radius:50%;background:#C7CCD8;flex-shrink:0;}
.tf-act-text{flex:1;color:#3A4154;}
.tf-pd-foot{display:flex;align-items:center;gap:10px;padding:12px 20px;border-top:1px solid #EEF0F4;background:#FAFBFC;}
.tf-pd-foot.save{justify-content:center;font-size:12px;}
.tf-card-meta{font-size:11px;color:#7A8699;white-space:nowrap;}

/* náhled souboru */
.tf-preview-overlay{position:fixed;inset:0;background:rgba(20,25,40,.7);display:flex;align-items:center;justify-content:center;z-index:60;padding:24px;}
.tf-preview{background:#fff;border-radius:12px;width:min(900px,92vw);height:88vh;display:flex;flex-direction:column;overflow:hidden;}
.tf-preview-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #EEF0F4;}
.tf-preview img{max-width:100%;max-height:100%;object-fit:contain;margin:auto;padding:16px;}
.tf-preview iframe{flex:1;border:none;width:100%;}

/* ---- time box ---- */
.tf-time-box{background:#F8F9FB;border:1px solid #EEF0F4;border-radius:10px;padding:12px;margin-top:16px;}
.tf-time-head{display:flex;align-items:center;justify-content:space-between;font-size:13px;gap:10px;flex-wrap:wrap;}
.tf-start,.tf-stop{border:none;border-radius:8px;padding:7px 14px;font-size:12.5px;font-weight:600;}
.tf-start{background:#1E2330;color:#fff;}
.tf-stop{background:#E8604C;color:#fff;animation:tfpulse 1.5s infinite;}
.tf-time-entries{margin-top:10px;display:flex;flex-direction:column;gap:4px;}
.tf-time-entry{display:grid;grid-template-columns:60px 1fr auto auto;gap:8px;align-items:center;font-size:12.5px;color:#5B6373;padding:4px 2px;}
.tf-time-entry-note{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.tf-time-entry button{background:none;border:none;color:#9AA1B2;font-size:14px;padding:0 4px;}
.tf-time-entry button:hover{color:#C0392B;}
.tf-time-manual{display:flex;gap:8px;margin-top:10px;}
.tf-time-manual input{border:1px solid #DCDFE7;border-radius:8px;padding:7px 10px;font-size:12.5px;flex:1;}

/* ---- responsive / a11y ---- */
/* ---- demo banner ---- */
.tf-demo-banner{background:#FFF3DC;color:#8A5E10;font-size:12.5px;padding:8px 26px;border-bottom:1px solid #F0E1BE;line-height:1.4;}
.tf-demo-banner b{font-weight:700;}

/* ---- login ---- */
.tf-login{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F2F3F6;font-family:Inter,system-ui,sans-serif;padding:20px;}
.tf-login-card{background:#fff;border:1px solid #E7E9EF;border-radius:16px;padding:30px;width:100%;max-width:380px;box-shadow:0 12px 40px rgba(20,25,40,.1);}
.tf-login-sub{font-size:13.5px;color:#5B6373;text-align:center;margin:0 0 18px;line-height:1.5;}
.tf-login-input{width:100%;border:1px solid #DCDFE7;border-radius:10px;padding:12px 14px;font-size:14px;margin-bottom:10px;font-family:inherit;}
.tf-login-input:focus{outline:2px solid #4573D2;outline-offset:1px;}
.tf-login-quick{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:16px;}
.tf-login-chip{display:inline-flex;align-items:center;gap:7px;border:1px solid #DCDFE7;background:#fff;border-radius:20px;padding:5px 12px 5px 5px;font-size:12.5px;color:#3A4154;}
.tf-login-chip:hover{border-color:#4573D2;background:#EDF2FC;}
.tf-login-note{font-size:11.5px;color:#9AA1B2;text-align:center;margin:16px 0 0;line-height:1.4;}
.tf-you-badge{font-size:10px;font-weight:700;background:#EDF2FC;color:#2E4D8E;border-radius:8px;padding:1px 7px;vertical-align:middle;}
.tf-sub-badge{font-size:10.5px;font-weight:600;background:#EDF2FC;color:#2E4D8E;border-radius:9px;padding:2px 8px;white-space:nowrap;}
.tf-sub.mine{border-color:#B9CCF0;background:#F3F7FE;}
.tf-sub-mine-badge{font-size:10px;font-weight:700;background:#4573D2;color:#fff;border-radius:8px;padding:1px 7px;white-space:nowrap;}
.tf-sub-promote{background:none;border:none;color:#4573D2;font-size:14px;padding:0 4px;line-height:1;}
.tf-sub-promote:hover{color:#2E4D8E;}

@media(max-width:760px){
  .tf-side{width:190px;min-width:190px;}
  .tf-head,.tf-board,.tf-list,.tf-team,.tf-meetings,.tf-meeting-editor,.tf-analytics,.tf-calendar,.tf-docs,.tf-docs-editor{padding-left:14px;padding-right:14px;}
  .tf-search{width:120px;}
  .tf-cal-cell{min-height:74px;}
  .tf-panel-detail{width:100vw;max-width:100vw;}
  .tf-pd-prow{flex-direction:column;gap:12px;}
}
@media(prefers-reduced-motion:reduce){
  .tf-root *{transition:none!important;animation:none!important;}
}
`;
