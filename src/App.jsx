import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from "recharts";
import {
  Home, CalendarDays, ListChecks, TrendingUp, CalendarRange, Plus, X, Check,
  ChevronLeft, ChevronRight, BookOpen, Footprints, Wind, Flame, Clock, Trash2,
  PencilLine, Sparkles,
} from "lucide-react";

/* ============================================================
   DESIGN TOKENS
   ============================================================ */
const C = {
  paper: "#171613",
  paperRaised: "#211F1B",
  ink: "#EEE9DC",
  inkSoft: "#9B9484",
  inkFaint: "#615C4F",
  hairline: "#332F27",
  hairlineStrong: "#48432F",
  run: "#DC8760",
  runSoft: "#3A2A20",
  read: "#D8B354",
  readSoft: "#3A311C",
  meditate: "#8AAE8B",
  meditateSoft: "#243026",
  missedSoft: "#402B29",
  dark: "#EEE9DC",
  onDark: "#1C1A15",
  danger: "#D97A6E",
};

const FONT_IMPORT =
  "@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');";

const F_DISPLAY = "'Fraunces', serif";
const F_BODY = "'IBM Plex Sans', sans-serif";
const F_MONO = "'IBM Plex Mono', monospace";

/* ============================================================
   DATE HELPERS
   ============================================================ */
const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const todayISO = () => toISO(new Date());
const addDays = (iso, n) => {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
};
const startOfWeek = (iso) => {
  const d = fromISO(iso);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - day);
  return toISO(d);
};
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const formatDayHeader = (iso) => {
  const d = fromISO(iso);
  return `${WEEKDAY_LONG[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
};
const formatDateShort = (iso) => {
  const d = fromISO(iso);
  return `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
};
const isToday = (iso) => iso === todayISO();
const isFuture = (iso) => iso > todayISO();
const minsToLabel = (mins) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

/* ============================================================
   PERSISTENCE
   ============================================================ */
const STORAGE_KEY = "planner-state-v1";
const DEFAULT_STATE = {
  runs: [],            // {id, date, distance, duration, completed, notes}
  readingSessions: [], // {id, date, duration, book, notes}
  meditationLogs: [],  // {id, date, duration, completed, reflection}
  tasks: [],           // {id, date, title, start, end, priority, category, done}
  dayNotes: {},         // iso -> text
  weeklyReviews: {},    // weekStartIso -> {reflection}
};
const uid = () => Math.random().toString(36).slice(2, 10);

function useStorage() {
  const [state, setState] = useState(DEFAULT_STATE);
  const [loaded, setLoaded] = useState(false);
  const saveTimer = useRef(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        setState({ ...DEFAULT_STATE, ...parsed });
      }
    } catch (e) {
      // no existing data yet, or storage unavailable (e.g. private browsing)
    } finally {
      setLoaded(true);
    }
  }, []);

  const persist = useCallback((next) => {
    setState(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch (e) {
        console.error("Save failed", e);
      }
    }, 350);
  }, []);

  return [state, persist, loaded];
}

/* ============================================================
   DOMAIN LOGIC
   ============================================================ */
const READING_GOAL_MIN = 120;
const RUN_GOAL_PER_WEEK = 2;
const MEDITATE_GOAL_MIN = 15;

const didRunOnDate = (runs, iso) => runs.some((r) => r.date === iso && r.completed);
const readingMinutesForDate = (sessions, iso) =>
  sessions.filter((s) => s.date === iso).reduce((a, s) => a + Number(s.duration || 0), 0);
const meditationForDate = (logs, iso) => logs.find((l) => l.date === iso && l.completed);
const meditationRequired = (runs, iso) => !didRunOnDate(runs, iso);

