# Architecture

## Runtime

- React + TypeScript UI, bundled by Vite.
- Browser Web Speech API for speech recognition where available.
- `window.speechSynthesis` for spoken responses.
- Browser `localStorage` for customers, transactions, restock items and language preference.
- WhatsApp `wa.me` links for user-reviewed reminder/supplier handoff.

## Main domain entities

- Customer: id, name, phone, outstanding balance, last payment date, delay history and preferred language.
- Transaction: id, customer id, credit/payment type, amount, note, date, optional promised date, source and undo state.
- Restock item: id, item name, quantity and completion state.

## Financial write flow

1. Speech or typed command is parsed into an intent.
2. Customer, amount and due date are presented in a confirmation card.
3. The owner confirms verbally or with the explicit save button.
4. A transaction is appended and the customer's balance is updated.
5. Undo marks the last transaction as reversed and compensates the balance.

All sample data is local to the browser profile. Clearing browser storage clears the local data unless the owner exported a backup.

## Production evolution

For production, move financial writes behind an authenticated backend with database transactions and immutable audit events. Keep the voice UI as a client, but never trust client-calculated balances as the system of record. Add a proper speech provider/fallback only after field tests, and integrate messaging providers with consent, delivery receipts and opt-out handling.
