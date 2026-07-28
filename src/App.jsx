  import { useEffect, useMemo, useState } from 'react';

  const API_BASE = '/api';

  function App() {
    const [authMode, setAuthMode] = useState('login');
    const hashToPage = (h) => {
      const clean = (h || '').replace('#', '').toLowerCase();
      if (!clean || clean === '' || clean === '/' || clean === 'public') return 'public';
      if (clean === 'login' || clean === 'auth') return 'login';
      if (clean === 'leads' || clean === 'capture') return 'leads';
      return 'public';
    };

    const [page, setPage] = useState(hashToPage(window.location.hash));
    const [token, setToken] = useState(localStorage.getItem('dh-token') || '');
    const [user, setUser] = useState(null);
    const [formData, setFormData] = useState({ name: '', email: '', company: '', note: '' });
    const [leads, setLeads] = useState([]);
    const [filters, setFilters] = useState({ status: 'all', owner: 'all', search: '' });
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');
    const [authErrors, setAuthErrors] = useState({});
    const [leadErrors, setLeadErrors] = useState({});
    const [users, setUsers] = useState([]);
    const [authForm, setAuthForm] = useState({ email: '', password: '', name: '' });
    const [noteDrafts, setNoteDrafts] = useState({});
    const [pagination, setPagination] = useState({ page: 1, limit: 2, total: 0, totalPages: 1 });

    const isAuthenticated = Boolean(token);

    const fetchJson = async (url, options = {}) => {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.headers || {})
        }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw data;
      return data;
    };

    // token-less fetch used by the public capture form (must not send Authorization)
    const fetchPublic = async (url, options = {}) => {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw data;
      return data;
    };

    const loadProfile = async () => {
      if (!token) return;
      try {
        const profile = await fetchJson(`${API_BASE}/auth/me`);
        setUser(profile.user);
      } catch (error) {
        setMessage(error.message);
        setToken('');
        localStorage.removeItem('dh-token');
      }
    };

    useEffect(() => {
      if (token) {
        loadProfile();
      }
    }, [token]);

    useEffect(() => {
      const handleHashChange = () => setPage(hashToPage(window.location.hash));
      window.addEventListener('hashchange', handleHashChange);
      handleHashChange();
      return () => window.removeEventListener('hashchange', handleHashChange);
    }, []);

    useEffect(() => {
      if (!isAuthenticated) {
        if (!['#public', '#login'].includes(window.location.hash)) window.location.hash = '#public';
        setPage(hashToPage(window.location.hash));
      } else {
        if (window.location.hash !== '#leads') window.location.hash = '#leads';
        setPage('leads');
      }
    }, [isAuthenticated]);

    useEffect(() => {
      const loadUsers = async () => {
        try {
          const data = await fetchJson(`${API_BASE}/users`);
          setUsers(data.users || []);
        } catch (e) {
          // ignore — non-admins will 403
        }
      };

      if (token && user?.role === 'admin' && page === 'leads') {
        loadUsers();
      }
      // expose loader so other handlers can call it if needed
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, user, page]);

    useEffect(() => {
      if (token && page === 'leads') {
        loadLeads();
      }
    }, [token, page, filters.status, filters.owner, filters.search, pagination.page]);

    useEffect(() => {
      setPagination((current) => ({ ...current, page: 1 }));
    }, [filters.status, filters.owner, filters.search]);

    // Clear transient notices when navigating between pages
    useEffect(() => {
      if (message) setMessage('');
    }, [page]);

    const loadLeads = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (filters.status !== 'all') params.set('status', filters.status);
        if (filters.owner !== 'all') params.set('assigned_to', filters.owner);
        if (filters.search.trim()) params.set('search', filters.search.trim());
        params.set('page', String(pagination.page));
        params.set('limit', String(pagination.limit));
        const data = await fetchJson(`${API_BASE}/leads?${params.toString()}`);
        setLeads(data.leads || []);
        setPagination((current) => ({ ...current, total: data.total || 0, totalPages: data.totalPages || 1 }));
      } catch (error) {
        setMessage(error.error || error.message || 'Failed to load leads');
      } finally {
        setLoading(false);
      }
    };

    const passwordStrengthRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>_\-+=[\]\\/;'`~]).{8,}$/;

    const handleAuthSubmit = async (event) => {
      event.preventDefault();
      setLoading(true);
      setAuthErrors({});

      const fieldErrors = {};
      if (authMode === 'register') {
        if (!authForm.name || authForm.name.trim().length < 2) fieldErrors.name = 'Name must be at least 2 characters';
        if (!authForm.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authForm.email)) fieldErrors.email = 'Email must be valid';
        if (!passwordStrengthRegex.test(authForm.password)) {
          fieldErrors.password = 'Password must be 8+ characters with an uppercase letter, a lowercase letter, a number, and a special character';
        }
      } else {
        if (!authForm.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authForm.email)) fieldErrors.email = 'Email must be valid';
        if (!authForm.password) fieldErrors.password = 'Password is required';
      }

      if (Object.keys(fieldErrors).length) {
        setAuthErrors(fieldErrors);
        setLoading(false);
        return;
      }
      try {
        const endpoint = authMode === 'login' ? `${API_BASE}/auth/login` : `${API_BASE}/auth/register`;
        const payload = authMode === 'login'
          ? { email: authForm.email, password: authForm.password }
          : { name: authForm.name, email: authForm.email, password: authForm.password, role: 'member' };
        const result = await fetchJson(endpoint, { method: 'POST', body: JSON.stringify(payload) });
        setToken(result.token);
        localStorage.setItem('dh-token', result.token);
        setMessage(authMode === 'login' ? 'Signed in' : 'Account created');
        window.location.hash = '#leads';
        setPage('leads');
      } catch (error) {
        if (error && error.errors) setAuthErrors(error.errors);
        else setMessage(error.error || error.message || 'Auth failed');
      } finally {
        setLoading(false);
      }
    };

    const handleCaptureSubmit = async (event) => {
      event.preventDefault();
      setLoading(true);
      setLeadErrors({});
      try {
        await fetchJson(`${API_BASE}/leads`, {
          method: 'POST',
          body: JSON.stringify(formData)
        });
        setMessage('Lead captured successfully');
        setFormData({ name: '', email: '', company: '', note: '' });
        await loadLeads();
      } catch (error) {
        if (error && error.errors) setLeadErrors(error.errors);
        else setMessage(error.error || error.message || 'Failed to capture lead');
      } finally {
        setLoading(false);
      }
    };

    const handlePublicCaptureSubmit = async (event) => {
      event.preventDefault();
      setLoading(true);
      setLeadErrors({});
      try {
        await fetchPublic(`${API_BASE}/leads`, {
          method: 'POST',
          body: JSON.stringify(formData)
        });
        setMessage('Thank you — your lead has been received');
        setFormData({ name: '', email: '', company: '', note: '' });
      } catch (error) {
        if (error && error.errors) setLeadErrors(error.errors);
        else setMessage(error.error || error.message || 'Failed to capture lead');
      } finally {
        setLoading(false);
      }
    };

    const statusOptions = ['new', 'contacted', 'qualified', 'won', 'lost'];

    const updateLeadStatus = async (leadId, status) => {
      try {
        const updated = await fetchJson(`${API_BASE}/leads/${leadId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status })
        });
        setLeads((current) => current.map((lead) => lead.id === leadId ? updated.lead : lead));
        setMessage('Lead status updated');
        await loadLeads();
      } catch (error) {
        setMessage(error.message);
      }
    };

    const addLeadNote = async (leadId) => {
      const messageText = (noteDrafts[leadId] || '').trim();
      if (!messageText) {
        setMessage('Note cannot be blank');
        return;
      }
      setLoading(true);
      try {
        const updated = await fetchJson(`${API_BASE}/leads/${leadId}/notes`, {
          method: 'POST',
          body: JSON.stringify({ message: messageText })
        });
        setLeads((current) => current.map((lead) => lead.id === leadId ? updated.lead : lead));
        setNoteDrafts((current) => ({ ...current, [leadId]: '' }));
        setMessage('Note added successfully');
      } catch (error) {
        setMessage(error.error || error.message || 'Failed to add note');
      } finally {
        setLoading(false);
      }
    };

    const owners = useMemo(() => {
      const ownerMap = new Map();
      users.forEach((u) => {
        ownerMap.set(u.id, { id: u.id, name: u.name });
      });
      leads.forEach((lead) => {
        if (lead.ownerId) {
          ownerMap.set(lead.ownerId, { id: lead.ownerId, name: lead.ownerName });
        }
      });
      return Array.from(ownerMap.values());
    }, [users, leads]);

    const assignOwner = async (leadId, ownerId) => {
      try {
        const assigned = await fetchJson(`${API_BASE}/leads/${leadId}/assign`, {
          method: 'PATCH',
          body: JSON.stringify({ ownerId })
        });
        setLeads((current) => current.map((lead) => lead.id === leadId ? assigned.lead : lead));
        setMessage('Owner assigned');
        // refresh leads and users to keep UI in sync
        try { await loadLeads(); } catch (e) { /* ignore */ }
        try { const data = await fetchJson(`${API_BASE}/users`); setUsers(data.users || []); } catch (e) { /* ignore */ }
      } catch (error) {
        setMessage(error.error || error.message || 'Failed to assign owner');
      }
    };

    return (
      <>
        <div className="app-shell">
          <header className="hero">
            <div>
              <h1>Lead platform for a small, fast-moving sales team.</h1>
              <p className="hero-copy">Capture new interest publicly, then manage every lead inside a secure workspace with role-aware permissions.</p>
            </div>
          </header>

          {message ? <div className="notice">{message}</div> : null}

          <main className="layout">
            {page === 'public' && !isAuthenticated ? (
              <section className="panel capture-panel">
                <h2>Public Lead capture</h2>
                <form onSubmit={handlePublicCaptureSubmit} className="stack">
                  <input placeholder="Name" value={formData.name} onChange={(event) => setFormData({ ...formData, name: event.target.value })} />
                  {leadErrors.name ? <div className="field-error">{leadErrors.name}</div> : null}
                  <input type="email" placeholder="Email" value={formData.email} onChange={(event) => setFormData({ ...formData, email: event.target.value })} />
                  {leadErrors.email ? <div className="field-error">{leadErrors.email}</div> : null}
                  <input placeholder="Company" value={formData.company} onChange={(event) => setFormData({ ...formData, company: event.target.value })} />
                  {leadErrors.company ? <div className="field-error">{leadErrors.company}</div> : null}
                  <textarea placeholder="What are you looking for?" value={formData.note} onChange={(event) => setFormData({ ...formData, note: event.target.value })} />
                  {leadErrors.note ? <div className="field-error">{leadErrors.note}</div> : null}
                  <button type="submit" disabled={loading}>{loading ? 'Saving…' : 'Capture lead'}</button>
                </form>
                <div className="public-actions">
                  <a href="#login">Team login</a>
                </div>
              </section>
            ) : null}

            {page === 'login' && !isAuthenticated ? (
              <section className="panel auth-panel">
                <div className="toggle-row">
                  <button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>Login</button>
                  <button className={authMode === 'register' ? 'active' : ''} onClick={() => setAuthMode('register')}>Register</button>
                </div>
                <form onSubmit={handleAuthSubmit} className="stack">
                  {authMode === 'register' ? (
                    <>
                      <input placeholder="Name" value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} required />
                      {authErrors.name ? <div className="field-error">{authErrors.name}</div> : null}
                    </>
                  ) : null}
                  <input type="email" placeholder="Email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} required />
                  {authErrors.email ? <div className="field-error">{authErrors.email}</div> : null}
                  <input type="password" placeholder="Password" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} required />
                  {authErrors.password ? <div className="field-error">{authErrors.password}</div> : null}
                  <button type="submit" disabled={loading}>{loading ? 'Working…' : authMode === 'login' ? 'Sign in' : 'Create account'}</button>
                </form>
                <div className="public-actions">
                  <a href="#public">Back to lead capture</a>
                </div>
              </section>
            ) : null}

            {page === 'leads' && isAuthenticated ? (
              <section className="panel capture-panel">
                <div className="capture-grid">
                  <div className="left-column">
                    <div className="account-header">
                      <div>
                        <p className="eyebrow">Authenticated workspace</p>
                        <h2>{user?.name || 'Sales workspace'}</h2>
                        <p>{user?.role === 'admin' ? 'Administrator' : 'Team member'} • {user?.email}</p>
                      </div>
                      <button onClick={() => { setToken(''); localStorage.removeItem('dh-token'); setUser(null); setLeads([]); setMessage(''); setPage('login'); window.location.hash = '#login'; }}>Logout</button>
                    </div>

                    <h2>Add a lead manually</h2>
                    <form onSubmit={handleCaptureSubmit} className="stack">
                      <input placeholder="Name" value={formData.name} onChange={(event) => setFormData({ ...formData, name: event.target.value })} />
                      {leadErrors.name ? <div className="field-error">{leadErrors.name}</div> : null}
                      <input type="email" placeholder="Email" value={formData.email} onChange={(event) => setFormData({ ...formData, email: event.target.value })} />
                      {leadErrors.email ? <div className="field-error">{leadErrors.email}</div> : null}
                      <input placeholder="Company" value={formData.company} onChange={(event) => setFormData({ ...formData, company: event.target.value })} />
                      {leadErrors.company ? <div className="field-error">{leadErrors.company}</div> : null}
                      <textarea placeholder="What are you looking for?" value={formData.note} onChange={(event) => setFormData({ ...formData, note: event.target.value })} />
                      {leadErrors.note ? <div className="field-error">{leadErrors.note}</div> : null}
                      <button type="submit" disabled={loading}>{loading ? 'Saving…' : 'Capture lead'}</button>
                    </form>

                  </div>

                  <div className="right-column">
                    <div className="filters sidebar-filters">
                      <input placeholder="Search by name, company, or note" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
                      <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
                        <option value="all">All statuses</option>
                        {statusOptions.map((status) => (
                          <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>
                        ))}
                      </select>
                      {user?.role === 'admin' ? (
                        <select value={filters.owner} onChange={(event) => setFilters({ ...filters, owner: event.target.value })}>
                          <option value="all">All owners</option>
                          {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
                        </select>
                      ) : null}
                    </div>
                    {loading ? <p>Loading leads…</p> : (
                      <div className="lead-list">
                        {leads.length === 0 ? <p>No leads yet.</p> : leads.map((lead) => (
                          <article key={lead.id} className="lead-card">
                            <div>
                              <h3>{lead.name}</h3>
                              <p>{lead.company}</p>
                              <p>{lead.email}</p>
                              <p className="muted">{lead.note}</p>
                            </div>
                            <div className="lead-meta">
                              <span className="pill">{lead.status.charAt(0).toUpperCase() + lead.status.slice(1)}</span>
                              <p>Owner: {lead.ownerName || 'Unassigned'}</p>
                              <p>Updated: {new Date(lead.updatedAt).toLocaleString()}</p>
                              <div className="history-block">
                                <strong>Notes</strong>
                                <ul>
                                  {(lead.notes || []).slice(-2).map((entry, index) => (
                                    <li key={`note-${entry.createdAt}-${index}`}>
                                      {entry.author ? <strong>{entry.author}: </strong> : null}{entry.message}
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              <div className="history-block activity-block">
                                <strong>Activity trail</strong>
                                <ul>
                                  {(lead.activity || []).slice().reverse().map((entry, index) => (
                                    <li key={`activity-${entry.createdAt}-${index}`}>
                                      <span className="activity-action">{entry.action}</span>
                                      <span className="activity-time"> — {new Date(entry.createdAt).toLocaleString()}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              {(user?.role === 'admin' || Number(lead.ownerId) === Number(user?.id)) ? (
                                <>
                                  <div className="status-actions">
                                    <label className="select-label">
                                      <span>Change status</span>
                                      <select value={lead.status} onChange={(e) => updateLeadStatus(lead.id, e.target.value)}>
                                        {statusOptions.map((status) => (
                                          <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>
                                        ))}
                                      </select>
                                    </label>
                                    {user?.role === 'admin' ? (
                                      <label className="select-label">
                                        <span>Assign owner</span>
                                        <select value={lead.ownerId != null ? String(lead.ownerId) : 'unassigned'} onChange={(e) => assignOwner(lead.id, Number(e.target.value))}>
                                          <option value="unassigned">Unassigned</option>
                                          {users.map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
                                        </select>
                                      </label>
                                    ) : null}
                                  </div>
                                  <div className="note-entry">
                                    <textarea
                                      rows={2}
                                      placeholder="Add a note for this lead"
                                      value={noteDrafts[lead.id] || ''}
                                      onChange={(event) => setNoteDrafts((current) => ({ ...current, [lead.id]: event.target.value }))}
                                    />
                                    <button type="button" onClick={() => addLeadNote(lead.id)} disabled={loading || !(noteDrafts[lead.id] || '').trim()}>
                                      Add note
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <p className="muted">
                                  {user?.role === 'admin' ? null : 'This lead is not assigned to you.'}
                                </p>
                              )}
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                    {pagination.totalPages > 1 ? (
                      <div className="pagination-controls">
                        <button disabled={pagination.page <= 1} onClick={() => setPagination((c) => ({ ...c, page: c.page - 1 }))}>
                          Previous
                        </button>
                        <span>Page {pagination.page} of {pagination.totalPages} ({pagination.total} leads)</span>
                        <button disabled={pagination.page >= pagination.totalPages} onClick={() => setPagination((c) => ({ ...c, page: c.page + 1 }))}>
                          Next
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </section>
            ) : null}
          </main>
          <footer className="footer">
            <a href="https://digitalheroesco.com" target="_blank" rel="noopener noreferrer">Built for Digital Heroes Training Task</a>
          </footer>
        </div>
      </>
    );
  }

  export default App;