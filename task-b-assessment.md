# Task B Assessment

## What I would fix first
1. Move business logic out of route handlers and into service modules.
2. Replace in-memory storage with a real persistence layer and environment-based secrets.
3. Add authentication/authorization tests and CI checks before any broader feature work.

## Risk of leaving issues in place
- Keeping business logic in routes will make changes risky and harder to test.
- Hard-coded secrets and in-memory state threaten reliability and security.
- Missing tests increase the chance of regressions in a live customer-facing product.

## Migration plan
- Week 1: extract validation and lead workflow logic, add tests, and introduce environment variables.
- Month 1: add a database, audit trail, and role-aware permissions in a backward-compatible API layer.
- Quarter 1: migrate to a full service-oriented architecture with monitoring, deployment automation, and stronger access control.

## Concrete refactor example
Before:
```js
app.post('/api/leads', (req, res) => {
  const { name, email, company, note } = req.body;
  const lead = { id: nextLeadId++, name, email, company, note, status: 'new' };
  leads.push(lead);
  res.status(201).json({ lead });
});
```

After:
```js
export function createLead(input) {
  validateLead(input);
  return { id: nextLeadId++, ...input, status: 'new', createdAt: new Date().toISOString() };
}
```

## Engineering standards I would introduce
- Use service layers for business rules.
- Enforce role-based permissions on both server and client.
- Require tests for every critical flow and review them in CI.
- Keep secrets in environment variables and never commit them.

## Adoption approach
I would introduce standards through small, visible wins: a starter checklist, lightweight PR templates, and one shared example of a well-structured feature so the team can copy the pattern rather than feel forced into a heavy rewrite.
