# Requirement coverage and acceptance checklist

The following maps the supplied Round 2 prompt to the implementation.

| Prompt requirement | Implementation | Validation |
|---|---|---|
| Large mic and “Bolo, main likh lunga” home | Home voice banner and mic | Open Home on desktop/mobile |
| Hindi, Kannada, Marathi, English | Language selector drives Web Speech API and speech synthesis locale | Test on a browser/device with the selected language installed/supported |
| Mixed Hindi/Hinglish and number words | Local parser includes common English/Hindi/Hinglish number tokens | Try `Ramesh ne do sau pachaas ka samaan liya` |
| Extract customer, amount and promised date | Parser plus confirmation card | Speak/type a customer, amount and weekday |
| Confirm aloud before saving | Speech synthesis and explicit Haan, save entry | Confirm transaction appears in ledger |
| Nahi/badlo and field correction | Editable customer/amount/date fields; voice amount/date correction | Change amount to `amount 350`, then confirm |
| Balance questions | Customer lookup and spoken/displayed balance | Ask `Ramesh ka kitna baaki hai?` |
| Record payment with confirm-back | Payment intent parser and same confirmation card | Try `Ramesh ne sau rupaye diye` |
| Due-date reminder and UPI pay link | Overdue view; prefilled WhatsApp reminder with demo UPI URI | Prepare reminder and inspect message; replace demo UPI ID before real use |
| Credit advisor | Rules based on recorded delays, outstanding amount and history sufficiency | Open Credit advisor and play a customer's assessment |
| Evening summary | Today totals and spoken summary | Use Listen to summary or say `aaj ka hisaab` |
| Voice-call reminder simulation | Local spoken preview; no call is placed | Play preview |
| Voice restock | Detects common stock words with low/finish phrases and adds to list | Say `atta aur cheeni khatam` |
| Noise/low confidence | Uses confidence when browser exposes it; retry message; typed fallback | Test in supported browser; browser support varies |
| Misheard customer suggestions | Known-customer substring matching; editable customer field | Review customer name before saving |
| Missing amount | Requests repeat instead of saving | Speak a phrase without a detectable amount |
| New customer | Confirmation allows a new customer record after owner approval | Enter unknown name and confirm |
| Two failed attempts and keypad | Text command fallback and manual-entry form are available | Use Add entry if speech fails |
| Five demo customers and history | Five fixtures preloaded | Inspect Customers and Credit advisor |
| Undo last entry | Reverses most recent transaction and adjusts balance | Add an entry then use Undo last |

## Known scope boundaries

- The supplied brief does not define a server API contract. This is intentionally a local-first browser prototype using `localStorage`, so there are no HTTP endpoints to enumerate or claim as delivered.
- Web Speech API recognition availability, language models, confidence scores and accent/noise performance depend on the browser and device. Real kirana-shop testing is required before making accuracy claims.
- WhatsApp is a user-reviewed share handoff, not unattended automated delivery. Actual SMS, WhatsApp Business API and outbound calls require provider accounts, credentials, consent and server-side integration.
- The sample UPI payee is a placeholder. Never use it for real payments until replaced with the verified shop UPI ID and tested.
- This prototype is not multi-user, multi-device, cloud-synced, or a production accounting system. A production rollout needs authentication, server-side authorization, transactional persistence, backups, audit logs and privacy/security review.
