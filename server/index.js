import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';

app.use(cors());
app.use(express.json());

// Seeded users (default). We persist users to data/users.json during normal dev runs
const seedUsers = [
  { id: 1, name: 'Admin User', email: 'admin@digitalheroes.co', password: bcrypt.hashSync('admin123', 10), role: 'admin' },
  { id: 2, name: 'Member User', email: 'member@digitalheroes.co', password: bcrypt.hashSync('member123', 10), role: 'member' }
];

let users = seedUsers.slice();
let leads = [];
let nextLeadId = 1;

// File-backed persistence for users (disabled during tests to keep test isolation)
const dataDir = path.join(__dirname, '..', 'data');
const usersFile = path.join(dataDir, 'users.json');
const leadsFile = path.join(dataDir, 'leads.json');
const persistLeads = () => {
  if (process.env.NODE_ENV === 'test') return;
  try {
    fs.writeFileSync(leadsFile, JSON.stringify(leads, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist leads:', err);
  }
};
if (process.env.NODE_ENV !== 'test') {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    if (fs.existsSync(usersFile)) {
      const raw = fs.readFileSync(usersFile, 'utf8');
      const parsed = JSON.parse(raw || '[]');
      if (Array.isArray(parsed) && parsed.length) {
        users = parsed.map((u) => ({ ...u }));
      } else {
        fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), 'utf8');
      }
    } else {
      fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), 'utf8');
    }
    if (fs.existsSync(leadsFile)) {
      const rawLeads = fs.readFileSync(leadsFile, 'utf8');
      const parsedLeads = JSON.parse(rawLeads || '[]');
      if (Array.isArray(parsedLeads) && parsedLeads.length) {
        leads = parsedLeads.map((lead) => ({ ...lead }));
        nextLeadId = leads.reduce((maxId, lead) => Math.max(maxId, Number(lead.id)), 0) + 1;
      }
    } else {
      fs.writeFileSync(leadsFile, JSON.stringify(leads, null, 2), 'utf8');
    }
  } catch (err) {
    console.error('Failed to initialize persistence:', err);
  }
}

const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
const validateName = (name) => typeof name === 'string' && name.trim().length >= 2;
const validatePassword = (password) => {
  if (typeof password !== 'string') return false;
  const value = password.trim();
  if (value.length < 8) return false;
  const hasUpper = /[A-Z]/.test(value);
  const hasLower = /[a-z]/.test(value);
  const hasDigit = /\d/.test(value);
  const hasSpecial = /[!@#$%^&*(),.?":{}|<>_\-+=[\]\\/;'`~]/.test(value);
  return hasUpper && hasLower && hasDigit && hasSpecial;
};

// separate, looser check for login — just "is something present"
const validatePasswordPresence = (password) =>
  typeof password === 'string' && password.trim().length > 0;
const getUserById = (userId) => users.find((user) => user.id === Number(userId));

const formatValidation = (errors) => ({ errors });

const validStatuses = ['new', 'contacted', 'qualified', 'won', 'lost'];

const authenticate = (request, response, next) => {
  const header = request.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    return response.status(401).json({ error: 'Authentication required' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    request.user = decoded;
    next();
  } catch (error) {
    return response.status(401).json({ error: 'Invalid token' });
  }
};

// Optional authentication: if a valid Bearer token is present, decode into request.user,
// but if missing or invalid, do not block the request — treat as anonymous.
const authenticateOptional = (request, response, next) => {
  const header = request.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    request.user = null;
    return next();
  }
  try {
    request.user = jwt.verify(token, JWT_SECRET);
  } catch (error) {
    // invalid token on a public route — treat as anonymous
    request.user = null;
  }
  return next();
};

const authorize = (role) => (request, response, next) => {
  if (request.user.role !== role) {
    return response.status(403).json({ error: 'Forbidden' });
  }
  next();
};
app.post('/api/auth/register', async (request, response) => {
  const { name, email, password, role = 'member' } = request.body;
  const errors = {};
  if (!validateName(name)) errors.name = 'Name must be at least 2 characters';
  if (!validateEmail(email)) errors.email = 'Email must be valid';
  if (!validatePassword(password)) errors.password = 'Password must be at least 6 characters';
  if (Object.keys(errors).length) return response.status(400).json(formatValidation(errors));
  const normalizedEmail = email.trim().toLowerCase();
  const alreadyExists = users.some((user) => user.email === normalizedEmail);
  if (alreadyExists) {
    return response.status(409).json({ error: 'User already exists' });
  }
  const user = { id: users.length + 1, name: name.trim(), email: normalizedEmail, password: bcrypt.hashSync(password, 10), role };
  users.push(user);
  // persist users unless running tests
  if (process.env.NODE_ENV !== 'test') {
    try {
      fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), 'utf8');
    } catch (err) {
      // non-fatal
      console.error('Failed to persist users:', err);
    }
  }
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '1h' });
  return response.status(201).json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.post('/api/auth/login', async (request, response) => {
  const { email, password } = request.body;
  const errors = {};
  if (!validateEmail(email)) errors.email = 'Email must be valid';
  if (!validatePasswordPresence(password)) errors.password = 'Password is required';
  if (Object.keys(errors).length) return response.status(400).json(formatValidation(errors));

  const normalizedEmail = email.trim().toLowerCase();
  const user = users.find((entry) => entry.email === normalizedEmail);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return response.status(401).json({ error: 'Invalid credentials' });
  }
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '1h' });
  return response.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});
