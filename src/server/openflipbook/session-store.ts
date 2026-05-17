import "server-only"

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import {
  readLayerDemoSession,
  writeLayerDemoSession,
} from "@/src/server/services/layer-demo-session-service"
import { toOpenFlipbookSession } from "@/src/server/openflipbook/adapter"
import { openFlipbookPublicSessionDir } from "@/src/server/openflipbook/asset-paths"
import { readOpenFlipbookJobs } from "@/src/server/openflipbook/job-store"
import type { OpenFlipbookSession } from "@/types/openflipbook"
import type { LayerDemoFlipbookSession } from "@/types/layer-demo"

async function mirrorOpenFlipbookSession(session: OpenFlipbookSession) {
  const sessionDir = openFlipbookPublicSessionDir(session.id)
  await mkdir(sessionDir, { recursive: true })
  await writeFile(
    path.join(sessionDir, "session.json"),
    JSON.stringify(session, null, 2),
    "utf8",
  )
  await Promise.all(
    Object.values(session.nodes).map(async (node) => {
      const nodeDir = path.join(sessionDir, "nodes", node.id)
      await mkdir(nodeDir, { recursive: true })
      await writeFile(path.join(nodeDir, "node.json"), JSON.stringify(node, null, 2), "utf8")
    }),
  )
}

export async function readOpenFlipbookSession(
  sessionId: string,
): Promise<OpenFlipbookSession> {
  const [session, jobs] = await Promise.all([
    readLayerDemoSession(sessionId),
    readOpenFlipbookJobs(sessionId),
  ])
  const openSession = toOpenFlipbookSession({ session, jobs })
  await mirrorOpenFlipbookSession(openSession).catch(() => undefined)
  return openSession
}

export async function writeOpenFlipbookLayerSession(
  session: LayerDemoFlipbookSession,
) {
  const saved = await writeLayerDemoSession(session)
  const jobs = await readOpenFlipbookJobs(saved.id)
  const openSession = toOpenFlipbookSession({ session: saved, jobs })
  await mirrorOpenFlipbookSession(openSession).catch(() => undefined)
  return openSession
}

export async function updateOpenFlipbookCurrentNode(input: {
  sessionId: string
  nodeId: string
}) {
  const openSession = await readOpenFlipbookSession(input.sessionId)
  if (!openSession.nodes[input.nodeId]) {
    throw new Error("OpenFlipbook node not found")
  }
  await writeLayerDemoSession({
    ...openSession,
    currentNodeId: input.nodeId,
    history: openSession.history.includes(input.nodeId)
      ? openSession.history.slice(0, openSession.history.indexOf(input.nodeId) + 1)
      : [...openSession.history, input.nodeId],
    nodes: openSession.nodes,
    transitions: openSession.transitions,
  })
  return readOpenFlipbookSession(input.sessionId)
}
