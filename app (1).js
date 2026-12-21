let sb = null;
let workItems = JSON.parse(localStorage.getItem('dg_items') || '[]');
let routeStops = JSON.parse(localStorage.getItem('dg_stops') || '[]');
let timerSeconds = 0, timerInterval = null;

function initApp() {
  const gKey = localStorage.getItem('dg_gemini') || '';
  const sUrl = localStorage.getItem('dg_supa_url') || '';
  const sKey = localStorage.getItem('dg_supa_key') || '';
  document.getElementById('cfgGemini').value = gKey;
  document.getElementById('cfgSupaUrl').value = sUrl;
  document.getElementById('cfgSupaKey').value = sKey;

  const prof = JSON.parse(localStorage.getItem('dg_profile') || '{}');
  if (prof.devices) document.getElementById('profDevices').value = prof.devices;
  if (prof.location) document.getElementById('profLocation').value = prof.location;
  if (prof.apps) document.getElementById('profApps').value = prof.apps;
  if (prof.work) document.getElementById('profWork').value = prof.work;

  if (sUrl && sKey && window.supabase) {
    sb = window.supabase.createClient(sUrl, sKey);
    document.getElementById('syncStatus').textContent = 'Cloud Synced (Supabase)';
    loadFromSupabase();
  }
  renderAll();
}

async function loadFromSupabase() {
  if (!sb) return;
  const { data: items } = await sb.from('work_items').select('*').order('created_at', { ascending: false });
  if (items) { workItems = items; localStorage.setItem('dg_items', JSON.stringify(workItems)); }
  const { data: stops } = await sb.from('route_stops').select('*').order('created_at', { ascending: true });
  if (stops) { routeStops = stops; localStorage.setItem('dg_stops', JSON.stringify(routeStops)); }
  renderAll();
}

function saveKeys() {
  localStorage.setItem('dg_gemini', document.getElementById('cfgGemini').value.trim());
  localStorage.setItem('dg_supa_url', document.getElementById('cfgSupaUrl').value.trim());
  localStorage.setItem('dg_supa_key', document.getElementById('cfgSupaKey').value.trim());
  initApp();
  alert('Keys saved! Cloud sync active.');
}

async function saveProfile() {
  const prof = {
    devices: document.getElementById('profDevices').value,
    location: document.getElementById('profLocation').value,
    apps: document.getElementById('profApps').value,
    work: document.getElementById('profWork').value
  };
  localStorage.setItem('dg_profile', JSON.stringify(prof));
  if (sb) {
    await sb.from('profile_facts').upsert({ id: 1, devices: prof.devices, location_metro: prof.location, banking_apps: prof.apps, work_industry: prof.work });
  }
  alert('Profile Fact Sheet saved!');
}

function switchTab(name) {
  document.querySelectorAll('.tab-view').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(el => { el.classList.remove('tab-active'); el.classList.add('bg-slate-800', 'text-slate-300'); });
  document.getElementById('tab-' + name).classList.remove('hidden');
  const btn = document.getElementById('nav-' + name);
  btn.classList.add('tab-active');
  btn.classList.remove('bg-slate-800', 'text-slate-300');
}

async function addWorkItem() {
  const item = {
    stream: document.getElementById('logStream').value,
    status: document.getElementById('logStatus').value,
    title: document.getElementById('logTitle').value || 'Untitled Study',
    payout: parseFloat(document.getElementById('logPayout').value || 0),
    duration_mins: parseInt(document.getElementById('logMins').value || 60),
    scheduled_for: document.getElementById('logSchedule').value || ''
  };
  if (sb) {
    const { data } = await sb.from('work_items').insert([item]).select();
    if (data && data[0]) item.id = data[0].id;
  } else {
    item.id = Date.now().toString();
  }
  workItems.unshift(item);
  localStorage.setItem('dg_items', JSON.stringify(workItems));
  document.getElementById('logTitle').value = '';
  document.getElementById('logPayout').value = '';
  renderAll();
  switchTab('command');
}

async function cycleStatus(idx) {
  const order = ['Applied', 'Accepted', 'Completed', 'Paid'];
  const next = order[(order.indexOf(workItems[idx].status) + 1) % order.length];
  workItems[idx].status = next;
  localStorage.setItem('dg_items', JSON.stringify(workItems));
  if (sb && workItems[idx].id) await sb.from('work_items').update({ status: next }).eq('id', workItems[idx].id);
  renderAll();
}

