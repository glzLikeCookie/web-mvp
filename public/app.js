const state = {
  sessionId: localStorage.getItem('session_id') || createSessionId(),
  userId: 'web_local_user',
  recentSessionIds: JSON.parse(localStorage.getItem('recent_session_ids') || '[]'),
  sessions: [],
  profile: {},
  profileDraft: JSON.parse(localStorage.getItem('bazi_profile') || '{}'),
  messages: JSON.parse(localStorage.getItem('chat_history') || '[]'),
  chartSummary: '',
  anchors: [],
  selection: {},
  anchorFeedbackDraft: [],
  type: localStorage.getItem('scene_type') || 'bazi',
  isVip: localStorage.getItem('is_vip') === 'true',
  usedCount: Number(localStorage.getItem(todayKey()) || 0),
  loading: false,
};
localStorage.setItem('session_id', state.sessionId);

const sceneNames = {
  bazi: '综合命盘解读',
  bazi_career: '事业 / 职业规划',
  compatibility: '感情 / 姻缘分析',
  fortune: '今日 / 近期运势',
};

const quickQuestions = {
  bazi: ['我的命格有什么特点？', '我现在最该关注什么？', '我的财运好吗？'],
  bazi_career: ['我适合什么职业方向？', '现在适合跳槽吗？', '我适合创业吗？'],
  compatibility: ['我的感情模式是什么？', '这段关系该继续吗？', '我的正缘什么时候出现？'],
  fortune: ['今日整体运势如何？', '今日财运解读', '今日事业提醒'],
};

const elements = {
  profileForm: document.querySelector('#profileForm'),
  birthDate: document.querySelector('#birthDate'),
  birthHour: document.querySelector('#birthHour'),
  gender: document.querySelector('#gender'),
  profileHint: document.querySelector('#profileHint'),
  sceneGrid: document.querySelector('#sceneGrid'),
  sceneTitle: document.querySelector('#sceneTitle'),
  providerStatus: document.querySelector('#providerStatus'),
  freeLeft: document.querySelector('#freeLeft'),
  vipBtn: document.querySelector('#vipBtn'),
  messages: document.querySelector('#messages'),
  chatForm: document.querySelector('#chatForm'),
  messageInput: document.querySelector('#messageInput'),
  quickRow: document.querySelector('#quickRow'),
  anchorSelection: document.querySelector('#anchorSelection'),
  anchorList: document.querySelector('#anchorList'),
  anchorSubmitBtn: document.querySelector('#anchorSubmitBtn'),
  newSessionBtn: document.querySelector('#newSessionBtn'),
  sessionList: document.querySelector('#sessionList'),
  reportBtn: document.querySelector('#reportBtn'),
  chartStrip: document.querySelector('#chartStrip'),
  toast: document.querySelector('#toast'),
};

init();

async function init() {
  hydrateProfile();
  await ensureSession({ scene: state.type, birthInfo: state.profileDraft });
  await loadSessionFromServer();
  await refreshSessionList();
  renderScene();
  renderMessages();
  renderSessionList();
  renderUsage();
  checkStatus();

  elements.profileForm.addEventListener('submit', saveProfile);
  elements.sceneGrid.addEventListener('click', selectScene);
  elements.chatForm.addEventListener('submit', sendMessage);
  elements.quickRow.addEventListener('click', sendQuick);
  elements.anchorList.addEventListener('change', handleAnchorStatusChange);
  elements.anchorSubmitBtn.addEventListener('click', submitAnchorFeedback);
  elements.newSessionBtn.addEventListener('click', handleCreateSession);
  elements.sessionList.addEventListener('click', handleSessionSelect);
  elements.reportBtn.addEventListener('click', generateReport);
  elements.vipBtn.addEventListener('click', openVipDemo);
  elements.messages.addEventListener('click', handleMessageAction);
}