app.get('/api/auth/me', authenticate, (request, response) => {
  const currentUser = users.find((user) => user.id === request.user.id);
  if (!currentUser) {
    return response.status(401).json({ error: 'Session is no longer valid. Please log in again.' });
  }
  return response.json({ user: { id: currentUser.id, name: currentUser.name, email: currentUser.email, role: currentUser.role } });
});

app.get('/api/leads', authenticate, (request, response) => {
  const { status, owner, assigned_to, search, page = '1', limit = '10' } = request.query;
  const parsedPage = Math.max(1, Number(page));
  const parsedLimit = Math.min(50, Math.max(1, Number(limit)));

  const baseLeads = request.user.role === 'admin'
    ? leads
    : leads.filter((lead) => Number(lead.ownerId) === Number(request.user.id));

  const filtered = baseLeads.filter((lead) => {
    const matchesStatus = !status || status === 'all' || lead.status === status;
    const matchesOwner = request.user.role === 'admin'
      ? (!owner || owner === 'all' || lead.ownerName === owner)
      : true;
    const matchesAssigned = request.user.role === 'admin'
      ? (!assigned_to || String(lead.ownerId || '') === String(assigned_to))
      : true;
    const safeSearch = (search || '').trim().toLowerCase();
    const matchesSearch = !safeSearch || [lead.name, lead.company, lead.email, lead.note].some((value) => value.toLowerCase().includes(safeSearch));
    return matchesStatus && matchesOwner && matchesAssigned && matchesSearch;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / parsedLimit));
  const startIndex = (parsedPage - 1) * parsedLimit;
  const pagedLeads = filtered.slice(startIndex, startIndex + parsedLimit);

  return response.json({ leads: pagedLeads, page: parsedPage, limit: parsedLimit, total, totalPages });
});

app.get('/api/leads/:id', authenticate, (request, response) => {
  const lead = leads.find((entry) => entry.id === Number(request.params.id));
  if (!lead) {
    return response.status(404).json({ error: 'Lead not found' });
  }
  if (request.user.role !== 'admin' && Number(lead.ownerId) !== Number(request.user.id)) {
    return response.status(403).json({ error: 'Forbidden' });
  }
  return response.json({ lead });
});

