# VibeMesh in Live Classroom

Go Live and Join Live start VibeMesh for participants admitted through the existing classroom. There is no separate voice approval, invitation or setup. The current direct-audio engine supports one teacher and eight simultaneous learner connections in each classroom. Learners can still attend the lesson if all audio connections are occupied.

Each learner connects to the teacher. Microphones initially stay off. The teacher can allow one raised-hand learner to speak to the room and stop that speaking turn. Signaling stays scoped to the current room and recipient. The existing classroom authentication, membership and open-class admission rules apply.

## Recovery and device controls

- Peer ICE failure requests a per-learner restart through the existing `vibe_live_mesh` RPC. The server advances that peer's epoch and clears old SDP and speaking permission; both clients then negotiate again. Stale epochs and cross-learner restart attempts are rejected.
- Returning to the classroom after refresh waits for the existing 16-second signaling lease to expire, then retries once. A refresh recovery is therefore slower than a peer-only restart.
- Echo cancellation, noise suppression and automatic gain control are requested from the browser. After microphone permission, the UI lists available audio inputs and changes the active track without first dropping a working input.
- The teacher's Viber roster shows “Speaking” only when the learner has the server-granted turn and incoming audio energy crosses the local activity threshold. “Speech permitted” means permission was granted; it does not claim that audio is being received.

## Verification evidence and limits

The isolated Chromium fixture uses fake microphone devices, local ICE and in-memory SQL signaling. Its latest run measured 6,349 ms to connect three participants, 106 ms teacher-to-learner audio, 3 ms learner-to-teacher audio, 15,974 ms for a forced peer restart, and 20,028 ms for offline/online recovery. Microphone denial created no track; class termination released tracks and closed peers. These figures are regression evidence for the test fixture, not production service-level measurements.

Production has no TURN server or credential issuer configured. The current transport uses STUN only, so networks that block peer-to-peer UDP can still fail. No two authenticated production sessions or physical mobile devices were available for this run. TURN connectivity, real production audio, and Safari/iOS/Android device compatibility remain unverified and are required before calling this production-ready.

## Operations

- Daily is muted in production. The VibeMesh UI uses the existing Live voice switch and displays an audio error if the signaling RPC is unavailable. Explicit restoration of Daily requires its server and client settings.
- Leaving audio frees capacity. A stale device or revoked classroom membership invalidates the corresponding signaling lease. Pausing closes audio connections. Ending a lesson clears its signaling and seat records.
- Verify capacity, microphone consent, permission changes and disconnects on separate devices and networks. The teacher's browser relays audio and direct connections exchange ICE network information. Larger classes and networks requiring a media relay need additional transport capacity.
