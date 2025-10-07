// server.js
const express = require('express');
const bodyParser = require('body-parser');
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');
const path = require('path');
const { db, init } = require('./db');
const stringify = require('csv-stringify');

init();

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Admin login setup ---
const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'password123'; // change this!

function checkAdmin(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Admin Area"');
    return res.status(401).send('Authentication required.');
  }

  const base64 = auth.split(' ')[1];
  const [user, pass] = Buffer.from(base64, 'base64').toString().split(':');
  if (user === ADMIN_USERNAME && pass === ADMIN_PASSWORD) return next();

  res.setHeader('WWW-Authenticate', 'Basic realm="Admin Area"');
  return res.status(401).send('Invalid credentials.');
}

// --- Helper functions ---
function runAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function allAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

// --- Submit survey ---
app.post('/api/submit', async (req, res) => {
  try {
    const { wellbeing_score, concerns, free_text, campus_area, year_level } = req.body;
    if (typeof wellbeing_score !== 'number' || wellbeing_score < 0 || wellbeing_score > 10) {
      return res.status(400).json({ error: 'wellbeing_score must be number 0-10' });
    }

    const id = uuidv4();
    const ts = Date.now();
    const concernsJson = JSON.stringify(Array.isArray(concerns) ? concerns : []);

    await runAsync(
      `INSERT INTO responses (id, ts, wellbeing_score, concerns, free_text, campus_area, year_level) VALUES (?,?,?,?,?,?,?)`,
      [id, ts, wellbeingJson=concernsJson, free_text || '', campus_area || '', year_level || '']
    );

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// --- Sentiment analysis words ---
const POSITIVE_WORDS = ['good','great','happy','love','enjoy','excellent','fun','positive','helpful'];
const NEGATIVE_WORDS = ['bad','sad','stress','tired','angry','worried','anxious','poor','negative','hard'];
const STOPWORDS = new Set([
  "the","and","a","to","of","in","is","it","for","on","that","this","i","we","my","our","with","are","be","as","but","they","you","was","so","have","at","or","not","by"
]);

// --- Get insights (admin only) ---
app.get('/api/insights', checkAdmin, async (req, res) => {
  try {
    const rows = await allAsync('SELECT * FROM responses ORDER BY ts ASC');
    const total = rows.length;
    if (total === 0) return res.json({ total: 0, message: 'No responses yet' });

    // Average & distribution
    const sum = rows.reduce((s, r) => s + (r.wellbeing_score || 0), 0);
    const avg = +(sum / total).toFixed(2);

    const distribution = {};
    for (let i = 0; i <= 10; i++) distribution[i] = 0;
    rows.forEach(r => distribution[r.wellbeing_score]++);

    // Weekly trend
    const weekly = {};
    rows.forEach(r => {
      const d = new Date(r.ts);
      const year = d.getFullYear();
      const week = getWeekNumber(d);
      const key = `${year}-W${String(week).padStart(2,'0')}`;
      if (!weekly[key]) weekly[key] = { sum:0, count:0 };
      weekly[key].sum += r.wellbeing_score;
      weekly[key].count += 1;
    });
    const weeklyTrend = Object.keys(weekly).sort().map(k => ({ week:k, avg: +(weekly[k].sum / weekly[k].count).toFixed(2), count: weekly[k].count }));

    // Concerns
    const concernCounts = {};
    rows.forEach(r => {
      let arr = [];
      try { arr = JSON.parse(r.concerns || '[]'); } catch(e) { arr = []; }
      arr.forEach(c => {
        const key = String(c).trim().toLowerCase();
        if (!key) return;
        concernCounts[key] = (concernCounts[key] || 0) + 1;
      });
    });
    const concernsSorted = Object.entries(concernCounts).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({ concern:k, count:v }));

    // Top words
    const wordCounts = {};
    rows.forEach(r => {
      if (!r.free_text) return;
      const words = r.free_text.toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(Boolean);
      words.forEach(w => {
        if (w.length < 3) return;
        if (STOPWORDS.has(w)) return;
        wordCounts[w] = (wordCounts[w] || 0) + 1;
      });
    });
    const topWords = Object.entries(wordCounts).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([w,c])=>({ word:w, count:c }));

    // Campus areas
    const areaCounts = {};
    rows.forEach(r => {
      const a = (r.campus_area || '').trim().toLowerCase();
      if (!a) return;
      areaCounts[a] = (areaCounts[a] || 0) + 1;
    });
    const areas = Object.entries(areaCounts).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({ area:k, count:v }));

    // --- Sentiment analysis ---
    let sentimentCounts = { positive:0, negative:0, neutral:0 };
    rows.forEach(r => {
      if (!r.free_text) return;
      const text = r.free_text.toLowerCase();
      let pos = POSITIVE_WORDS.filter(w => text.includes(w)).length;
      let neg = NEGATIVE_WORDS.filter(w => text.includes(w)).length;
      if (pos > neg) sentimentCounts.positive++;
      else if (neg > pos) sentimentCounts.negative++;
      else sentimentCounts.neutral++;
    });

    res.json({ total, avg, distribution, weeklyTrend, topConcerns: concernsSorted, topWords, areas, sentiment: sentimentCounts });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// --- Export CSV (admin only) ---
app.get('/api/export', checkAdmin, async (req, res) => {
  try {
    const rows = await allAsync('SELECT * FROM responses ORDER BY ts ASC');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="responses.csv"');

    const out = [];
    out.push(['id','timestamp','wellbeing_score','concerns','free_text','campus_area','year_level']);
    rows.forEach(r => {
      out.push([r.id, new Date(r.ts).toISOString(), r.wellbeing_score, r.concerns, r.free_text, r.campus_area, r.year_level]);
    });

    stringify(out, (err, output) => {
      if (err) return res.status(500).send('error');
      res.send(output);
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));

function getWeekNumber(d) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay()||7));
  const yearStart = new Date(Date.UTC(date.getFullYear(),0,1));
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1)/7);
  return weekNo;
}
