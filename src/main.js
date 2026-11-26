import './style.css';
import { supabase, isSupabaseConfigured } from './lib/supabase.js';
import { mockSchools, mockParticipants } from './lib/mockData.js';
import { renderCheckin } from './modules/checkin.js';
import { renderSpotlight } from './modules/spotlight.js';
import { renderOrganizer } from './modules/organizer.js';
import { renderMentimeter } from './modules/mentimeter.js';

const state = {
  currentView: 'checkin',
  activeSession: new Date().getHours() < 12 ? 'AM' : 'PM',
  schools: [],
  participants: [],
  spotlightMode: 'individual',
  spotlightSession: new Date().getHours() < 12 ? 'AM' : 'PM',
  calledIndividuals: new Set(),
  calledSchools: new Set()
};

const appEl = document.querySelector('#app');
const statusEl = document.querySelector('#connection-status');
const navBtns = document.querySelectorAll('.nav-btn');

async function loadData() {
  if (!isSupabaseConfigured || !supabase) {
    if (state.schools.length === 0) {
      state.schools = structuredClone(mockSchools);
    }
    if (state.participants.length === 0) {
      state.participants = structuredClone(mockParticipants);
    }
    updateStatusBadge(false, 'Local Mock Mode (Add .env.local keys for Supabase)');
    return;
  }

  try {
    const [schoolsRes, participantsRes] = await Promise.all([
      supabase.from('schools').select('*').order('name', { ascending: true }),
      supabase.from('participants').select('*').order('full_name', { ascending: true })
    ]);

    if (schoolsRes.error) throw schoolsRes.error;
    if (participantsRes.error) throw participantsRes.error;

    state.schools = schoolsRes.data || [];
    state.participants = participantsRes.data || [];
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

  navBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.currentView);
  });

  if (state.currentView === 'checkin') {
    renderCheckin(appEl, state, async () => {
      await loadData();
    });
  } else if (state.currentView === 'spotlight') {
    renderSpotlight(appEl, state);
  } else if (state.currentView === 'organizer') {
    renderOrganizer(appEl, state, async () => {
      await loadData();
      renderActiveView();
    });
  } else if (state.currentView === 'mentimeter') {
    renderMentimeter(appEl, state);
  }
}

function setupRealtimeSync() {
  if (!isSupabaseConfigured || !supabase) return;

  supabase
    .channel('webinar-live-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'participants' },
      async () => {
        await loadData();
        // Refresh live dashboard/spotlight views automatically when attendees check in
        if (state.currentView === 'organizer' || state.currentView === 'spotlight') {
          renderActiveView();
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'schools' },
      async () => {
        await loadData();
        if (state.currentView === 'organizer') {
          renderActiveView();
        }
      }
    )
    .subscribe();
}

navBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.currentView = btn.dataset.view;
    renderActiveView();
  });
});

async function init() {
  await loadData();
  renderActiveView();
  setupRealtimeSync();
}

init();