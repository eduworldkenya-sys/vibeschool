# VibeCommunities backend contract (V3)

Endpoint: `/api/onlineteacherv3/communities`. The approved HTML remains owned by its integration agent. Do not expose the control until that integration and production verification pass.

All requests require the canonical verified Google V3 account and canonical service-owned Mini adult clearance (revocable) and VibeChat adult eligibility (unknown age, students and blocked accounts fail closed). Direct database table access is denied. The authenticated RPC independently enforces these constraints. Private invitations use the existing accepted VibeChat contact rule; no new chat transport is created. Community discussion is a persistent moderated forum, not a parallel direct-message engine.

GET uses `?action=list|get|members|discussions&communityId=<uuid>` (list needs no ID). POST uses JSON `{action,expectedId,data}` with a same-origin request. Responses are `{ok:true,result}` or `{ok:false,message}`. Status: 401 session, 403 permission/origin, 409 account change or duplicate operation, 400 invalid input, 503 unavailable.

| Action | data | Authority |
|---|---|---|
| create | communityId (client-generated UUID), name, description?, visibility (public/private) | eligible actor, becomes owner |
| update | communityId, name?, description?, visibility? | owner |
| join / leave | communityId | eligible public join or invited private join; non-owner leave |
| invite | communityId, userId | owner/moderator, accepted VibeChat contact |
| set_role | communityId, userId, role (member/moderator) | owner only |
| ban / unban | communityId, userId | owner; moderator may ban ordinary members only |
| post | communityId, discussionId (client-generated UUID), body | joined member |
| report | communityId, discussionId, reason (unsafe/harassment/spam/personal_information/other) | joined non-author member; one per discussion |
| reports (GET) | communityId | owner/moderator only; reporter identity withheld |
| moderate | communityId, discussionId, hidden (boolean) | owner/moderator |

List/get results include membership role/status; members is moderator/owner-only. Discussions returns newest 100 records. Hidden content is visible only to moderators/owners; ordinary members cannot see blocked authors. Private community descriptions are available only to invited/joined users. ID reuse by a different actor is rejected; use a new UUID for a new operation, and reuse the same ID when retrying creation.

Database proof: `scripts/sql/pro_vibecommunities_authorization.sql` (disposable PostgreSQL only). Run against a fully reconstructed candidate DB before commissioning. Migration is additive, with tables in the private schema and explicit revocations. Rollback strategy is to disable the frontend and preserve data; do not drop production tables.
