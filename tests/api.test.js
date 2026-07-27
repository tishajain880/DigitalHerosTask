  import test from 'node:test';
  import assert from 'node:assert/strict';
  import request from 'supertest';
  import app from '../server/index.js';

  test('register and login grant access to protected routes', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Test User', email: 'test-user@example.com', password: 'Secret123!' });

    assert.equal(registerResponse.status, 201);
    assert.ok(registerResponse.body.token);

    const meResponse = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${registerResponse.body.token}`);

    assert.equal(meResponse.status, 200);
    assert.equal(meResponse.body.user.email, 'test-user@example.com');
  });

  test('public lead capture works without auth and members can update their own lead', async () => {
    const createResponse = await request(app)
      .post('/api/leads')
      .send({ name: 'Ada', email: 'ada@example.com', company: 'Acme', note: 'Need a demo' });

    assert.equal(createResponse.status, 201);
    assert.equal(createResponse.body.lead.status, 'new');
    assert.equal(createResponse.body.lead.ownerId, null);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@digitalheroes.co', password: 'admin123' });

    const assignResponse = await request(app)
      .patch(`/api/leads/${createResponse.body.lead.id}/assign`)
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ ownerId: 2 });

    assert.equal(assignResponse.status, 200);
    assert.equal(assignResponse.body.lead.ownerName, 'Member User');

    const memberLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@digitalheroes.co', password: 'member123' });

    const updateResponse = await request(app)
      .patch(`/api/leads/${createResponse.body.lead.id}/status`)
      .set('Authorization', `Bearer ${memberLogin.body.token}`)
      .send({ status: 'qualified' });

    assert.equal(updateResponse.status, 200);
    assert.equal(updateResponse.body.lead.status, 'qualified');
  });

  test('members can add note to their own lead and note is persisted', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@digitalheroes.co', password: 'admin123' });

    const createResponse = await request(app)
      .post('/api/leads')
      .send({ name: 'Frank', email: 'frank@example.com', company: 'Gamma', note: 'Looking for pricing' });

    assert.equal(createResponse.status, 201);

    const assignResponse = await request(app)
      .patch(`/api/leads/${createResponse.body.lead.id}/assign`)
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ ownerId: 2 });

    assert.equal(assignResponse.status, 200);

    const memberLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@digitalheroes.co', password: 'member123' });

    const noteResponse = await request(app)
      .post(`/api/leads/${createResponse.body.lead.id}/notes`)
      .set('Authorization', `Bearer ${memberLogin.body.token}`)
      .send({ message: 'Called and left voicemail' });

    assert.equal(noteResponse.status, 201);
    assert.ok(Array.isArray(noteResponse.body.lead.notes));
    assert.ok(noteResponse.body.lead.notes.some((note) => note.message === 'Called and left voicemail'));
  });

  test('member cannot change status of a lead not assigned to them', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@digitalheroes.co', password: 'admin123' });

    const createResponse = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ name: 'Grace', email: 'grace@example.com', company: 'Northwind', note: 'Price quote' });

    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@digitalheroes.co', password: 'member123' });

    const updateResponse = await request(app)
      .patch(`/api/leads/${createResponse.body.lead.id}/status`)
      .set('Authorization', `Bearer ${loginResponse.body.token}`)
      .send({ status: 'qualified' });

    assert.equal(updateResponse.status, 403);
  });

  test('leads list supports pagination', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@digitalheroes.co', password: 'admin123' });

    for (let i = 0; i < 3; i++) {
      await request(app)
        .post('/api/leads')
        .send({ name: `Lead ${i}`, email: `lead${i}@example.com`, company: 'PagCo', note: 'test' });
    }

    const response = await request(app)
      .get('/api/leads?page=1&limit=2')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.leads.length, 2);
    assert.equal(response.body.limit, 2);
    assert.ok(response.body.total >= 3);
  });

  test('member cannot access another member lead by id', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@digitalheroes.co', password: 'admin123' });

    const createResponse = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ name: 'Jordan', email: 'jordan@example.com', company: 'Acme', note: 'Needs a quote' });

    const newMemberResponse = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Other Member', email: 'other-member@example.com', password: 'OtherMem1!' });

    const otherMemberToken = newMemberResponse.body.token;

    const accessResponse = await request(app)
      .get(`/api/leads/${createResponse.body.lead.id}`)
      .set('Authorization', `Bearer ${otherMemberToken}`);

    assert.equal(accessResponse.status, 403);
  });

  test('register rejects malformed input and admins can assign owners', async () => {
    const invalidResponse = await request(app)
      .post('/api/auth/register')
      .send({ name: '   ', email: 'not-an-email', password: 'sh' });

    assert.equal(invalidResponse.status, 400);

    const adminLoginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@digitalheroes.co', password: 'admin123' });

    const createResponse = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminLoginResponse.body.token}`)
      .send({ name: 'Drew', email: 'drew@example.com', company: 'Northwind', note: 'Needs follow-up' });

    const assignmentResponse = await request(app)
      .patch(`/api/leads/${createResponse.body.lead.id}/assign`)
      .set('Authorization', `Bearer ${adminLoginResponse.body.token}`)
      .send({ ownerId: 2 });

    assert.equal(assignmentResponse.status, 200);
    assert.equal(assignmentResponse.body.lead.ownerName, 'Member User');
  });

  test('admin users list includes newly registered user', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Temp User', email: 'temp-user@example.com', password: 'TempUser1!' });
    assert.equal(reg.status, 201);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@digitalheroes.co', password: 'admin123' });

    const usersResponse = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);

    assert.equal(usersResponse.status, 200);
    const found = (usersResponse.body.users || []).some((u) => u.email === 'temp-user@example.com');
    assert.ok(found, 'newly registered user should appear in admin users list');
  });
