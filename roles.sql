-- Run after adding both people in Supabase > Authentication > Users.
-- Replace the two email addresses first.
insert into public.members (user_id, role)
select id, case when lower(email) = lower('YOU@example.com') then 'owner' else 'partner' end
from auth.users
where lower(email) in (lower('YOU@example.com'), lower('PARTNER@example.com'))
on conflict (user_id) do update set role = excluded.role;

-- Check: this should list exactly one owner and one partner.
select u.email, m.role from public.members m join auth.users u on u.id = m.user_id;

-- To remove your partner's access later:
-- delete from public.members where role = 'partner';
