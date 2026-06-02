// ── CONSTANTS ──────────────────────────────────────────────────────────────
const _hostname = window.location.hostname || "127.0.0.1";
const API_BASE   = "http://" + (_hostname === "localhost" ? "127.0.0.1" : _hostname) + ":8000";
const PROFILE_KEY = "journable_profile";
const LOG_PREFIX  = "journable_log_";   // + YYYY-MM-DD

// Calendar range
const CAL_START = { year: 2026, month: 0 }; // Jan 2026  (month 0-indexed)
const CAL_END   = { year: 2028, month: 11 }; // Dec 2028

// ── RUNTIME ─────────────────────────────────────────────────────────────────
let profile       = null;
let authToken     = localStorage.getItem("journable_token") || null;
let selectedDate  = new Date();   // the currently viewed day
let currentMonth  = new Date();   // drives the strip (year+month only)
let waterCups     = 0;

// Onboarding transient
let obGender = "male", obActivityFactor = 1.2, obGoalAdjust = 0;
let sGender  = "male";

const DAY_NAMES   = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const MONTH_NAMES = ["January","February","March","April","May","June",
                     "July","August","September","October","November","December"];

// ── DAILY LOG HELPERS ────────────────────────────────────────────────────────
function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

function loadDayLog(d) {
  const raw = localStorage.getItem(LOG_PREFIX + dateKey(d));
  return raw ? JSON.parse(raw) : {
    caloriesConsumed: 0,
    caloriesExercise: 0,
    macros: { carbs: 0, protein: 0, fat: 0 },
    waterCups: 0,
    entries: []
  };
}

