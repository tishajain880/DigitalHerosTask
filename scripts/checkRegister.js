import request from 'supertest';
import app from '../server/index.js';

(async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email: 'test-user@example.com', password: 'secret123' });
  console.log('status', res.status);
  console.log('body', res.body);
})();