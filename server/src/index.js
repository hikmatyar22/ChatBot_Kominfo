require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');

// Initialize SQLite database & seed Sleman demo data
require('./db');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const agentRoutes = require('./routes/agentRoutes');
const knowledgeRoutes = require('./routes/knowledgeRoutes');
const connectorRoutes = require('./routes/connectorRoutes');
const mockOpdRoutes = require('./routes/mockOpdRoutes');
const chatRoutes = require('./routes/chatRoutes');
const conversationRoutes = require('./routes/conversationRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const embedRoutes = require('./routes/embedRoutes');

const app = express();
const PORT = Number(process.env.PORT || 3001);

// Hide framework signature & set OWASP / SPBE security headers
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // Allow /embed and /demo-portal to be embedded in OPD websites via <iframe>
  if (!req.path.startsWith('/embed/') && !req.path.startsWith('/demo-portal/')) {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }
  next();
});

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'SIDA — Platform AI Chatbot Diskominfo Kabupaten Sleman',
    timestamp: new Date().toISOString(),
  });
});

// Core API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/agents', knowledgeRoutes);
app.use('/api/agents', connectorRoutes);
app.use('/api/mock-opd', mockOpdRoutes);
app.use('/api', chatRoutes);
app.use('/api', conversationRoutes);
app.use('/api/settings', settingsRoutes);

// Universal Embed Widget, Iframe Page, and Live OPD Demo Portal
app.use('/', embedRoutes);

// Serve built React frontend in production if client/dist exists
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/embed') || req.path.startsWith('/demo-portal')) {
      return next();
    }
    return res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Global error handler
app.use((err, req, res, next) => {
  console.error('[SIDA Server Error]', err);
  res.status(500).json({ error: err.message || 'Terjadi kesalahan internal server.' });
});

app.listen(PORT, () => {
  console.log(`SIDA Backend berjalan di http://localhost:${PORT}`);
});
