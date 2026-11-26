import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { renderHostPromptManager } from './mentimeter.js';

export function renderOrganizer(container, state, onDataChange) {
  let searchQuery = '';
  let statusFilter = 'all'; // 'all' | 'am' | 'pm' | 'full' | 'walkin' | 'absent'
  let showImporter = false;

  function computeStats() {
    const total = state.participants.length;
    const amCount = state.participants.filter((p) => Boolean(p.am_checked_in_at)).length;
    const pmCount = state.participants.filter((p) => Boolean(p.pm_checked_in_at)).length;
    const fullDayCount = state.participants.filter(
      (p) => Boolean(p.am_checked_in_at) && Boolean(p.pm_checked_in_at)
    ).length;
    const walkinCount = state.participants.filter((p) => !p.is_prelisted).length;

    return { total, amCount, pmCount, fullDayCount, walkinCount };
  }

  function getFilteredParticipants() {
    const lower = searchQuery.toLowerCase();

    return state.participants.filter((p) => {
      const matchesSearch =
        !lower ||
        p.full_name.toLowerCase().includes(lower) ||
        (p.school_name && p.school_name.toLowerCase().includes(lower));

      if (!matchesSearch) return false;

      if (statusFilter === 'am') return Boolean(p.am_checked_in_at);
      if (statusFilter === 'pm') return Boolean(p.pm_checked_in_at);
      if (statusFilter === 'full')
        return Boolean(p.am_checked_in_at) && Boolean(p.pm_checked_in_at);
      if (statusFilter === 'walkin') return !p.is_prelisted;
      if (statusFilter === 'absent')
        return !p.am_checked_in_at && !p.pm_checked_in_at;

      return true;
    });
  }

  function formatTime(isoStr) {
    if (!isoStr) return '—';
    return new Date(isoStr).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function render() {
    const stats = computeStats();
    const rows = getFilteredParticipants();
    const prompts = Array.isArray(state.prompts) ? state.prompts : [];

    // Map `${participant_id}_${prompt_id}` -> participant's final answer
    const responseByParticipantAndPrompt = new Map();
    state.liveResponses.forEach((r) => {
      if (r.participant_id && r.prompt_id) {
        responseByParticipantAndPrompt.set(
          `${r.participant_id}_${r.prompt_id}`,
          r.answer
        );
      }
    });

    container.innerHTML = `
      <div class="card" style="margin-bottom: 1.25rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem;">
        <div>
          <h2 style="margin-bottom: 0.2rem;">Global Check-In Session</h2>
          <p class="helper-text" style="margin-bottom: 0;">
            Controls which session participants can check into right now.
          </p>
        </div>
        <div style="display: flex; gap: 0.5rem;">
          <button
            type="button"
            class="btn global-session-btn ${state.activeSession === 'AM' ? 'btn-primary' : 'btn-outline'}"
            data-session="AM"
          >
            Morning (AM)
          </button>
          <button
            type="button"
            class="btn global-session-btn ${state.activeSession === 'PM' ? 'btn-primary' : 'btn-outline'}"
            data-session="PM"
          >
            Afternoon (PM)
          </button>
        </div>
      </div>

      <div class="card" style="margin-bottom: 1.25rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; border-color: #fecaca; background: #fffafb;">
        <div>
          <h2 style="margin-bottom: 0.2rem; color: #991b1b;">Dry-Run Reset</h2>
          <p class="helper-text" style="margin-bottom: 0;">
            Clears all AM/PM time-ins, school selections, walk-ins, and live poll responses while keeping your 50 participants and 50 schools.
          </p>
        </div>
        <button
          type="button"
          id="btn-reset-dryrun"
          class="btn"
          style="background: #dc2626; color: #ffffff; border: none;"
        >
          Reset All Check-In Data
        </button>
      </div>

      <div id="host-prompt-manager-slot"></div>
      <div class="card">
        <div class="toolbar">
          <div>
            <h2>Organizer Dashboard</h2>
            <p class="helper-text" style="margin-bottom: 0;">
              Monitor AM/PM attendance, live question responses, import master lists, and export records.
            </p>
          </div>

          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <button type="button" id="btn-toggle-import" class="btn btn-outline">
              ${showImporter ? 'Hide Bulk Importer' : 'Bulk Import Lists'}
            </button>
            <button type="button" id="btn-export-csv" class="btn btn-primary">
              Export CSV
            </button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-box">
            <div class="stat-value">${stats.total}</div>
            <div class="stat-label">Total Roster</div>
          </div>
          <div class="stat-box">
            <div class="stat-value">${stats.amCount}</div>
            <div class="stat-label">AM Checked In</div>
          </div>
          <div class="stat-box">
            <div class="stat-value">${stats.pmCount}</div>
            <div class="stat-label">PM Checked In</div>
          </div>
          <div class="stat-box">
            <div class="stat-value">${stats.fullDayCount}</div>
            <div class="stat-label">Full Day (AM + PM)</div>
          </div>
          <div class="stat-box">
            <div class="stat-value">${stats.walkinCount}</div>
            <div class="stat-label">Walk-Ins</div>
          </div>
        </div>

        ${
          showImporter
            ? `
          <div class="card" style="background: var(--bg); box-shadow: none; margin-top: 1rem;">
            <h3 style="margin-top: 0; font-size: 1.05rem;">Bulk Import Master Lists (Separate Lists)</h3>
            <p class="helper-text" style="margin-bottom: 0.75rem;">
              Paste your pre-encoded names and schools separately. Duplicate names or schools already in the database are automatically skipped.
            </p>

            <div class="import-grid">
              <div>
                <label for="bulk-names" style="display: block; font-weight: 600; font-size: 0.88rem; margin-bottom: 0.35rem;">
                  1. List of Names (1 full name per line)
                </label>
                <textarea
                  id="bulk-names"
                  class="input-field"
                  rows="6"
                  placeholder="Maria Clara Santos&#10;Juan Miguel Dela Cruz&#10;Angelica Mae Reyes"
                ></textarea>
                <button type="button" id="btn-import-names" class="btn btn-primary" style="margin-top: 0.6rem;">
                  Import Names
                </button>
              </div>

              <div>
                <label for="bulk-schools" style="display: block; font-weight: 600; font-size: 0.88rem; margin-bottom: 0.35rem;">
                  2. List of Schools (Name or Name | Acronym | Aliases)
                </label>
                <textarea
                  id="bulk-schools"
                  class="input-field"
                  rows="6"
                  placeholder="Catanduanes State University | CatSU | CSU Virac&#10;Catanduanes National High School | CNHS&#10;Bicol University | BU"
                ></textarea>
                <button type="button" id="btn-import-schools" class="btn btn-primary" style="margin-top: 0.6rem;">
                  Import Schools (${state.schools.length} loaded)
                </button>
              </div>
            </div>

            <div id="import-feedback"></div>
          </div>
        `
            : ''
        }

        <div class="toolbar" style="margin-top: 1rem;">
          <input
            type="text"
            id="roster-search"
            class="input-field"
            style="max-width: 300px;"
            placeholder="Filter by name or school..."
            value="${escapeHtml(searchQuery)}"
          />

          <select id="roster-filter" class="input-field" style="width: auto;">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All Participants (${stats.total})</option>
            <option value="am" ${statusFilter === 'am' ? 'selected' : ''}>AM Present (${stats.amCount})</option>
            <option value="pm" ${statusFilter === 'pm' ? 'selected' : ''}>PM Present (${stats.pmCount})</option>
            <option value="full" ${statusFilter === 'full' ? 'selected' : ''}>Full Day AM + PM (${stats.fullDayCount})</option>
            <option value="walkin" ${statusFilter === 'walkin' ? 'selected' : ''}>Walk-ins Only (${stats.walkinCount})</option>
            <option value="absent" ${statusFilter === 'absent' ? 'selected' : ''}>Not Checked In Yet</option>
          </select>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Participant Name</th>
                <th>School</th>
                <th>Type</th>
                <th>AM Check-In</th>
                <th>PM Check-In</th>
                <th>Status</th>
                ${prompts
                  .map(
                    (pr, idx) =>
                      `<th title="${escapeHtml(pr.question)}">Q${idx + 1}: ${escapeHtml(
                        pr.question
                      )}</th>`
                  )
                  .join('')}
              </tr>
            </thead>
            <tbody>
              ${
                rows.length === 0
                  ? `<tr><td colspan="${6 + prompts.length}" style="text-align: center; color: var(--muted); padding: 1.5rem;">No matching participants found.</td></tr>`
                  : rows
                      .map((p) => {
                        const hasAm = Boolean(p.am_checked_in_at);
                        const hasPm = Boolean(p.pm_checked_in_at);
                        const statusLabel =
                          hasAm && hasPm
                            ? '<span class="tag tag-full">Full Day</span>'
                            : hasAm
                            ? '<span class="tag tag-partial">AM Only</span>'
                            : hasPm
                            ? '<span class="tag tag-partial">PM Only</span>'
                            : '<span style="color: var(--muted);">Pending</span>';

                        return `
                          <tr>
                            <td><strong>${escapeHtml(p.full_name)}</strong></td>
                            <td>${
                              p.school_name
                                ? escapeHtml(p.school_name)
                                : '<span style="color: var(--muted); font-style: italic;">Unassigned yet</span>'
                            }</td>
                            <td>
                              ${
                                p.is_prelisted
                                  ? '<span class="tag tag-prelisted">Pre-listed</span>'
                                  : '<span class="tag tag-walkin">Walk-in</span>'
                              }
                            </td>
                            <td>${formatTime(p.am_checked_in_at)}</td>
                            <td>${formatTime(p.pm_checked_in_at)}</td>
                            <td>${statusLabel}</td>
                            ${prompts
                              .map((pr) => {
                                const ans = responseByParticipantAndPrompt.get(
                                  `${p.id}_${pr.id}`
                                );
                                return `<td>${
                                  ans
                                    ? `<span class="tag tag-prelisted" style="background: var(--session-accent-bg, #eff6ff); color: var(--primary);">${escapeHtml(
                                        ans
                                      )}</span>`
                                    : '<span style="color: var(--muted);">—</span>'
                                }</td>`;
                              })
                              .join('')}
                          </tr>
                        `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    const promptSlot = container.querySelector('#host-prompt-manager-slot');
    if (promptSlot) {
      renderHostPromptManager(promptSlot, state, onDataChange);
    }

    bindEvents();
  }

  function bindEvents() {
    container.querySelector('#btn-toggle-import')?.addEventListener('click', () => {
      showImporter = !showImporter;
      render();
    });

    container.querySelectorAll('.global-session-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextSession = btn.dataset.session;
        if (nextSession === state.activeSession) return;

        state.activeSession = nextSession;
        state.spotlightSession = nextSession;

        if (isSupabaseConfigured && supabase) {
          const { error } = await supabase
            .from('webinar_settings')
            .update({ active_session: nextSession, updated_at: new Date().toISOString() })
            .eq('id', 1);
          if (error) {
            console.error('Failed to update global session:', error);
          }
        }

        await onDataChange();
      });
    });

    const resetDryRunBtn = container.querySelector('#btn-reset-dryrun');
    resetDryRunBtn?.addEventListener('click', async () => {
      const confirmed = window.confirm(
        'Reset all dry-run data?\n\nThis will clear:\n• All AM & PM check-in timestamps\n• All assigned schools on participants\n• Any test walk-in names\n• All live poll/word cloud responses\n\nYour 50 pre-listed participants and 50 schools will be kept.'
      );
      if (!confirmed) return;

      resetDryRunBtn.disabled = true;
      resetDryRunBtn.textContent = 'Resetting...';

      try {
        if (isSupabaseConfigured && supabase) {
          // 1. Delete test walk-ins
          const { error: delWalkinErr } = await supabase
            .from('participants')
            .delete()
            .eq('is_prelisted', false);

          if (delWalkinErr) throw delWalkinErr;

          // 2. Clear school_name, am_checked_in_at, and pm_checked_in_at on all remaining roster participants
          const { error: updateErr } = await supabase
            .from('participants')
            .update({
              school_name: null,
              am_checked_in_at: null,
              pm_checked_in_at: null
            })
            .neq('full_name', '');

          if (updateErr) throw updateErr;

          // 3. Clear test live responses and prompts
          await supabase.from('live_responses').delete().neq('answer', '');
          await supabase.from('live_prompts').delete().neq('question', '');

          // 4. Reset global session back to AM
          const { error: settingsErr } = await supabase
            .from('webinar_settings')
            .update({ active_session: 'AM', updated_at: new Date().toISOString() })
            .eq('id', 1);

          if (settingsErr) throw settingsErr;
        } else {
          state.participants = state.participants
            .filter((p) => p.is_prelisted)
            .map((p) => ({
              ...p,
              school_name: null,
              am_checked_in_at: null,
              pm_checked_in_at: null
            }));
        }

        state.prompts = [];
        state.activePrompt = null;
        state.liveResponses = [];
        state.activeSession = 'AM';
        state.spotlightSession = 'AM';
        state.calledIndividuals.clear();
        state.calledSchools.clear();

        await onDataChange();
        window.alert('Dry-run data cleared! All 50 participants and 50 schools are ready for the live event.');
      } catch (err) {
        console.error('Failed to reset dry-run data:', err);
        window.alert(`Reset failed: ${err.message}`);
      } finally {
        resetDryRunBtn.disabled = false;
        resetDryRunBtn.textContent = 'Reset All Check-In Data';
      }
    });

    container.querySelector('#btn-export-csv')?.addEventListener('click', exportCsv);

    const searchInput = container.querySelector('#roster-search');
    searchInput?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const cursorPos = searchInput.selectionStart;
      render();
      const refreshed = container.querySelector('#roster-search');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(cursorPos, cursorPos);
      }
    });

    container.querySelector('#roster-filter')?.addEventListener('change', (e) => {
      statusFilter = e.target.value;
      render();
    });

    container.querySelector('#btn-import-names')?.addEventListener('click', handleImportNames);
    container.querySelector('#btn-import-schools')?.addEventListener('click', handleImportSchools);
  }

  async function handleImportNames() {
    const textarea = container.querySelector('#bulk-names');
    const feedback = container.querySelector('#import-feedback');
    const btn = container.querySelector('#btn-import-names');
    if (!textarea || !feedback) return;

    const lines = textarea.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) return;

    const existingLower = new Set(
      state.participants.map((p) => p.full_name.toLowerCase())
    );

    const uniqueNewNames = [];
    const seenInBatch = new Set();

    for (const name of lines) {
      const key = name.toLowerCase();
      if (!existingLower.has(key) && !seenInBatch.has(key)) {
        seenInBatch.add(key);
        uniqueNewNames.push({
          full_name: name,
          school_name: null,
          is_prelisted: true
        });
      }
    }

    if (uniqueNewNames.length === 0) {
      feedback.innerHTML = `<div class="alert alert-warning">All pasted names are already in the roster.</div>`;
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Importing...';

    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('participants').insert(uniqueNewNames);
        if (error) throw error;
      } else {
        uniqueNewNames.forEach((item, idx) => {
          state.participants.push({
            id: `pre-${Date.now()}-${idx}`,
            ...item,
            am_checked_in_at: null,
            pm_checked_in_at: null
          });
        });
      }

      await onDataChange();
      textarea.value = '';
      render();

      const updatedFeedback = container.querySelector('#import-feedback');
      if (updatedFeedback) {
        updatedFeedback.innerHTML = `<div class="alert alert-success">Imported <strong>${uniqueNewNames.length}</strong> new pre-listed names!</div>`;
      }
    } catch (err) {
      console.error('Import names error:', err);
      feedback.innerHTML = `<div class="alert alert-error">Failed to import names: ${escapeHtml(err.message)}</div>`;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Import Names';
      }
    }
  }

  async function handleImportSchools() {
    const textarea = container.querySelector('#bulk-schools');
    const feedback = container.querySelector('#import-feedback');
    const btn = container.querySelector('#btn-import-schools');
    if (!textarea || !feedback) return;

    const lines = textarea.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) return;

    const existingLower = new Set(state.schools.map((s) => s.name.toLowerCase()));
    const uniqueNewSchools = [];
    const seenInBatch = new Set();

    for (const line of lines) {
      const parts = line.split('|').map((part) => part.trim());
      const name = parts[0];
      const acronym = parts[1] || null;
      const aliases = parts[2] || null;

      if (!name) continue;
      const key = name.toLowerCase();

      if (!existingLower.has(key) && !seenInBatch.has(key)) {
        seenInBatch.add(key);
        uniqueNewSchools.push({ name, acronym, aliases });
      }
    }

    if (uniqueNewSchools.length === 0) {
      feedback.innerHTML = `<div class="alert alert-warning">All pasted schools are already in the master list.</div>`;
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Importing...';

    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('schools').insert(uniqueNewSchools);
        if (error) throw error;
      } else {
        uniqueNewSchools.forEach((item, idx) => {
          state.schools.push({
            id: `sch-${Date.now()}-${idx}`,
            ...item
          });
        });
      }

      await onDataChange();
      textarea.value = '';
      render();

      const updatedFeedback = container.querySelector('#import-feedback');
      if (updatedFeedback) {
        updatedFeedback.innerHTML = `<div class="alert alert-success">Imported <strong>${uniqueNewSchools.length}</strong> new schools!</div>`;
      }
    } catch (err) {
      console.error('Import schools error:', err);
      feedback.innerHTML = `<div class="alert alert-error">Failed to import schools: ${escapeHtml(err.message)}</div>`;
    } finally {
      if (btn) {
        btn.disabled = false;
      }
    }
  }

  function exportCsv() {
    const prompts = Array.isArray(state.prompts) ? state.prompts : [];
    const responseMap = new Map();
    state.liveResponses.forEach((r) => {
      if (r.participant_id && r.prompt_id) {
        responseMap.set(`${r.participant_id}_${r.prompt_id}`, r.answer);
      }
    });

    const headers = [
      'Full Name',
      'School',
      'Registration Type',
      'AM Check-In',
      'PM Check-In',
      'Attendance Status',
      ...prompts.map((pr, idx) => `Q${idx + 1}: ${pr.question}`)
    ];

    const csvRows = [
      headers.join(','),
      ...state.participants.map((p) => {
        const hasAm = Boolean(p.am_checked_in_at);
        const hasPm = Boolean(p.pm_checked_in_at);
        const status =
          hasAm && hasPm
            ? 'Full Day'
            : hasAm
            ? 'AM Only'
            : hasPm
            ? 'PM Only'
            : 'Absent';

        const promptCols = prompts.map((pr) =>
          csvEscape(responseMap.get(`${p.id}_${pr.id}`) || '')
        );

        const cols = [
          csvEscape(p.full_name),
          csvEscape(p.school_name || ''),
          csvEscape(p.is_prelisted ? 'Pre-listed' : 'Walk-in'),
          csvEscape(p.am_checked_in_at ? new Date(p.am_checked_in_at).toLocaleString() : ''),
          csvEscape(p.pm_checked_in_at ? new Date(p.pm_checked_in_at).toLocaleString() : ''),
          csvEscape(status),
          ...promptCols
        ];
        return cols.join(',');
      })
    ];

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `webinar-attendance-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  render();
}

function csvEscape(val) {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}