// Public lead capture: no authentication required so anonymous visitors can submit leads
// Public lead capture: reachable without auth, but if a valid token IS sent
// (e.g. a logged-in member using "Add a lead manually"), auto-assign it to them.
app.post('/api/leads', authenticateOptional, (request, response) => {
  const { name, email, company, note } = request.body;
  const errors = {};
  if (!validateName(name)) errors.name = 'Name must be at least 2 characters';
  if (!validateEmail(email)) errors.email = 'Email must be valid';
  if (!company) errors.company = 'Company is required';
  if (!note) errors.note = 'Note is required';
  if (Object.keys(errors).length) return response.status(400).json(formatValidation(errors));

  const owner = request.user && request.user.role === 'member'
    ? getUserById(request.user.id)
    : null;

  const lead = {
    id: nextLeadId++,
    name: name.trim(),
    email: String(email).trim(),
    company: String(company).trim(),
    note: String(note).trim(),
    status: 'new',
    ownerName: owner ? owner.name : null,
    ownerId: owner ? owner.id : null,
    notes: [{ message: 'Lead captured', createdAt: new Date().toISOString() }],
    activity: [{ action: owner ? `Lead captured and self-assigned to ${owner.name}` : 'Lead captured via public form', createdAt: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  leads.push(lead);
  persistLeads();
  return response.status(201).json({ lead });
});

app.patch('/api/leads/:id/assign', authenticate, (request, response) => {
  const { id } = request.params;
  const { ownerId } = request.body;
  const lead = leads.find((entry) => entry.id === Number(id));
  if (!lead) {
    return response.status(404).json({ error: 'Lead not found' });
  }
  if (request.user.role !== 'admin') {
    return response.status(403).json({ error: 'Only admins can assign owners' });
  }
  const owner = getUserById(Number(ownerId));
  if (!owner) {
    return response.status(400).json({ error: 'Owner must reference an existing user' });
  }
  const updated = {
    ...lead,
    ownerName: owner.name,
    ownerId: owner.id,
    notes: [...lead.notes, { message: `Assigned to ${owner.name}`, createdAt: new Date().toISOString() }],
    activity: [...lead.activity, { action: `Assigned to ${owner.name}`, createdAt: new Date().toISOString() }],
    updatedAt: new Date().toISOString()
  };
  const index = leads.findIndex((entry) => entry.id === Number(id));
  leads[index] = updated;
  persistLeads();
  return response.json({ lead: updated });
});

app.patch('/api/leads/:id/status', authenticate, (request, response) => {
  const { id } = request.params;
  const { status } = request.body;
  const lead = leads.find((entry) => entry.id === Number(id));
  if (!lead) {
    return response.status(404).json({ error: 'Lead not found' });
  }

  const isAdmin = request.user.role === 'admin';
  const isOwner = Number(lead.ownerId) === Number(request.user.id);

  if (!isAdmin && !isOwner) {
    return response.status(403).json({ error: 'You can only update the status of leads assigned to you' });
  }

  if (!validStatuses.includes(status)) {
    return response.status(400).json({ error: 'Invalid status' });
  }

  const actorName = users.find((u) => u.id === request.user.id)?.name || 'Unknown user';
  const updated = {
    ...lead,
    status,
    notes: [...lead.notes, { message: `Status moved to ${status}`, createdAt: new Date().toISOString() }],
    activity: [...lead.activity, { action: `Status set to ${status} by ${actorName}`, createdAt: new Date().toISOString() }],
    updatedAt: new Date().toISOString()
  };
  const index = leads.findIndex((entry) => entry.id === Number(id));
  leads[index] = updated;
  persistLeads();
  return response.json({ lead: updated });
});

app.post('/api/leads/:id/notes', authenticate, (request, response) => {
  const { id } = request.params;
  const { message } = request.body;
  const lead = leads.find((entry) => entry.id === Number(id));
  if (!lead) {
    return response.status(404).json({ error: 'Lead not found' });
  }

  const isAdmin = request.user.role === 'admin';
  const isOwner = Number(lead.ownerId) === Number(request.user.id);
  if (!isAdmin && !isOwner) {
    return response.status(403).json({ error: 'Only the owner or admin can add notes' });
  }

  const noteText = String(message || '').trim();
  if (!noteText) {
    return response.status(400).json({ error: 'Note message is required' });
  }

  const author = users.find((u) => u.id === request.user.id)?.name || 'Unknown user';
  const createdAt = new Date().toISOString();
  const note = { message: noteText, author, createdAt };
  const updated = {
    ...lead,
    notes: [...(lead.notes || []), note],
    activity: [...(lead.activity || []), { action: `Note added by ${author}: ${noteText}`, createdAt }],
    updatedAt: createdAt
  };
  const index = leads.findIndex((entry) => entry.id === Number(id));
  leads[index] = updated;
  persistLeads();
  return response.status(201).json({ lead: updated });
});

app.get('/api/users', authenticate, authorize('admin'), (request, response) => {
  const list = users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role }));
  return response.json({ users: list });
});

app.use(express.static(path.join(__dirname, '..', 'dist')));
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
});

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (process.env.NODE_ENV !== 'test' && isDirectExecution) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;
