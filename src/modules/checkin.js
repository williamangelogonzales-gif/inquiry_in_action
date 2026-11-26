import { supabase, isSupabaseConfigured } from '../lib/supabase.js';

export function renderCheckin(container, state, onDataChange) {
  // Auto-detect AM (< 12:00) vs PM (>= 12:00) on first load
  if (!state.activeSession) {
    state.activeSession = new Date().getHours() < 12 ? 'AM' : 'PM';
  }

  let selectedParticipant = null;
  let selectedSchool = null;

  container.innerHTML = `
    <div class="card card-narrow">
      <h2>Webinar Attendance Check-In</h2>
      <p class="helper-text">
        Type at least 3 letters of your name and school to search our list, or enter them directly if you're a walk-in participant.
      </p>

      <div class="session-bar" role="group" aria-label="Webinar Session">
        <button type="button" class="session-btn ${state.activeSession === 'AM' ? 'active' : ''}" data-session="AM">
          Morning Session (AM)
        </button>
        <button type="button" class="session-btn ${state.activeSession === 'PM' ? 'active' : ''}" data-session="PM">
          Afternoon Session (PM)
        </button>
      </div>

      <form id="checkin-form" autocomplete="off">
        <div class="form-group">
          <label for="participant-name">
            <span>Full Name</span>
            <span id="name-status-pill" class="mode-pill walkin">Walk-in / New</span>
          </label>
          <input
            type="text"
            id="participant-name"
            class="input-field"
            placeholder="Start typing your name (e.g., Maria...)"
            required
          />
          <ul id="name-suggestions" class="autocomplete-list" hidden></ul>
        </div>

        <div class="form-group">
          <label for="school-name">
            <span>School / Institution</span>
            <span id="school-status-pill" class="mode-pill walkin">Custom School</span>
          </label>
          <input
            type="text"
            id="school-name"
            class="input-field"
            placeholder="Type school name or acronym (e.g., CatSU, CNHS...)"
            required
          />
          <ul id="school-suggestions" class="autocomplete-list" hidden></ul>
        </div>

        <button type="submit" id="checkin-submit" class="btn btn-primary btn-block">
          Check In for ${state.activeSession} Session
        </button>
      </form>

      <div id="checkin-feedback"></div>
    </div>
  `;

  const sessionBtns = container.querySelectorAll('.session-btn');
  const nameInput = container.querySelector('#participant-name');
  const nameSuggestions = container.querySelector('#name-suggestions');
  const namePill = container.querySelector('#name-status-pill');

  const schoolInput = container.querySelector('#school-name');
  const schoolSuggestions = container.querySelector('#school-suggestions');
  const schoolPill = container.querySelector('#school-status-pill');

  const submitBtn = container.querySelector('#checkin-submit');
  const feedbackEl = container.querySelector('#checkin-feedback');
  const form = container.querySelector('#checkin-form');

  // Toggle AM / PM Session
  sessionBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeSession = btn.dataset.session;
      sessionBtns.forEach((b) => b.classList.toggle('active', b === btn));
      submitBtn.textContent = `Check In for ${state.activeSession} Session`;
      feedbackEl.innerHTML = '';
    });
  });

  function updateNamePill(matched) {
    if (matched) {
      namePill.textContent = 'Pre-listed Match';
      namePill.className = 'mode-pill matched';
    } else {
      namePill.textContent = 'Walk-in / New';
      namePill.className = 'mode-pill walkin';
    }
  }

  function updateSchoolPill(matched) {
    if (matched) {
      schoolPill.textContent = 'Verified School';
      schoolPill.className = 'mode-pill matched';
    } else {
      schoolPill.textContent = 'Custom School';
      schoolPill.className = 'mode-pill walkin';
    }
  }

  // 3-Letter Name Autocomplete
  nameInput.addEventListener('input', () => {
    const query = nameInput.value.trim();
    selectedParticipant = null;
    updateNamePill(false);

    if (query.length < 3) {
      nameSuggestions.hidden = true;
      nameSuggestions.innerHTML = '';
      return;
    }

    const lower = query.toLowerCase();
    const matches = state.participants
      .filter((p) => p.full_name.toLowerCase().includes(lower))
      .slice(0, 8);

    if (matches.length === 0) {
      nameSuggestions.hidden = true;
      return;
    }

    nameSuggestions.innerHTML = matches
      .map(
        (p) => `
        <li class="autocomplete-item" data-id="${p.id}">
          <span><strong>${escapeHtml(p.full_name)}</strong></span>
          <span class="autocomplete-sub">${
            p.school_name ? escapeHtml(p.school_name) : p.is_prelisted ? 'Pre-listed' : 'Walk-in'
          }</span>
        </li>
      `
      )
      .join('');
    nameSuggestions.hidden = false;
  });

  nameSuggestions.addEventListener('click', (e) => {
    const item = e.target.closest('.autocomplete-item');
    if (!item) return;

    const found = state.participants.find((p) => String(p.id) === item.dataset.id);
    if (!found) return;

    selectedParticipant = found;
    nameInput.value = found.full_name;
    updateNamePill(true);
    nameSuggestions.hidden = true;

    // Auto-fill school if already recorded from an earlier session
    if (found.school_name && !schoolInput.value.trim()) {
      schoolInput.value = found.school_name;
      const matchedSch = state.schools.find(
        (s) => s.name.toLowerCase() === found.school_name.toLowerCase()
      );
      if (matchedSch) {
        selectedSchool = matchedSch;
        updateSchoolPill(true);
      }
    }
  });

  // 2+ Letter School & Acronym Autocomplete
  schoolInput.addEventListener('input', () => {
    const query = schoolInput.value.trim();
    selectedSchool = null;
    updateSchoolPill(false);

    if (query.length < 2) {
      schoolSuggestions.hidden = true;
      schoolSuggestions.innerHTML = '';
      return;
    }

    const lower = query.toLowerCase();
    const matches = state.schools
      .filter((s) => {
        const nameMatch = s.name.toLowerCase().includes(lower);
        const acronymMatch = s.acronym && s.acronym.toLowerCase().includes(lower);
        const aliasMatch = s.aliases && s.aliases.toLowerCase().includes(lower);
        return nameMatch || acronymMatch || aliasMatch;
      })
      .slice(0, 8);

    if (matches.length === 0) {
      schoolSuggestions.hidden = true;
      return;
    }

    schoolSuggestions.innerHTML = matches
      .map(
        (s) => `
        <li class="autocomplete-item" data-id="${s.id}">
          <span><strong>${escapeHtml(s.name)}</strong></span>
          ${s.acronym ? `<span class="autocomplete-sub">${escapeHtml(s.acronym)}</span>` : ''}
        </li>
      `
      )
      .join('');
    schoolSuggestions.hidden = false;
  });

  schoolSuggestions.addEventListener('click', (e) => {
    const item = e.target.closest('.autocomplete-item');
    if (!item) return;

    const found = state.schools.find((s) => String(s.id) === item.dataset.id);
    if (!found) return;

    selectedSchool = found;
    schoolInput.value = found.name;
    updateSchoolPill(true);
    schoolSuggestions.hidden = true;
  });

  // Hide dropdowns when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.form-group')) {
      nameSuggestions.hidden = true;
      schoolSuggestions.hidden = true;
    }
  });

  // Submit Check-In
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedbackEl.innerHTML = '';

    const rawName = nameInput.value.trim();
    const rawSchool = schoolInput.value.trim();

    if (!rawName || !rawSchool) return;

    const session = state.activeSession;
    const timestampField = session === 'AM' ? 'am_checked_in_at' : 'pm_checked_in_at';
    const nowIso = new Date().toISOString();

    // Check if typed name matches an existing participant (case-insensitive) even if not clicked
    const matchedPerson =
      selectedParticipant ||
      state.participants.find((p) => p.full_name.toLowerCase() === rawName.toLowerCase());

    // Normalize school name if it matches a known school or acronym
    const matchedSchool =
      selectedSchool ||
      state.schools.find(
        (s) =>
          s.name.toLowerCase() === rawSchool.toLowerCase() ||
          (s.acronym && s.acronym.toLowerCase() === rawSchool.toLowerCase())
      );

    const finalSchoolName = matchedSchool ? matchedSchool.name : rawSchool;

    // Duplicate protection for the active session
    if (matchedPerson && matchedPerson[timestampField]) {
      const loggedTime = new Date(matchedPerson[timestampField]).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      });
      feedbackEl.innerHTML = `
        <div class="alert alert-warning">
          <strong>${escapeHtml(matchedPerson.full_name)}</strong> is already checked in for the <strong>${session}</strong> session (logged at ${loggedTime}).
        </div>
      `;
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving check-in...';

    try {
      let savedRecord = null;

      if (isSupabaseConfigured && supabase) {
        if (matchedPerson) {
          const { data, error } = await supabase
            .from('participants')
            .update({
              school_name: finalSchoolName,
              [timestampField]: nowIso
            })
            .eq('id', matchedPerson.id)
            .select()
            .single();

          if (error) throw error;
          savedRecord = data;
        } else {
          const { data, error } = await supabase
            .from('participants')
            .insert({
              full_name: rawName,
              school_name: finalSchoolName,
              is_prelisted: false,
              [timestampField]: nowIso
            })
            .select()
            .single();

          if (error) throw error;
          savedRecord = data;
        }
      } else {
        // Local fallback mode
        if (matchedPerson) {
          matchedPerson.school_name = finalSchoolName;
          matchedPerson[timestampField] = nowIso;
          savedRecord = matchedPerson;
        } else {
          savedRecord = {
            id: `walkin-${Date.now()}`,
            full_name: rawName,
            school_name: finalSchoolName,
            is_prelisted: false,
            am_checked_in_at: session === 'AM' ? nowIso : null,
            pm_checked_in_at: session === 'PM' ? nowIso : null
          };
          state.participants.push(savedRecord);
        }
      }

      // Save participant ID locally so Phase 2 Mentimeter polls remember who they are
      if (savedRecord?.id) {
        localStorage.setItem('webinar_participant_id', savedRecord.id);
      }

      await onDataChange();

      feedbackEl.innerHTML = `
        <div class="alert alert-success">
          Checked in! Welcome, <strong>${escapeHtml(savedRecord.full_name)}</strong> (${escapeHtml(
        savedRecord.school_name
      )}) — <strong>${session} Session</strong> recorded.
        </div>
      `;

      form.reset();
      selectedParticipant = null;
      selectedSchool = null;
      updateNamePill(false);
      updateSchoolPill(false);
    } catch (err) {
      console.error('Check-in error:', err);
      feedbackEl.innerHTML = `
        <div class="alert alert-error">
          Could not complete check-in: ${escapeHtml(err.message || 'Please try again.')}
        </div>
      `;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = `Check In for ${state.activeSession} Session`;
    }
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}