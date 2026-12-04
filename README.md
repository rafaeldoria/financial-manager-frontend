# Financial Manager Frontend

The React SPA provides the browser interface. The starter calls the API health endpoint and displays the API and MySQL connection status.

## Stack and layout

The frontend uses React 19, JavaScript with JSX, Vite, Tailwind CSS, npm, and Oxlint. The locked toolchain requires Node.js `^20.19.0 || >=22.12.0`.

- `src/main.jsx` mounts the app, and `src/App.jsx` implements the health screen.
- `src/index.css` defines the shared Tailwind theme. `src/layouts/` and `src/components/` hold reusable layouts and form controls.
- `src/` holds application styles and imported assets. `public/` holds static assets.
- [`vite.config.js`](vite.config.js) configures the development server and API proxy.

## Environment

Both variables are optional with the default local setup.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Browser-facing API path or URL for the health screen. Defaults to `/api`, as shown in [`.env.example`](.env.example). Vite exposes this value to browser code. |
| `API_PROXY_TARGET` | Set in the Vite process environment to override the development proxy target. Defaults to `http://127.0.0.1:8000`. The project Compose configuration supplies `http://backend:8000`. |

## Commands

Run these commands from the frontend directory.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile. |
| `npm run dev` | Start the Vite development server on port `5173`. |
| `npm run build` | Generate the production build. |
| `npm run preview` | Serve the built frontend locally after a build. |
| `npm run lint` | Run Oxlint. |

Oxlint is pinned to `1.94.0` for compatibility with the local x86-64 CPU, which lacks BMI2. The Linux x64 build of `1.95.0` fails with `Illegal instruction` on this CPU, and `1.96.0` also fails at startup. Verify lint on the affected CPU before updating Oxlint.

There is no automated test script. Use the health screen to check loading, success, and request failure in the browser.

## Local foundation preview

Run `npm ci` and `npm run dev`, then open <http://localhost:5173/foundation>. The overview shows the authenticated layout with example figures. Use the navigation to open the sign-in and registration layout examples. Use the **Example state** selector to inspect the field error, form error, pending, and success states.

The preview is available on the Vite development server. It uses local examples and requires no running backend or account. The health screen remains available at <http://localhost:5173/>.

## Registration

With the Laravel backend running and its migrations applied, open <http://localhost:5173/register>. Vite proxies both `/sanctum/csrf-cookie` and `/api/register` to Laravel on the same browser origin.
