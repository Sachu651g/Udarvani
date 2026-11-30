# Udarwani — Voice-first Udhaar Ledger

A mobile-first hackathon prototype for Indian kirana and neighbourhood retail shops. The app uses INR (₹), local browser storage, and the browser Web Speech API where supported.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the localhost URL printed by Vite (normally http://localhost:5173). Use Chrome or Edge and allow microphone access for speech recognition. Speech recognition availability and language quality depend on the browser/device and may require internet access.

## Open in Antigravity

1. Extract `Udarwani-Hackathon-Prototype.zip`.
2. In Antigravity, choose **Open Folder** and select the extracted `udarwani` folder.
3. Open the integrated terminal and run:

```bash
npm install
npm run dev
```

4. Open the localhost URL shown in the terminal.

You can also paste this instruction into Antigravity:

> Inspect this existing Udarwani React + TypeScript + Vite project. Preserve its features and INR currency formatting. Install dependencies, run the development server, fix any build/runtime errors, and verify the dedicated Voice Assistant screen and its interactions. Do not replace the app with a static mockup.

## Voice assistant

- Overview contains a compact voice panel and a link to the dedicated Voice Assistant screen.
- The dedicated screen has a large microphone control, listening animation, speech transcript, language selector, sample phrases, text fallback, and transaction confirmation.
- Supported language choices: Hindi, Kannada, Marathi and English. Actual speech recognition depends on browser support.

## Included modules

Overview, dedicated Voice Assistant, Customers, Hisaab Ledger, Credit Advisor, Reminders, Restock List and Settings.

## Demo limitations

- Data is stored in this browser's localStorage; it does not sync between devices.
- WhatsApp actions prepare a message for the shop owner to review and send. They are not automated delivery.
- UPI details are demo placeholders and must be replaced before any real use.
- Voice-call reminders are playback simulations, not real phone calls.
- This is a hackathon prototype, not a production financial service. Verify every transaction before relying on records.

## One-Command Docker Startup

```bash
docker compose up --build
```

- **Frontend:** http://localhost:5174
- **AI Backend (FastAPI):** http://localhost:8000/docs