async function deleteItem(idx) {
  const id = workItems[idx].id;
  workItems.splice(idx, 1);
  localStorage.setItem('dg_items', JSON.stringify(workItems));
  if (sb && id) await sb.from('work_items').delete().eq('id', id);
  renderAll();
}

function renderAll() {
  let paid = 0, pending = 0, totalMins = 0;
  const byPlatform = {};
  const tbody = document.getElementById('ledgerBody');
  tbody.innerHTML = '';

  workItems.forEach((it, idx) => {
    const pay = parseFloat(it.payout || 0);
    const mins = parseInt(it.duration_mins || 60);
    const hrRate = mins > 0 ? (pay / (mins / 60)).toFixed(0) : 0;
    if (it.status === 'Paid') { paid += pay; totalMins += mins; byPlatform[it.stream] = (byPlatform[it.stream] || 0) + pay; }
    else if (it.status === 'Accepted' || it.status === 'Completed') { pending += pay; }

    tbody.innerHTML += `<tr class="hover:bg-slate-800/40">
      <td class="py-2.5 font-medium text-emerald-400">${it.stream}</td>
      <td class="py-2.5 text-white">${it.title} <span class="text-slate-500">${it.scheduled_for ? '(' + it.scheduled_for + ')' : ''}</span></td>
      <td class="py-2.5 font-bold">$${pay.toFixed(2)}</td>
      <td class="py-2.5 text-slate-300">$${hrRate}/hr</td>
      <td class="py-2.5"><button onclick="cycleStatus(${idx})" class="px-2 py-0.5 rounded-full text-[11px] bg-slate-800 text-emerald-300">${it.status}</button></td>
      <td class="py-2.5 text-right"><button onclick="deleteItem(${idx})" class="text-slate-500">X</button></td>
    </tr>`;
  });

  document.getElementById('totalEarned').textContent = '$' + paid.toFixed(2);
  const pct = Math.min(100, Math.round((paid / 1000) * 100));
  document.getElementById('goalPercent').textContent = pct + '%';
  document.getElementById('goalBar').style.width = pct + '%';
  document.getElementById('netTakeHome').textContent = '$' + (paid * 0.75).toFixed(2);
  document.getElementById('taxReserve').textContent = '$' + (paid * 0.25).toFixed(2);
  document.getElementById('pendingCash').textContent = '$' + pending.toFixed(2);
  document.getElementById('blendedRate').textContent = totalMins > 0 ? '$' + (paid / (totalMins / 60)).toFixed(2) + '/hr' : '$0.00/hr';

  const warnings = Object.entries(byPlatform).filter(([_, amt]) => amt >= 450).map(([plat, amt]) => `1099 Alert: $${amt.toFixed(2)} earned on ${plat} ($600 IRS threshold).`);
  const alertBox = document.getElementById('taxAlerts');
  if (warnings.length) { alertBox.textContent = warnings.join(' '); alertBox.classList.remove('hidden'); }
  else { alertBox.classList.add('hidden'); }
  renderRoutes();
}

async function addRouteStop() {
  const stop = { store_name: document.getElementById('stopStore').value || 'Store', address: document.getElementById('stopAddress').value || 'Baltimore, MD', payout: parseFloat(document.getElementById('stopPay').value || 0), completed: false };
  if (sb) { const { data } = await sb.from('route_stops').insert([stop]).select(); if (data && data[0]) stop.id = data[0].id; }
  else { stop.id = Date.now().toString(); }
  routeStops.push(stop);
  localStorage.setItem('dg_stops', JSON.stringify(routeStops));
  document.getElementById('stopStore').value = ''; document.getElementById('stopAddress').value = ''; document.getElementById('stopPay').value = '';
  renderRoutes();
}

function renderRoutes() {
  const box = document.getElementById('routeList');
  box.innerHTML = routeStops.length ? '' : 'No store stops added yet.';
  routeStops.forEach((s, i) => {
    box.innerHTML += `<div class="flex justify-between items-center bg-slate-900 p-2.5 rounded-lg border border-slate-800">
      <div><p class="font-bold text-white">${i + 1}. ${s.store_name} ($${parseFloat(s.payout).toFixed(2)})</p><p class="text-slate-400">${s.address}</p></div>
      <button onclick="removeStop(${i})" class="text-slate-500 px-2">X</button>
    </div>`;
  });
}

