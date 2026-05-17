# Layer Demo Session Cache Timeout Debug Report - 2026-05-06

## Symptom

`/api/layer-demo/task/status` was polled successfully for a long time, then returned:

```json
{"success":false,"message":"Session 缓存损坏，请重新生成","error":"Session 缓存损坏，请重新生成"}
```

The server log around the same time included:

```text
[layer-demo] unhandled error: { message: 'openflipbook_job_timeout' }
```

## Root Cause

The local queue used `Promise.race([input.task(), timeoutPromise(...)])`. When the queue timeout fired, the outer job failed and released the queue slot, but the underlying async generation task was not cancelled. That task could keep running and continue writing session/job JSON files.

Layer Demo session/job files were also written directly with `writeFile(JSON.stringify(...))`. A polling request could read `session.json` while another task was truncating and rewriting the file, causing a transient `JSON.parse` failure. The session service mapped that parse failure to `Session 缓存损坏，请重新生成`.

So the cache was not necessarily permanently corrupted. The status reader was often catching a half-written file during long-running background generation.

## Fix

- Added `writeJsonAtomic()` so JSON writes go to a temporary file and are then atomically renamed over the target.
- Routed Layer Demo `session.json`, node JSON, transition JSON, track JSON, and `layer-demo-jobs.json` writes through atomic JSON writes.
- Removed queue-level `Promise.race` timeout from `runOpenFlipbookQueued()` because it cannot cancel the underlying business task and creates split-brain job state. Step-level timeouts remain in the image, vision, autolabel, video, and tracking integrations.

## Evidence

- Existing problematic session files parsed successfully after the fix:
  - `.layer-demo/sessions/lds_d74293c4-878b-4022-9883-c39f08ca8003/session.json`
  - `.layer-demo/sessions/lds_d74293c4-878b-4022-9883-c39f08ca8003/layer-demo-jobs.json`
- `npm run lint` passed, including API response contract check and TypeScript.

## Remaining Risk

This fix prevents new half-written Layer Demo session/job JSON reads. It does not repair unrelated legacy corrupted files automatically, and older OpenFlipbook public mirror files still use direct writes because they are not in the failing status-read path.