function saveDayLog(d, log) {
  const key = dateKey(d);
  localStorage.setItem(LOG_PREFIX + key, JSON.stringify(log));
  if (authToken) {
    // Push update to cloud asynchronously
    fetch(`${API_BASE}/api/sync/log/${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "token": authToken },
      body: JSON.stringify(log)
    }).catch(e => console.error("Cloud sync log error:", e));
  }
}

function todayLog() { return loadDayLog(selectedDate); }

// ── MIFFLIN-ST JEOR ────────────────────────────────────────────────────────
function computeGoals(p) {
  let bmr = p.gender === "male"
    ? 10*p.weight + 6.25*p.height - 5*p.age + 5
    : 10*p.weight + 6.25*p.height - 5*p.age - 161;
  const tdee    = Math.round(bmr * p.activityFactor);
  const calGoal = Math.max(1200, tdee + p.goalAdjust);
  return {
    calGoal,
    carbsGoal:   Math.round((calGoal * 0.50) / 4),
    proteinGoal: Math.round((calGoal * 0.20) / 4),
    fatGoal:     Math.round((calGoal * 0.30) / 9),
    bmr: Math.round(bmr), tdee
  };
}

function saveProfile(p) { 
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); 
  if (authToken) {
    fetch(`${API_BASE}/api/sync/profile`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "token": authToken },
      body: JSON.stringify(p)
    }).catch(e => console.error("Cloud sync profile error:", e));
  }
}
function loadProfile()  { const r = localStorage.getItem(PROFILE_KEY); return r ? JSON.parse(r) : null; }

async function init() {
  profile = loadProfile();
  if (authToken) {
    // Pull latest profile from cloud
    try {
      const res = await fetch(`${API_BASE}/api/sync/profile`, { headers: { "token": authToken } });
      if (res.ok) {
        const cloudP = await res.json();
        if (cloudP && Object.keys(cloudP).length > 0) {
          profile = cloudP;
          localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
        }
      }
    } catch (e) { console.error("Init sync error:", e); }
  }

  if (!profile) { showOnboarding(); return; }
  applyProfileToGoals();
  setupApp();
}

function setupApp() {
  setupSidebar();
  // Set calendar to today's month
  currentMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  buildCalendar();
  selectDay(selectedDate);    // highlight today and load its data
  setupInteractions();
}

// ── PROFILE ────────────────────────────────────────────────────────────────
function applyProfileToGoals() {
  const c  = profile.computed;
  const ov = profile.overrides || {};
  profile.goals = {
    calories: ov.calories || c.calGoal,
    carbs:    ov.carbs    || c.carbsGoal,
    protein:  ov.protein  || c.proteinGoal,
    fat:      ov.fat      || c.fatGoal,
  };
}

// ── CALENDAR ────────────────────────────────────────────────────────────────
// Builds a FULL month's day strip inside #calendar-strip.
// Adds prev/next month arrow buttons at the edges.
function buildCalendar() {
  // Clamp month within 2026-2028
  if (currentMonth < new Date(CAL_START.year, CAL_START.month, 1))
    currentMonth = new Date(CAL_START.year, CAL_START.month, 1);
  if (currentMonth > new Date(CAL_END.year, CAL_END.month, 1))
    currentMonth = new Date(CAL_END.year, CAL_END.month, 1);

  const yr  = currentMonth.getFullYear();
  const mo  = currentMonth.getMonth();
  const strip = document.getElementById("calendar-strip");
  strip.innerHTML = "";

  // Month label + arrows
  const header = document.createElement("div");
  header.className = "cal-month-header";

  const isAtStart = (yr === CAL_START.year && mo === CAL_START.month);
  const isAtEnd   = (yr === CAL_END.year   && mo === CAL_END.month);

  header.innerHTML = `
    <button class="cal-nav-btn" id="cal-prev" ${isAtStart ? "disabled" : ""}>
      <span class="material-icons">chevron_left</span>
    </button>
    <span class="cal-month-label">${MONTH_NAMES[mo]} ${yr}</span>
    <button class="cal-nav-btn" id="cal-next" ${isAtEnd ? "disabled" : ""}>
      <span class="material-icons">chevron_right</span>
    </button>
  `;
  strip.appendChild(header);

  // Day scroll area
  const scroll = document.createElement("div");
  scroll.className = "cal-day-scroll";

  const daysInMonth = new Date(yr, mo + 1, 0).getDate();
  const today = new Date();

  for (let day = 1; day <= daysInMonth; day++) {
    const d   = new Date(yr, mo, day);
    const key = dateKey(d);

    const div = document.createElement("div");
    div.className = "cal-day";
    div.dataset.dateKey = key;

    const isToday    = (d.toDateString() === today.toDateString());
    const isSelected = (d.toDateString() === selectedDate.toDateString());
    if (isToday)    div.classList.add("today");
    if (isSelected) div.classList.add("selected");

    // Dot indicator if this day has logged entries
    const log = loadDayLog(d);
    const hasDot = log.entries && log.entries.length > 0;

    div.innerHTML = `
      <div class="d-name">${DAY_NAMES[d.getDay()]}</div>
      <div class="d-num">${day}</div>
      ${hasDot ? '<div class="d-dot"></div>' : ""}
    `;

    div.addEventListener("click", () => selectDay(d));
    scroll.appendChild(div);
  }

  strip.appendChild(scroll);

  // Scroll selected day into view
  setTimeout(() => {
    const sel = scroll.querySelector(".selected") || scroll.querySelector(".today");
    if (sel) sel.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, 50);

  // Nav button events
  document.getElementById("cal-prev").addEventListener("click", () => {
    currentMonth = new Date(yr, mo - 1, 1);
    buildCalendar();
  });
  document.getElementById("cal-next").addEventListener("click", () => {
    currentMonth = new Date(yr, mo + 1, 1);
    buildCalendar();
  });
}

async function selectDay(d) {
  selectedDate = new Date(d);
  waterCups    = loadDayLog(d).waterCups || 0;

  // Update all .cal-day selected state
  document.querySelectorAll(".cal-day").forEach(el => el.classList.remove("selected"));
  const target = document.querySelector(`.cal-day[data-date-key="${dateKey(d)}"]`);
  if (target) target.classList.add("selected");

  // Update header label
  const today     = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  let label = `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
  if (d.toDateString() === today.toDateString())     label = "Today";
  if (d.toDateString() === yesterday.toDateString()) label = "Yesterday";
  document.getElementById("top-date-label").innerHTML =
    `${label} <span class="material-icons">arrow_drop_down</span>`;

  updateDashboard();
  renderFeed();

  // Try to sync down data for this day seamlessly in background
  if (authToken) {
    try {
      const dbRes = await fetch(`${API_BASE}/api/sync/log/${dateKey(d)}`, { headers: {"token": authToken} });
      if (dbRes.ok) {
        const cloudData = await dbRes.json();
        if (cloudData && Object.keys(cloudData).length > 0) {
          localStorage.setItem(LOG_PREFIX + dateKey(d), JSON.stringify(cloudData));
          waterCups = cloudData.waterCups || 0;
          updateDashboard();
          renderFeed();
          // Update dot
          if (cloudData.entries && cloudData.entries.length > 0 && target && !target.querySelector(".d-dot")) {
             const dot = document.createElement("div"); dot.className = "d-dot"; target.appendChild(dot);
          }
        }
      }
    } catch (e) {}
  }
}

// ── DASHBOARD ────────────────────────────────────────────────────────────────
function pct(val, goal) { return Math.min(100, Math.round((val / goal) * 100)) + "%"; }

function updateDashboard() {
  const log      = loadDayLog(selectedDate);
  const calGoal  = profile?.goals?.calories ?? 2000;
  const remaining = Math.max(0, calGoal - log.caloriesConsumed + log.caloriesExercise);

  document.getElementById("val-food").textContent      = log.caloriesConsumed;
  document.getElementById("val-exercise").textContent  = log.caloriesExercise;
  document.getElementById("val-remaining").textContent = remaining;

  const cG = profile?.goals?.carbs   ?? 150;
  const pG = profile?.goals?.protein ?? 75;
  const fG = profile?.goals?.fat     ?? 45;

  document.getElementById("m-carbs-val").textContent   = log.macros.carbs;
  document.getElementById("m-protein-val").textContent = log.macros.protein;
  document.getElementById("m-fat-val").textContent     = log.macros.fat;
  document.getElementById("m-carbs-goal").textContent   = `/${cG}`;
  document.getElementById("m-protein-goal").textContent = `/${pG}`;
  document.getElementById("m-fat-goal").textContent     = `/${fG}`;
  document.getElementById("bar-carbs").style.width   = pct(log.macros.carbs,   cG);
  document.getElementById("bar-protein").style.width = pct(log.macros.protein,  pG);
  document.getElementById("bar-fat").style.width     = pct(log.macros.fat,      fG);

  // Water
  const goalCups = 12;
  const liters   = (waterCups * 0.25).toFixed(1);
  document.getElementById("water-total").textContent  = liters;
  document.getElementById("water-cups").textContent   = `${waterCups} Cups`;
  document.getElementById("water-remain").textContent = `${Math.max(0, goalCups - waterCups)} Cups Remaining`;
}

// ── FEED ─────────────────────────────────────────────────────────────────────
function renderFeed() {
  const feed  = document.getElementById("activity-feed");
  const log   = loadDayLog(selectedDate);
  feed.innerHTML = "";

  if (!log.entries || log.entries.length === 0) {
    feed.innerHTML = '<div class="empty-feed-msg">No entries for this day. Start logging your meals!</div>';
    return;
  }

  // Show newest first
  [...log.entries].reverse().forEach(e => {
    feed.appendChild(buildFeedCard(e));
  });
}

function buildFeedCard(e) {
  const goals = profile?.goals ?? { carbs: 150, protein: 75, fat: 45 };
  const pC = Math.min(100, Math.round((e.carbs   / goals.carbs)   * 100));
  const pP = Math.min(100, Math.round((e.protein / goals.protein) * 100));
  const pF = Math.min(100, Math.round((e.fat     / goals.fat)     * 100));

  const div = document.createElement("div");
  div.className = "feed-item";
  div.innerHTML = `
    <div class="f-header secondary">${e.calories} CALORIES${e.unit ? " • " + e.unit.toUpperCase() : ""}</div>
    <div class="f-title">${e.name}</div>
    <div class="f-macro-wrap">
      <div class="fm-stat"><div class="f-lbl">Calories</div><div class="f-val">${e.calories}</div></div>
      <div class="fm-stat">
        <div class="f-lbl">Carbs</div><div class="f-val" style="font-size:.9rem">${e.carbs}g</div>
        <div class="fm-bar-wrap"><div class="m-fill filler-carbs" style="width:${pC}%"></div></div>
        <div class="fm-pct">${pC}%</div>
      </div>
      <div class="fm-stat">
        <div class="f-lbl">Protein</div><div class="f-val" style="font-size:.9rem">${e.protein}g</div>
        <div class="fm-bar-wrap"><div class="m-fill filler-protein" style="width:${pP}%"></div></div>
        <div class="fm-pct">${pP}%</div>
      </div>
      <div class="fm-stat">
        <div class="f-lbl">Fat</div><div class="f-val" style="font-size:.9rem">${e.fat}g</div>
        <div class="fm-bar-wrap"><div class="m-fill filler-fat" style="width:${pF}%"></div></div>
        <div class="fm-pct">${pF}%</div>
      </div>
    </div>
    <div class="f-footer">
      <span class="f-time">${e.time}</span>
      <div class="f-acts"><span class="material-icons-outlined">edit</span><span class="material-icons-outlined">more_vert</span></div>
    </div>
  `;
  return div;
}

// ── LOGGING ───────────────────────────────────────────────────────────────────
function logFoodEntry(data) {
  const cals    = parseInt(data.calories) || 0;
  const name    = data.food || "Unknown Item";
  const unit    = data.unit || "";
  const addC    = Math.round((cals * 0.50) / 4);
  const addP    = Math.round((cals * 0.20) / 4);
  const addF    = Math.round((cals * 0.30) / 9);
  const timeStr = new Date().toLocaleTimeString([], { hour:"2-digit", minute:"2-digit", hour12:false });

  const log = loadDayLog(selectedDate);
  log.caloriesConsumed += cals;
  log.macros.carbs     += addC;
  log.macros.protein   += addP;
  log.macros.fat       += addF;
  log.entries.push({ name, calories: cals, unit, carbs: addC, protein: addP, fat: addF, time: timeStr });
  saveDayLog(selectedDate, log);

  updateDashboard();
  renderFeed();

  // Refresh dot indicator on this day
  const dayEl = document.querySelector(`.cal-day[data-date-key="${dateKey(selectedDate)}"]`);
  if (dayEl && !dayEl.querySelector(".d-dot")) {
    const dot = document.createElement("div");
    dot.className = "d-dot";
    dayEl.appendChild(dot);
  }
}

// ── API ───────────────────────────────────────────────────────────────────────
function showLoading(txt) {
  document.getElementById("loading-text").textContent = txt;
  document.getElementById("loading-overlay").style.display = "flex";
}
function hideLoading() {
  document.getElementById("loading-overlay").style.display = "none";
}

async function handleNLP(text) {
  showLoading("Analyzing your entry…");
  try {
    const res = await fetch(`${API_BASE}/api/nlp-log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    logFoodEntry(await res.json());
  } catch (err) {
    console.error(err);
    alert("Could not reach the backend.\n\nMake sure FastAPI is running:\n  cd CalCount_Backend\n  uvicorn server:app --reload");
  }
  hideLoading();
}

async function handleImageUpload(file) {
  showLoading("Running Food Vision Model…");
  try {
    const form = new FormData();
    form.append("image", file);
    const res = await fetch(`${API_BASE}/api/detect-food`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    logFoodEntry(await res.json());
  } catch (err) {
    console.error(err);
    alert("Image scan failed. Check the FastAPI backend.");
  }
  hideLoading();
}

// ── INTERACTIONS ─────────────────────────────────────────────────────────────
function setupInteractions() {
  document.getElementById("btn-water-add").addEventListener("click", () => {
    waterCups++;
    const log = loadDayLog(selectedDate);
    log.waterCups = waterCups;
    saveDayLog(selectedDate, log);
    updateDashboard();
  });
  document.getElementById("btn-water-sub").addEventListener("click", () => {
    if (waterCups > 0) waterCups--;
    const log = loadDayLog(selectedDate);
    log.waterCups = waterCups;
    saveDayLog(selectedDate, log);
    updateDashboard();
  });

  const nlpInput = document.getElementById("nlp-input");
  nlpInput.addEventListener("keypress", e => {
    if (e.key === "Enter" && nlpInput.value.trim()) {
      handleNLP(nlpInput.value.trim());
      nlpInput.value = "";
      nlpInput.blur();
    }
  });

  document.getElementById("camera-upload").addEventListener("change", e => {
    if (e.target.files[0]) handleImageUpload(e.target.files[0]);
  });
}

// ── SIDEBAR ───────────────────────────────────────────────────────────────────
function setupSidebar() {
  document.getElementById("menu-btn").addEventListener("click", openSidebar);
  document.getElementById("sidebar-overlay").addEventListener("click", closeSidebar);
}
function openSidebar()  { document.getElementById("sidebar").classList.add("active"); document.getElementById("sidebar-overlay").classList.add("active"); }
function closeSidebar() { document.getElementById("sidebar").classList.remove("active"); document.getElementById("sidebar-overlay").classList.remove("active"); }

// ── AUTH / CLOUD SYNC ────────────────────────────────────────────────────────
function openAuth() {
  document.getElementById("auth-username").value = "";
  document.getElementById("auth-pin").value = "";
  if (authToken) {
    alert("You are already locally synced! Note: Real log-out clear functionality is coming soon.");
  } else {
    document.getElementById("auth-backdrop").style.display = "flex";
  }
}
function closeAuth() {
  document.getElementById("auth-backdrop").style.display = "none";
}
async function submitAuth() {
  const username = document.getElementById("auth-username").value.trim();
  const pin = document.getElementById("auth-pin").value.trim();
  if (!username || pin.length !== 4) {
    alert("Please enter a username and a exactly 4-digit PIN.");
    return;
  }
  
  showLoading("Authenticating...");
  try {
    const res = await fetch(`${API_BASE}/api/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, pin })
    });
    if (!res.ok) {
         hideLoading(); 
         alert("Authentication failed. " + (await res.text())); 
         return; 
    }
    const data = await res.json();
    authToken = data.token;
    localStorage.setItem("journable_token", authToken);
    
    // If we just downloaded a profile from the server, use it.
    if (data.profile && Object.keys(data.profile).length > 0) {
      profile = data.profile;
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    }
    
    // Force sync of current day
    await selectDay(selectedDate);
    
    // Push our profile if we are entirely new on server but had local
    if ((!data.profile || Object.keys(data.profile).length === 0) && profile) {
       saveProfile(profile);
    }
    
    closeAuth();
    hideLoading();
    alert("Successfully linked to Cloud! Your meals are now being synced.");
  } catch(e) {
    hideLoading();
    alert("Could not reach server.");
    console.error(e);
  }
}

