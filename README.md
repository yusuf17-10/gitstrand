# GigStrand

A small web app for local short jobs. Individuals and businesses can post a gig, and nearby workers can apply. The earliest applicant is first in line, and the hirer approves that person.

Individual hirers can post personal tasks such as home moves. Business type is free text, so hirers are not limited to a fixed shop category.

Job posters can list requirements on each job. Workers can optionally upload up to 3 PDF, JPG, or PNG documents (4 MB each); only the applicant and that job's poster can download them during review.

Payment happens offline. The app only shows the amount.

## Stack

MongoDB, Express, React (Vite), and Node.js. Phone and password auth uses bcrypt and a JWT. Signup codes are emailed with Nodemailer and Gmail. Job location uses the browser Geolocation API and a MongoDB `2dsphere` index. Input is checked with Zod.

## Setup

1. Install [MongoDB Community Server](https://www.mongodb.com/try/download/community) and start it on `mongodb://127.0.0.1:27017`.
2. From this folder:

```bash
copy server\.env.example server\.env
npm install
npm install --prefix server
npm install --prefix client
npm run seed
npm run dev
```

3. Open http://localhost:5173. The API listens on http://localhost:5000.

`server/.env` keys: `MONGO_URI`, `JWT_SECRET`, `PORT`, `CLIENT_URL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`.

The last two send signup codes. `GMAIL_APP_PASSWORD` is a [Google App Password](https://myaccount.google.com/apppasswords), not the normal account password, and needs 2-Step Verification. When deploying on Vercel, add both to the project's environment variables.

## Demo accounts

Password for every seeded account: `password123`

| Phone | Role | Who |
|---|---|---|
| 9000000001 | owner | Asha Provisions (business) |
| 9000000002 | owner | Bilal Bakes (business) |
| 9000000011 | worker | Meera Nair |
| 9000000012 | worker | Ravi Das |
| 9000000013 | worker | Neha Shah |

Seeded jobs sit around Bengaluru (`12.9716, 77.5946`). Four are inside 5 km. "Festival stall helper" is about 9 km north, so it stays out of the default feed. To see them in the browser, set the browser location to that point (Chrome: Sensors → Location). Posting a job uses your real browser location, so two people in the same place can also try the flow without the seed map.

`npm run seed` clears users, jobs, and applications in the `extra-hands` database, then inserts 2 owners, 3 workers, and 5 jobs.

## Tests

```bash
npm test
```

API tests use Jest, Supertest, and an in-memory MongoDB. A local database is not required for tests. They cover the acceptance cases: the 5 km feed, earliest-applicant approval, reject-then-next, phone sharing only after approval, duplicate apply (`409`), one winner when two approvals race, and `403` when a worker calls an owner route.

## Screens

- Register with an emailed code and a role choice, then log in with phone and password
- Owner: My jobs, Post job, job detail with the applicant queue
- Worker: Nearby jobs, job detail with Apply, My applications
- Nearby job cards and job details include a pin that opens the location in Google Maps in a new tab.

Lists have loading, empty, and error states. If location permission is denied, the screen shows a message and a Retry button. Application status refreshes every 15 seconds.

## API

All routes are under `/api`. Errors are `{ "error": "message" }` with status 400, 401, 403, 404, 409, 429 (too many tries or resends), or 502 (email could not be sent). Passwords and signup codes are never returned.

| Method | Path | Role |
|---|---|---|
| POST | `/auth/send-otp` | public |
| POST | `/auth/register` | public |
| POST | `/auth/login` | public |
| GET | `/auth/me` | any |
| POST | `/jobs` | owner |
| GET | `/jobs/mine` | owner |
| GET | `/jobs/nearby?lat&lng&radiusKm=5` | worker |
| GET | `/jobs/:id` | any |
| PATCH | `/jobs/:id/cancel` | owner |
| PATCH | `/jobs/:id/complete` | owner |
| POST | `/jobs/:id/apply` | worker |
| GET | `/jobs/:id/applications` | owner |
| GET | `/applications/:id/documents/:documentId` | applicant or job owner |
| PATCH | `/applications/:id/approve` | owner |
| PATCH | `/applications/:id/reject` | owner |
| PATCH | `/applications/:id/withdraw` | worker |
| GET | `/applications/mine` | worker |

## Rules that matter

- Signup needs a 6-digit code sent to the user's email. A code lasts 10 minutes, works once, allows 5 wrong tries, and can be resent after 60 seconds. Only a hash of it is stored.
- Each email can have one account. Accounts created before email verification have no email and still work.
- One job, one worker. Pending applications are ordered by `appliedAt`, earliest first.
- The owner can approve or reject only the earliest pending application.
- Approval sets the job to `filled` only if it is still `open` (`findOneAndUpdate`) and rejects every other pending application.
- Workers can apply only to open jobs whose start time is still in the future. A second apply returns 409.
- Expired open jobs are hidden from the feed and cannot be approved.
- A worker cannot be approved for two jobs whose times overlap.
- Phone numbers are shared only after approval.
- A job can be marked completed only when it is filled and the start time has passed. Cancel is allowed for open or filled jobs.

Out of scope: online payments, chat, ratings, notifications, embedded maps or map APIs, an admin panel, ID checks, and more than one worker per job.
