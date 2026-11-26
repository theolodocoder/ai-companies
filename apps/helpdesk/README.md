# Larkspur Row: property management portal with an AI help desk

Larkspur Row Residential is a fictional property manager with three buildings in Portland. This app is the software they run on: a resident portal, an owner portal and a management console, with AI doing the repetitive work in each.

Switch between the three accounts from the menu at the bottom left.

## What each person can do

**Residents** (Maya Ortiz, apartment 4C)
- See what's due and pay rent (bank or card, with the 2.9% card fee from the rent policy), turn autopay on or off, and read the full ledger.
- File maintenance requests. AI triage sorts each one the moment it's sent (see below).
- Read their lease and building policies.
- Ask Larkspur: questions answered only from their lease and policies, with the exact section quoted and highlighted.

**Owners** (Daniel Reyes, two buildings)
- Overview of occupancy, rent roll and the next payout date.
- Monthly statements (rent collected, 8% management fee, repairs, payout) with CSV download.
- Maintenance at their buildings, and their own assistant that answers from the management agreement.

**Managers** (Alex Morgan)
- Dashboard: occupancy, rent collected, who's past due, maintenance past its response time, help desk activity.
- Maintenance queue sorted by urgency and deadline, with the AI triage on each request, assignment, visit windows, resident updates and staff-only notes.
- Residents and rent roll with filters for past due, leases ending soon and vacant units.
- Conversations: every question from the portals and the website widget, with the answer, the sources and resident feedback.
- Unanswered: questions the assistant refused. Write the answer once and it becomes part of the knowledge base, so the next person gets it straight away, with a citation.
- Knowledge base: upload PDF, Markdown or text policies. They're split into sections, embedded and searchable at once, and shown only to the audience you choose.
- Answer quality: the test set results and live feedback.
- Website widget: one script tag puts the assistant on any website.

## The AI parts

**Cited answers that refuse instead of guessing** (`lib/answer.ts`). Hybrid retrieval in Postgres (pgvector cosine similarity plus full-text search, fused with reciprocal rank fusion), filtered to the documents that person may see. The model must quote the exact words it relies on. Each quote is checked against the cited section before the answer is shown, and answers with no verifiable quote are withheld. Weak matches are refused before the model is called. Refusals route the person to the right team and land in the manager's Unanswered queue.

**Maintenance triage** (`lib/triage.ts`). Each new request is classified (category, emergency, urgent or routine), backed by a quote from the maintenance policy. The resident gets safe first steps and an acknowledgement right away, and emergencies show the 24/7 line at once. The response deadline comes from the policy in code, never from the model. If the model is busy, the request still goes in and staff sort it by hand.

**Knowledge that grows from real questions** (`lib/knowledge-actions.ts`). A manager's answer to a refused question is embedded into a "Team answers" document and cited from then on.

## Measured quality

The test set in `evals/cases.json` has 40 questions with the expected policy sections, including 8 the assistant must refuse (things not in any document, an owner-only question asked by a resident, and a prompt injection). `npm run eval -w helpdesk` runs them through the real pipeline and writes `evals/RESULTS.md`.

Latest run (2026-11-26, `gemini-3.1-flash-lite` answering because the main model was overloaded, `gemini-embedding-001` for retrieval):

| | |
| --- | --- |
| Overall | 37/40 (93%) |
| Answered and cited a correct clause | 30/32 (94%) |
| Refused when the answer isn't in the documents | 7/8 (88%) |
| Correct clause among the 8 sources the model sees | 31/32 (97%) |

The first run scored 33/40. The misses were retrieval, not the model: the right clause wasn't reaching it, so it refused. `scripts/check-retrieval.ts` showed the keyword half of the hybrid search was pulling in clauses that share common words ("fee", "cost"). Weighting keyword matches at 30% and passing 8 sources raised retrieval from 27/32 to 31/32. The 3 remaining failures are listed in `evals/RESULTS.md`.

## Stack

Next.js 16 (App Router, server actions), TypeScript, Postgres with pgvector (Supabase in production), Gemini on the free tier (`gemini-3.8-flash` and `gemini-embedding-001`), zod, lucide icons. Each visitor gets a private copy of the sample data, and AI calls are rate limited per visitor and per day.

Sample data only. Portfolio project by Promise Okafor.
