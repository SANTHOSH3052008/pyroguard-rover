const express = require('express');
const cors = require('cors');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;

// Cloud Environment Variables (Set these in Render Dashboard)
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'PyroGuard@2026';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'SECRET_PROD_TOKEN_998877';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function requireAdmin(req, res, next) {
  const token = req.headers['authorization'];
  if (token === `Bearer ${ADMIN_TOKEN}`) {
    next();
  } else {
    res.status(401).json({ error: 'Unauthorized: Admin login required.' });
  }
}

// 1. GET latest telemetry, history, and rover state
app.get('/api/status', async (req, res) => {
  const { data: history, error: logErr } = await supabase
    .from('sensor_logs')
    .select('*')
    .order('id', { ascending: false })
    .limit(10);

  const { data: state, error: stateErr } = await supabase
    .from('rover_state')
    .select('*')
    .eq('id', 1)
    .single();

  if (logErr || stateErr) {
    return res.status(500).json({ error: 'Database fetch error' });
  }

  const formattedHistory = history.map((row) => ({
    id: row.id,
    temperature: row.temperature,
    humidity: row.humidity,
    spill_detected: row.spill_detected ? 1 : 0,
    timestamp: new Date(row.created_at).toLocaleString()
  }));

  res.json({
    sensor: formattedHistory[0] || null,
    history: formattedHistory,
    state: {
      camera_on: state.camera_on ? 1 : 0,
      direction: state.direction,
      stream_url: state.stream_url
    }
  });
});

// 2. POST new sensor readings from ESP32
app.post('/api/esp32/telemetry', async (req, res) => {
  const { temperature, humidity, spill_detected } = req.body;

  if (temperature === undefined || humidity === undefined) {
    return res.status(400).json({ error: 'Missing temperature or humidity.' });
  }

  const { error } = await supabase.from('sensor_logs').insert([
    {
      temperature: Number(temperature),
      humidity: Number(humidity),
      spill_detected: Boolean(spill_detected)
    }
  ]);

  if (error) return res.status(500).json({ error: error.message });

  const { data: state } = await supabase
    .from('rover_state')
    .select('camera_on, direction')
    .eq('id', 1)
    .single();

  res.json({
    success: true,
    commands: {
      camera_on: state.camera_on ? 1 : 0,
      direction: state.direction
    }
  });
});

// 3. POST Admin Login
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
    res.json({ success: true, token: ADMIN_TOKEN });
  } else {
    res.status(401).json({ success: false, error: 'Invalid credentials' });
  }
});

// 4. POST Admin Controls
app.post('/api/admin/control', requireAdmin, async (req, res) => {
  const { camera_on, direction, stream_url } = req.body;

  const updates = {};
  if (camera_on !== undefined) updates.camera_on = Boolean(camera_on);
  if (direction !== undefined) updates.direction = direction;
  if (stream_url !== undefined) updates.stream_url = stream_url;

  const { data, error } = await supabase
    .from('rover_state')
    .update(updates)
    .eq('id', 1)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  res.json({
    success: true,
    state: {
      camera_on: data.camera_on ? 1 : 0,
      direction: data.direction,
      stream_url: data.stream_url
    }
  });
});

app.listen(PORT, () => {
  console.log(`Production server running on port ${PORT}`);
});