// ── ONBOARDING ────────────────────────────────────────────────────────────────
let currentStep = 1;
function showOnboarding() { document.getElementById("onboarding-backdrop").style.display = "flex"; goToStep(1); }
function goToStep(n) {
  document.querySelectorAll(".ob-step").forEach(s => s.classList.remove("active"));
  document.getElementById(`ob-step-${n}`).classList.add("active");
  document.getElementById("ob-progress-fill").style.width = `${((n-1)/4)*100}%`;
  currentStep = n;
}
function nextStep(from) {
  if (from === 2 && !validateStep2()) return;
  if (from === 3 && !validateStep3()) return;
  if (from < 5) goToStep(from + 1);
}
function prevStep(from) { if (from > 1) goToStep(from - 1); }

function validateStep2() {
  const age = parseInt(document.getElementById("ob-age").value);
  const h   = parseFloat(document.getElementById("ob-height").value);
  if (!age || age < 10 || age > 110) { alert("Enter a valid age (10–110)."); return false; }
  if (!h   || h < 100 || h > 250)   { alert("Enter a valid height (100–250 cm)."); return false; }
  return true;
}
function validateStep3() {
  const w  = parseFloat(document.getElementById("ob-weight").value);
  const gw = parseFloat(document.getElementById("ob-goal-weight").value);
  if (!w  || w < 20)  { alert("Enter your current weight."); return false; }
  if (!gw || gw < 20) { alert("Enter your goal weight."); return false; }
  return true;
}
function selectGender(g) {
  obGender = g;
  document.getElementById("btn-male").classList.toggle("active", g === "male");
  document.getElementById("btn-female").classList.toggle("active", g === "female");
}
function selectActivity(el) {
  document.querySelectorAll("#activity-options .activity-option").forEach(o => o.classList.remove("active"));
  el.classList.add("active");
  obActivityFactor = parseFloat(el.dataset.val);
}
function selectGoalType(el) {
  document.querySelectorAll("#goal-options .activity-option").forEach(o => o.classList.remove("active"));
  el.classList.add("active");
  obGoalAdjust = parseInt(el.dataset.val);
}
function finishOnboarding() {
  const age = parseInt(document.getElementById("ob-age").value);
  const h   = parseFloat(document.getElementById("ob-height").value);
  const w   = parseFloat(document.getElementById("ob-weight").value);
  const gw  = parseFloat(document.getElementById("ob-goal-weight").value);
  if (!age || !h || !w || !gw) { alert("Please fill all fields."); return; }

  profile = { age, height:h, weight:w, goalWeight:gw,
              gender:obGender, activityFactor:obActivityFactor, goalAdjust:obGoalAdjust,
              overrides:{calories:null,carbs:null,protein:null,fat:null} };
  profile.computed = computeGoals(profile);
  saveProfile(profile);

  document.getElementById("onboarding-backdrop").style.display = "none";
  document.getElementById("ob-progress-fill").style.width = "100%";
  applyProfileToGoals();
  setupApp();
}

