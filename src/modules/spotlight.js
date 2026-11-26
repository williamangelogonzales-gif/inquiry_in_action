export function renderSpotlight(container, state) {
  if (!state.spotlightMode) state.spotlightMode = 'individual'; // 'individual' | 'school'
  if (!state.spotlightSession) state.spotlightSession = state.activeSession || 'AM';
  if (!state.calledIndividuals) state.calledIndividuals = new Set();
  if (!state.calledSchools) state.calledSchools = new Set();

  let currentPick = null;
  let isShuffling = false;

  function getEligiblePool() {
    // Filter participants checked into the selected session
    const present = state.participants.filter((p) => {
      if (state.spotlightSession === 'AM') return Boolean(p.am_checked_in_at);
      if (state.spotlightSession === 'PM') return Boolean(p.pm_checked_in_at);
      return Boolean(p.am_checked_in_at || p.pm_checked_in_at);
    });

    if (state.spotlightMode === 'individual') {
      return present.filter((p) => !state.calledIndividuals.has(p.id));
    } else {
      const uniqueSchools = [
        ...new Set(present.map((p) => p.school_name).filter(Boolean))
      ];
      return uniqueSchools.filter((sch) => !state.calledSchools.has(sch));
    }
  }

  function render() {
    const eligible = getEligiblePool();
    const calledCount =
      state.spotlightMode === 'individual'
        ? state.calledIndividuals.size
        : state.calledSchools.size;

    container.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <div>
            <h2>Speaker Spotlight Picker</h2>
            <p class="helper-text" style="margin-bottom: 0;">
              Select a checked-in participant or school to invite for live Q&amp;A.
            </p>
          </div>

          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <select id="spotlight-session-select" class="input-field" style="width: auto; padding: 0.45rem 0.75rem;">
              <option value="AM" ${state.spotlightSession === 'AM' ? 'selected' : ''}>AM Present</option>
              <option value="PM" ${state.spotlightSession === 'PM' ? 'selected' : ''}>PM Present</option>
              <option value="ALL" ${state.spotlightSession === 'ALL' ? 'selected' : ''}>Any Session Present</option>
            </select>

            <select id="spotlight-mode-select" class="input-field" style="width: auto; padding: 0.45rem 0.75rem;">
              <option value="individual" ${state.spotlightMode === 'individual' ? 'selected' : ''}>Individual Mode</option>
              <option value="school" ${state.spotlightMode === 'school' ? 'selected' : ''}>School Mode</option>
            </select>
          </div>
        </div>

        <div id="spotlight-stage" class="spotlight-stage ${currentPick ? 'active-pick' : ''}">
          ${
            currentPick
              ? state.spotlightMode === 'individual'
                ? `
                  <div class="spotlight-kicker">Now on Spotlight — Individual</div>
                  <div class="spotlight-name">${escapeHtml(currentPick.full_name)}</div>
                  <p class="spotlight-school">${escapeHtml(currentPick.school_name || 'School Unspecified')}</p>
                `
                : `
                  <div class="spotlight-kicker">Now on Spotlight — Participating School</div>
                  <div class="spotlight-name">${escapeHtml(currentPick)}</div>
                  <p class="spotlight-school">Anyone from this school may unmute or reply in chat!</p>
                `
              : `
                <div class="spotlight-kicker">Ready for Live Participation</div>
                <div class="spotlight-name" style="color: var(--muted); font-weight: 700;">
                  ${eligible.length} ${state.spotlightMode === 'individual' ? 'Participants' : 'Schools'} Available
                </div>
                <p class="spotlight-school">Click "Pick Participant" below to spotlight someone.</p>
              `
          }
        </div>

        <div class="spotlight-controls">
          <button type="button" id="btn-pick-spotlight" class="btn btn-primary" ${
            eligible.length === 0 || isShuffling ? 'disabled' : ''
          }>
            ${currentPick ? 'Next Spotlight' : state.spotlightMode === 'individual' ? 'Pick Participant' : 'Pick School'}
          </button>

          ${
            currentPick
              ? `<button type="button" id="btn-skip-spotlight" class="btn btn-outline" ${
                  eligible.length === 0 || isShuffling ? 'disabled' : ''
                }>Skip / Pick Another</button>`
              : ''
          }

          ${
            calledCount > 0
              ? `<button type="button" id="btn-reset-pool" class="btn btn-outline" ${
                  isShuffling ? 'disabled' : ''
                }>Reset Pool (${calledCount} called)</button>`
              : ''
          }
        </div>

        ${
          eligible.length === 0
            ? `<div class="alert alert-warning" style="text-align: center;">
                No uncalled ${state.spotlightMode === 'individual' ? 'participants' : 'schools'} left in the selected session pool.
                ${calledCount > 0 ? 'Click <strong>Reset Pool</strong> to include everyone again.' : 'Have attendees check in first!'}
              </div>`
            : ''
        }
      </div>
    `;

    bindEvents();
  }

  function runSelection(markCurrentAsCalled = true) {
    const eligible = getEligiblePool();
    if (eligible.length === 0 || isShuffling) return;

    isShuffling = true;
    const stage = container.querySelector('#spotlight-stage');
    const pickBtn = container.querySelector('#btn-pick-spotlight');
    if (pickBtn) pickBtn.disabled = true;

    let ticks = 0;
    const maxTicks = 14;

    const interval = setInterval(() => {
      ticks++;
      const preview = eligible[Math.floor(Math.random() * eligible.length)];

      if (stage) {
        stage.classList.add('active-pick');
        if (state.spotlightMode === 'individual') {
          stage.innerHTML = `
            <div class="spotlight-kicker">Selecting Participant...</div>
            <div class="spotlight-name">${escapeHtml(preview.full_name)}</div>
            <p class="spotlight-school">${escapeHtml(preview.school_name || '')}</p>
          `;
        } else {
          stage.innerHTML = `
            <div class="spotlight-kicker">Selecting School...</div>
            <div class="spotlight-name">${escapeHtml(preview)}</div>
            <p class="spotlight-school">Scanning schools in attendance...</p>
          `;
        }
      }

      if (ticks >= maxTicks) {
        clearInterval(interval);
        const winner = eligible[Math.floor(Math.random() * eligible.length)];
        currentPick = winner;

        if (markCurrentAsCalled) {
          if (state.spotlightMode === 'individual') {
            state.calledIndividuals.add(winner.id);
          } else {
            state.calledSchools.add(winner);
          }
        }

        isShuffling = false;
        render();
      }
    }, 85);
  }

  function bindEvents() {
    const sessionSelect = container.querySelector('#spotlight-session-select');
    const modeSelect = container.querySelector('#spotlight-mode-select');
    const pickBtn = container.querySelector('#btn-pick-spotlight');
    const skipBtn = container.querySelector('#btn-skip-spotlight');
    const resetBtn = container.querySelector('#btn-reset-pool');

    sessionSelect?.addEventListener('change', () => {
      state.spotlightSession = sessionSelect.value;
      currentPick = null;
      render();
    });

    modeSelect?.addEventListener('change', () => {
      state.spotlightMode = modeSelect.value;
      currentPick = null;
      render();
    });

    pickBtn?.addEventListener('click', () => runSelection(true));

    // Skip: picks someone else (still marks the skipped person as called for this round so it doesn't immediately re-pick them)
    skipBtn?.addEventListener('click', () => runSelection(true));

    resetBtn?.addEventListener('click', () => {
      if (state.spotlightMode === 'individual') {
        state.calledIndividuals.clear();
      } else {
        state.calledSchools.clear();
      }
      currentPick = null;
      render();
    });
  }

  render();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}