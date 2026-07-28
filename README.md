# Digital Heroes Lead Platform

A polished full-stack lead management experience for a small sales team.

## What is included
- Public lead capture form
- Authenticated workspace with admin and member roles
- Enforced server-side permissions for admins and members
- Lead lifecycle management with status updates, owner assignment, notes, and activity trail
- JSON API with pagination, filtering, search, and status codes
- Automated tests for auth and core workflows

## Demo credentials
| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@digitalheroes.co | admin123 |
| Member | member@digitalheroes.co | member123 |

## Permissions matrix
| Action | Public | Member | Admin |
| --- | --- | --- | --- |
| View public capture form | ✅ | ✅ | ✅ |
| Submit public lead | ✅ | ✅ | ✅ |
| View leads list | ❌ | ✅ (own leads only) | ✅ |
| View lead details | ❌ | ✅ (own leads only) | ✅ |
| Update lead status | ❌ | ✅ (own leads only) | ✅ |
| Assign lead owner | ❌ | ❌ | ✅ |
| Add note to lead | ❌ | ✅ (own leads only) | ✅ |
| View all users | ❌ | ❌ | ✅ |

## Data model
- **User**
  - `id`: number
  - `name`: string
  - `email`: string
  - `password`: hashed string
  - `role`: `'admin' | 'member'`
- **Lead**
  - `id`: number
  - `name`: string
  - `email`: string
  - `company`: string
  - `note`: string
  - `status`: `'new' | 'contacted' | 'qualified' | 'won' | 'lost'`
  - `ownerId`: number | null
  - `ownerName`: string | null
  - `notes`: Note[]
  - `activity`: Activity[]
  - `createdAt`: string
  - `updatedAt`: string
- **Note** (embedded)
  - `message`: string
  - `author`: string
  - `createdAt`: string
- **Activity** (embedded)
  - `action`: string
  - `createdAt`: string

## Local development
1. Install dependencies: npm install
2. Start the app: npm run dev
3. Open http://localhost:5000

### Persistence
- The server persists users to `data/users.json` and leads to `data/leads.json` during normal development.
- In `NODE_ENV=test`, persistence is disabled so automated tests run with isolated in-memory state.
- This means created leads and users survive server restarts in development, making the app closer to a real lead platform.

### Status pipeline
- The lead status pipeline is: `new → contacted → qualified → won/lost`.
- Any status may transition to any other status; this is intentional to reflect real sales workflows rather than a strict linear funnel.

## API documentation
### Auth
- POST /api/auth/register
  - Creates a user account
  - Validates name, email, and password
  - Returns 201 on success, 400 for invalid input, 409 for duplicates
- POST /api/auth/login
  - Authenticates an existing user and returns a JWT
  - Returns 200 on success, 400 for malformed input, 401 for invalid credentials
- GET /api/auth/me
  - Returns the authenticated user profile
  - Returns 401 for missing or invalid tokens

### Leads
- POST /api/leads
  - Creates a new lead from the public form
  - Validates name, email, company, and note
  - Returns 201 on success and 400 for invalid input
  - Behavior note: this endpoint is public (no authentication required). If the request includes a valid Bearer token belonging to a `member`, the lead will be auto-assigned to that member. Admins and anonymous requests create unassigned leads.
- GET /api/leads?page=1&limit=10&status=qualified&owner=Admin%20User&search=acme
  - Returns leads with pagination, status filtering, owner filtering, and search
  - Returns 200 on success and 401 for unauthenticated access
- PATCH /api/leads/:id/assign
  - Assigns an owner to a lead; only admins can do this
  - Returns 200 on success, 403 for forbidden access, 404 for unknown leads
- PATCH /api/leads/:id/status
  - Updates the lead stage in the pipeline; only admins or the assigned owner can do this
  - Returns 200 on success, 400 for invalid states, 403 for forbidden access, 404 for unknown leads
- POST /api/leads/:id/notes
  - Adds a user-authored note to a lead
  - Only the assigned owner or an admin may add notes
  - Returns 201 on success, 400 for missing message, 403 for forbidden access, 404 for unknown leads

## Testing
Run: npm test

### Test report
- Automated tests (auth + core workflows): **8 passing** (verified locally).
- Run the full test suite with:

```
npm test
```

### How the website works (flow)
- Public capture: Visitors may submit the public lead form from the `public` page. Submissions create a lead record persisted to `data/leads.json` during development.
- Optional auth: If a logged-in `member` submits a lead, the server will auto-assign that member as the lead owner. Anonymous and admin submissions remain unassigned.
- Authenticated workspace: Team members and admins sign in from the `login` page to reach the protected `leads` workspace.
- Lead list & detail: The workspace shows paginated leads, with filters for status, owner, and search. Members see leads assigned to them; admins see all leads.
- Owner assignment & status: Admins can assign owners. Admins and the assigned owner can change lead status.
- Notes & activity: Owners and admins may add notes; each note becomes part of the lead's activity trail. Notes are displayed in the lead card and persisted with the lead.
- Persistence: In normal development mode the server writes `data/users.json` and `data/leads.json`. In `NODE_ENV=test` persistence is disabled so tests run with fresh in-memory state.

### Credentials file
- Demo credentials are also available in the repository: [credentials.txt](credentials.txt). Use these for quick manual testing of admin and member flows.


## Deployment
Live app: https://digital-heroes-lead-platform-e0r1.onrender.com/

**Notes on the free-tier deployment:**
- The instance spins down after ~15 minutes of inactivity. The first request after idle may take 20–30 seconds while it wakes up — this is a free-tier limitation, not an app bug.
- Persistence (`data/users.json`, `data/leads.json`) uses the local filesystem, which is ephemeral on Render's free tier — data resets whenever the service is redeployed (a new build/push). It does *not* reset from normal idle spin-down/wake-up, only from an actual redeploy. If your browser holds a login token from before a redeploy, you may see a brief error on load — logging in again resolves it immediately. A production deployment would use a managed database (e.g. Postgres or MongoDB Atlas) instead.