# VibeMesh in Live Classroom

Go Live and Join Live start VibeMesh for participants admitted through the existing classroom. There is no separate voice approval, invitation or setup. The current direct-audio engine supports one teacher and eight simultaneous learner connections in each classroom. Learners can still attend the lesson if all audio connections are occupied.

Each learner connects to the teacher. Microphones initially stay off. The teacher can allow one raised-hand learner to speak to the room and stop that speaking turn. Signaling stays scoped to the current room and recipient. The existing classroom authentication, membership and open-class admission rules apply.

## Recovery and device controls

- Peer ICE failure requests a per-learner restart through the existing `vibe_live_mesh` RPC. The server advances that peer's epoch and clears old SDP and speaking permission; both clients then negotiate again. Stale epochs and cross-learner restart attempts are rejected.
- Returning to the classroom after refresh waits for the existing 16-second signaling lease to expire, then retries once. A refresh recovery is therefore slower than a peer-only restart.
- Echo cancellation, noise suppression and automatic gain control are requested from the browser. After microphone permission, the UI lists available audio inputs and changes the active track without first dropping a working input.
- The teacher's Viber roster shows “Speaking” only when the learner has the server-granted turn and incoming audio energy crosses the local activity threshold. “Speech permitted” means permission was granted; it does not claim that audio is being received.
- The V3 VibeStudio microphone button opens the canonical `/onlineteacherv3/studio` classroom with `resumeRoom`; the existing `LiveClassroom` mounts `LiveVoice` and VibeMesh there. The mesh connects automatically after room admission and keeps microphones muted until a participant explicitly unmutes.
- VibeMesh requests per-user, one-hour Coturn REST credentials from `/api/live/mesh-ice` only after the authenticated mesh lease is established. The endpoint rechecks that lease through `vibe_live_mesh` before returning ICE configuration. Provision the Vercel production variables `VIBE_LIVE_TURN_URLS` and `VIBE_LIVE_TURN_SHARED_SECRET`; configure the same shared secret on the Coturn service. The shared secret is never sent to the browser.
- If TURN configuration is absent, audio remains STUN/direct-only and the control displays “Direct audio only · relay is not configured.” It does not imply that restrictive-network relay is available.

## Verification evidence and limits

The isolated Chromium fixture uses fake microphone devices, local ICE and in-memory SQL signaling. The latest run measured 6,339 ms to connect three participants, 96 ms teacher-to-Viber audio, 2 ms Viber-to-teacher audio, 16,124 ms for a forced peer restart, and 20,761 ms for offline/online recovery. Microphone denial created no track; class termination released tracks and closed peers. These figures are regression evidence for the test fixture, not production service-level measurements.

Production currently has no configured TURN URL or shared secret. The authenticated, time-limited Coturn credential issuer is implemented, but the production transport remains STUN/direct-only until the external Coturn service and matching Vercel secrets are provisioned. Networks that block peer-to-peer connectivity can still fail. No two authenticated production sessions or physical mobile devices were available for this run. TURN connectivity, real production audio, and Safari/iOS/Android device compatibility remain unverified and are required before calling this production-ready.

## Operations

- The classroom UI uses VibeMesh as its only audio engine and displays an audio error if canonical signaling is unavailable. It does not offer Daily fallback.
- Leaving audio frees capacity. A stale device or revoked classroom membership invalidates the corresponding signaling lease. Pausing closes audio connections. Ending a lesson clears its signaling and seat records.
- Verify capacity, microphone consent, permission changes and disconnects on separate devices and networks. The teacher's browser relays audio and direct connections exchange ICE network information. Larger classes and networks requiring a media relay need additional transport capacity.
