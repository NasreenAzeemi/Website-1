# MediCare EHR — Electronic Health Record System

Front-end for a Health Informatics project: an electronic health record application
built for the treating clinician, using HTML5, CSS3, Bootstrap 5 and vanilla JavaScript.

**Open `index.html` in a browser to run it.** No build step, no server required.

---

## Demonstration account

| Field | Value |
|---|---|
| Username | `doctor` |
| Password | `Clinic@2026` |

Or register a new clinician account — registration requires email confirmation, which is
simulated in this environment on the confirmation page.

---

## Requirements coverage

| Project requirement | Where it is implemented |
|---|---|
| Navigation menu with static pages | `index.html`, `ehr-info.html`, `services.html`, `about.html`, `contact.html` |
| Login window | `login.html` |
| Doctor registration | `register.html` |
| Username and password check | `assets/js/api.js` → `Api.login()` |
| Strong password suggestion | `register.html` + `assets/js/auth.js` → `generateStrongPassword()` |
| Forgot password with email | `forgot-password.html` |
| Registration with email confirmation | `verify-email.html` + `Api.verifyEmail()` |
| Doctor CRUD on EHR data | `patients.html` (list/delete), `patient-form.html` (create/update), `patient-view.html` (read) |
| Each doctor sees only their own patients | `Api.listPatients()` is scoped by `doctorId`; the mock adapter now enforces this for patients, appointments, invoices and direct record lookups too |
| ≥3 input fields | 12 text and number inputs in `patient-form.html` |
| 1 checkbox | Chronic conditions and immunisation checklists, `patient-form.html` step 4 |
| 1 radio button | Sex, blood group and smoking status, `patient-form.html` step 2 |
| 1 date input with a JS datepicker | Date of birth and encounter date, via **Flatpickr**, `patient-form.html` steps 1 and 3 |
| 1 textarea | Clinical notes, allergies, medications, laboratory results — `patient-form.html` steps 4 and 5 |
| 1 image upload and display | `patient-form.html` step 6; displayed in `patient-view.html` under *Radiology & imaging* |
| EHR data domains | `patient-view.html`: demographics, medical history, medication and allergies, immunisation, laboratory results, radiology imaging, vital signs, personal statistics, billing |
| SUS evaluation | `sus.html` — the ten standard items, correct scoring, and the aggregate score across all responses |

---

## Folder structure

```
ehr/
├── index.html              Landing page
├── ehr-info.html           Contextual information about EHRs
├── services.html           System capabilities
├── about.html              About us and team roles
├── contact.html            Contact form
├── login.html              Clinician sign in
├── register.html           Clinician registration
├── forgot-password.html    Password reset request
├── verify-email.html       Email confirmation
├── dashboard.html          Clinician dashboard
├── patients.html           Patient list (search, filter, delete, export)
├── patient-form.html       Create / edit a patient record
├── patient-view.html       Full patient record, tabbed by clinical domain
├── appointments.html       Appointment scheduling
├── reports.html            Reports and statistics
├── sus.html                SUS usability evaluation
├── profile.html            Clinician profile
└── assets/
    ├── css/main.css        Design system: tokens, components, responsive rules
    ├── js/
    │   ├── api.js          API adapter layer — THE integration point
    │   ├── ui.js           Shared shell, navigation, toasts, formatting
    │   ├── auth.js         Password strength, validation, image upload, datepicker
    │   └── dashboard.js    Chart rendering helpers
    └── img/                Clinical imagery, patient avatars, favicon
```

---

## Backend integration

All network calls go through **`assets/js/api.js`**. No page calls `fetch()` directly.

To connect the backend, edit only the configuration block at the top of that file:

```js
const API_MODE = 'live';                       // switch from 'mock' to 'live'
const API_BASE = 'http://localhost:8000/api';  // backend root URL
```

The full endpoint contract is documented in a comment block inside `api.js`. Summary:

### Authentication

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| POST | `/auth/register` | `{fullName, email, username, password, speciality, licenseNo}` | `{doctorId, emailConfirmationToken}` |
| GET | `/auth/verify?token=` | — | `{verified: true}` |
| POST | `/auth/login` | `{username, password}` | `{token, doctor}` |
| POST | `/auth/forgot-password` | `{email}` | `{resetToken}` |
| POST | `/auth/reset-password` | `{token, newPassword}` | `{ok: true}` |

### Patients

| Method | Endpoint | Returns |
|---|---|---|
| GET | `/patients` | `Patient[]` — **must be scoped to the authenticated doctor** |
| GET | `/patients/:id` | `Patient` |
| POST | `/patients` | `Patient` (created) |
| PUT | `/patients/:id` | `Patient` (updated) |
| DELETE | `/patients/:id` | `204` |

### Images, appointments and SUS

| Method | Endpoint | Notes |
|---|---|---|
| POST | `/patients/:id/images` | `multipart/form-data`: `file`, `caption`, `modality` |
| DELETE | `/images/:imageId` | `204` |
| GET / POST | `/appointments` | List and create |
| PATCH | `/appointments/:id` | `{status}` |
| DELETE | `/appointments/:id` | `204` |
| POST | `/sus` | `{answers: [1-5] × 10, respondent}` → `{score}` |
| GET | `/sus` | All responses, for the aggregate score |

### Patient object

