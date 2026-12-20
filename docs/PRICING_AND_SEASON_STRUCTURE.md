# Pricing, Discounts & Review Season Structure — Mind's Nest Review Center Davao

Official fee schedule, review season architecture, NLE Bridging adjustments, discount tiers, and payment channels for **Mind's Nest Review Center – Davao** (`student.mnrcdavao.com`).

> **Note for developers:** All monetary figures below are stored in PostgreSQL and transmitted over the API strictly as integer **`*_centavos`** (`₱1.00 = 100` centavos).

---

## 1. How a Standard Review Season Works (3 Sequential Phases)

Each board examination review season is structured into **three sequential phases** taken in order:

| Phase | Order | Standard Standalone Rate | Centavos |
| :--- | :---: | ---: | ---: |
| **Enhancement** | 1st | ₱10,000.00 | `1000000` |
| **Reinforcement** | 2nd | ₱10,000.00 | `1000000` |
| **Final Coaching (FC)** | 3rd | ₱6,000.00 | `600000` |

### Standard Program Fee Schedule
- **Registration Fee (Minimum Downpayment):** **`₱5,000.00`** (`500000` centavos) — *Deductible from total tuition and Non-Refundable.*
- **Full Tuition Fee (Full Package; Final Coaching Included):** **`₱25,500.00`** (`2550000` centavos)
- **Final Coaching Only:** **`₱6,000.00`** (`600000` centavos) — *One-Time Payment.*
- The payment schedule is provided during the review. **No hidden and additional charges.**

---

## 2. 2026–2027 Active Review Programs & Tentative Dates

### Nursing Review Program (`PNLE-2027-MAY-B1`)
- **Review Period:** October 1, 2026 – May 14, 2027 *(tentative end date)*
- **NLE Exam Date:** May 17–18, 2027
- **Capacity:** 200 slots

#### NLE Bridging Program *(Under Nursing Review Program)*
Because the PRC NLE examination schedule changed, Mind's Nest adjusted pricing and introduced the **NLE Bridging Program** under the Nursing Review Program at lower package rates so both existing reviewees and new students are encouraged to bridge and enroll:
- **Tentative Schedule:** January 11, 2027 – March 21, 2027 *(Approx. 10 weeks)*
- **Bridging Pricing Matrix:**

| Student Type & Package | Channel | `review_phase` Code | Tuition Fee | Centavos |
| :--- | :--- | :--- | ---: | ---: |
| **Existing Enrolled MNRC Reviewee (124 already enrolled) — Bridging Only** | **In-person at MNRC – Davao** *(no online pre-reg required)* | Walk-in / Staff ledger | **₱3,000.00** | `300000` |
| **New Student — Bridging Only** | Online Pre-Registration | `bridging_only` | **₱5,000.00** | `500000` |
| **New Student — Bridging + Reinforcement + Final Coaching** | Online Pre-Registration | `bridging_package` | **₱15,000.00** | `1500000` |

### Respiratory Therapy Review Program (`RTLE-2027-FEB-B1`)
- **Review Period:** September 30, 2026 – February 1, 2027 *(tentative end date)*
- **LERT Exam Date:** February 4–5, 2027
- **Capacity:** 200 slots

---

## 3. Official Discounts

All discounts start as **`pending`** (`discount_centavos = 0`) at pre-registration and are applied once confirmed by MNRC – Davao staff.

### Promotional & Payment Discounts
| Discount | Rule | Savings |
| :--- | :--- | ---: |
| **Full Payment Upon Enrollment** | Pay full tuition upfront upon enrollment | Save **₱2,000.00** (`200000`) |
| **Group Enrollment (10+ Students)** | 10 or more students enrolling together | Save **₱1,000.00** (`100000`) each on downpayment |

### Academic / Latin Honors Discounts *(Verified Offline Against Graduation Program)*
Computed as a percentage off the **Full Tuition Fee (`₱25,500.00`)**:

| Academic Honor | Claim Code | Discount % | Amount on ₱25,500.00 | Centavos |
| :--- | :--- | ---: | ---: | ---: |
| **Honorable Mention** | `honorable_mention` | **10%** | ₱2,550.00 | `255000` |
| **Cum Laude** | `cum_laude` | **20%** | ₱5,100.00 | `510000` |
| **Magna Cum Laude** | `magna_cum_laude` | **30%** | ₱7,650.00 | `765000` |
| **Summa Cum Laude** | `summa_cum_laude` | **50%** | ₱12,750.00 | `1275000` |

---

## 4. Official Payment Channels

| Channel | Account Name | Account / Mobile Number |
| :--- | :--- | :--- |
| **BDO** | `NESTOR S. ARCE JR` | `006760007491` |
| **GCash** | `NESTOR S. ARCE JR` | `09177018590` |
| **Security Bank** | `NESTOR ARCE JR` | `0000019983809` |
| **Cash / Walk-In** | MNRC – Davao Main Office | No upload required; settle at office & complete Pink Form |

> **Official Enrollment Rule:** Enrollment is deemed official only upon receipt of payment by MNRC – Davao and completion of the Pink Form at the Main Office. For GCash / Bank Transfer, students upload proof of payment in the portal AND send a screenshot to the official Facebook Page (**MNRC – Davao**) for confirmation and validation.
