export function renderMentimeter(container, state) {
  const savedId = localStorage.getItem('webinar_participant_id');
  const currentUser = savedId
    ? state.participants.find((p) => String(p.id) === String(savedId))
    : null;

  container.innerHTML = `
    <div class="card card-narrow">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem;">
        <h2 style="margin: 0;">Live Audience Interaction</h2>
        <span class="tag tag-prelisted">Phase 2 Ready</span>
      </div>

      <p class="helper-text">
        Interactive polls, live word clouds, and speaker Q&amp;A synced directly with your checked-in session identity.
      </p>

      ${
        currentUser
          ? `
            <div class="alert alert-success" style="margin-top: 0; margin-bottom: 1.25rem;">
              Connected as <strong>${escapeHtml(currentUser.full_name)}</strong> (${escapeHtml(
              currentUser.school_name || 'School Unspecified'
            )}). Your live responses will automatically attach to your profile.
            </div>
          `
          : `
            <div class="alert alert-warning" style="margin-top: 0; margin-bottom: 1.25rem;">
              Not checked in on this browser yet. Check in on the <strong>Check-In</strong> tab first so your live poll and Q&amp;A submissions link to your name and school.
            </div>
          `
      }

      <div class="stat-box" style="margin-bottom: 1rem;">
        <div class="stat-label" style="margin-bottom: 0.35rem; color: var(--primary);">Database Tables Provisioned</div>
        <ul style="margin: 0; padding-left: 1.2rem; font-size: 0.9rem; color: var(--text);">
          <li><strong>Live Multiple-Choice Polls:</strong> Real-time bar charts for speaker checkpoints.</li>
          <li><strong>Live Word Clouds:</strong> Instant keyword clustering from audience reflections.</li>
          <li><strong>Moderated Q&amp;A Queue:</strong> Audience questions tagged by participant &amp; school.</li>
        </ul>
      </div>

      <p class="helper-text" style="margin-bottom: 0; font-size: 0.85rem;">
        No active prompt is currently running. Once the organizer pushes a prompt to <code>live_prompts</code>, it will appear here automatically.
      </p>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}