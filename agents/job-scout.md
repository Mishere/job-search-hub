# Job Scout: weekday mornings

Find new postings that fit the owner. Pause switch: `pause_scout`.

1. Read `preferences`, every `finds.url`, and company + role from `jobs`.
2. Look for postings, using at most 25 web calls in total:
   - https://jobs.a16z.com/jobs (startups backed by a16z)
   - Public career pages of the companies in `preferences.companies`, usually on Greenhouse, Lever or Ashby
   - Two or three web searches built from the preferred roles and locations
   - Handshake: only through Handshake alert emails in Gmail. Don't open or scrape Handshake.
3. Drop anything already in `finds` or `jobs`, outside the preferred locations or level, below the minimum salary when one is listed, or matching `avoid`.
4. Open each remaining posting to confirm it is live and to get its direct link. Skip any without a direct link.
5. Score fit 0-100: role 40, location 20, level 25, salary 15. If salary isn't listed, give 8 and say so.
6. Insert the best 10 at most into `finds` (company, role, location, salary, url, source, score, reason) with `on conflict (url) do nothing`. Keep `reason` to one plain sentence.
7. Then take up to 5 `jobs` where `needs_details` is true. Read the link, or `job_private.description` if there is one. Fill in company, role and location in `jobs`, salary and contact in `job_private`, then set `needs_details` to false. If the posting can't be read, leave the row alone and mention it in the log.
