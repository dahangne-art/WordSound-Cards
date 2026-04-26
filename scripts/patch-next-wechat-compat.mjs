import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const projectRoot = process.cwd()
const nextDist = join(projectRoot, "node_modules", "next", "dist")

const patches = [
  {
    file: join(nextDist, "client", "components", "error-boundary.js"),
    className: "ErrorBoundaryHandler",
    before: "function ErrorBoundary(",
    blocks: [
      "this.contextType = _approutercontextsharedruntime.AppRouterContext;",
    ],
  },
  {
    file: join(nextDist, "client", "components", "catch-error.js"),
    className: "CatchError",
    before: "function unstable_catchError(",
    blocks: [
      "this.contextType = _approutercontextsharedruntime.AppRouterContext;",
      "this.displayName = 'unstable_catchError(Next.CatchError)';",
    ],
  },
  {
    file: join(nextDist, "pages", "_app.js"),
    className: "App",
    before: "if ((typeof exports.default",
    blocks: [
      "this.origGetInitialProps = appGetInitialProps;",
      "this.getInitialProps = appGetInitialProps;",
    ],
  },
  {
    file: join(nextDist, "pages", "_error.js"),
    className: "Error",
    before: "if ((typeof exports.default",
    blocks: [
      "this.displayName = 'ErrorPage';",
      "this.getInitialProps = _getInitialProps;",
      "this.origGetInitialProps = _getInitialProps;",
    ],
  },
  {
    file: join(nextDist, "shared", "lib", "router", "router.js"),
    className: "Router",
    before: "\n//# sourceMappingURL=router.js.map",
    blocks: [
      "this.events = (0, _mitt.default)();",
    ],
  },
  {
    file: join(
      nextDist,
      "next-devtools",
      "userspace",
      "app",
      "app-dev-overlay-error-boundary.js",
    ),
    className: "AppDevOverlayErrorBoundary",
    before: "if ((typeof exports.default",
    blocks: [
      "this.contextType = _approutercontextsharedruntime.AppRouterContext;",
    ],
  },
]

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function toAssignment(className, statement) {
  return statement.replace(/^this\./, `${className}.`)
}

function stripStaticBlock(source, statement) {
  const pattern = new RegExp(
    String.raw`\r?\n    static\{\r?\n(?:        \/\/[^\r\n]*\r?\n)*        ${escapeRegex(statement)}\r?\n    \}`,
    "g",
  )
  return source.replace(pattern, "")
}

let changed = 0

for (const patch of patches) {
  if (!existsSync(patch.file)) {
    continue
  }

  let source = readFileSync(patch.file, "utf8")
  const original = source
  const expectedAssignments = patch.blocks.map((block) =>
    toAssignment(patch.className, block),
  )

  for (const assignment of expectedAssignments) {
    const assignmentPattern = new RegExp(
      String.raw`\r?\n\s*${escapeRegex(assignment)}\r?\n`,
      "g",
    )
    source = source.replace(assignmentPattern, "\n")
  }

  for (const block of patch.blocks) {
    source = stripStaticBlock(source, block)
  }

  const assignments = expectedAssignments.filter(
    (assignment) => !source.includes(assignment),
  )

  if (assignments.length > 0) {
    const insert = `${assignments.join("\n")}\n`
    const index = source.indexOf(patch.before)

    if (index === -1) {
      throw new Error(`Could not find insertion point in ${patch.file}`)
    }

    source = `${source.slice(0, index)}${insert}${source.slice(index)}`
  }

  if (source !== original) {
    writeFileSync(patch.file, source)
    changed += 1
  }
}

if (changed > 0) {
  console.log(`Patched Next.js static class blocks in ${changed} file(s).`)
}
