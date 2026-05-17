import "server-only"

import { spawn } from "node:child_process"

import type { PythonWorkerResult } from "@/src/server/autolabel/autolabel-types"

const MAX_LOG_LENGTH = 4000

function truncate(value: string) {
  return value.length > MAX_LOG_LENGTH ? value.slice(-MAX_LOG_LENGTH) : value
}

export function runPythonWorker<T>(input: {
  pythonPath: string
  args: string[]
  timeoutMs: number
}): Promise<PythonWorkerResult<T>> {
  return new Promise((resolve) => {
    const child = spawn(input.pythonPath, input.args, {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    })

    let stdout = ""
    let stderr = ""
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill()
      resolve({
        ok: false,
        stdout: truncate(stdout),
        stderr: truncate(stderr),
        error: "python_worker_timeout",
        timedOut: true,
      })
    }, input.timeoutMs)

    child.stdout.on("data", (chunk) => {
      stdout = truncate(stdout + String(chunk))
    })
    child.stderr.on("data", (chunk) => {
      stderr = truncate(stderr + String(chunk))
    })
    child.on("error", (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({
        ok: false,
        stdout: truncate(stdout),
        stderr: truncate(stderr),
        error: error.message,
      })
    })
    child.on("close", (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (code !== 0) {
        resolve({
          ok: false,
          stdout: truncate(stdout),
          stderr: truncate(stderr),
          exitCode: code,
          error: `python_worker_exit_${code}`,
        })
        return
      }

      resolve({
        ok: true,
        data: undefined,
        stdout: truncate(stdout),
        stderr: truncate(stderr),
        exitCode: code,
      })
    })
  })
}
