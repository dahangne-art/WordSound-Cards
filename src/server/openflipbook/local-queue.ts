import "server-only"

type QueueName = "image" | "cpu" | "video" | "default"

type QueueState = {
  running: number
  tail: Promise<void>
}

const queues = new Map<QueueName, QueueState>()

function readLimit(name: QueueName) {
  const envName =
    name === "image"
      ? "OPENFLIPBOOK_IMAGE_CONCURRENCY"
      : name === "cpu"
        ? "OPENFLIPBOOK_CPU_CONCURRENCY"
        : name === "video"
          ? "OPENFLIPBOOK_VIDEO_CONCURRENCY"
          : "OPENFLIPBOOK_DEFAULT_CONCURRENCY"
  const fallback = name === "default" ? 2 : 1
  const parsed = Number.parseInt(process.env[envName] ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function stateFor(name: QueueName) {
  const existing = queues.get(name)
  if (existing) return existing
  const state: QueueState = {
    running: 0,
    tail: Promise.resolve(),
  }
  queues.set(name, state)
  return state
}

export async function runOpenFlipbookQueued<T>(input: {
  queue: QueueName
  timeoutMs?: number
  task: () => Promise<T>
}) {
  const state = stateFor(input.queue)
  const limit = readLimit(input.queue)

  while (state.running >= limit) {
    await state.tail.catch(() => undefined)
  }

  state.running += 1
  const run = async () => {
    try {
      // Step-level providers own timeout/cancellation. A queue-level Promise.race
      // cannot cancel the underlying generation task and can leave it writing
      // session files after the job has already been marked failed.
      return await input.task()
    } finally {
      state.running = Math.max(0, state.running - 1)
    }
  }
  const promise = run()
  state.tail = promise.then(
    () => undefined,
    () => undefined,
  )
  return promise
}
