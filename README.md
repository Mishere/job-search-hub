# Job search hub

A private job tracker. You see everything. Your accountability partner sees your progress and job list, without salary, contacts or notes.

- **GitHub Pages** hosts the site.
- **Supabase** holds the data and handles logins.
- **Claude** runs the three agents in `agents/` and saves results to Supabase.

Until `config.js` is filled in, the site shows sample data.

## Set up

**1. Supabase**
1. Create a free project at supabase.com named `job-search-hub`.
2. Open SQL Editor, paste in all of `schema.sql`, and run it.
3. In Authentication, turn off new user sign-ups.
4. In Authentication > Users, add yourself and your partner, each with an email and a long temporary password. Confirm both automatically.
5. Put both emails in `roles.sql`, then run it in the SQL Editor. It should list one owner and one partner. Don't upload your edited copy to GitHub.

**2. The site**
1. In Supabase project settings, copy the project URL and the **publishable** key into `config.js`. Never use a secret or service_role key.
2. Create a GitHub repository and upload everything in this folder.
3. In the repository, go to Settings > Pages, choose "Deploy from a branch", then `main` and `/ (root)`.

**3. Check the lock before adding real data**
1. Log in as your partner in a private browser window. Only Dashboard and Job tracker should appear, without salary or contacts.
2. Add `#contacts` to the address. You should not see any contacts.
3. Both of you: use Change password.

**4. Claude's agents**

The files in `agents/` are the original outlines. The versions that run are the scheduled tasks in Claude.

1. Connect Supabase and Gmail to Claude.
2. Fill in "What to look for" on the Agents page.
3. Ask Claude to schedule the agents in `agents/`.

## Share with your partner

On the dashboard, choose Share with partner, then Create link. The link opens a view-only page with your progress and job list, and needs no login. Salary, contacts and notes are never sent to it. Anyone who has the link can open it, so make a new one or turn it off if it gets out. Giving your partner their own login is optional.

## Who to reach out to

The dashboard, job tracker and job finder show who you could contact for each open job. Jobs and contacts share a key: company plus the role you're applying to. A contact with the same company and role as a job appears beside it in the dashboard table. Each company and role pair can be in the tracker once. If you correct a job's company or role, its contacts follow.

Other people at the same company are shown as suggestions. They come from the contact saved on the job, your contacts, and your uploaded LinkedIn connections. Suggestions match when the company name is the same, ignoring capitals, punctuation and endings like "Inc.". Your partner never sees any of this.

## Good to know

- On GitHub's free plan the repository is public. That's fine for this code, but never put job data, emails or passwords in it.
- Free Supabase projects pause after a week without activity. Reopen a paused one from the Supabase dashboard.
- To remove your partner, use the last line of `roles.sql`.