function hydrateProfile() {
  elements.birthDate.value = state.profileDraft.birthDate || '';
  elements.birthHour.value = state.profileDraft.birthHour || '';
  elements.gender.value = state.profileDraft.gender || 'male';
  elements.profileHint.textContent = state.profileDraft.birthDate ? '命盘草稿已保存，正在同步会话。' : '请先保存命盘，再开始提问。';
}

async function checkStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    elements.providerStatus.textContent = data.provider === 'deepseek' ? 'DeepSeek 已配置' : '演示模式';
    elements.providerStatus.classList.toggle('ready', data.provider === 'deepseek');
  } catch (error) {
    elements.providerStatus.textContent = '服务离线';
  }
}

function saveProfile(event) {
  event.preventDefault();
  state.profileDraft = {
    birthDate: elements.birthDate.value,
    birthHour: elements.birthHour.value,
    gender: elements.gender.value,
  };
  localStorage.setItem('bazi_profile', JSON.stringify(state.profileDraft));
  elements.profileHint.textContent = '命盘草稿已保存，正在同步会话。';
  toast('命盘已保存');
  trackEvent('profile_saved', { hasBirthDate: Boolean(state.profileDraft.birthDate) });
  ensureSession({ scene: state.type, birthInfo: state.profileDraft }).then(() => loadSessionFromServer());
}

function selectScene(event) {
  const btn = event.target.closest('[data-scene]');
  if (!btn) return;
  state.type = btn.dataset.scene;
  localStorage.setItem('scene_type', state.type);
  renderScene();
  trackEvent('scene_selected', { scene: state.type });
  ensureSession({ scene: state.type, birthInfo: state.profileDraft }).then(() => loadSessionFromServer());
}

function renderScene() {
  elements.sceneTitle.textContent = sceneNames[state.type] || sceneNames.bazi;
  document.querySelectorAll('.scene-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.scene === state.type);
  });

  elements.quickRow.innerHTML = (quickQuestions[state.type] || quickQuestions.bazi)
    .map((question) => `<button type="button">${escapeHtml(question)}</button>`)
    .join('');
}

function renderSessionList() {
  if (!Array.isArray(state.sessions) || state.sessions.length === 0) {
    elements.sessionList.innerHTML = '<div class="session-empty">暂无会话</div>';
    return;
  }
  elements.sessionList.innerHTML = state.sessions.map((item) => {
    const active = item.sessionId === state.sessionId ? 'active' : '';
    const birth = item.birthInfo && item.birthInfo.birthDate ? item.birthInfo.birthDate : '未填命盘';
    const scene = item.scene || 'bazi';
    return `
      <button type="button" class="session-item ${active}" data-session-id="${escapeHtml(item.sessionId)}">
        <div>${escapeHtml(scene)} · ${escapeHtml(birth)}</div>
        <div class="session-meta">${escapeHtml(item.updatedAt || '')}</div>
      </button>
    `;
  }).join('');
}

function renderAnchorPanel() {
  const sel = state.selection || {};
  const selectionText = sel.label
    ? `当前窗口：${sel.label}${sel.pillar ? ` · ${sel.pillar}` : ''}`
    : '当前窗口：未设置';
  elements.anchorSelection.textContent = selectionText;

  if (!Array.isArray(state.anchors) || state.anchors.length === 0) {
    elements.anchorList.innerHTML = '<div class="anchor-empty">暂无锚点</div>';
    return;
  }

  const feedbackMap = new Map((state.anchorFeedbackDraft || []).map((item) => [item.id, item.status || item.feedback || '未标注']));
  elements.anchorList.innerHTML = state.anchors.map((anchor, index) => {
    const id = anchor.id || anchor.key || `anchor_${index}`;
    const title = escapeHtml(anchor.title || anchor.label || `锚点${index + 1}`);
    const windowText = escapeHtml(anchor.window || anchor.timeWindow || anchor.period || '时间未标注');
    const status = feedbackMap.get(id) || anchor.status || '未标注';
    return `
      <div class="anchor-item">
        <div class="anchor-title">${title}</div>
        <div class="anchor-window">${windowText}</div>
        <div class="anchor-controls">
          <select data-anchor-id="${escapeHtml(id)}">
            ${renderStatusOption('未标注', status)}
            ${renderStatusOption('符合', status)}
            ${renderStatusOption('部分符合', status)}
            ${renderStatusOption('不符合', status)}
          </select>
        </div>
      </div>
    `;
  }).join('');
}

