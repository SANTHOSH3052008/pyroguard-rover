let adminToken = localStorage.getItem('pyroguard_admin_token') || null;
let currentState = {
  camera_on: 1,
  direction: 'STOP',
  stream_url: ''
};

// DOM Elements
const openLoginBtn = document.getElementById('openLoginBtn');
const logoutBtn = document.getElementById('logoutBtn');
const loginModal = document.getElementById('loginModal');
const closeLoginBtn = document.getElementById('closeLoginBtn');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');

const adminPanel = document.getElementById('adminPanel');
const publicNotice = document.getElementById('publicNotice');
const roleBadge = document.getElementById('roleBadge');

// ==========================================
// 1. INITIALIZATION & LIVE DATA POLLING
// ==========================================
function updateAuthUI() {
  if (adminToken) {
    openLoginBtn.classList.add('hidden');
    logoutBtn.classList.remove('hidden');
    adminPanel.classList.remove('hidden');
    publicNotice.classList.add('hidden');
    roleBadge.textContent = 'Admin Mode';
    roleBadge.className = 'badge badge-admin';
  } else {
    openLoginBtn.classList.remove('hidden');
    logoutBtn.classList.add('hidden');
    adminPanel.classList.add('hidden');
    publicNotice.classList.remove('hidden');
    roleBadge.textContent = 'Public View';
    roleBadge.className = 'badge badge-public';
  }
}

async function fetchDashboardData() {
  try {
    const response = await fetch('/api/status');
    const data = await response.json();

    if (data.sensor) {
      updateSensorUI(data.sensor);
    }
    if (data.state) {
      updateStateUI(data.state);
    }
    if (data.history) {
      updateHistoryTable(data.history);
    }

    document.getElementById('lastUpdated').textContent =
      `Updated: ${new Date().toLocaleTimeString()}`;
  } catch (error) {
    console.error('Failed to fetch dashboard data:', error);
  }
}

function updateSensorUI(sensor) {
  // Temperature
  const tempEl = document.getElementById('tempValue');
  const tempStatus = document.getElementById('tempStatus');
  tempEl.textContent = Number(sensor.temperature).toFixed(1);

  if (sensor.temperature > 40) {
    tempStatus.textContent = '⚠️ CRITICAL: High Temperature (> 40°C)';
    tempStatus.className = 'status-text danger';
  } else {
    tempStatus.textContent = 'Safe Threshold (< 40°C)';
    tempStatus.className = 'status-text safe';
  }

  // Humidity
  const humEl = document.getElementById('humValue');
  const humStatus = document.getElementById('humStatus');
  humEl.textContent = Number(sensor.humidity).toFixed(0);

  if (sensor.humidity < 45) {
    humStatus.textContent = '⚠️ WARNING: Low Humidity (Static Risk)';
    humStatus.className = 'status-text danger';
  } else {
    humStatus.textContent = 'Optimal Static Control (45% - 65%)';
    humStatus.className = 'status-text safe';
  }

  // Gunpowder Spill Alert Banner
  const banner = document.getElementById('spillBanner');
  const icon = document.getElementById('spillIcon');
  const title = document.getElementById('spillTitle');
  const desc = document.getElementById('spillDesc');

  if (sensor.spill_detected === 1) {
    banner.className = 'alert-banner alert-danger';
    icon.textContent = '🚨';
    title.textContent = 'CRITICAL ALERT: Gunpowder Spill Detected!';
    desc.textContent = 'Halt all foot traffic in the sector immediately to prevent friction ignition.';
  } else {
    banner.className = 'alert-banner alert-safe';
    icon.textContent = '✅';
    title.textContent = 'Floor Status: Clear';
    desc.textContent = 'No gunpowder residue detected on the workshop floor.';
  }
}

