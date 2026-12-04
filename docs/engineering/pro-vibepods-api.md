# VibePods backend contract (V3)

Endpoint: `/api/onlineteacherv3/podcasts`. No approved HTML modifications. Authentication, canonical revocable verified-adult clearance, VibeChat adult eligibility, accepted-contact guest invitations and block checks reuse existing V3 and VibeChat authorities. Podcast records are distinct application metadata, not a new audio or chat transport.

GET `?action=list|get|episodes|get_episode|invitations|guests|polls|participation&podcastId=<uuid>&episodeId=<uuid>` (list/invitations need no IDs). POST same-origin JSON `{action,expectedId,data}`. Response `{ok:true,result}` or `{ok:false,message}`; errors 400 invalid request, 401 session, 403 authority/origin, 409 duplicate/account change, 503 unavailable.

| Action | data | Authority |
|---|---|---|
| create | podcastId (client-generated UUID), title, description? | eligible actor becomes host |
| update | podcastId, title?, description? | host |
| create_episode | podcastId, episodeId (client-generated UUID), title, description?, scheduledAt? (ISO timestamp) | host |
| edit_episode | podcastId, episodeId, title?, description?, scheduledAt? (null clears) | host |
| publish_episode / unpublish_episode | podcastId, episodeId, confirmed:true for publish | host |
| invite_guest / remove_guest | podcastId, episodeId, userId | host; invite needs accepted VibeChat contact |
| respond_guest | podcastId, episodeId, accept (boolean) | invited guest |
| join_listener / leave_listener | podcastId, episodeId | published episode |
| create_poll | podcastId, episodeId, pollId (client-generated UUID), question, options (2–8 distinct strings) | host |
| close_poll | podcastId, episodeId, pollId | host |
| vote | podcastId, episodeId, pollId, choice (1-based index) | eligible listener, published open poll, one vote |
| react | podcastId, episodeId, reaction (like/learned/applause/heart), active (boolean) | published episode |
| attach_audio | podcastId, episodeId, miniId, confirmed:true | host or accepted guest attaches own approved screened Mini; explicit consent |
| withdraw_audio | podcastId, episodeId | original contributor only; unpublishes |
| playback (GET) | podcastId, episodeId | published, still-consented approved Mini audio; returns 60-second signed URL using existing Mini voice bucket |
| start_live / join_live | not available | fails closed with 503 |

Draft episodes are host-only, even for accepted guests. Invitation metadata exposes only invited episode/podcast identifiers and podcast title. Scheduling is stored metadata, not automatic publication. Publication requires explicit host confirmation. Polls return vote counts and the caller's choice; participation returns current listener count, caller membership and aggregate reactions.

**Live audio is not commissioned.** Canonical VibeMesh classroom voice has classroom-specific admission and speaking controls. Its signaling and media cannot be activated by a podcast metadata ID. Frontend must keep live start/join disabled; the RPC denies those actions regardless of client. Recorded audio is linked to canonical approved Mini voice; playback requires the canonical voice flag and a fresh signed storage URL. Actual browser playback must be verified before activation. Canonical Mini voice is limited to 60 seconds. Integrate the canonical admitted room and verify actual host/guest/listener media, microphone consent, role revocation, disconnect and end-session cleanup before enabling live. No new transport or paid service is introduced.

Database proof: `scripts/sql/pro_vibepods_authorization.sql` (disposable PostgreSQL only). Run against a fully reconstructed candidate DB before commissioning. Additive migration; rollback is to disable access and preserve data, not drop production tables.