function renderStatusOption(value, current) {
  return `<option value="${value}" ${value === current ? 'selected' : ''}>${value}</option>`;
}

function renderUsage() {
  const left = state.isVip ? '无限' : Math.max(0, 3 - state.usedCount);
  elements.freeLeft.textContent = left;
  elements.vipBtn.textContent = state.isVip ? '会员已开通' : '开通会员演示';
}

function renderMessages() {
  elements.messages.innerHTML = '';
  if (!state.messages.length) return;
  state.messages.forEach((message) => appendMessage(message.role, message.content, false));
  elements.messages.scrollTop = elements.messages.scrollHeight;
}

async function sendQuick(event) {
  const btn = event.target.closest('button');
  if (!btn) return;
  elements.messageInput.value = btn.textContent;
  await sendMessage(new Event('submit'));
}

async function sendMessage(event) {
  event.preventDefault();
  const text = elements.messageInput.value.trim();
  if (!text || state.loading) return;
  if (!state.profile.birthDate && !state.profileDraft.birthDate) return toast('请先保存命盘信息');
  if (!state.isVip && state.usedCount >= 3) return toast('今日免费次数已用完，可开通会员演示');
  await ensureSession({ scene: state.type, birthInfo: state.profileDraft });

  elements.messageInput.value = '';
  appendAndStore('user', text);
  const userQuestionCount = state.messages.filter((m) => m.role === 'user').length;
  if (userQuestionCount > 1) {
    trackEvent('followup_continue', { scene: state.type, userQuestionCount });
  }
  setLoading(true);

  if (!state.isVip) {
    state.usedCount += 1;
    localStorage.setItem(todayKey(), String(state.usedCount));
    renderUsage();
  }

  try {
    const data = await callAskApi({
      sessionId: state.sessionId,
      userMessage: text,
      clientRequestId: createClientRequestId(),
    });
    await loadSessionFromServer();
    if (data.chart) renderChart(data.chart);
    trackEvent('ask_success', {
      scene: state.type,
      provider: data.provider || '',
      followUpDetected: data.observability && data.observability.followUpDetected,
      consistencyAdjusted: data.observability && data.observability.consistencyAdjusted,
      elapsedMs: data.observability && data.observability.elapsedMs,
      totalTokens: data.observability && data.observability.usage && data.observability.usage.totalTokens,
    });
  } catch (error) {
    appendAndStore('assistant', '服务暂时繁忙，请稍后再试。');
    trackEvent('ask_failed', {
      scene: state.type,
      message: error.message || 'ask_failed',
    });
  } finally {
    setLoading(false);
  }
}

async function generateReport() {
  if (!state.profile.birthDate && !state.profileDraft.birthDate) return toast('请先保存命盘信息');
  trackEvent('report_generate_click', { scene: state.type });
  setLoading(true);
  try {
    await ensureSession({ scene: state.type, birthInfo: state.profileDraft });
    const data = await callReportApi({
      sessionId: state.sessionId,
      clientRequestId: createClientRequestId(),
    });
    if (data.chart) renderChart(data.chart);
    trackEvent('report_generate_success', {
      provider: data.provider || '',
      elapsedMs: data.observability && data.observability.elapsedMs,
    });
    appendAndStore('assistant', data.reply || '完整报告生成失败，请稍后再试。');
  } catch (error) {
    appendAndStore('assistant', '完整报告生成失败，请稍后再试。');
    trackEvent('report_generate_failed', {
      message: error.message || 'report_failed',
    });
  } finally {
    setLoading(false);
  }
}