async function removeStop(i) {
  const id = routeStops[i].id;
  routeStops.splice(i, 1);
  localStorage.setItem('dg_stops', JSON.stringify(routeStops));
  if (sb && id) await sb.from('route_stops').delete().eq('id', id);
  renderRoutes();
}

function openGoogleMapsRoute() {
  if (!routeStops.length) return alert('Add at least one store address first!');
  const dest = encodeURIComponent(routeStops[routeStops.length - 1].address);
  const waypoints = routeStops.slice(0, -1).map(s => encodeURIComponent(s.address)).join('|');
  window.open(`https://www.google.com/maps/dir/?api=1&destination=${dest}${waypoints ? '&waypoints=' + waypoints : ''}`, '_blank');
}

function startTimer() {
  if (timerInterval) return;
  timerInterval = setInterval(() => {
    timerSeconds++;
    const hrs = String(Math.floor(timerSeconds / 3600)).padStart(2, '0');
    const mins = String(Math.floor((timerSeconds % 3600) / 60)).padStart(2, '0');
    const secs = String(timerSeconds % 60).padStart(2, '0');
    document.getElementById('timerDisplay').textContent = `${hrs}:${mins}:${secs}`;
    const rate = parseFloat(document.getElementById('hourlyRateInput').value || 20);
    document.getElementById('liveEarned').textContent = '$' + ((timerSeconds / 3600) * rate).toFixed(2);
  }, 1000);
}

function pauseTimer() { clearInterval(timerInterval); timerInterval = null; }

async function logTimerSession() {
  pauseTimer();
  if (timerSeconds < 60) return alert('Run timer at least 1 minute to save.');
  const rate = parseFloat(document.getElementById('hourlyRateInput').value || 20);
  document.getElementById('logStream').value = 'AI Training';
  document.getElementById('logStatus').value = 'Completed';
  document.getElementById('logTitle').value = 'AI Data Training Shift';
  document.getElementById('logPayout').value = ((timerSeconds / 3600) * rate).toFixed(2);
  document.getElementById('logMins').value = Math.max(1, Math.round(timerSeconds / 60));
  timerSeconds = 0;
  document.getElementById('timerDisplay').textContent = '00:00:00';
  document.getElementById('liveEarned').textContent = '$0.00';
  await addWorkItem();
}

async function callGemini(promptText) {
  const key = (localStorage.getItem('dg_gemini') || '').trim();
  if (!key) { switchTab('settings'); throw new Error('Paste your Google AI Studio API Key in Keys & Profile first.'); }
  const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  let lastErr = '';
  for (const m of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
      });
      const data = await res.json();
      if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
        return data.candidates[0].content.parts[0].text;
      }
      lastErr = data.error?.message || JSON.stringify(data);
    } catch (err) {
      lastErr = err.message;
    }
  }
  throw new Error('Google API Error: ' + lastErr);
}

async function runAiTriage() {
  const input = document.getElementById('triageInput').value.trim();
  if (!input) return;
  const out = document.getElementById('triageOutput');
  out.classList.remove('hidden');
  out.textContent = 'Analyzing study & checking duplicates...';
  const pastTitles = workItems.map(w => `${w.stream}: ${w.title}`).join('; ');
  try {
    out.textContent = await callGemini(`You are the AI Co-Pilot for Damascus Grind. Past studies logged: [${pastTitles || 'None'}]. New listing: "${input}". 1) Calculate effective $/hr. 2) Flag if it looks like a duplicate of a past study. 3) Give a clear APPLY (if >= $40/hr and unique) or SKIP verdict in 4 short bullet points.`);
  } catch (e) { out.textContent = e.message; }
}

async function generateDscoutBullets() {
  const prompt = document.getElementById('dscoutPrompt').value.trim();
  if (!prompt) return;
  const out = document.getElementById('dscoutOutput');
  out.classList.remove('hidden');
  out.textContent = 'Drafting talking points...';
  const prof = localStorage.getItem('dg_profile') || '{}';
  try {
    out.textContent = await callGemini(`User profile facts: ${prof}. Dscout 60-second video prompt: "${prompt}". Write 3 short, natural, conversational bullet points (not a stiff script) so the user can speak authentically on camera in under 60 seconds.`);
  } catch (e) { out.textContent = e.message; }
}

initApp();
