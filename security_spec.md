# LumenWatch Security Specification

## 1. Data Invariants

1. **Private Operator Profiles (`/users/{userId}`)**: Only the owning verified Firebase Auth user may read or write their own profile document. Blanket listing of user profiles is strictly denied.
2. **Owned Sensor Devices (`/devices/{deviceId}`)**: Every device document must declare `ownerId == request.auth.uid`, match allowed `boardType` and `status` enums, and preserve immutable `ownerId` and `createdAt` on updates.
3. **Immutable Bound Telemetry (`/readings/{readingId}`)**: Every PIR + LDR reading must reference an existing `SensorDevice` owned by the caller, carry numeric bounds (`lux` in `[0, 100000]`, `rawAdc` in `[0, 4095]`), match `createdAt == request.time`, and disallow post-create updates.
4. **Terminal-Locked AI Alerts (`/alerts/{alertId}`)**: Every alert must reference both an existing owned `SensorDevice` and an existing owned `SensorReading`, enforce a bounded channel allowlist (`email`, `slack`, `telegram`, `discord`, `n8n_webhook`), validate `severity` and `confidence` bounds, and lock further updates once `status` reaches `'resolved'`.
5. **Private n8n Workflow Settings (`/workflows/{userId}`)**: Only the owner may read or write their workflow settings (which contain `emailRecipient` and optional HTTPS `webhookUrl`). Outbound webhook requests are executed server-side behind Firebase ID token verification and SSRF hostname/IP validation.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on Device Create**: Creating `/devices/dev_1` with `ownerId: "victim_uid"` instead of `request.auth.uid`. -> Expect `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile Update**: Updating `/users/{uid}` with an extra ghost field `{ isAdmin: true }`. -> Expect `PERMISSION_DENIED`.
3. **Unverified Email Spoof Write**: Attempting any write with `request.auth.token.email_verified: false`. -> Expect `PERMISSION_DENIED`.
4. **Resource Poisoning via Oversized ID**: Creating `/devices/` with a 150-character document ID containing invalid symbols. -> Expect `PERMISSION_DENIED`.
5. **Orphaned Telemetry Reading**: Creating `/readings/r_1` referencing a non-existent or unowned `deviceId`. -> Expect `PERMISSION_DENIED`.
6. **Out-of-Bounds Lux Value**: Creating `/readings/r_2` with `lux: -50` or `lux: 999999`. -> Expect `PERMISSION_DENIED`.
7. **Post-Create Reading Tampering**: Updating `/readings/r_1` to flip `pirMotion` from `true` to `false`. -> Expect `PERMISSION_DENIED`.
8. **Forged Client Timestamp**: Creating `/readings/r_3` with a backdated `createdAt` not equal to `request.time`. -> Expect `PERMISSION_DENIED`.
9. **Blanket List Query Scraping**: Listing `/devices`, `/readings`, or `/alerts` without matching `ownerId == request.auth.uid`. -> Expect `PERMISSION_DENIED`.
10. **PII Cross-User Read**: Reading `/users/{victimUid}` or `/workflows/{victimUid}` as another signed-in user. -> Expect `PERMISSION_DENIED`.
11. **Terminal State Reversal on Alert**: Updating an alert with `status: "resolved"` back to `status: "open"`. -> Expect `PERMISSION_DENIED`.
12. **Insecure Webhook Scheme Injection**: Saving `/workflows/{uid}` with `webhookUrl: "http://127.0.0.1:5678/webhook"` or `javascript:alert(1)`. -> Expect `PERMISSION_DENIED`.