function openVipDemo() {
  state.isVip = true;
  localStorage.setItem('is_vip', 'true');
  renderUsage();
  toast('会员演示已开通');
  trackEvent('vip_open_click', { mode: 'demo' });
}

async function callAskApi(payload) {
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('API request failed');
  return res.json();
}

async function callReportApi(payload) {
  const res = await fetch('/api/report/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('report API request failed');
  return res.json();
}

async function ensureSession({ scene, birthInfo }) {
  try {
    const res = await fetch('/api/session/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        userId: state.userId,
        scene: scene || state.type,
        birthInfo: birthInfo || state.profileDraft,
      }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.sessionId) {
      state.sessionId = data.sessionId;
      localStorage.setItem('session_id', state.sessionId);
      rememberSessionId(state.sessionId);
    }
  } catch (_) {}
}

async function loadSessionFromServer() {
  try {
    const res = await fetch(`/api/session?sessionId=${encodeURIComponent(state.sessionId)}`);
    if (!res.ok) return;
    const data = await res.json();
    const session = data && data.session;
    if (!session) return;
    rememberSessionId(session.sessionId || state.sessionId);

    state.type = session.scene || state.type;
    state.profile = (session.contextSnapshot && session.contextSnapshot.birthInfo) || {};
    state.messages = Array.isArray(session.messageHistory) ? session.messageHistory : [];
    state.chartSummary = (session.contextSnapshot && session.contextSnapshot.chartSummary) || '';
    const snapshot = session.contextSnapshot || {};
    state.anchors = snapshot.anchors || (snapshot.tempData && snapshot.tempData.anchors) || [];
    state.selection = (session.contextSnapshot && session.contextSnapshot.selection) || {};
    state.anchorFeedbackDraft = (session.contextSnapshot && session.contextSnapshot.anchorFeedback) || [];

    // 本地仅做缓存镜像，不作为事实源。
    localStorage.setItem('scene_type', state.type);
    localStorage.setItem('chat_history', JSON.stringify(state.messages));
    localStorage.setItem('bazi_chart_summary', state.chartSummary);
    if (state.profile && state.profile.birthDate) {
      state.profileDraft = { ...state.profile };
      localStorage.setItem('bazi_profile', JSON.stringify(state.profileDraft));
      hydrateProfile();
      elements.profileHint.textContent = '命盘已从会话同步，可以开始提问。';
    }
    renderScene();
    renderMessages();
    renderAnchorPanel();
    renderSessionList();
  } catch (_) {}
}

async function refreshSessionList() {
  try {
    const res = await fetch(`/api/sessions?userId=${encodeURIComponent(state.userId)}&limit=20`);
    if (!res.ok) return;
    const data = await res.json();
    state.sessions = Array.isArray(data.sessions) ? data.sessions : [];
    renderSessionList();
  } catch (_) {}
}

async function handleCreateSession() {
  try {
    const res = await fetch('/api/session/new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: state.userId,
        scene: state.type || 'bazi',
        birthInfo: state.profileDraft || {},
      }),
    });
    if (!res.ok) throw new Error('create session failed');
    const data = await res.json();
    if (!data || !data.sessionId) throw new Error('invalid create response');
    state.sessionId = data.sessionId;
    localStorage.setItem('session_id', state.sessionId);
    rememberSessionId(state.sessionId);
    await loadSessionFromServer();
    await refreshSessionList();
    toast('已新建会话');
  } catch (_) {
    toast('新建会话失败');
  }
}

