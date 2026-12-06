# UniPulse frontend

React + Vite campus events interface. All API requests go to `https://campus-34m4.onrender.com`; this app does not use the local `backend/` folder.

## Run locally

```sh
npm install
npm run dev
```

## Deploy to Vercel

Import the repository in Vercel and set **Root Directory** to `frontend`. Vercel detects Vite automatically. Use `npm run build` as the build command and `dist` as the output directory if those fields are not filled automatically. No environment variables are required: the API URL is configured in the frontend and points to the Render service.

The included `vercel.json` sends app routes to the SPA entry point so direct links and refreshes resolve correctly.

The app has no sign-in or authorization flow. The user ID field is used as the `user_id` query/body value expected by the registrations API.

## API routes used

- `GET /api/events`
- `GET /api/events/{id}`
- `POST /api/registrations`
- `GET /api/me/registrations?user_id={id}`
- `GET /api/events/{id}/registrations`

The API does not provide an event creation route, so Organizer Studio filters existing events by `organizer_id` and opens attendee lists instead of creating events.
