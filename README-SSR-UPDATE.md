# Brahmani Milk Dairy — SSR Clean UI Update

This update keeps the existing React + Vite + Electron + Firebase application and its dairy data modules. It does not intentionally change database schemas, Firebase configuration, purchase/sale calculations, or report data handling.

## UI updates
- Uses a compact navy-blue and white application header.
- Keeps navigation in one horizontal row with dropdown groups; no left sidebar is used by the main application shell.
- Uses a small droplet brand mark instead of a large decorative logo.
- Keeps the dashboard uncluttered with three summary cards and a recent-entry table.
- Makes the milk purchase/sale header navigation stay on one line and scroll horizontally on narrow screens.
- Keeps existing Master, Purchase, Sell, Payment, Reports, More, Settings and Exit destinations.

## Build on Windows
1. Extract the project ZIP.
2. Open the extracted project folder in PowerShell or Command Prompt.
3. Run `npm install`.
4. Run `npm run lint` and `npm run build`.
5. To create the Windows installer, run `npm run electron:build` or double-click `BUILD_WINDOWS_EXE.bat`.

## Important data and configuration note
- Keep your existing Firebase project configuration and local database backups safe.
- Do not upload a real `.env` file or private credentials to a public GitHub repository.
- This archive contains `.env.example`, not a production `.env` file.

## Verification status
The source archive was inspected and its ZIP integrity was checked. Dependency installation did not finish in the preparation environment, so TypeScript lint and Vite production build could not be verified here. Run the build steps above before replacing the installed Windows application.
