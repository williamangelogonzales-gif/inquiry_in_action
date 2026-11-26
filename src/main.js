import './style.css';
import { supabase, isSupabaseConfigured } from './lib/supabase.js';
import { mockSchools, mockParticipants } from './lib/mockData.js';
import { renderCheckin } from './modules/checkin.js';
import { renderSpotlight } from './modules/spotlight.js';
import { renderOrganizer } from './modules/organizer.js';
import { renderActivePromptBanner } from './modules/mentimeter.js';

const HOST_PASSCODE = 'inquiry2026';
const HOST_STORAGE_KEY = 'webinar_host_unlocked';

const state = {
  currentView: 'checkin',
  isHost: sessionStorage.getItem(HOST_STORAGE_KEY) === 'true',
  activeSession: 'AM',
  schools: [],
  participants: [],
  prompts: [],
  activePrompt: null,
  liveResponses: [],
  spotlightMode: 'individual',
  spotlightSession: 'AM',
  calledIndividuals: new Set(),
  calledSchools: new Set()
};

const appEl = document.querySelector('#app');
const statusEl = document.querySelector('#connection-status');
const hostNavEl = document.querySelector('#host-nav');
const navBtns = document.querySelectorAll('.nav-btn');
const hostAccessBtn = document.querySelector('#btn-host-access');

function syncHostUI() {
  if (hostNavEl) {
    hostNavEl.hidden = !state.isHost;
  }

  if (hostAccessBtn) {
    hostAccessBtn.textContent = state.isHost ? 'Host Mode Active (Lock)' : 'Host Access';
    hostAccessBtn.style.color = state.isHost ? 'var(--primary)' : 'var(--muted)';
    hostAccessBtn.style.borderColor = state.isHost ? '#bfdbfe' : 'var(--border)';
  }

  if (!state.isHost) {
    state.currentView = 'checkin';
  }
}

function promptHostUnlock() {
  if (state.isHost) {
    sessionStorage.removeItem(HOST_STORAGE_KEY);
    state.isHost = false;
    syncHostUI();
    renderActiveView();
    return;
  }

  const entered = window.prompt('Enter Host / Speaker Passcode:');
  if (entered === null) return;

  if (entered.trim() === HOST_PASSCODE) {
    state.isHost = true;
    sessionStorage.setItem(HOST_STORAGE_KEY, 'true');
    syncHostUI();
    renderActiveView();
  } else {
    window.alert('Incorrect passcode.');
  }
}

async function loadData() {
  if (!isSupabaseConfigured || !supabase) {
    if (state.schools.length === 0) state.schools = structuredClone(mockSchools);
    if (state.participants.length === 0) state.participants = structuredClone(mockParticipants);
    updateStatusBadge(false, 'Local Mock Mode');
    return;
  }

  try {
    const [schoolsRes, participantsRes, promptsRes, responsesRes, settingsRes] = await Promise.all([
      supabase.from('schools').select('*').order('name', { ascending: true }),
      supabase.from('participants').select('*').order('full_name', { ascending: true }),
      supabase.from('live_prompts').select('*').order('created_at', { ascending: true }),
      supabase.from('live_responses').select('*'),
      supabase.from('webinar_settings').select('active_session').eq('id', 1).maybeSingle()
    ]);

    if (schoolsRes.error) throw schoolsRes.error;
    if (participantsRes.error) throw participantsRes.error;

    state.schools = schoolsRes.data || [];
    state.participants = participantsRes.data || [];
    state.prompts = promptsRes.data || [];
    state.activePrompt = state.prompts.find((p) => p.is_active) || null;
    state.liveResponses = responsesRes.data || [];

    if (settingsRes.data?.active_session) {
      state.activeSession = settingsRes.data.active_session;
      state.spotlightSession = settingsRes.data.active_session;
    }

    updateStatusBadge(
      true,
      `Live Supabase Connected • ${state.participants.length} Roster • ${state.schools.length} Schools`
    );
  } catch (err) {
    console.error('Failed to load Supabase data:', err);
    updateStatusBadge(false, `Database Error: ${err.message}`);
  }
}

function updateStatusBadge(isLive, text) {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.style.color = isLive ? 'var(--success)' : 'var(--warning)';
  statusEl.style.borderColor = isLive ? '#a7f3d0' : '#fde68a';
}

function renderActiveView() {
  if (!appEl) return;

  // Apply bright AM (Sky Blue) or PM (Warm Amber) theme globally
  document.body.dataset.session = state.activeSession;

  if (!state.isHost) {
    state.currentView = 'checkin';
  }

  navBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.currentView);
  });

  if (state.currentView === 'checkin') {
    appEl.innerHTML = `
      <div id="live-prompt-slot"></div>
      <div id="checkin-slot"></div>
    `;

    const promptSlot = appEl.querySelector('#live-prompt-slot');
    const checkinSlot = appEl.querySelector('#checkin-slot');

    const refreshPromptBanner = async () => {
      await loadData();
      if (promptSlot) {
        renderActivePromptBanner(promptSlot, state, refreshPromptBanner);
      }
    };

    renderActivePromptBanner(promptSlot, state, refreshPromptBanner);

    renderCheckin(checkinSlot, state, async () => {
      await loadData();
    });
  } else if (state.currentView === 'spotlight') {
    renderSpotlight(appEl, state);
  } else if (state.currentView === 'organizer') {
    renderOrganizer(appEl, state, async () => {
      await loadData();
      renderActiveView();
    });
  }
}

function setupRealtimeSync() {
  if (!isSupabaseConfigured || !supabase) return;

  supabase
    .channel('webinar-live-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'participants' }, async () => {
      await loadData();
      if (state.isHost && (state.currentView === 'organizer' || state.currentView === 'spotlight')) {
        renderActiveView();
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'schools' }, async () => {
      await loadData();
      if (state.isHost && state.currentView === 'organizer') {
        renderActiveView();
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_prompts' }, async () => {
      await loadData();
      renderActiveView();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_responses' }, async () => {
      await loadData();
      if (state.currentView === 'organizer') {
        renderActiveView();
      } else if (state.currentView === 'checkin') {
        const promptSlot = appEl.querySelector('#live-prompt-slot');
        if (promptSlot) {
          renderActivePromptBanner(promptSlot, state, async () => {});
        }
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'webinar_settings' }, async () => {
      await loadData();
      renderActiveView();
    })
    .subscribe();
}

navBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!state.isHost) return;
    state.currentView = btn.dataset.view;
    renderActiveView();
  });
});

hostAccessBtn?.addEventListener('click', promptHostUnlock);

async function init() {
  syncHostUI();
  await loadData();
  renderActiveView();
  setupRealtimeSync();

  const params = new URLSearchParams(window.location.search);
  if (params.has('host') && !state.isHost) {
    promptHostUnlock();
  }
}

init();