# Financial Manager Frontend

The React SPA provides the browser interface. It calls the Laravel API on its own origin with Sanctum session cookies and CSRF protection.

## Stack and layout

The frontend uses React 19, JavaScript with JSX, Vite, Tailwind CSS, npm, Oxlint, and Vitest with React Testing Library. The locked toolchain requires Node.js `^20.19.0 || >=22.12.0`.

- `src/main.jsx` mounts the page chosen by `src/routes.js`, one lazily loaded chunk per page.
- `src/api/` holds the API client (`client.js`: CSRF, status handling, `Retry-After`, failure messages), the repeatable reads (`read.js`), the page and write hooks (`hooks.js`), and the projection preparation (`projection.js`). Pages never call `fetch` directly.
- Reads (`GET` and the CSRF cookie) are tried three times on a network failure, a 15-second timeout, 502, 503, or 504, waiting 1 and then 3 seconds. Writes are never retried; a write sent without a usable answer is reported as unconfirmed.
- `src/finance/` holds money, date, and time zone formatting.
- `src/index.css` defines the shared Tailwind theme. `src/layouts/` and `src/components/` hold reusable layouts and form controls.
- `src/` holds application styles and imported assets. `public/` holds static assets.
- [`vite.config.js`](vite.config.js) configures the development server and API proxy.

## Environment

The SPA reads no environment variable at runtime. It always calls `/api` and `/sanctum/csrf-cookie` on its own origin.

| Variable | Purpose |
| --- | --- |
| `API_PROXY_TARGET` | Set in the Vite process environment to override the development proxy target. Defaults to `http://127.0.0.1:8000`. The project Compose configuration supplies `http://backend:8000`. |

In production the web server must serve the SPA and proxy `/api` and `/sanctum` to Laravel on one origin, and answer every SPA route with `index.html`. On Vercel, [`vercel.json`](vercel.json) does this. The `/api` route adds the `ORIGIN_SECRET` environment variable as the `x-origin-secret` request header, so the backend can accept the visitor address Vercel reports. Redeploy after changing the variable.

## Commands

Run these commands from the frontend directory.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile. |
| `npm run dev` | Start the Vite development server on port `5173`. |
| `npm run build` | Generate the production build. |
| `npm run preview` | Serve the built frontend locally after a build. |
| `npm run lint` | Run Oxlint. |
| `npm test` | Run the Vitest suite once. |

Oxlint is pinned to `1.94.0` for compatibility with the local x86-64 CPU, which lacks BMI2. The Linux x64 build of `1.95.0` fails with `Illegal instruction` on this CPU, and `1.96.0` also fails at startup. Verify lint on the affected CPU before updating Oxlint.

## Tests

`npm test` runs Vitest with React Testing Library in jsdom. Tests sit next to the code as `*.test.js` and `*.test.jsx`. `src/test/fakeApi.js` replaces `fetch` with a recorded fake of the Laravel API, so tests assert the requests the SPA sends and how it reacts to each documented answer. Expected values come from the [backend README](../backend/README.md) contracts, not from the current output of the code. The suite runs in the CI workflow. Playwright checks stay local and outside CI.

## Local foundation preview

Run `npm ci` and `npm run dev`, then open <http://localhost:5173/foundation>. The overview shows the authenticated layout with example figures. Use the navigation to open the sign-in and registration layout examples. Use the **Example state** selector to inspect the field error, form error, pending, and success states.

The preview is available on the Vite development server. It uses local examples and requires no running backend or account.

## Account

The **Account** menu item opens `/account`: the signed-in email and the optional profile form (`GET` and `PATCH /api/profile`, see the [backend contract](../backend/README.md#profile)). Only changed fields are sent, and an emptied field is sent as `null`. A signed-in user who opens `/login` is sent to `/account`.

## Expense list

`/expenses` filters `GET /api/expenses` and picks its page size with a `GET` form, so both live in the address (see the [backend contract](../backend/README.md#expense-list)). The SPA asks for 25 per page by default. [`PageSizeSelect`](src/components/PageSizeSelect.jsx) is the shared `per_page` control. `/income` has neither.

## Registration

With the Laravel backend running and its migrations applied, open <http://localhost:5173/register>. Vite proxies both `/sanctum/csrf-cookie` and `/api/register` to Laravel on the same browser origin.
