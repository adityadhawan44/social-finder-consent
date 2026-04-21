# Social Finder via Consent

A privacy-first MVP for requesting social profiles from a phone number owner only after explicit approval.

## What this includes

- A responsive landing page and product website
- A requester workflow with demo OTP verification
- A request dashboard with live request status
- A consent portal that the target can open via a secure tokenized link
- A zero-dependency Node.js backend with JSON persistence

## Run locally

```bash
npm start
```

Then open [http://localhost:3000](http://localhost:3000).

## Deploy on Render

This repo is ready for Render as a web service.

1. Connect the GitHub repository `adityadhawan44/social-finder-consent` to Render.
2. Choose the included `render.yaml` blueprint or create a new Web Service from the repo.
3. Render will run:
   - Build command: `npm install`
   - Start command: `npm start`
4. Health check path: `/api/health`

No environment variables are required for this MVP.

## Demo flow

1. Enter requester details and send an OTP.
2. Use the demo OTP shown in the UI to verify.
3. Create a request for a target phone number.
4. Copy the generated consent link.
5. Open that link in a new tab to simulate the target experience.
6. Complete target OTP verification and choose the profiles to share.

## API endpoints

- `GET /api/health`
- `GET /api/requests`
- `POST /api/requester/send-otp`
- `POST /api/requester/verify-otp`
- `POST /api/requests`
- `GET /api/consent/:token`
- `POST /api/consent/:token/send-otp`
- `POST /api/consent/:token/verify-otp`
- `POST /api/consent/:token/decision`

## Notes

This is a product MVP and demo environment, not a production-ready compliance implementation. It is designed to demonstrate the consent-first flow, system shape, and UI direction.
