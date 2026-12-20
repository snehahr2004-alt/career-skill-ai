async function parseJsonResponse(response, fallbackMessage) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(fallbackMessage || 'The server returned an unexpected response.');
  }
  if (!response.ok) {
    throw new Error(data?.error || fallbackMessage || 'Request failed.');
  }
  return data;
}

export async function extractResume(file) {
  const formData = new FormData();
  formData.append('resume', file);
  const response = await fetch('/api/resumes/extract', {
    method: 'POST',
    body: formData,
  });
  const data = await parseJsonResponse(response, 'Could not extract resume details.');
  if (!data.extracted || typeof data.extracted !== 'object') {
    throw new Error('The server returned invalid resume details.');
  }
  return data;
}

export async function analyzeProfile(profile) {
  const response = await fetch('/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  const data = await parseJsonResponse(response, 'Could not analyze your profile.');
  if (!Number.isSafeInteger(data.profile_id) || data.profile_id <= 0) {
    throw new Error('The server did not return a valid saved profile.');
  }
  return data;
}

export async function fetchLearningProgress(profileId) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/learning-progress`
  );
  const data = await parseJsonResponse(response, 'Could not load saved learning progress.');
  if (!Array.isArray(data.tasks)) {
    throw new Error('The server returned invalid learning progress.');
  }
  return data;
}

export async function updateLearningProgressTask(profileId, taskIndex, completed) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/learning-progress`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task_index: taskIndex, completed }),
    }
  );
  const data = await parseJsonResponse(response, 'Could not save learning progress.');
  if (!Array.isArray(data.tasks)) {
    throw new Error('The server returned invalid learning progress.');
  }
  return data;
}

export async function fetchLearningDashboard(profileId, week, month) {
  const query = new URLSearchParams({ week, month });
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/learning-dashboard?${query.toString()}`
  );
  const data = await parseJsonResponse(response, 'Could not load learning dashboard.');
  if (
    !Array.isArray(data.languages) ||
    !Array.isArray(data.sessions) ||
    !data.weekly ||
    !data.monthly
  ) {
    throw new Error('The server returned invalid learning dashboard data.');
  }
  return data;
}

export async function updateLearningGoals(profileId, payload) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/learning-goals`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonResponse(response, 'Could not save study goals.');
}

export async function addLearningLanguage(profileId, language) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/learning-languages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language }),
    }
  );
  return parseJsonResponse(response, 'Could not add language.');
}

export async function setCurrentLearningLanguage(profileId, languageId) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/learning-languages/${encodeURIComponent(
      languageId
    )}/current`,
    { method: 'PUT' }
  );
  return parseJsonResponse(response, 'Could not update current language.');
}

export async function saveLearningSession(profileId, sessionData, editingSessionId = null) {
  const editing = editingSessionId !== null && editingSessionId !== undefined;
  const url = editing
    ? `/api/profiles/${encodeURIComponent(profileId)}/learning-sessions/${encodeURIComponent(
        editingSessionId
      )}`
    : `/api/profiles/${encodeURIComponent(profileId)}/learning-sessions`;
  const response = await fetch(url, {
    method: editing ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sessionData),
  });
  return parseJsonResponse(response, 'Could not save learning session.');
}

export async function deleteLearningSession(profileId, sessionId) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/learning-sessions/${encodeURIComponent(
      sessionId
    )}`,
    { method: 'DELETE' }
  );
  return parseJsonResponse(response, 'Could not delete learning session.');
}

export async function fetchJobsCatalog() {
  const response = await fetch('/api/jobs/catalog');
  return parseJsonResponse(response, 'Could not load live job filters.');
}

export async function searchLiveJobs(params) {
  const response = await fetch(`/api/jobs?${params.toString()}`);
  return parseJsonResponse(response, 'Could not load live job listings.');
}

export async function fetchApplications(profileId) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/applications`
  );
  const data = await parseJsonResponse(response, 'Could not load saved applications.');
  if (!Array.isArray(data.applications)) {
    throw new Error('The server returned invalid application data.');
  }
  return data;
}

export async function submitApplication(payload) {
  const response = await fetch('/api/applications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(
    response,
    'The server returned an invalid response. Your application was not confirmed.'
  );
}

export async function fetchSavedJobs(profileId) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/saved-jobs`
  );
  const data = await parseJsonResponse(response, 'Could not load saved jobs.');
  if (!Array.isArray(data.saved_jobs)) {
    throw new Error('The server returned invalid saved-job data.');
  }
  return data;
}

export async function saveJob(profileId, jobPayload) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/saved-jobs`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(jobPayload),
    }
  );
  return parseJsonResponse(response, 'Could not save this job.');
}

export async function removeSavedJob(profileId, savedJobId) {
  const response = await fetch(
    `/api/profiles/${encodeURIComponent(profileId)}/saved-jobs/${encodeURIComponent(
      savedJobId
    )}`,
    { method: 'DELETE' }
  );
  return parseJsonResponse(response, 'Could not remove saved job.');
}

export async function fetchChatHistory(profileId) {
  const response = await fetch(`/api/profiles/${encodeURIComponent(profileId)}/chat`);
  const data = await parseJsonResponse(response, 'Could not load saved chat history.');
  if (!Array.isArray(data.chat_history)) {
    throw new Error('The server returned an invalid chat history.');
  }
  return data.chat_history;
}

export async function sendChatMessageApi(profileId, message) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, profile_id: profileId }),
  });
  return parseJsonResponse(response, 'Could not get a chat response.');
}

export async function clearChatHistoryApi(profileId) {
  const response = await fetch(`/api/profiles/${encodeURIComponent(profileId)}/chat`, {
    method: 'DELETE',
  });
  return parseJsonResponse(response, 'Could not clear chat history.');
}