function updateStateUI(state) {
  const camImg = document.getElementById('cameraStream');
  const camPlaceholder = document.getElementById('cameraPlaceholder');
  const camStatusText = document.getElementById('camStatusText');
  const toggleCamBtn = document.getElementById('toggleCamBtn');
  const urlInput = document.getElementById('streamUrlInput');

  document.getElementById('roverDirText').textContent = state.direction;

  if (document.activeElement !== urlInput && state.stream_url) {
    urlInput.value = state.stream_url;
  }

  if (state.camera_on === 1) {
    camStatusText.textContent = 'CAMERA ON';
    camStatusText.className = 'state-online';
    toggleCamBtn.textContent = 'Turn OFF';
    toggleCamBtn.className = 'btn btn-danger';

    if (state.stream_url) {
      if (camImg.src !== state.stream_url) {
        camImg.src = state.stream_url;
      }
      camImg.classList.remove('hidden');
      camPlaceholder.classList.add('hidden');
    } else {
      camImg.src = '';
      camImg.classList.add('hidden');
      camPlaceholder.innerHTML = '<p>Camera is ON. Set the ESP32 Stream URL in Admin Controls.</p>';
      camPlaceholder.classList.remove('hidden');
    }
  } else {
    camStatusText.textContent = 'CAMERA OFF';
    camStatusText.className = 'state-offline';
    toggleCamBtn.textContent = 'Turn ON';
    toggleCamBtn.className = 'btn btn-primary';

    camImg.src = '';
    camImg.classList.add('hidden');
    camPlaceholder.innerHTML = '<p>Camera turned OFF by Administrator.</p>';
    camPlaceholder.classList.remove('hidden');
  }

  currentState = state;
}

function updateHistoryTable(logs) {
  const tbody = document.getElementById('historyTableBody');
  tbody.innerHTML = logs
    .map(
      (row) => `
      <tr>
        <td>#${row.id}</td>
        <td>${row.timestamp}</td>
        <td>${Number(row.temperature).toFixed(1)} °C</td>
        <td>${Number(row.humidity).toFixed(0)} %</td>
        <td>${row.spill_detected === 1 ? '🚨 SPILL ALERT' : '✅ Clear'}</td>
      </tr>
    `
    )
    .join('');
}

// ==========================================
// 2. ADMIN LOGIN & CONTROL HANDLERS
// ==========================================
openLoginBtn.addEventListener('click', () => loginModal.classList.remove('hidden'));
closeLoginBtn.addEventListener('click', () => {
  loginModal.classList.add('hidden');
  loginError.classList.add('hidden');
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;

  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

  const data = await res.json();
  if (data.success) {
    adminToken = data.token;
    localStorage.setItem('pyroguard_admin_token', adminToken);
    loginModal.classList.add('hidden');
    loginForm.reset();
    updateAuthUI();
  } else {
    loginError.classList.remove('hidden');
  }
});

logoutBtn.addEventListener('click', () => {
  adminToken = null;
  localStorage.removeItem('pyroguard_admin_token');
  updateAuthUI();
});

async function sendAdminCommand(payload) {
  if (!adminToken) return;

  const res = await fetch('/api/admin/control', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${adminToken}`
    },
    body: JSON.stringify(payload)
  });

  if (res.status === 401) {
    alert('Session expired. Please log in again.');
    logoutBtn.click();
    return;
  }

  const data = await res.json();
  if (data.success) {
    updateStateUI(data.state);
  }
}

// Toggle Camera Power
document.getElementById('toggleCamBtn').addEventListener('click', () => {
  const nextCamState = currentState.camera_on === 1 ? 0 : 1;
  sendAdminCommand({ camera_on: nextCamState });
});

// Rover Movement D-Pad
document.querySelectorAll('.btn-dpad').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dir = btn.getAttribute('data-dir');
    sendAdminCommand({ direction: dir });
  });
});

// Save Stream URL
document.getElementById('saveUrlBtn').addEventListener('click', () => {
  const newUrl = document.getElementById('streamUrlInput').value.trim();
  if (newUrl) {
    sendAdminCommand({ stream_url: newUrl });
  }
});

// Start App
updateAuthUI();
fetchDashboardData();
setInterval(fetchDashboardData, 2000);