async function handleSessionSelect(event) {
  const btn = event.target.closest('[data-session-id]');
  if (!btn) return;
  const sessionId = btn.dataset.sessionId;
  if (!sessionId || sessionId === state.sessionId) return;
  try {
    const res = await fetch('/api/session/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    if (!res.ok) throw new Error('load session failed');
    state.sessionId = sessionId;
    localStorage.setItem('session_id', state.sessionId);
    rememberSessionId(state.sessionId);
    await loadSessionFromServer();
    await refreshSessionList();
    toast('会话已恢复');
  } catch (_) {
    toast('恢复会话失败');
  }
}

function handleAnchorStatusChange(event) {
  const select = event.target.closest('select[data-anchor-id]');
  if (!select) return;
  const anchorId = select.dataset.anchorId;
  const status = select.value;
  const byId = new Map((state.anchorFeedbackDraft || []).map((x) => [x.id, { ...x }]));
  const prev = byId.get(anchorId) || { id: anchorId };
  byId.set(anchorId, { ...prev, status });
  state.anchorFeedbackDraft = Array.from(byId.values());
}

async function submitAnchorFeedback() {
  if (!state.sessionId) return;
  try {
    const res = await fetch('/api/session/anchor-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        anchorFeedback: state.anchorFeedbackDraft || [],
      }),
    });
    if (!res.ok) throw new Error('anchor feedback submit failed');
    await loadSessionFromServer();
    toast('锚点标注已提交');
    trackEvent('anchor_feedback_submit', {
      count: (state.anchorFeedbackDraft || []).length,
    });
  } catch (_) {
    toast('锚点提交失败');
  }
}

function handleMessageAction(event) {
  const bubble = event.target.closest('.message.assistant .bubble');
  if (!bubble) return;
  const text = bubble.textContent || '';
  if (!text.trim()) return;
  if (!navigator.clipboard || !navigator.clipboard.writeText) return;
  navigator.clipboard.writeText(text).then(() => {
    toast('已复制回复');
    trackEvent('reply_copy', {
      scene: state.type,
      chars: text.length,
    });
  }).catch(() => {});
}

function trackEvent(event, meta = {}) {
  fetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: state.sessionId,
      event,
      scene: state.type,
      meta,
    }),
  }).catch(() => {});
}

function createSessionId() {
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function createClientRequestId() {
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function rememberSessionId(sessionId) {
  if (!sessionId) return;
  const filtered = (state.recentSessionIds || []).filter((id) => id && id !== sessionId);
  state.recentSessionIds = [sessionId, ...filtered].slice(0, 20);
  localStorage.setItem('recent_session_ids', JSON.stringify(state.recentSessionIds));
}

function appendAndStore(role, content) {
  state.messages.push({ role, content });
  localStorage.setItem('chat_history', JSON.stringify(state.messages));
  appendMessage(role, content, true);
}

function appendMessage(role, content, shouldScroll = true) {
  const row = document.createElement('div');
  row.className = `message ${role}`;
  row.innerHTML = `<div class="bubble">${formatMessage(content)}</div>`;
  elements.messages.appendChild(row);
  if (shouldScroll) elements.messages.scrollTop = elements.messages.scrollHeight;
}

function setLoading(loading) {
  state.loading = loading;
  elements.chatForm.classList.toggle('loading', loading);
  elements.messageInput.disabled = loading;
  const button = elements.chatForm.querySelector('button');
  button.disabled = loading;
  button.textContent = loading ? '生成中' : '发送';
}

function renderChart(chart) {
  const values = [
    ['年柱', chart.year || '-'],
    ['月柱', chart.month || '-'],
    ['日柱', chart.day || '-'],
    ['时柱', chart.hour || '-'],
  ];
  elements.chartStrip.innerHTML = values.map(([label, value]) => (
    `<div><span>${label}</span><strong>${escapeHtml(value)}</strong></div>`
  )).join('');
}

function formatMessage(content) {
  return escapeHtml(content)
    .replace(/\n/g, '<br />')
    .replace(/【([^】]+)】/g, '<strong>【$1】</strong>');
}

function todayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `used_count_${y}-${m}-${d}`;
}

function toast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('show');
  setTimeout(() => elements.toast.classList.remove('show'), 1800);
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
