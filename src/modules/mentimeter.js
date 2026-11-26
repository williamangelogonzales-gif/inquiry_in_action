import { supabase, isSupabaseConfigured } from '../lib/supabase.js';

/**
 * Renders the active Poll / Word Cloud card on the participant's single screen.
 * If no prompt is active, renders nothing so the participant only sees Check-In.
 */
export function renderActivePromptBanner(container, state, onResponseSubmitted) {
  const activePrompt = state.activePrompt;
  if (!activePrompt) {
    container.innerHTML = '';
    return;
  }

  const savedId = localStorage.getItem('webinar_participant_id');
  const currentUser = savedId
    ? state.participants.find((p) => String(p.id) === String(savedId))
    : null;

  const submittedKey = `webinar_voted_${activePrompt.id}`;
  const responseIdKey = `webinar_response_id_${activePrompt.id}`;
  const answerKey = `webinar_answer_${activePrompt.id}`;
  const editingKey = `webinar_editing_${activePrompt.id}`;

  const hasSubmitted = sessionStorage.getItem(submittedKey) === 'true';
  const savedResponseId = sessionStorage.getItem(responseIdKey);
  const savedAnswer = sessionStorage.getItem(answerKey) || '';
  const isEditing = sessionStorage.getItem(editingKey) === 'true';

  const showResultsView = hasSubmitted && !isEditing;

  const promptResponses = state.liveResponses.filter(
    (r) => String(r.prompt_id) === String(activePrompt.id)
  );

  const options = Array.isArray(activePrompt.options) ? activePrompt.options : [];

  container.innerHTML = `
    <div class="card card-narrow" style="border: 2px solid var(--primary); margin-bottom: 1.25rem;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: 0.4rem;">
        <span class="tag tag-prelisted" style="background: var(--session-accent-bg, #dbeafe); color: var(--primary);">
          LIVE ${activePrompt.prompt_type === 'poll' ? 'POLL' : 'WORD CLOUD'}
        </span>
        <span style="font-size: 0.8rem; color: var(--muted);">
          ${promptResponses.length} ${promptResponses.length === 1 ? 'response' : 'responses'}
        </span>
      </div>

      <h2 style="margin-bottom: 0.35rem;">${escapeHtml(activePrompt.question)}</h2>
      <p class="helper-text" style="margin-bottom: 1rem;">
        ${
          currentUser
            ? `Responding as <strong>${escapeHtml(currentUser.full_name)}</strong> (${escapeHtml(
                currentUser.school_name || 'Participant'
              )})`
            : 'Submit your response below:'
        }
      </p>

      ${
        showResultsView
          ? `
            ${renderLiveResults(activePrompt, promptResponses, savedAnswer)}
            <div style="margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
              <span style="font-size: 0.84rem; color: var(--muted);">
                Your answer: <strong>${escapeHtml(savedAnswer)}</strong>
              </span>
              <button type="button" id="btn-change-answer" class="btn btn-outline" style="padding: 0.4rem 0.85rem; font-size: 0.85rem;">
                Change Answer
              </button>
            </div>
          `
          : activePrompt.prompt_type === 'poll'
          ? `
            <div id="poll-options-list" style="display: flex; flex-direction: column; gap: 0.55rem;">
              ${options
                .map((opt) => {
                  const isCurrentPick = opt === savedAnswer;
                  return `
                    <button
                      type="button"
                      class="btn ${isCurrentPick ? 'btn-primary' : 'btn-outline'} poll-choice-btn"
                      data-choice="${escapeHtml(opt)}"
                      style="justify-content: space-between; text-align: left; padding: 0.75rem 1rem;"
                    >
                      <span>${escapeHtml(opt)}</span>
                      ${isCurrentPick ? '<span style="font-size: 0.78rem; opacity: 0.9;">✓ Current</span>' : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
            ${
              isEditing
                ? `<div style="margin-top: 0.75rem; text-align: right;">
                    <button type="button" id="btn-cancel-edit" class="btn btn-outline" style="padding: 0.35rem 0.75rem; font-size: 0.82rem;">
                      Keep Current Answer
                    </button>
                  </div>`
                : ''
            }
          `
          : `
            <form id="wordcloud-form" style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <input
                type="text"
                id="wordcloud-input"
                class="input-field"
                style="flex: 1; min-width: 200px;"
                maxlength="40"
                value="${escapeHtml(savedAnswer)}"
                placeholder="Type 1–3 words (e.g., Curiosity, Hands-on...)"
                required
              />
              <button type="submit" id="btn-submit-word" class="btn btn-primary">
                ${isEditing ? 'Update' : 'Send'}
              </button>
              ${
                isEditing
                  ? `<button type="button" id="btn-cancel-edit" class="btn btn-outline">Cancel</button>`
                  : ''
              }
            </form>
          `
      }
      <div id="prompt-feedback"></div>
    </div>
  `;

  // Toggle into edit mode so participant can change their answer
  container.querySelector('#btn-change-answer')?.addEventListener('click', () => {
    sessionStorage.setItem(editingKey, 'true');
    renderActivePromptBanner(container, state, onResponseSubmitted);
  });

  // Cancel editing and return to live results
  container.querySelector('#btn-cancel-edit')?.addEventListener('click', () => {
    sessionStorage.removeItem(editingKey);
    renderActivePromptBanner(container, state, onResponseSubmitted);
  });

  if (showResultsView) return;

  // Poll choice click
  container.querySelectorAll('.poll-choice-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const choice = btn.dataset.choice;
      await submitResponse(choice);
    });
  });

  // Word cloud submit
  container.querySelector('#wordcloud-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = container.querySelector('#wordcloud-input');
    const val = input?.value.trim();
    if (!val) return;
    await submitResponse(val);
  });

  async function submitResponse(answerText) {
    const feedback = container.querySelector('#prompt-feedback');
    const buttons = container.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));

    const participantId = currentUser ? currentUser.id : null;

    try {
      if (isSupabaseConfigured && supabase) {
        if (hasSubmitted && savedResponseId) {
          // Update existing response row in place and ensure participant_id stays linked
          const { error } = await supabase
            .from('live_responses')
            .update({
              answer: answerText,
              participant_id: participantId
            })
            .eq('id', savedResponseId);
          if (error) throw error;
        } else {
          // Insert new response and capture its generated ID for future edits
          const payload = {
            prompt_id: activePrompt.id,
            participant_id: participantId,
            answer: answerText
          };
          const { data, error } = await supabase
            .from('live_responses')
            .insert([payload])
            .select('id')
            .single();
          if (error) throw error;
          if (data?.id) {
            sessionStorage.setItem(responseIdKey, String(data.id));
          }
        }
      } else {
        if (hasSubmitted && savedResponseId) {
          const existing = state.liveResponses.find(
            (r) => String(r.id) === String(savedResponseId)
          );
          if (existing) {
            existing.answer = answerText;
            existing.participant_id = participantId;
          }
        } else {
          const newId = `resp-${Date.now()}`;
          state.liveResponses.push({
            id: newId,
            prompt_id: activePrompt.id,
            participant_id: participantId,
            answer: answerText,
            created_at: new Date().toISOString()
          });
          sessionStorage.setItem(responseIdKey, newId);
        }
      }

      sessionStorage.setItem(submittedKey, 'true');
      sessionStorage.setItem(answerKey, answerText);
      sessionStorage.removeItem(editingKey);
      await onResponseSubmitted();
    } catch (err) {
      console.error('Live response error:', err);
      if (feedback) {
        feedback.innerHTML = `<div class="alert alert-error">Could not submit: ${escapeHtml(err.message)}</div>`;
      }
      buttons.forEach((b) => (b.disabled = false));
    }
  }
}

/**
 * Renders live bar chart (Poll) or weighted tags (Word Cloud).
 */
export function renderLiveResults(prompt, responses, highlightedAnswer = '') {
  if (prompt.prompt_type === 'poll') {
    const options = Array.isArray(prompt.options) ? prompt.options : [];
    const total = responses.length;

    return `
      <div style="display: flex; flex-direction: column; gap: 0.65rem;">
        ${options
          .map((opt) => {
            const count = responses.filter((r) => r.answer === opt).length;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            const isMine = highlightedAnswer && opt === highlightedAnswer;
            return `
              <div>
                <div style="display: flex; justify-content: space-between; font-size: 0.88rem; margin-bottom: 0.2rem;">
                  <strong>
                    ${escapeHtml(opt)}
                    ${isMine ? '<span style="color: var(--primary); font-size: 0.78rem;"> (Your vote)</span>' : ''}
                  </strong>
                  <span>${count} (${pct}%)</span>
                </div>
                <div style="background: var(--border); height: 10px; border-radius: 999px; overflow: hidden;">
                  <div style="background: var(--primary); width: ${pct}%; height: 100%; transition: width 0.3s ease;"></div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // Word Cloud frequency grouping
  const counts = new Map();
  responses.forEach((r) => {
    const key = r.answer.trim().toLowerCase();
    if (!key) return;
    const existing = counts.get(key) || { label: r.answer.trim(), count: 0 };
    existing.count += 1;
    counts.set(key, existing);
  });

  const sorted = [...counts.values()].sort((a, b) => b.count - a.count);

  if (sorted.length === 0) {
    return `<p class="helper-text" style="margin-bottom: 0;">Waiting for words to appear...</p>`;
  }

  return `
    <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; padding: 0.5rem 0;">
      ${sorted
        .map((item) => {
          const fontSize = Math.min(1.65, 0.88 + (item.count - 1) * 0.18);
          return `
            <span
              class="tag tag-prelisted"
              style="font-size: ${fontSize}rem; padding: 0.3rem 0.7rem; background: #eff6ff; color: var(--primary);"
            >
              ${escapeHtml(item.label)} ${item.count > 1 ? `(${item.count})` : ''}
            </span>
          `;
        })
        .join('')}
    </div>
  `;
}

/**
 * Host control panel embedded inside Organizer so the host can create,
 * activate (show to participants), or deactivate (hide from participants) prompts.
 */
export function renderHostPromptManager(container, state, onPromptChange) {
  let promptType = 'poll'; // 'poll' | 'wordcloud'

  function render() {
    const activePrompt = state.activePrompt;
    const activeResponses = activePrompt
      ? state.liveResponses.filter((r) => String(r.prompt_id) === String(activePrompt.id))
      : [];

    container.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <div>
            <h2>Live Audience Prompt (Mentimeter Control)</h2>
            <p class="helper-text" style="margin-bottom: 0;">
              When <strong>Active</strong>, this question pops up immediately on every participant's screen. When <strong>Closed</strong>, participants see only Check-In.
            </p>
          </div>
          ${
            activePrompt
              ? `<button type="button" id="btn-close-prompt" class="btn btn-outline" style="border-color: var(--danger); color: var(--danger);">
                  Close Active Question
                </button>`
              : `<span class="tag" style="background: var(--bg); color: var(--muted);">Inactive (Hidden from Attendees)</span>`
          }
        </div>

        ${
          activePrompt
            ? `
              <div class="stat-box" style="margin-bottom: 1rem; border-color: var(--primary);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
                  <span class="stat-label" style="color: var(--primary);">CURRENTLY LIVE ON PARTICIPANT SCREENS</span>
                  <span style="font-size: 0.85rem; font-weight: 600;">${activeResponses.length} responses</span>
                </div>
                <div style="font-size: 1.1rem; font-weight: 700; margin-bottom: 0.75rem;">
                  ${escapeHtml(activePrompt.question)}
                </div>
                ${renderLiveResults(activePrompt, activeResponses)}
              </div>
            `
            : ''
        }

        <form id="host-prompt-form" class="import-grid" style="align-items: end;">
          <div>
            <label style="display: block; font-weight: 600; font-size: 0.88rem; margin-bottom: 0.35rem;">
              Prompt Type
            </label>
            <select id="prompt-type-select" class="input-field">
              <option value="poll" ${promptType === 'poll' ? 'selected' : ''}>Multiple-Choice Poll</option>
              <option value="wordcloud" ${promptType === 'wordcloud' ? 'selected' : ''}>Word Cloud</option>
            </select>
          </div>

          <div>
            <label style="display: block; font-weight: 600; font-size: 0.88rem; margin-bottom: 0.35rem;">
              Question for Participants
            </label>
            <input
              type="text"
              id="prompt-question-input"
              class="input-field"
              placeholder="${
                promptType === 'poll'
                  ? 'e.g., How confident are you in designing inquiry tasks?'
                  : 'e.g., One word to describe inquiry-based learning?'
              }"
              required
            />
          </div>

          ${
            promptType === 'poll'
              ? `
                <div style="grid-column: 1 / -1;">
                  <label style="display: block; font-weight: 600; font-size: 0.88rem; margin-bottom: 0.35rem;">
                    Poll Options (1 option per line)
                  </label>
                  <textarea
                    id="prompt-options-input"
                    class="input-field"
                    rows="3"
                    placeholder="Very confident&#10;Somewhat confident&#10;Still learning"
                    required
                  ></textarea>
                </div>
              `
              : ''
          }

          <div style="grid-column: 1 / -1;">
            <button type="submit" id="btn-launch-prompt" class="btn btn-primary">
              Launch Live to Participants
            </button>
          </div>
        </form>
        <div id="host-prompt-feedback"></div>
      </div>
    `;

    bindEvents();
  }

  function bindEvents() {
    container.querySelector('#prompt-type-select')?.addEventListener('change', (e) => {
      promptType = e.target.value;
      render();
    });

    container.querySelector('#btn-close-prompt')?.addEventListener('click', async () => {
      if (!state.activePrompt) return;
      try {
        if (isSupabaseConfigured && supabase) {
          const { error } = await supabase
            .from('live_prompts')
            .update({ is_active: false })
            .eq('id', state.activePrompt.id);
          if (error) throw error;
        }
        state.activePrompt = null;
        await onPromptChange();
      } catch (err) {
        console.error('Close prompt error:', err);
      }
    });

    container.querySelector('#host-prompt-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const qInput = container.querySelector('#prompt-question-input');
      const optInput = container.querySelector('#prompt-options-input');
      const feedback = container.querySelector('#host-prompt-feedback');
      const launchBtn = container.querySelector('#btn-launch-prompt');

      const question = qInput?.value.trim();
      if (!question) return;

      const options =
        promptType === 'poll'
          ? (optInput?.value || '')
              .split(/\r?\n/)
              .map((o) => o.trim())
              .filter(Boolean)
          : [];

      if (promptType === 'poll' && options.length < 2) {
        if (feedback) {
          feedback.innerHTML = `<div class="alert alert-warning">Please enter at least 2 poll options.</div>`;
        }
        return;
      }

      if (launchBtn) {
        launchBtn.disabled = true;
        launchBtn.textContent = 'Launching...';
      }

      try {
        if (isSupabaseConfigured && supabase) {
          // Deactivate any currently active prompt first
          await supabase.from('live_prompts').update({ is_active: false }).eq('is_active', true);

          const { error } = await supabase.from('live_prompts').insert([
            {
              prompt_type: promptType,
              question,
              options,
              is_active: true
            }
          ]);
          if (error) throw error;
        } else {
          const newPrompt = {
            id: `prompt-${Date.now()}`,
            prompt_type: promptType,
            question,
            options,
            is_active: true
          };
          state.prompts = [...(state.prompts || []), newPrompt];
          state.activePrompt = newPrompt;
        }

        await onPromptChange();
      } catch (err) {
        console.error('Launch prompt error:', err);
        if (feedback) {
          feedback.innerHTML = `<div class="alert alert-error">Failed to launch: ${escapeHtml(err.message)}</div>`;
        }
        if (launchBtn) {
          launchBtn.disabled = false;
          launchBtn.textContent = 'Launch Live to Participants';
        }
      }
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