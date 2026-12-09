"use strict";

const MAX_ARGUMENT_BYTES = 32 * 1024;
const MAX_RESULT_BYTES = 64 * 1024;
const TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

function byteLength(value) {
  return new TextEncoder().encode(value).byteLength;
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function serializeJson(value, limit) {
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new Error("Resultado inválido.");
  }
  if (typeof serialized !== "string" || byteLength(serialized) > limit) {
    throw new Error("Limite de tamanho excedido.");
  }
  return serialized;
}

function normalizeTool(tool) {
  if (!isPlainObject(tool)) throw new TypeError("Ferramenta inválida.");
  if (typeof tool.name !== "string" || !TOOL_NAME_PATTERN.test(tool.name)) {
    throw new TypeError("Nome de ferramenta inválido.");
  }
  if (typeof tool.description !== "string" || tool.description.length > 500) {
    throw new TypeError("Descrição de ferramenta inválida.");
  }
  if (!isPlainObject(tool.inputSchema) || tool.inputSchema.type !== "object") {
    throw new TypeError("Schema de entrada inválido.");
  }
  if (tool.readOnly !== true || typeof tool.handler !== "function") {
    throw new TypeError("Somente ferramentas explicitamente somente leitura são aceitas.");
  }

  return Object.freeze({
    name: tool.name,
    description: tool.description,
    inputSchema: Object.freeze({ ...tool.inputSchema }),
    readOnly: true,
    handler: tool.handler
  });
}

function createBridgeCore(options = {}) {
  if (!isPlainObject(options)) throw new TypeError("Configuração inválida.");
  const authorize = options.authorize;
  if (typeof authorize !== "function") {
    throw new TypeError("Uma função de autorização é obrigatória.");
  }

  const suppliedTools = options.tools === undefined ? [] : options.tools;
  if (!Array.isArray(suppliedTools)) throw new TypeError("Lista de ferramentas inválida.");

  const tools = new Map();
  for (const supplied of suppliedTools) {
    const tool = normalizeTool(supplied);
    if (tools.has(tool.name)) throw new TypeError("Nome de ferramenta duplicado.");
    tools.set(tool.name, tool);
  }

  function listTools() {
    return Array.from(tools.values(), tool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: { ...tool.inputSchema },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false
      }
    }));
  }

  async function callTool(request, context = Object.freeze({})) {
    if (!isPlainObject(request) || typeof request.name !== "string") {
      return toolError("Solicitação inválida.");
    }

    const tool = tools.get(request.name);
    if (!tool) return toolError("Ferramenta não disponível.");

    const args = request.arguments === undefined ? {} : request.arguments;
    if (!isPlainObject(args)) return toolError("Argumentos inválidos.");

    try {
      if (byteLength(serializeJson(args, MAX_ARGUMENT_BYTES)) > MAX_ARGUMENT_BYTES) {
        return toolError("Argumentos excedem o limite permitido.");
      }
    } catch {
      return toolError("Argumentos inválidos ou muito grandes.");
    }

    let allowed = false;
    try {
      allowed = await authorize(Object.freeze({
        toolName: tool.name,
        readOnly: true,
        context
      })) === true;
    } catch {
      return toolError("Autorização indisponível.");
    }
    if (!allowed) return toolError("Acesso não autorizado.");

    try {
      const result = await tool.handler(Object.freeze({ ...args }), context);
      const serialized = serializeJson(result === undefined ? null : result, MAX_RESULT_BYTES);
      return {
        content: [{ type: "text", text: serialized }],
        isError: false
      };
    } catch {
      return toolError("Não foi possível concluir a consulta.");
    }
  }

  return Object.freeze({ listTools, callTool });
}

function toolError(message) {
  return {
    content: [{ type: "text", text: message }],
    isError: true
  };
}

module.exports = Object.freeze({
  createBridgeCore,
  MAX_ARGUMENT_BYTES,
  MAX_RESULT_BYTES
});
