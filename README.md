# bravo20-sim
Bravo 2.0 Simulator

## Access

The simulator is for HRX staff. Two things are required to open it:

1. The shared HRX sign-in (the cookie set by hub.hrxops.com, shared across hrxops.com).
2. The **Bravo Simulator** tool switched on for that person in the HRX Hub.

`middleware.js` checks both on Vercel before any file is served, so the check cannot be
skipped by requesting the app's files directly. Signed-out visitors are sent to the hub
sign-in and returned here afterwards; signed-in people without the tool get a short
"no access" page. Access decisions are remembered for one minute per session.

Live at https://bravo.hrxops.com — the old `*.vercel.app` addresses are not public.
