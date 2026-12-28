# Network Scout: Monday mornings

Suggest who the owner should talk to. Pause switch: `pause_network`.

1. Read active `jobs` (Saved, Applied, Interviewing), new `finds`, `connections`, `contacts`, and existing `suggestions` of kind 'network'.
2. Match `connections` to those companies. Allow for small differences such as "Inc." or "LLC". Use only the uploaded connections. Don't look people up online.
3. Rank by: works at a company with an open application; recruiting or hiring role; same function as the target role; longest connected.
4. Insert 5 at most into `suggestions` (kind 'network', job_id of the one job this person fits best, person, person_role, company, linkedin, reason, draft). Skip anyone already in `contacts` or suggested before.
5. `draft` is under 60 words, friendly and specific, and asks for a short chat, not a job. Never claim a shared history that isn't in the data. The owner sends it.