// ── SETTINGS ──────────────────────────────────────────────────────────────────
function openSettings() {
  if (!profile) { alert("Complete onboarding first."); return; }
  document.getElementById("s-age").value         = profile.age || "";
  document.getElementById("s-height").value      = profile.height || "";
  document.getElementById("s-weight").value      = profile.weight || "";
  document.getElementById("s-goal-weight").value = profile.goalWeight || "";
  document.getElementById("s-activity").value    = profile.activityFactor || "1.2";
  document.getElementById("s-goal-type").value   = String(profile.goalAdjust ?? 0);
  sGender = profile.gender || "male";
  document.getElementById("s-btn-male").classList.toggle("active", sGender === "male");
  document.getElementById("s-btn-female").classList.toggle("active", sGender === "female");
  const ov = profile.overrides || {};
  document.getElementById("s-cal-override").value     = ov.calories || "";
  document.getElementById("s-carbs-override").value   = ov.carbs    || "";
  document.getElementById("s-protein-override").value = ov.protein  || "";
  document.getElementById("s-fat-override").value     = ov.fat      || "";
  refreshSettingsPreview();
  document.getElementById("settings-backdrop").style.display = "flex";
}
function closeSettings() { document.getElementById("settings-backdrop").style.display = "none"; }
function sSelectGender(g) {
  sGender = g;
  document.getElementById("s-btn-male").classList.toggle("active", g === "male");
  document.getElementById("s-btn-female").classList.toggle("active", g === "female");
  refreshSettingsPreview();
}
function refreshSettingsPreview() {
  const age = parseInt(document.getElementById("s-age").value)    || profile?.age    || 25;
  const h   = parseFloat(document.getElementById("s-height").value) || profile?.height || 170;
  const w   = parseFloat(document.getElementById("s-weight").value) || profile?.weight || 70;
  const act = parseFloat(document.getElementById("s-activity").value) || 1.2;
  const g   = parseInt(document.getElementById("s-goal-type").value) || 0;
  const c   = computeGoals({ age, height:h, weight:w, gender:sGender, activityFactor:act, goalAdjust:g });
  document.getElementById("prev-cal").textContent   = c.calGoal;
  document.getElementById("prev-carbs").textContent = c.carbsGoal;
  document.getElementById("prev-prot").textContent  = c.proteinGoal;
  document.getElementById("prev-fat").textContent   = c.fatGoal;
  document.getElementById("computed-preview").style.display = "block";
}
function saveSettings() {
  const age = parseInt(document.getElementById("s-age").value);
  const h   = parseFloat(document.getElementById("s-height").value);
  const w   = parseFloat(document.getElementById("s-weight").value);
  const gw  = parseFloat(document.getElementById("s-goal-weight").value);
  const act = parseFloat(document.getElementById("s-activity").value);
  const gAdj = parseInt(document.getElementById("s-goal-type").value);
  if (!age || !h || !w) { alert("Please fill required fields."); return; }
  profile = { ...profile, age, height:h, weight:w, goalWeight:gw, gender:sGender,
              activityFactor:act, goalAdjust:gAdj,
              overrides:{
                calories: parseInt(document.getElementById("s-cal-override").value)     || null,
                carbs:    parseInt(document.getElementById("s-carbs-override").value)   || null,
                protein:  parseInt(document.getElementById("s-protein-override").value) || null,
                fat:      parseInt(document.getElementById("s-fat-override").value)     || null,
              } };
  profile.computed = computeGoals(profile);
  saveProfile(profile);
  applyProfileToGoals();
  updateDashboard();
  closeSettings();
}
document.addEventListener("DOMContentLoaded", () => {
  ["s-age","s-height","s-weight","s-activity","s-goal-type"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", refreshSettingsPreview);
  });
});

// ── BOOT ──────────────────────────────────────────────────────────────────────
init();
