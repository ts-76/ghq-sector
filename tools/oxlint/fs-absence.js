import path from "node:path";
import { fileURLToPath } from "node:url";

const promiseModules = new Set(["node:fs/promises", "fs/promises"]);
const fsModules = new Set(["node:fs", "fs"]);
const presenceMethods = new Set([
  "access",
  "lstat",
  "readFile",
  "readdir",
  "readlink",
  "stat",
]);
const syncMethods = new Set([...presenceMethods].map((name) => `${name}Sync`));
const errorHelper = fileURLToPath(
  new URL("../../src/shared/node-error.js", import.meta.url),
);

function bindingOf(sourceCode, node) {
  if (node?.type !== "Identifier") return;
  for (let scope = sourceCode.getScope(node); scope; scope = scope.upper) {
    const binding = scope.set.get(node.name);
    if (binding) return binding.defs[0];
  }
}

function importedBinding(sourceCode, node) {
  const binding = bindingOf(sourceCode, node);
  if (binding?.type !== "ImportBinding") return;
  const specifier = binding.node;
  if (specifier.importKind === "type" || specifier.parent.importKind === "type")
    return;
  return {
    module: specifier.parent.source.value,
    name: specifier.type === "ImportSpecifier" ? specifier.imported.name : null,
  };
}

function memberName(node) {
  if (node?.type !== "MemberExpression") return;
  return node.computed ? node.property.value : node.property.name;
}

function isPresenceCall(sourceCode, callee) {
  if (callee.type === "Identifier") {
    const imported = importedBinding(sourceCode, callee);
    return (
      imported &&
      ((promiseModules.has(imported.module) &&
        presenceMethods.has(imported.name)) ||
        (fsModules.has(imported.module) && syncMethods.has(imported.name)))
    );
  }
  if (callee.type !== "MemberExpression") return false;
  const method = memberName(callee);
  const receiver = callee.object;
  if (memberName(receiver) === "promises") {
    const imported = importedBinding(sourceCode, receiver.object);
    return (
      imported?.name === null &&
      fsModules.has(imported.module) &&
      presenceMethods.has(method)
    );
  }
  const imported = importedBinding(sourceCode, receiver);
  return (
    imported &&
    ((imported.name === null &&
      ((promiseModules.has(imported.module) && presenceMethods.has(method)) ||
        (fsModules.has(imported.module) && syncMethods.has(method)))) ||
      (imported.name === "promises" &&
        fsModules.has(imported.module) &&
        presenceMethods.has(method)))
  );
}

function enclosingCatch(node) {
  for (
    let parent = node.parent;
    parent;
    node = parent, parent = parent.parent
  ) {
    if (parent.type.includes("Function")) return;
    if (
      parent.type === "TryStatement" &&
      parent.block === node &&
      parent.handler
    )
      return parent.handler;
  }
}

// undefined means the condition could be either true or false for non-ENOENT.
function whenNotMissing(test, checkErrorCode) {
  const result = checkErrorCode(test);
  if (result !== undefined) return result;
  if (test.type === "UnaryExpression" && test.operator === "!") {
    const value = whenNotMissing(test.argument, checkErrorCode);
    return value === undefined ? undefined : !value;
  }
  if (test.type === "LogicalExpression" && test.operator !== "??") {
    const left = whenNotMissing(test.left, checkErrorCode);
    const right = whenNotMissing(test.right, checkErrorCode);
    const shortCircuit = test.operator === "||";
    if (left === shortCircuit || right === shortCircuit) return shortCircuit;
    if (left === right) return left;
  }
}

function throwsOnFailure(node, checkErrorCode, fallsThrough = false) {
  switch (node?.type) {
    case "ThrowStatement":
      return true;
    case "BlockStatement":
      return node.body.reduceRight(
        (next, statement) => throwsOnFailure(statement, checkErrorCode, next),
        fallsThrough,
      );
    case "IfStatement": {
      const value = whenNotMissing(node.test, checkErrorCode);
      return (
        (value === false ||
          throwsOnFailure(node.consequent, checkErrorCode, fallsThrough)) &&
        (value === true ||
          throwsOnFailure(node.alternate, checkErrorCode, fallsThrough))
      );
    }
    case undefined:
    case "EmptyStatement":
    case "ExpressionStatement":
    case "VariableDeclaration":
      return fallsThrough;
    default:
      return false;
  }
}

function checkErrorCode(context, handler, test) {
  const sourceCode = context.sourceCode;
  const isCaughtError = (node) => bindingOf(sourceCode, node)?.node === handler;
  if (
    test.type === "BinaryExpression" &&
    (test.operator === "===" || test.operator === "!==")
  ) {
    const { left, right } = test;
    const comparesCode = (property, value) =>
      memberName(property) === "code" &&
      isCaughtError(property.object) &&
      value.type === "Literal" &&
      value.value === "ENOENT";
    if (comparesCode(left, right) || comparesCode(right, left))
      return test.operator === "!==";
  }
  if (test.type !== "CallExpression") return;
  const [error, code] = test.arguments;
  if (
    !isCaughtError(error) ||
    code?.type !== "Literal" ||
    code.value !== "ENOENT"
  )
    return;

  const imported = importedBinding(sourceCode, test.callee);
  if (
    imported?.name === "isNodeErrorCode" &&
    path.resolve(path.dirname(context.physicalFilename), imported.module) ===
      errorHelper
  )
    return false;
}

export default {
  meta: { name: "fs-absence" },
  rules: {
    "enoent-only": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Only ENOENT may be treated as absence in catches around direct Node.js filesystem probes.",
        },
        schema: [],
        messages: {
          absence:
            'This catch can swallow a filesystem error other than ENOENT. Check isNodeErrorCode(error, "ENOENT") from src/shared/node-error.ts before using a missing-file fallback, and throw on other errors.',
        },
      },
      create(context) {
        const checked = new WeakSet();
        return {
          CallExpression(node) {
            const handler = enclosingCatch(node);
            if (
              !handler ||
              checked.has(handler) ||
              !isPresenceCall(context.sourceCode, node.callee)
            )
              return;

            checked.add(handler);
            if (
              !throwsOnFailure(handler.body, (test) =>
                checkErrorCode(context, handler, test),
              )
            )
              context.report({ node: handler, messageId: "absence" });
          },
        };
      },
    },
  },
};
