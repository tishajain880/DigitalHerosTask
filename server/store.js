import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, '..', 'data.json');

function readDb() {
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

function writeDb(state) {
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf8');
}

function init() {
  const existing = readDb();
  if (existing) return existing;
  const seed = {
    users: [
      { id: 1, name: 'Admin User', email: 'admin@digitalheroes.co', password: bcrypt.hashSync('admin123', 10), role: 'admin' },
      { id: 2, name: 'Member User', email: 'member@digitalheroes.co', password: bcrypt.hashSync('member123', 10), role: 'member' }
    ],
    leads: [],
    nextLeadId: 1
  };
  writeDb(seed);
  return seed;
}

const state = init();

export function getUsers() {
  return state.users.slice();
}

export function findUserByEmail(email) {
  return state.users.find((u) => u.email === (email || '').toLowerCase());
}

export function getUserById(id) {
  return state.users.find((u) => u.id === Number(id));
}

export function addUser({ name, email, password, role = 'member' }) {
  const id = state.users.length ? Math.max(...state.users.map((u) => u.id)) + 1 : 1;
  const user = { id, name, email: email.toLowerCase(), password: bcrypt.hashSync(password, 10), role };
  state.users.push(user);
  writeDb(state);
  return user;
}

export function getLeads() {
  return state.leads.slice();
}

export function getLeadById(id) {
  return state.leads.find((l) => l.id === Number(id));
}

export function addLead({ name, email, company, note }) {
  const lead = {
    id: state.nextLeadId++,
    name,
    email,
    company,
    note,
    status: 'new',
    ownerName: null,
    ownerId: null,
    notes: [{ message: 'Lead captured', createdAt: new Date().toISOString() }],
    activity: [{ action: 'Lead captured', createdAt: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  state.leads.push(lead);
  writeDb(state);
  return lead;
}

export function updateLead(id, updates) {
  const idx = state.leads.findIndex((l) => l.id === Number(id));
  if (idx === -1) return null;
  const lead = { ...state.leads[idx], ...updates, updatedAt: new Date().toISOString() };
  state.leads[idx] = lead;
  writeDb(state);
  return lead;
}

export default { init, getUsers, findUserByEmail, getUserById, addUser, getLeads, getLeadById, addLead, updateLead };
