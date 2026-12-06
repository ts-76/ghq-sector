const presenceCall = /\b(?:access|readFile|readdir|lstat|readlink)\s*\(/;

const plugin = {
  meta: { name: "fs-absence" },
  rules: {
    "enoent-only": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Filesystem absence must be detected only by the ENOENT code.",
        },
        schema: [],
        messages: {
          bare: 'This catch treats every filesystem error as absence. Bind the error and ignore only isNodeErrorCode(error, "ENOENT") from src/shared/node-error.ts; rethrow anything else.',
        },
      },
      create(context) {
        return {
          CatchClause(node) {
            const tryBlock = node.parent?.block;
            if (!tryBlock) return;
            const source = context.sourceCode.getText(tryBlock);
            if (!presenceCall.test(source)) return;
            const name =
              node.param?.type === "Identifier" ? node.param.name : null;
            const body = context.sourceCode.getText(node.body);
            if (
              name &&
              (new RegExp(`isNodeErrorCode\\(\\s*${name}\\b`).test(body) ||
                new RegExp(`^\\{\\s*throw ${name}\\s*;?\\s*\\}$`).test(body))
            ) {
              return;
            }
            context.report({ node, messageId: "bare" });
          },
        };
      },
    },
  },
};

export default plugin;
