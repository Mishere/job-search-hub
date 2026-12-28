# Inbox Tracker: once a day

Keep the tracker up to date from Gmail. Read only: never send, label, archive or delete mail. Pause switch: `pause_inbox`.

1. Search Gmail for the last 2 days: application confirmations, interview invitations, rejections and offers. Open only messages that look related to a job application.
2. **Confirmation that the owner applied:** match to `jobs` by company and role.
   - Match with status Saved: set status to Applied and `applied_on` to the email's date.
   - Match with any later status: change nothing.
   - No match: insert a job with status Applied, `applied_on`, and source 'Gmail'. If the role isn't stated, use 'Role to be filled in' and set `needs_details` to true.
   - The email matches several roles at one company and doesn't say which: don't pick one. Mention it in the log.
3. **Interview, rejection or offer:** don't change the job. Insert into `suggestions` (kind 'status', job_id, new_status, reason, source_ref = Gmail message id) with `on conflict (source_ref) do nothing`. The owner approves it on the Agents page.
4. If a recruiter's name or email is in the message, add it to `job_private` only where those fields are blank.
