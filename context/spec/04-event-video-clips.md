# 04 Event video clips

**Status:** Not started · **Priority:** P1 · **Requirements:** FR-VID-02..06, FR-VID-09, NFR-PRIV-04, NFR-PRIV-05, NFR-PERF-09

## Goal

Attach a short clip to each incident, so a reviewer can see what happened.

## Today

- `Incident` has `clipUrl` and `clipPublicId`; both are always empty for real use.
- `UploadsService` (`core/uploads/`) already signs private Cloudinary uploads and links for claim files.

## Scope

- [ ] Upload permits for clips, authorized for the trip's driver (see [01](01-trip-ingestion.md))
- [ ] Link the uploaded clip to its incident
- [ ] Serve clips through short-lived signed links
- [ ] A scheduled job that deletes clips after 90 days, from Cloudinary and from the incident

## Rules

- Clips are private. Only someone who can see the trip gets a link.
- **Insurers never get clips**, not even a flag with a URL.
- Deleting a clip never deletes the incident.
- File type and size are checked.

## Open questions

- Bluetooth is too slow for video. Does the car unit send clips itself over Wi-Fi or 4G? It then needs its own login.
- Who cuts the clip: the Pi, or the server with FFmpeg (FR-VID-03)? Can Cloudinary transcode instead?
- Is retention 90 days for everyone, or per organization?
- Does the Cloudinary plan's storage cover the demo?

## Done when

- A clip uploaded for a trip plays for its driver and instructor, and is refused to others and insurers.
- The deletion job is tested with an expired and a fresh clip.
