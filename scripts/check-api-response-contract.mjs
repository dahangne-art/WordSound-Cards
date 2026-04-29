import fs from "node:fs"
import path from "node:path"
import * as ts from "typescript"

const root = process.cwd()

const publicSerializerFiles = [
  "src/server/services/generation-response-serializers.ts",
]

const publicResponseForbiddenFields = new Set([
  "inputPayload",
  "inputPayloadSnapshot",
  "expandResult",
  "expandResultSnapshot",
  "generateResult",
  "generateResultSummary",
  "prompt",
  "promptSnapshot",
  "attempts",
  "endpoint",
  "requestId",
  "sharedRequestId",
  "model",
  "upstream",
  "timings",
  "upstreamImageIndex",
  "multiImageRequest",
  "fallbackUsed",
  "fallbackReason",
])

const publicSerializerForbiddenFields = new Set([
  "id",
  "userId",
  "batchId",
  "sourceGenerationId",
  "rootGenerationId",
  "feedbackCaseId",
  ...publicResponseForbiddenFields,
])

const adminResponseForbiddenFields = new Set(["endpoint"])

const superadminDiagnosticsRoutes = new Set([
  normalizePath(
    "app/api/admin-superadmin/diagnostics/generations/[generationNo]/route.ts",
  ),
])

const findings = []
let scannedApiRouteCount = 0
let scannedSerializerCount = 0

function normalizePath(value) {
  return value.replace(/\\/g, "/")
}

function relativePath(absolutePath) {
  return normalizePath(path.relative(root, absolutePath))
}

function listFiles(dir, predicate) {
  const absoluteDir = path.join(root, dir)
  if (!fs.existsSync(absoluteDir)) return []

  const files = []
  const stack = [absoluteDir]

  while (stack.length) {
    const current = stack.pop()
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const absolutePath = path.join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(absolutePath)
        continue
      }

      if (entry.isFile() && predicate(absolutePath)) {
        files.push(absolutePath)
      }
    }
  }

  return files.sort((left, right) =>
    relativePath(left).localeCompare(relativePath(right)),
  )
}

function parseSourceFile(absolutePath) {
  const source = fs.readFileSync(absolutePath, "utf8")
  return ts.createSourceFile(
    relativePath(absolutePath),
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  )
}

function lineOf(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
}

function propertyNameText(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text
  }
  return null
}

function callName(node) {
  const expression = node.expression
  if (ts.isIdentifier(expression)) {
    return expression.text
  }

  if (ts.isPropertyAccessExpression(expression)) {
    return expression.name.text
  }

  return null
}

function isResponseCall(node) {
  const name = callName(node)
  if (name === "ok" || name === "fail") return true
  if (name !== "json") return false

  const expression = node.expression
  if (!ts.isPropertyAccessExpression(expression)) return false

  const owner = expression.expression
  return (
    (ts.isIdentifier(owner) &&
      (owner.text === "Response" || owner.text === "NextResponse")) ||
    ts.isPropertyAccessExpression(owner)
  )
}

function responsePayloadArguments(node) {
  const name = callName(node)
  if (name === "fail") {
    return node.arguments.length >= 3 ? [node.arguments[2]] : []
  }

  return node.arguments.length >= 1 ? [node.arguments[0]] : []
}

function recordFinding(file, line, field, scope) {
  findings.push(
    `${file}:${line}: forbidden ${scope} API response field "${field}"`,
  )
}

function checkObjectLiteral({
  node,
  sourceFile,
  file,
  forbiddenFields,
  scope,
  forbidSpread = false,
}) {
  for (const property of node.properties) {
    if (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) {
      const name = propertyNameText(property.name)
      if (name && forbiddenFields.has(name)) {
        recordFinding(file, lineOf(sourceFile, property.name), name, scope)
      }

      if (
        ts.isPropertyAssignment(property) &&
        ts.isObjectLiteralExpression(property.initializer)
      ) {
        checkObjectLiteral({
          node: property.initializer,
          sourceFile,
          file,
          forbiddenFields,
          scope,
          forbidSpread,
        })
      }
      continue
    }

    if (forbidSpread && ts.isSpreadAssignment(property)) {
      const spreadTarget = property.expression.getText(sourceFile)
      findings.push(
        `${file}:${lineOf(sourceFile, property)}: spread "${spreadTarget}" inside ${scope} API response; use an explicit serializer instead`,
      )
    }
  }
}

function checkResponseCalls(sourceFile, file, forbiddenFields, scope) {
  function visit(node) {
    if (ts.isCallExpression(node) && isResponseCall(node)) {
      for (const argument of responsePayloadArguments(node)) {
        if (ts.isObjectLiteralExpression(argument)) {
          checkObjectLiteral({
            node: argument,
            sourceFile,
            file,
            forbiddenFields,
            scope,
            forbidSpread: false,
          })
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
}

function checkAllObjectLiterals(sourceFile, file, forbiddenFields, scope) {
  function visit(node) {
    if (ts.isObjectLiteralExpression(node)) {
      checkObjectLiteral({
        node,
        sourceFile,
        file,
        forbiddenFields,
        scope,
        forbidSpread: true,
      })
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
}

const apiRouteFiles = listFiles("app/api", (absolutePath) =>
  absolutePath.endsWith(".ts"),
)

for (const absolutePath of apiRouteFiles) {
  const file = relativePath(absolutePath)
  const sourceFile = parseSourceFile(absolutePath)
  const isSuperadminDiagnostics = superadminDiagnosticsRoutes.has(file)
  const isAdminRoute =
    file.includes("/admin/") || file.includes("/admin-superadmin/")
  const forbiddenFields =
    isAdminRoute && !isSuperadminDiagnostics
      ? adminResponseForbiddenFields
      : isAdminRoute
        ? new Set()
        : publicResponseForbiddenFields

  scannedApiRouteCount += 1
  if (forbiddenFields.size > 0) {
    checkResponseCalls(
      sourceFile,
      file,
      forbiddenFields,
      isAdminRoute ? "admin" : "public",
    )
  }
}

for (const file of publicSerializerFiles) {
  const absolutePath = path.join(root, file)
  if (!fs.existsSync(absolutePath)) {
    findings.push(`${file}: file is missing`)
    continue
  }

  scannedSerializerCount += 1
  checkAllObjectLiterals(
    parseSourceFile(absolutePath),
    normalizePath(file),
    publicSerializerForbiddenFields,
    "public serializer",
  )
}

if (findings.length > 0) {
  console.error("Public API response contract check failed:")
  for (const finding of findings) {
    console.error(`- ${finding}`)
  }
  process.exit(1)
}

console.log(
  `Public API response contract check passed. Scanned ${scannedApiRouteCount} app/api route files and ${scannedSerializerCount} serializer files.`,
)