```json
{
  "id": "pat-abc123",
  "doctorId": "doc-001",
  "firstName": "Ayesha", "lastName": "Rahman",
  "dob": "1985-03-12", "sex": "Female", "bloodGroup": "A+",
  "phone": "+49 30 4000000", "email": "ayesha.rahman@example.com",
  "address": "Berlin, Germany",
  "heightCm": 165, "weightKg": 68,
  "bpSystolic": 118, "bpDiastolic": 76,
  "heartRate": 72, "temperature": 36.7,
  "smokingStatus": "Never",
  "insuranceProvider": "AOK Plus", "policyNo": "P88420100",
  "chronicConditions": ["Hypertension", "Type 2 Diabetes"],
  "allergies": "Penicillin",
  "currentMedications": "Metformin 500mg",
  "immunizations": "Influenza (2025), COVID-19 booster (2025)",
  "labResults": "HbA1c 6.8% • eGFR 82 mL/min",
  "clinicalNotes": "Patient reviewed in outpatient clinic.",
  "status": "active",
  "appointmentDate": "2026-12-05",
  "createdAt": "2026-11-20T09:00:00Z",
  "updatedAt": "2026-11-27T14:30:00Z",
  "images": [
    { "id": "img-1", "name": "chest-xray.jpg", "modality": "X-ray",
      "caption": "Chest radiograph, PA view", "dataUrl": "data:image/jpeg;base64,…",
      "uploadedAt": "2026-11-27T14:30:00Z" }
  ],
  "billing": { "amount": 145, "currency": "EUR", "status": "Paid", "invoiceNo": "INV-2026001" }
}
```

`status` is one of `active`, `review`, `critical`, `discharged`.

---

## Notes for the backend team

1. **Doctor scoping is the important one.** `GET /patients` must return only records where
   `doctorId` matches the authenticated doctor. The front end assumes this and does no
   client-side filtering of its own.
2. **Authentication** should return a bearer token; the adapter sends it as
   `Authorization: Bearer <token>` on every subsequent request.
3. **Image uploads** are sent as `multipart/form-data` in live mode. In mock mode they are
   stored as base64 data URLs in `localStorage`, which is why the preview works with no server.
4. **Errors** should return a non-2xx status with a JSON `message`; the adapter surfaces that
   string directly in the UI, so write clinical, user-facing wording.
5. In mock mode all data lives in `localStorage` under the keys `ehr_patients`,
   `ehr_appointments`, `ehr_invoices`, `ehr_doctors`, `ehr_sus`, `ehr_messages`,
   `ehr_demo_profile` and `ehr_session`. Clearing site data resets the demo to its seeded state.
   A full browser store is reported to the user as an error (it is never silently ignored);
   mock-mode images are limited to 2 MB for that reason (4 MB in live mode).
6. **Session:** "Keep me signed in" stores the session in `localStorage`; unticked, it lives in
   `sessionStorage` and ends with the tab. The session never contains the password.
7. **Billing:** the invoice ledger (`/invoices`) is the source of truth for money. `patient.billing`
   is a summary of the patient's latest invoice and is kept in step by the adapter. "Overdue" is
   derived from the due date (an unpaid invoice past due), not stored.
8. **Appointments:** Cancel sets `status: "cancelled"` (the record is kept). Completed and
   cancelled appointments are final. Deleting a patient removes that patient's appointments;
   issued invoices stay in the ledger.
9. **Blood-pressure trend** on the patient record is drawn from `vitalsHistory`, which gains an
   entry whenever a saved BP/heart-rate reading differs from the last one.

---

## Design system

Palette and component language follow the Spark Admin dashboard template supplied for this project.

| Token | Value | Use |
|---|---|---|
| `--brand-forest-dark` | `#051C12` | Sidebar, hero backgrounds, primary buttons |
| `--brand-forest-medium` | `#072F1F` | Chart series, links, accents |
| `--brand-lime` | `#B4F105` | Active navigation, highlights, call to action |
| `--bs-body-bg` | `#F4F6F5` | Page background |
| `--text-main` | `#0B130F` | Body and heading text |

Sidebar width 280px, top bar height 80px, both defined as CSS variables in `main.css`.

---

## Third-party libraries

Loaded from CDN — no local copies are bundled, so the ZIP stays small and there is nothing
to install:

- **Bootstrap 5.3.3** — layout, grid, modals, dropdowns
- **Bootstrap Icons 1.11.3** — icon set
- **Flatpickr 4.6.13** — the datepicker required by the specification

An internet connection is needed on first load for these. To run fully offline, download the
three libraries into `assets/libs/` and replace the CDN `<link>` and `<script>` tags in each
page with local paths.

---

## Assumptions

Where the specification was silent, the following conventions were applied:

- Clinical status is modelled as four values (`active`, `review`, `critical`, `discharged`) —
  the specification requires a status field but does not define its vocabulary.
- `patient.billing` is a summary of the patient's latest invoice; the full ledger is on the Billing page.
- Email confirmation and password reset generate a token that is displayed in the interface
  rather than sent by SMTP (the reset page offers a "Simulate reset link" button), since no mail
  service is configured in a teaching environment.
- Mock-mode passwords are stored in plain text in `localStorage` (a documented limitation of the
  demonstration adapter; a real backend must hash them). `test.html` is a developer diagnostic that
  creates a signed-in session without credentials — delete it before any real deployment.
- The SUS survey stores responses in the same data layer as clinical records; in production
  these would be kept separately from patient data.

---

*© 2026 MediCare EHR — Health Informatics Project.*