function weekRange(weekStartIso) {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStartIso, i));
}
function runsCompletedInWeek(runs, weekStartIso) {
  const days = weekRange(weekStartIso);
  return runs.filter((r) => r.completed && days.includes(r.date)).length;
}
function readingStreak(sessions) {
  let streak = 0;
  let cursor = todayISO();
  // if today not yet met, streak counts consecutive prior days met, starting from yesterday
  if (readingMinutesForDate(sessions, cursor) < READING_GOAL_MIN) cursor = addDays(cursor, -1);
  while (readingMinutesForDate(sessions, cursor) >= READING_GOAL_MIN) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
function meditationMonthStats(runs, logs, refIso) {
  const d = fromISO(refIso);
  const year = d.getFullYear(), month = d.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  let required = 0, met = 0;
  for (let day = 1; day <= lastDay; day++) {
    const iso = `${year}-${pad(month + 1)}-${pad(day)}`;
    if (isFuture(iso)) continue;
    if (meditationRequired(runs, iso)) {
      required += 1;
      if (meditationForDate(logs, iso)) met += 1;
    }
  }
  return { required, met };
}

/* ============================================================
   SMALL UI ATOMS
   ============================================================ */
function Card({ children, style, className = "" }) {
  return (
    <div
      className={`rounded-2xl ${className}`}
      style={{
        background: C.paperRaised,
        border: `1px solid ${C.hairline}`,
        padding: 16,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function SectionLabel({ children, right }) {
  return (
    <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
      <div
        style={{
          fontFamily: F_MONO,
          fontSize: 11,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: C.inkSoft,
        }}
      >
        {children}
      </div>
      {right}
    </div>
  );
}

function ProgressBar({ value, max, color, softColor, height = 8 }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      style={{
        height,
        borderRadius: height,
        background: softColor,
        overflow: "hidden",
        width: "100%",
      }}
    >
      <div
        style={{
          height: "100%",
          width: `${pct}%`,
          background: color,
          borderRadius: height,
          transition: "width 0.4s ease",
        }}
      />
    </div>
  );
}

function Ring({ value, max, color, softColor, size = 56, stroke = 6, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={softColor} strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.5s ease" }}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {children}
      </div>
    </div>
  );
}

function IconChip({ icon, color, softColor, label, sub, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-1 rounded-2xl"
      style={{
        background: softColor,
        border: `1px solid ${C.hairline}`,
        padding: "12px 8px",
        minWidth: 0,
        flex: 1,
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <div style={{ color }}>{icon}</div>
      <div style={{ fontFamily: F_BODY, fontSize: 12, fontWeight: 600, color: C.ink }}>{label}</div>
      {sub && <div style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>{sub}</div>}
    </button>
  );
}

function Pill({ children, color, soft }) {
  return (
    <span
      style={{
        fontFamily: F_MONO,
        fontSize: 10,
        letterSpacing: "0.04em",
        color,
        background: soft,
        borderRadius: 999,
        padding: "2px 8px",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

function EmptyState({ text, sub }) {
  return (
    <div style={{ padding: "20px 8px", textAlign: "center" }}>
      <div style={{ fontFamily: F_DISPLAY, fontSize: 15, color: C.inkSoft, fontStyle: "italic" }}>{text}</div>
      {sub && <div style={{ fontFamily: F_BODY, fontSize: 12, color: C.inkFaint, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

/* ============================================================
   QUICK ADD MODAL
   ============================================================ */
function QuickAddModal({ open, onClose, defaultDate, defaultType, state, onSave }) {
  const [type, setType] = useState(defaultType || "task");
  useEffect(() => { if (open) setType(defaultType || "task"); }, [open, defaultType]);

  const [date, setDate] = useState(defaultDate || todayISO());
  useEffect(() => { setDate(defaultDate || todayISO()); }, [defaultDate, open]);

  // run fields
  const [runDuration, setRunDuration] = useState("");
  const [runDistance, setRunDistance] = useState("");
  const [runCompleted, setRunCompleted] = useState(true);
  const [runNotes, setRunNotes] = useState("");
  // reading fields
  const [readDuration, setReadDuration] = useState("");
  const [readBook, setReadBook] = useState("");
  const [readNotes, setReadNotes] = useState("");
  // meditation fields
  const [medDuration, setMedDuration] = useState(String(MEDITATE_GOAL_MIN));
  const [medReflection, setMedReflection] = useState("");
  // task fields
  const [taskTitle, setTaskTitle] = useState("");
  const [taskStart, setTaskStart] = useState("");
  const [taskEnd, setTaskEnd] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskCategory, setTaskCategory] = useState("work");

  if (!open) return null;

  const resetAndClose = () => {
    setRunDuration(""); setRunDistance(""); setRunNotes(""); setRunCompleted(true);
    setReadDuration(""); setReadBook(""); setReadNotes("");
    setMedDuration(String(MEDITATE_GOAL_MIN)); setMedReflection("");
    setTaskTitle(""); setTaskStart(""); setTaskEnd(""); setTaskPriority("medium"); setTaskCategory("work");
    onClose();
  };

  const submit = () => {
    if (type === "run") {
      if (!runDuration) return;
      onSave({ kind: "run", entry: { id: uid(), date, duration: Number(runDuration), distance: runDistance ? Number(runDistance) : null, completed: runCompleted, notes: runNotes } });
    } else if (type === "reading") {
      if (!readDuration) return;
      onSave({ kind: "reading", entry: { id: uid(), date, duration: Number(readDuration), book: readBook, notes: readNotes } });
    } else if (type === "meditation") {
      if (!medDuration) return;
      onSave({ kind: "meditation", entry: { id: uid(), date, duration: Number(medDuration), completed: true, reflection: medReflection } });
    } else if (type === "task") {
      if (!taskTitle.trim()) return;
      onSave({ kind: "task", entry: { id: uid(), date, title: taskTitle.trim(), start: taskStart || null, end: taskEnd || null, priority: taskPriority, category: taskCategory, done: false } });
    }
    resetAndClose();
  };

  const typeTabs = [
    { key: "task", label: "Task", icon: <ListChecks size={16} />, color: C.dark },
    { key: "run", label: "Run", icon: <Footprints size={16} />, color: C.run },
    { key: "reading", label: "Read", icon: <BookOpen size={16} />, color: C.read },
    { key: "meditation", label: "Meditate", icon: <Wind size={16} />, color: C.meditate },
  ];

  const inputStyle = {
    fontFamily: F_BODY,
    fontSize: 14,
    color: C.ink,
    background: C.paper,
    border: `1px solid ${C.hairline}`,
    borderRadius: 10,
    padding: "9px 11px",
    width: "100%",
    outline: "none",
  };
  const labelStyle = { fontFamily: F_MONO, fontSize: 10, letterSpacing: "0.06em", textTransform: "uppercase", color: C.inkSoft, marginBottom: 5, display: "block" };

  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
      onClick={resetAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: C.paperRaised, width: "100%", maxWidth: 480, borderRadius: "20px 20px 0 0",
          padding: "18px 18px calc(18px + env(safe-area-inset-bottom))", maxHeight: "85vh", overflowY: "auto",
          boxShadow: "0 -8px 30px rgba(0,0,0,0.45)",
        }}
      >
        <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
          <div style={{ fontFamily: F_DISPLAY, fontSize: 19, fontWeight: 600, color: C.ink }}>Quick add</div>
          <button onClick={resetAndClose} style={{ color: C.inkSoft }}><X size={20} /></button>
        </div>

        <div className="flex gap-2" style={{ marginBottom: 16 }}>
          {typeTabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setType(t.key)}
              className="flex items-center justify-center gap-1"
              style={{
                flex: 1, padding: "8px 4px", borderRadius: 10, fontFamily: F_BODY, fontSize: 12, fontWeight: 600,
                border: `1px solid ${type === t.key ? t.color : C.hairline}`,
                color: type === t.key ? C.onDark : C.ink,
                background: type === t.key ? t.color : "transparent",
              }}
            >
              {t.icon}{t.label}
            </button>
          ))}
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={labelStyle}>Date</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
        </div>

        {type === "run" && (
          <div className="flex flex-col gap-3">
            <div>
              <label style={labelStyle}>Duration (minutes)</label>
              <input autoFocus type="number" placeholder="30" value={runDuration} onChange={(e) => setRunDuration(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Distance (km, optional)</label>
              <input type="number" placeholder="5" value={runDistance} onChange={(e) => setRunDistance(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Notes (optional)</label>
              <textarea rows={2} value={runNotes} onChange={(e) => setRunNotes(e.target.value)} style={{ ...inputStyle, resize: "none" }} />
            </div>
            <label className="flex items-center gap-2" style={{ fontFamily: F_BODY, fontSize: 13, color: C.ink }}>
              <input type="checkbox" checked={runCompleted} onChange={(e) => setRunCompleted(e.target.checked)} /> Completed
            </label>
          </div>
        )}

        {type === "reading" && (
          <div className="flex flex-col gap-3">
            <div>
              <label style={labelStyle}>Duration (minutes)</label>
              <input autoFocus type="number" placeholder="45" value={readDuration} onChange={(e) => setReadDuration(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Book (optional)</label>
              <input type="text" placeholder="Title" value={readBook} onChange={(e) => setReadBook(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Highlights / notes (optional)</label>
              <textarea rows={2} value={readNotes} onChange={(e) => setReadNotes(e.target.value)} style={{ ...inputStyle, resize: "none" }} />
            </div>
          </div>
        )}

        {type === "meditation" && (
          <div className="flex flex-col gap-3">
            <div>
              <label style={labelStyle}>Duration (minutes)</label>
              <input autoFocus type="number" value={medDuration} onChange={(e) => setMedDuration(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Reflection (optional)</label>
              <textarea rows={2} value={medReflection} onChange={(e) => setMedReflection(e.target.value)} style={{ ...inputStyle, resize: "none" }} />
            </div>
          </div>
        )}

        {type === "task" && (
          <div className="flex flex-col gap-3">
            <div>
              <label style={labelStyle}>Task</label>
              <input autoFocus type="text" placeholder="What needs doing?" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} style={inputStyle} />
            </div>
            <div className="flex gap-3">
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Start (optional)</label>
                <input type="time" value={taskStart} onChange={(e) => setTaskStart(e.target.value)} style={inputStyle} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>End (optional)</label>
                <input type="time" value={taskEnd} onChange={(e) => setTaskEnd(e.target.value)} style={inputStyle} />
              </div>
            </div>
            <div className="flex gap-3">
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Priority</label>
                <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)} style={inputStyle}>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>Category</label>
                <select value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)} style={inputStyle}>
                  <option value="work">Work</option>
                  <option value="personal">Personal</option>
                </select>
              </div>
            </div>
          </div>
        )}

        <button
          onClick={submit}
          className="flex items-center justify-center gap-2"
          style={{ marginTop: 18, width: "100%", background: C.dark, color: C.onDark, fontFamily: F_BODY, fontWeight: 600, fontSize: 14, padding: "12px", borderRadius: 12 }}
        >
          <Check size={16} /> Save
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   DASHBOARD
   ============================================================ */
function Dashboard({ state, openQuickAdd, toggleTask, goToPlanner }) {
  const iso = todayISO();
  const weekStart = startOfWeek(iso);
  const runsThisWeek = runsCompletedInWeek(state.runs, weekStart);
  const readMinutes = readingMinutesForDate(state.readingSessions, iso);
  const medRequired = meditationRequired(state.runs, iso);
  const medDone = !!meditationForDate(state.meditationLogs, iso);
  const todaysTasks = state.tasks.filter((t) => t.date === iso).sort((a, b) => (a.start || "99:99").localeCompare(b.start || "99:99"));
  const remainingRuns = Math.max(0, RUN_GOAL_PER_WEEK - runsThisWeek);
  const remainingReadMin = Math.max(0, READING_GOAL_MIN - readMinutes);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div style={{ fontFamily: F_MONO, fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: C.inkSoft }}>
          {WEEKDAY_LONG[fromISO(iso).getDay()]}
        </div>
        <div style={{ fontFamily: F_DISPLAY, fontSize: 30, fontWeight: 600, color: C.ink, lineHeight: 1.1 }}>
          {MONTH_SHORT[fromISO(iso).getMonth()]} {fromISO(iso).getDate()}
        </div>
      </div>

      {/* Habit progress row */}
      <div className="flex gap-3">
        <Card style={{ flex: 1 }}>
          <div className="flex flex-col items-center gap-2">
            <Ring value={runsThisWeek} max={RUN_GOAL_PER_WEEK} color={C.run} softColor={C.runSoft} size={54}>
              <Footprints size={18} color={C.run} />
            </Ring>
            <div style={{ fontFamily: F_BODY, fontSize: 12, fontWeight: 600, color: C.ink }}>{runsThisWeek}/{RUN_GOAL_PER_WEEK} runs</div>
            <div style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>
              {remainingRuns === 0 ? "week complete" : `${remainingRuns} left this week`}
            </div>
          </div>
        </Card>
        <Card style={{ flex: 1 }}>
          <div className="flex flex-col items-center gap-2">
            <Ring value={readMinutes} max={READING_GOAL_MIN} color={C.read} softColor={C.readSoft} size={54}>
              <BookOpen size={18} color={C.read} />
            </Ring>
            <div style={{ fontFamily: F_BODY, fontSize: 12, fontWeight: 600, color: C.ink }}>{minsToLabel(readMinutes)} read</div>
            <div style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>
              {remainingReadMin === 0 ? "goal met" : `${minsToLabel(remainingReadMin)} to go`}
            </div>
          </div>
        </Card>
        <Card style={{ flex: 1 }}>
          <div className="flex flex-col items-center gap-2">
            <Ring value={medDone ? 1 : 0} max={1} color={C.meditate} softColor={C.meditateSoft} size={54}>
              <Wind size={18} color={C.meditate} />
            </Ring>
            <div style={{ fontFamily: F_BODY, fontSize: 12, fontWeight: 600, color: C.ink, textAlign: "center" }}>
              {medRequired ? (medDone ? "Meditated" : "Not yet") : "Rest day"}
            </div>
            <div style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft, textAlign: "center" }}>
              {medRequired ? `${MEDITATE_GOAL_MIN} min goal` : "ran today"}
            </div>
          </div>
        </Card>
      </div>

      {/* Quick add */}
      <div>
        <SectionLabel>Quick add</SectionLabel>
        <div className="flex gap-2">
          <IconChip icon={<Footprints size={18} />} color={C.run} softColor={C.runSoft} label="Run" onClick={() => openQuickAdd("run")} />
          <IconChip icon={<BookOpen size={18} />} color={C.read} softColor={C.readSoft} label="Reading" onClick={() => openQuickAdd("reading")} />
          <IconChip icon={<Wind size={18} />} color={C.meditate} softColor={C.meditateSoft} label="Meditate" onClick={() => openQuickAdd("meditation")} />
          <IconChip icon={<ListChecks size={18} />} color={C.dark} softColor={C.hairline} label="Task" onClick={() => openQuickAdd("task")} />
        </div>
      </div>

      {/* Today's tasks */}
      <div>
        <SectionLabel right={<button onClick={goToPlanner} style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>open planner →</button>}>
          Today's tasks
        </SectionLabel>
        <Card style={{ padding: 6 }}>
          {todaysTasks.length === 0 ? (
            <EmptyState text="Nothing scheduled yet" sub="Add a task to shape the day" />
          ) : (
            todaysTasks.map((t, i) => (
              <div
                key={t.id}
                className="flex items-center gap-3"
                style={{ padding: "10px 8px", borderTop: i === 0 ? "none" : `1px solid ${C.hairline}` }}
              >
                <button
                  onClick={() => toggleTask(t.id)}
                  style={{
                    width: 20, height: 20, borderRadius: 6, flexShrink: 0,
                    border: `1.5px solid ${t.done ? C.dark : C.hairlineStrong}`,
                    background: t.done ? C.dark : "transparent",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  {t.done && <Check size={13} color={C.onDark} />}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: F_BODY, fontSize: 14, color: t.done ? C.inkFaint : C.ink, textDecoration: t.done ? "line-through" : "none" }}>
                    {t.title}
                  </div>
                </div>
                {t.start && <div style={{ fontFamily: F_MONO, fontSize: 11, color: C.inkSoft }}>{t.start}</div>}
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  );
}

/* ============================================================
   DAILY PLANNER
   ============================================================ */
function DailyPlanner({ state, selectedDate, setSelectedDate, toggleTask, deleteTask, updateNote, openQuickAdd }) {
  const dayTasks = state.tasks.filter((t) => t.date === selectedDate);
  const scheduled = dayTasks.filter((t) => t.start).sort((a, b) => a.start.localeCompare(b.start));
  const anytime = dayTasks.filter((t) => !t.start);
  const note = state.dayNotes[selectedDate] || "";
  const [noteDraft, setNoteDraft] = useState(note);
  useEffect(() => setNoteDraft(note), [selectedDate]);

  const medRequired = meditationRequired(state.runs, selectedDate);
  const medDone = !!meditationForDate(state.meditationLogs, selectedDate);
  const readMinutes = readingMinutesForDate(state.readingSessions, selectedDate);
  const ran = didRunOnDate(state.runs, selectedDate);

  const priorityColor = (p) => (p === "high" ? C.run : p === "medium" ? C.read : C.inkFaint);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button onClick={() => setSelectedDate(addDays(selectedDate, -1))} style={{ color: C.inkSoft }}><ChevronLeft size={20} /></button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: F_DISPLAY, fontSize: 20, fontWeight: 600, color: C.ink }}>{formatDayHeader(selectedDate)}</div>
          {!isToday(selectedDate) && (
            <button onClick={() => setSelectedDate(todayISO())} style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>jump to today</button>
          )}
        </div>
        <button onClick={() => setSelectedDate(addDays(selectedDate, 1))} style={{ color: C.inkSoft }}><ChevronRight size={20} /></button>
      </div>

      {/* habit strip */}
      <div className="flex gap-2">
        <Pill color={ran ? C.run : C.inkSoft} soft={ran ? C.runSoft : C.hairline}>
          {ran ? "ran today" : "no run logged"}
        </Pill>
        <Pill color={C.read} soft={C.readSoft}>{minsToLabel(readMinutes)} read</Pill>
        <Pill color={medDone ? C.meditate : C.inkSoft} soft={medDone ? C.meditateSoft : C.hairline}>
          {medRequired ? (medDone ? "meditated" : "meditate — non-run day") : "meditation optional"}
        </Pill>
      </div>

      {/* ruled ledger schedule */}
      <div>
        <SectionLabel right={<button onClick={() => openQuickAdd("task", selectedDate)} style={{ color: C.inkSoft }}><Plus size={16} /></button>}>
          Schedule
        </SectionLabel>
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {scheduled.length === 0 ? (
            <EmptyState text="No time blocks yet" sub="Give the day some structure" />
          ) : (
            scheduled.map((t, i) => (
              <div
                key={t.id}
                className="flex items-center gap-3"
                style={{ padding: "12px 14px", borderTop: i === 0 ? "none" : `1px solid ${C.hairline}` }}
              >
                <div style={{ fontFamily: F_MONO, fontSize: 12, color: C.inkSoft, width: 40, flexShrink: 0 }}>{t.start}</div>
                <div style={{ width: 3, height: 22, borderRadius: 2, background: priorityColor(t.priority), flexShrink: 0 }} />
                <button
                  onClick={() => toggleTask(t.id)}
                  style={{
                    width: 18, height: 18, borderRadius: 5, flexShrink: 0,
                    border: `1.5px solid ${t.done ? C.dark : C.hairlineStrong}`,
                    background: t.done ? C.dark : "transparent",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  {t.done && <Check size={11} color={C.onDark} />}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: F_BODY, fontSize: 14, color: t.done ? C.inkFaint : C.ink, textDecoration: t.done ? "line-through" : "none" }}>
                    {t.title}
                  </div>
                  <div style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkFaint }}>
                    {t.category}{t.end ? ` · until ${t.end}` : ""}
                  </div>
                </div>
                <button onClick={() => deleteTask(t.id)} style={{ color: C.inkFaint, flexShrink: 0 }}><Trash2 size={14} /></button>
              </div>
            ))
          )}
        </Card>
      </div>

      {/* anytime tasks */}
      <div>
        <SectionLabel>Anytime</SectionLabel>
        <Card style={{ padding: 6 }}>
          {anytime.length === 0 ? (
            <EmptyState text="Nothing unscheduled" />
          ) : (
            anytime.map((t, i) => (
              <div key={t.id} className="flex items-center gap-3" style={{ padding: "9px 8px", borderTop: i === 0 ? "none" : `1px solid ${C.hairline}` }}>
                <div style={{ width: 3, height: 16, borderRadius: 2, background: priorityColor(t.priority), flexShrink: 0 }} />
                <button
                  onClick={() => toggleTask(t.id)}
                  style={{
                    width: 18, height: 18, borderRadius: 5, flexShrink: 0,
                    border: `1.5px solid ${t.done ? C.dark : C.hairlineStrong}`,
                    background: t.done ? C.dark : "transparent",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  {t.done && <Check size={11} color={C.onDark} />}
                </button>
                <div style={{ flex: 1, fontFamily: F_BODY, fontSize: 14, color: t.done ? C.inkFaint : C.ink, textDecoration: t.done ? "line-through" : "none" }}>
                  {t.title}
                </div>
                <Pill color={C.inkSoft} soft={C.paper}>{t.category}</Pill>
                <button onClick={() => deleteTask(t.id)} style={{ color: C.inkFaint }}><Trash2 size={14} /></button>
              </div>
            ))
          )}
        </Card>
      </div>

      {/* notes */}
      <div>
        <SectionLabel>Notes</SectionLabel>
        <Card>
          <textarea
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => updateNote(selectedDate, noteDraft)}
            placeholder="Loose thoughts, reminders, anything for the day..."
            rows={4}
            style={{
              width: "100%", border: "none", outline: "none", resize: "none", background: "transparent",
              fontFamily: F_BODY, fontSize: 13.5, color: C.ink, lineHeight: 1.6,
            }}
          />
        </Card>
      </div>
    </div>
  );
}

/* ============================================================
   HABIT TRACKER
   ============================================================ */
function ConsistencyDots({ dates, isMet, color, softColor }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {dates.map((iso) => {
        const met = isMet(iso);
        return (
          <div
            key={iso}
            title={iso}
            style={{
              width: 11, height: 11, borderRadius: 3,
              background: met ? color : softColor,
            }}
          />
        );
      })}
    </div>
  );
}

function HabitTracker({ state, openQuickAdd, deleteEntry }) {
  const [tab, setTab] = useState("run");
  const iso = todayISO();
  const weekStart = startOfWeek(iso);
  const runsThisWeek = runsCompletedInWeek(state.runs, weekStart);

  const last42 = Array.from({ length: 42 }, (_, i) => addDays(iso, -(41 - i)));
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(iso, -(13 - i)));

  const monthStats = meditationMonthStats(state.runs, state.meditationLogs, iso);
  const streak = readingStreak(state.readingSessions);

  const tabs = [
    { key: "run", label: "Running", icon: <Footprints size={15} />, color: C.run },
    { key: "reading", label: "Reading", icon: <BookOpen size={15} />, color: C.read },
    { key: "meditation", label: "Meditation", icon: <Wind size={15} />, color: C.meditate },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div style={{ fontFamily: F_DISPLAY, fontSize: 24, fontWeight: 600, color: C.ink }}>Habits</div>

      <div className="flex gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className="flex items-center justify-center gap-1.5"
            style={{
              flex: 1, padding: "9px 4px", borderRadius: 10, fontFamily: F_BODY, fontSize: 12.5, fontWeight: 600,
              border: `1px solid ${tab === t.key ? t.color : C.hairline}`,
              color: tab === t.key ? C.onDark : C.ink,
              background: tab === t.key ? t.color : "transparent",
            }}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {tab === "run" && (
        <>
          <Card>
            <SectionLabel>This week</SectionLabel>
            <div className="flex items-center gap-4">
              <Ring value={runsThisWeek} max={RUN_GOAL_PER_WEEK} color={C.run} softColor={C.runSoft} size={60}>
                <span style={{ fontFamily: F_MONO, fontSize: 15, fontWeight: 600, color: C.run }}>{runsThisWeek}/{RUN_GOAL_PER_WEEK}</span>
              </Ring>
              <div style={{ fontFamily: F_BODY, fontSize: 13, color: C.inkSoft }}>
                {Math.max(0, RUN_GOAL_PER_WEEK - runsThisWeek) === 0
                  ? "You've hit your run goal this week."
                  : `${RUN_GOAL_PER_WEEK - runsThisWeek} run${RUN_GOAL_PER_WEEK - runsThisWeek > 1 ? "s" : ""} left before Sunday.`}
              </div>
            </div>
          </Card>

          <Card>
            <SectionLabel>Consistency — last 6 weeks</SectionLabel>
            <ConsistencyDots dates={last42} isMet={(d) => didRunOnDate(state.runs, d)} color={C.run} softColor={C.runSoft} />
          </Card>

          <div>
            <SectionLabel right={<button onClick={() => openQuickAdd("run")} style={{ color: C.inkSoft }}><Plus size={16} /></button>}>Log</SectionLabel>
            <Card style={{ padding: 6 }}>
              {state.runs.length === 0 ? <EmptyState text="No runs logged yet" /> :
                [...state.runs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map((r, i) => (
                  <div key={r.id} className="flex items-center gap-3" style={{ padding: "10px 8px", borderTop: i === 0 ? "none" : `1px solid ${C.hairline}` }}>
                    <Footprints size={16} color={C.run} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontFamily: F_BODY, fontSize: 13.5, color: C.ink }}>{formatDateShort(r.date)} · {minsToLabel(r.duration)}{r.distance ? ` · ${r.distance}km` : ""}</div>
                      {r.notes && <div style={{ fontFamily: F_BODY, fontSize: 12, color: C.inkSoft }}>{r.notes}</div>}
                    </div>
                    {!r.completed && <Pill color={C.inkSoft} soft={C.hairline}>incomplete</Pill>}
                    <button onClick={() => deleteEntry("runs", r.id)} style={{ color: C.inkFaint }}><Trash2 size={14} /></button>
                  </div>
                ))}
            </Card>
          </div>
        </>
      )}

      {tab === "reading" && (
        <>
          <Card>
            <SectionLabel>Today & streak</SectionLabel>
            <div className="flex items-center gap-4">
              <Ring value={readingMinutesForDate(state.readingSessions, iso)} max={READING_GOAL_MIN} color={C.read} softColor={C.readSoft} size={60}>
                <span style={{ fontFamily: F_MONO, fontSize: 12, fontWeight: 600, color: C.read }}>{minsToLabel(readingMinutesForDate(state.readingSessions, iso))}</span>
              </Ring>
              <div className="flex items-center gap-1.5" style={{ fontFamily: F_BODY, fontSize: 13, color: C.inkSoft }}>
                <Flame size={15} color={C.read} /> {streak}-day streak of 2h+ days
              </div>
            </div>
          </Card>

          <Card>
            <SectionLabel>Last 14 days</SectionLabel>
            <div style={{ width: "100%", height: 100 }}>
              <ResponsiveContainer>
                <BarChart data={last14.map((d) => ({ d: formatDateShort(d), min: readingMinutesForDate(state.readingSessions, d) }))}>
                  <XAxis dataKey="d" tick={{ fontFamily: F_MONO, fontSize: 9, fill: C.inkFaint }} axisLine={false} tickLine={false} interval={1} />
                  <Tooltip
                    formatter={(v) => [minsToLabel(v), "reading"]}
                    contentStyle={{ fontFamily: F_BODY, fontSize: 12, borderRadius: 8, border: `1px solid ${C.hairline}` }}
                  />
                  <Bar dataKey="min" radius={[4, 4, 0, 0]}>
                    {last14.map((d, i) => (
                      <Cell key={i} fill={readingMinutesForDate(state.readingSessions, d) >= READING_GOAL_MIN ? C.read : C.readSoft} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div>
            <SectionLabel right={<button onClick={() => openQuickAdd("reading")} style={{ color: C.inkSoft }}><Plus size={16} /></button>}>Sessions</SectionLabel>
            <Card style={{ padding: 6 }}>
              {state.readingSessions.length === 0 ? <EmptyState text="No sessions logged yet" /> :
                [...state.readingSessions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map((s, i) => (
                  <div key={s.id} className="flex items-center gap-3" style={{ padding: "10px 8px", borderTop: i === 0 ? "none" : `1px solid ${C.hairline}` }}>
                    <BookOpen size={16} color={C.read} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontFamily: F_BODY, fontSize: 13.5, color: C.ink }}>{formatDateShort(s.date)} · {minsToLabel(s.duration)}{s.book ? ` · ${s.book}` : ""}</div>
                      {s.notes && <div style={{ fontFamily: F_BODY, fontSize: 12, color: C.inkSoft }}>{s.notes}</div>}
                    </div>
                    <button onClick={() => deleteEntry("readingSessions", s.id)} style={{ color: C.inkFaint }}><Trash2 size={14} /></button>
                  </div>
                ))}
            </Card>
          </div>
        </>
      )}

      {tab === "meditation" && (
        <>
          <Card>
            <SectionLabel>This month</SectionLabel>
            <div className="flex items-center gap-4">
              <Ring value={monthStats.met} max={Math.max(1, monthStats.required)} color={C.meditate} softColor={C.meditateSoft} size={60}>
                <span style={{ fontFamily: F_MONO, fontSize: 12, fontWeight: 600, color: C.meditate }}>{monthStats.met}/{monthStats.required}</span>
              </Ring>
              <div style={{ fontFamily: F_BODY, fontSize: 13, color: C.inkSoft }}>
                Met on non-running days this month. Running days don't count against you.
              </div>
            </div>
          </Card>

          <Card>
            <SectionLabel>Completion history — last 6 weeks</SectionLabel>
            <div className="flex flex-wrap gap-1.5">
              {last42.map((d) => {
                const required = meditationRequired(state.runs, d);
                const done = !!meditationForDate(state.meditationLogs, d);
                let bg = C.hairline;
                if (required && done) bg = C.meditate;
                else if (required && !done && !isFuture(d)) bg = C.missedSoft;
                else if (!required) bg = C.paper;
                return <div key={d} title={d} style={{ width: 11, height: 11, borderRadius: 3, background: bg, border: !required ? `1px solid ${C.hairline}` : "none" }} />;
              })}
            </div>
            <div className="flex gap-3" style={{ marginTop: 10 }}>
              <div className="flex items-center gap-1"><div style={{ width: 9, height: 9, borderRadius: 2, background: C.meditate }} /><span style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>done</span></div>
              <div className="flex items-center gap-1"><div style={{ width: 9, height: 9, borderRadius: 2, background: C.missedSoft }} /><span style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>missed</span></div>
              <div className="flex items-center gap-1"><div style={{ width: 9, height: 9, borderRadius: 2, background: C.paper, border: `1px solid ${C.hairline}` }} /><span style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>run day</span></div>
            </div>
          </Card>

          <div>
            <SectionLabel right={<button onClick={() => openQuickAdd("meditation")} style={{ color: C.inkSoft }}><Plus size={16} /></button>}>Log</SectionLabel>
            <Card style={{ padding: 6 }}>
              {state.meditationLogs.length === 0 ? <EmptyState text="No sessions logged yet" /> :
                [...state.meditationLogs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map((m, i) => (
                  <div key={m.id} className="flex items-center gap-3" style={{ padding: "10px 8px", borderTop: i === 0 ? "none" : `1px solid ${C.hairline}` }}>
                    <Wind size={16} color={C.meditate} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontFamily: F_BODY, fontSize: 13.5, color: C.ink }}>{formatDateShort(m.date)} · {minsToLabel(m.duration)}</div>
                      {m.reflection && <div style={{ fontFamily: F_BODY, fontSize: 12, color: C.inkSoft }}>{m.reflection}</div>}
                    </div>
                    <button onClick={() => deleteEntry("meditationLogs", m.id)} style={{ color: C.inkFaint }}><Trash2 size={14} /></button>
                  </div>
                ))}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================================================
   WEEKLY REVIEW
   ============================================================ */
function WeeklyReview({ state, updateWeeklyReview }) {
  const [weekStart, setWeekStart] = useState(startOfWeek(todayISO()));
  const days = weekRange(weekStart);
  const runsCount = runsCompletedInWeek(state.runs, weekStart);
  const totalReadMin = days.reduce((a, d) => a + readingMinutesForDate(state.readingSessions, d), 0);
  const readGoalMin = READING_GOAL_MIN * 7;
  const medRequiredDays = days.filter((d) => meditationRequired(state.runs, d) && !isFuture(d));
  const medMetDays = medRequiredDays.filter((d) => meditationForDate(state.meditationLogs, d));
  const tasksDone = state.tasks.filter((t) => days.includes(t.date) && t.done).length;
  const tasksTotal = state.tasks.filter((t) => days.includes(t.date)).length;

  const reflection = state.weeklyReviews[weekStart]?.reflection || "";
  const [draft, setDraft] = useState(reflection);
  useEffect(() => setDraft(reflection), [weekStart]);

  const weekLabel = `${formatDateShort(weekStart)} – ${formatDateShort(addDays(weekStart, 6))}`;

  return (
    <div className="flex flex-col gap-4">
      <div style={{ fontFamily: F_DISPLAY, fontSize: 24, fontWeight: 600, color: C.ink }}>Weekly review</div>

      <div className="flex items-center justify-between">
        <button onClick={() => setWeekStart(addDays(weekStart, -7))} style={{ color: C.inkSoft }}><ChevronLeft size={20} /></button>
        <div style={{ fontFamily: F_MONO, fontSize: 13, color: C.ink }}>{weekLabel}</div>
        <button onClick={() => setWeekStart(addDays(weekStart, 7))} style={{ color: C.inkSoft }} disabled={addDays(weekStart, 7) > todayISO()}>
          <ChevronRight size={20} color={addDays(weekStart, 7) > todayISO() ? C.inkFaint : C.inkSoft} />
        </button>
      </div>

      <div className="flex flex-col gap-3">
        <Card>
          <div className="flex items-center gap-3">
            <div style={{ width: 34, height: 34, borderRadius: 10, background: C.runSoft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Footprints size={16} color={C.run} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: F_BODY, fontSize: 13.5, fontWeight: 600, color: C.ink }}>Running</div>
              <ProgressBar value={runsCount} max={RUN_GOAL_PER_WEEK} color={C.run} softColor={C.runSoft} height={6} />
            </div>
            <div style={{ fontFamily: F_MONO, fontSize: 13, color: C.run }}>{runsCount}/{RUN_GOAL_PER_WEEK}</div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div style={{ width: 34, height: 34, borderRadius: 10, background: C.readSoft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <BookOpen size={16} color={C.read} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: F_BODY, fontSize: 13.5, fontWeight: 600, color: C.ink }}>Reading</div>
              <ProgressBar value={totalReadMin} max={readGoalMin} color={C.read} softColor={C.readSoft} height={6} />
            </div>
            <div style={{ fontFamily: F_MONO, fontSize: 13, color: C.read }}>{minsToLabel(totalReadMin)}</div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div style={{ width: 34, height: 34, borderRadius: 10, background: C.meditateSoft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Wind size={16} color={C.meditate} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: F_BODY, fontSize: 13.5, fontWeight: 600, color: C.ink }}>Meditation</div>
              <ProgressBar value={medMetDays.length} max={Math.max(1, medRequiredDays.length)} color={C.meditate} softColor={C.meditateSoft} height={6} />
            </div>
            <div style={{ fontFamily: F_MONO, fontSize: 13, color: C.meditate }}>{medMetDays.length}/{medRequiredDays.length}</div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div style={{ width: 34, height: 34, borderRadius: 10, background: C.hairline, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <ListChecks size={16} color={C.dark} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: F_BODY, fontSize: 13.5, fontWeight: 600, color: C.ink }}>Tasks completed</div>
              <ProgressBar value={tasksDone} max={Math.max(1, tasksTotal)} color={C.dark} softColor={C.hairline} height={6} />
            </div>
            <div style={{ fontFamily: F_MONO, fontSize: 13, color: C.dark }}>{tasksDone}/{tasksTotal}</div>
          </div>
        </Card>
      </div>

      <div>
        <SectionLabel>Reflection</SectionLabel>
        <Card>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => updateWeeklyReview(weekStart, draft)}
            placeholder="What worked this week? What would you change?"
            rows={5}
            style={{ width: "100%", border: "none", outline: "none", resize: "none", background: "transparent", fontFamily: F_BODY, fontSize: 13.5, color: C.ink, lineHeight: 1.6 }}
          />
        </Card>
      </div>
    </div>
  );
}

/* ============================================================
   CALENDAR
   ============================================================ */
function MonthCalendar({ state, selectedDate, setSelectedDate, goToPlanner }) {
  const [cursor, setCursor] = useState(fromISO(selectedDate));
  const year = cursor.getFullYear(), month = cursor.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${year}-${pad(month + 1)}-${pad(d)}`);

  const detail = selectedDate;
  const ran = didRunOnDate(state.runs, detail);
  const readMin = readingMinutesForDate(state.readingSessions, detail);
  const medDone = !!meditationForDate(state.meditationLogs, detail);
  const medReq = meditationRequired(state.runs, detail);
  const dayTasks = state.tasks.filter((t) => t.date === detail);

  return (
    <div className="flex flex-col gap-4">
      <div style={{ fontFamily: F_DISPLAY, fontSize: 24, fontWeight: 600, color: C.ink }}>Calendar</div>

      <div className="flex items-center justify-between">
        <button onClick={() => setCursor(new Date(year, month - 1, 1))} style={{ color: C.inkSoft }}><ChevronLeft size={20} /></button>
        <div style={{ fontFamily: F_MONO, fontSize: 13, color: C.ink }}>{MONTH_SHORT[month]} {year}</div>
        <button onClick={() => setCursor(new Date(year, month + 1, 1))} style={{ color: C.inkSoft }}><ChevronRight size={20} /></button>
      </div>

      <Card>
        <div className="grid" style={{ gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 6 }}>
          {WEEKDAY_SHORT.map((w) => (
            <div key={w} style={{ textAlign: "center", fontFamily: F_MONO, fontSize: 9, color: C.inkFaint }}>{w}</div>
          ))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
          {cells.map((iso, i) => {
            if (!iso) return <div key={i} />;
            const ranD = didRunOnDate(state.runs, iso);
            const readD = readingMinutesForDate(state.readingSessions, iso) >= READING_GOAL_MIN;
            const medReqD = meditationRequired(state.runs, iso);
            const medDoneD = !!meditationForDate(state.meditationLogs, iso);
            const isSel = iso === selectedDate;
            const future = isFuture(iso);
            return (
              <button
                key={iso}
                onClick={() => setSelectedDate(iso)}
                style={{
                  aspectRatio: "1", borderRadius: 10, display: "flex", flexDirection: "column",
                  alignItems: "center", justifyContent: "center", gap: 2,
                  background: isSel ? C.dark : isToday(iso) ? C.paper : "transparent",
                  border: isSel ? "none" : isToday(iso) ? `1px solid ${C.hairlineStrong}` : "1px solid transparent",
                  opacity: future ? 0.4 : 1,
                }}
              >
                <span style={{ fontFamily: F_MONO, fontSize: 11, color: isSel ? C.onDark : C.ink }}>{Number(iso.slice(-2))}</span>
                <div className="flex gap-0.5">
                  {ranD && <div style={{ width: 4, height: 4, borderRadius: 2, background: isSel ? C.onDark : C.run }} />}
                  {readD && <div style={{ width: 4, height: 4, borderRadius: 2, background: isSel ? C.onDark : C.read }} />}
                  {medReqD && medDoneD && <div style={{ width: 4, height: 4, borderRadius: 2, background: isSel ? C.onDark : C.meditate }} />}
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <div>
        <SectionLabel right={<button onClick={goToPlanner} style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>open in planner →</button>}>
          {formatDayHeader(detail)}
        </SectionLabel>
        <Card>
          <div className="flex gap-2" style={{ marginBottom: dayTasks.length ? 12 : 0 }}>
            <Pill color={ran ? C.run : C.inkSoft} soft={ran ? C.runSoft : C.hairline}>{ran ? "ran" : "no run"}</Pill>
            <Pill color={C.read} soft={C.readSoft}>{minsToLabel(readMin)} read</Pill>
            <Pill color={medDone ? C.meditate : C.inkSoft} soft={medDone ? C.meditateSoft : C.hairline}>
              {medReq ? (medDone ? "meditated" : "missed") : "optional"}
            </Pill>
          </div>
          {dayTasks.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {dayTasks.map((t) => (
                <div key={t.id} style={{ fontFamily: F_BODY, fontSize: 13, color: t.done ? C.inkFaint : C.ink, textDecoration: t.done ? "line-through" : "none" }}>
                  · {t.title}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ============================================================
   INSIGHTS
   ============================================================ */
function Insights({ state }) {
  const iso = todayISO();
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(iso, -(13 - i)));
  const last8Weeks = Array.from({ length: 8 }, (_, i) => addDays(startOfWeek(iso), -7 * (7 - i)));
  const monthStats = meditationMonthStats(state.runs, state.meditationLogs, iso);
  const streak = readingStreak(state.readingSessions);

  let runStreakWeeks = 0;
  let wCursor = startOfWeek(iso);
  if (runsCompletedInWeek(state.runs, wCursor) < RUN_GOAL_PER_WEEK) wCursor = addDays(wCursor, -7);
  while (runsCompletedInWeek(state.runs, wCursor) >= RUN_GOAL_PER_WEEK) {
    runStreakWeeks += 1;
    wCursor = addDays(wCursor, -7);
  }

  return (
    <div className="flex flex-col gap-4">
      <div style={{ fontFamily: F_DISPLAY, fontSize: 24, fontWeight: 600, color: C.ink }}>Insights</div>

      <div className="flex gap-3">
        <Card style={{ flex: 1 }}>
          <div className="flex items-center gap-1.5" style={{ color: C.read }}><Flame size={14} /><span style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>READING STREAK</span></div>
          <div style={{ fontFamily: F_DISPLAY, fontSize: 26, fontWeight: 600, color: C.ink, marginTop: 4 }}>{streak}d</div>
        </Card>
        <Card style={{ flex: 1 }}>
          <div className="flex items-center gap-1.5" style={{ color: C.run }}><Flame size={14} /><span style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkSoft }}>RUN-GOAL WEEKS</span></div>
          <div style={{ fontFamily: F_DISPLAY, fontSize: 26, fontWeight: 600, color: C.ink, marginTop: 4 }}>{runStreakWeeks}</div>
        </Card>
      </div>

      <Card>
        <SectionLabel>Reading hours — last 14 days</SectionLabel>
        <div style={{ width: "100%", height: 130 }}>
          <ResponsiveContainer>
            <BarChart data={last14.map((d) => ({ d: formatDateShort(d), hrs: +(readingMinutesForDate(state.readingSessions, d) / 60).toFixed(1) }))}>
              <CartesianGrid vertical={false} stroke={C.hairline} />
              <XAxis dataKey="d" tick={{ fontFamily: F_MONO, fontSize: 9, fill: C.inkFaint }} axisLine={false} tickLine={false} interval={1} />
              <YAxis tick={{ fontFamily: F_MONO, fontSize: 9, fill: C.inkFaint }} axisLine={false} tickLine={false} width={22} />
              <Tooltip formatter={(v) => [`${v}h`, "reading"]} contentStyle={{ fontFamily: F_BODY, fontSize: 12, borderRadius: 8, border: `1px solid ${C.hairline}` }} />
              <Bar dataKey="hrs" radius={[4, 4, 0, 0]} fill={C.read} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <SectionLabel>Runs per week — last 8 weeks</SectionLabel>
        <div style={{ width: "100%", height: 130 }}>
          <ResponsiveContainer>
            <BarChart data={last8Weeks.map((w) => ({ w: formatDateShort(w), n: runsCompletedInWeek(state.runs, w) }))}>
              <CartesianGrid vertical={false} stroke={C.hairline} />
              <XAxis dataKey="w" tick={{ fontFamily: F_MONO, fontSize: 9, fill: C.inkFaint }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontFamily: F_MONO, fontSize: 9, fill: C.inkFaint }} axisLine={false} tickLine={false} width={22} allowDecimals={false} />
              <Tooltip contentStyle={{ fontFamily: F_BODY, fontSize: 12, borderRadius: 8, border: `1px solid ${C.hairline}` }} />
              <Bar dataKey="n" radius={[4, 4, 0, 0]}>
                {last8Weeks.map((w, i) => (
                  <Cell key={i} fill={runsCompletedInWeek(state.runs, w) >= RUN_GOAL_PER_WEEK ? C.run : C.runSoft} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <SectionLabel>Meditation — this month</SectionLabel>
        <div className="flex items-center gap-4">
          <Ring value={monthStats.met} max={Math.max(1, monthStats.required)} color={C.meditate} softColor={C.meditateSoft} size={60}>
            <span style={{ fontFamily: F_MONO, fontSize: 13, fontWeight: 600, color: C.meditate }}>
              {monthStats.required ? Math.round((monthStats.met / monthStats.required) * 100) : 100}%
            </span>
          </Ring>
          <div style={{ fontFamily: F_BODY, fontSize: 13, color: C.inkSoft }}>
            {monthStats.met} of {monthStats.required} required non-running days met.
          </div>
        </div>
      </Card>
    </div>
  );
}

/* ============================================================
   NAVIGATION
   ============================================================ */
const NAV_ITEMS = [
  { key: "dashboard", label: "Today", icon: Home },
  { key: "planner", label: "Planner", icon: CalendarDays },
  { key: "habits", label: "Habits", icon: TrendingUp },
  { key: "review", label: "Review", icon: ListChecks },
  { key: "calendar", label: "Calendar", icon: CalendarRange },
  { key: "insights", label: "Insights", icon: Sparkles },
];

/* ============================================================
   APP
   ============================================================ */
export default function App() {
  const [state, setState, loaded] = useStorage();
  const [screen, setScreen] = useState("dashboard");
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState("task");
  const [quickAddDate, setQuickAddDate] = useState(todayISO());

  const openQuickAdd = (type, date) => {
    setQuickAddType(type);
    setQuickAddDate(date || (screen === "planner" ? selectedDate : todayISO()));
    setQuickAddOpen(true);
  };

  const handleSave = ({ kind, entry }) => {
    const map = { run: "runs", reading: "readingSessions", meditation: "meditationLogs", task: "tasks" };
    const key = map[kind];
    setState({ ...state, [key]: [...state[key], entry] });
  };

  const toggleTask = (id) => {
    setState({ ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) });
  };
  const deleteTask = (id) => {
    setState({ ...state, tasks: state.tasks.filter((t) => t.id !== id) });
  };
  const deleteEntry = (collection, id) => {
    setState({ ...state, [collection]: state[collection].filter((e) => e.id !== id) });
  };
  const updateNote = (iso, text) => {
    setState({ ...state, dayNotes: { ...state.dayNotes, [iso]: text } });
  };
  const updateWeeklyReview = (weekStart, reflection) => {
    setState({ ...state, weeklyReviews: { ...state.weeklyReviews, [weekStart]: { reflection } } });
  };

  const goToPlanner = () => setScreen("planner");

  if (!loaded) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 400, background: C.paper, fontFamily: F_BODY, color: C.inkSoft }}>
        Loading your planner…
      </div>
    );
  }

  return (
    <div style={{ background: C.paper, minHeight: "100%", maxWidth: 480, margin: "0 auto", position: "relative", fontFamily: F_BODY }}>
      <style>{`
        ${FONT_IMPORT}
        * { box-sizing: border-box; }
        button { font: inherit; background: none; border: none; cursor: pointer; }
        input, select, textarea { font: inherit; }
        input[type="date"]::-webkit-calendar-picker-indicator,
        input[type="time"]::-webkit-calendar-picker-indicator { opacity: 0.6; }
        ::selection { background: ${C.readSoft}; }
      `}</style>

      <div style={{ padding: "20px 18px 100px" }}>
        {/* top bar */}
        <div className="flex items-center justify-between" style={{ marginBottom: 18 }}>
          <div style={{ fontFamily: F_DISPLAY, fontSize: 15, fontWeight: 600, color: C.ink, letterSpacing: "0.01em" }}>
            The Ledger
          </div>
          <div style={{ fontFamily: F_MONO, fontSize: 10, color: C.inkFaint }}>
            week of {formatDateShort(startOfWeek(todayISO()))}
          </div>
        </div>

        {screen === "dashboard" && (
          <Dashboard state={state} openQuickAdd={openQuickAdd} toggleTask={toggleTask} goToPlanner={goToPlanner} />
        )}
        {screen === "planner" && (
          <DailyPlanner
            state={state}
            selectedDate={selectedDate}
            setSelectedDate={setSelectedDate}
            toggleTask={toggleTask}
            deleteTask={deleteTask}
            updateNote={updateNote}
            openQuickAdd={openQuickAdd}
          />
        )}
        {screen === "habits" && (
          <HabitTracker state={state} openQuickAdd={openQuickAdd} deleteEntry={deleteEntry} />
        )}
        {screen === "review" && (
          <WeeklyReview state={state} updateWeeklyReview={updateWeeklyReview} />
        )}
        {screen === "calendar" && (
          <MonthCalendar state={state} selectedDate={selectedDate} setSelectedDate={setSelectedDate} goToPlanner={goToPlanner} />
        )}
        {screen === "insights" && <Insights state={state} />}
      </div>

      {/* floating add button */}
      <button
        onClick={() => openQuickAdd(screen === "planner" ? "task" : "task")}
        style={{
          position: "fixed", bottom: 78, right: "calc(50% - 220px)", zIndex: 30,
          width: 52, height: 52, borderRadius: 26, background: C.dark, color: C.onDark,
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 6px 18px rgba(0,0,0,0.5)",
        }}
      >
        <Plus size={22} />
      </button>

      {/* bottom nav */}
      <div
        style={{
          position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 480,
          background: C.paperRaised, borderTop: `1px solid ${C.hairline}`, zIndex: 20,
          padding: "8px 4px calc(8px + env(safe-area-inset-bottom))",
        }}
      >
        <div className="flex" style={{ justifyContent: "space-between" }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = screen === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setScreen(item.key)}
                className="flex flex-col items-center gap-1"
                style={{ flex: 1, padding: "4px 2px" }}
              >
                <Icon size={19} color={active ? C.dark : C.inkFaint} strokeWidth={active ? 2.2 : 1.8} />
                <span style={{ fontFamily: F_MONO, fontSize: 9, color: active ? C.dark : C.inkFaint }}>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        defaultDate={quickAddDate}
        defaultType={quickAddType}
        state={state}
        onSave={handleSave}
      />
    </div>
  );
}
