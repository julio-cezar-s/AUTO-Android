"use strict";

const MCP_PROTOCOL_VERSION = "2025-11-25";
const MAX_BODY_BYTES = 256 * 1024;
const SERVER_INFO = Object.freeze({ name: "auto-ai-bridge", version: "0.1.0" });

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function rpcError(id, code, message, status = 200) {
  return jsonResponse({
    jsonrpc: "2.0",
    id: id === undefined ? null : id,
    error: { code, message }
  }, status);
}

function isValidId(id) {
  return typeof id === "string" || (typeof id === "number" && Number.isFinite(id));
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasAccept(request, type) {
  return (request.headers.get("Accept") || "").split(",").some(value =>
    value.trim().split(";")[0].toLowerCase() === type
  );
}

function acceptsMcpResponse(request) {
  return hasAccept(request, "application/json") && hasAccept(request, "text/event-stream");
}

function validateOrigin(request, url) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === url.origin;
  } catch {
    return false;
  }
}

async function readJsonBody(request) {
  const rawLength = request.headers.get("Content-Length");
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength) || Number(rawLength) > MAX_BODY_BYTES) throw new Error("body_too_large");
  }
  if (!request.body) throw new Error("invalid_body");

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error("body_too_large");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(text);
}

function createWorkerHandler(core) {
  if (!core || typeof core.listTools !== "function" || typeof core.callTool !== "function") {
    throw new TypeError("Núcleo do Bridge inválido.");
  }

  return {
    async fetch(request, context = null) {
      const url = new URL(request.url);
      if (url.pathname === "/health") {
        if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
        return jsonResponse({ status: "ok", service: SERVER_INFO.name, version: SERVER_INFO.version });
      }

      if (url.pathname !== "/mcp") return new Response("Not Found", { status: 404 });
      if (!validateOrigin(request, url)) return new Response("Forbidden", { status: 403 });
      if (request.method !== "POST") {
        return new Response(null, { status: 405, headers: { Allow: "POST" } });
      }
      if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
        return new Response("Unsupported Media Type", { status: 415 });
      }
      if (!acceptsMcpResponse(request)) {
        return new Response("Not Acceptable", { status: 406 });
      }

      let message;
      try {
        message = await readJsonBody(request);
      } catch (error) {
        if (error && error.message === "body_too_large") return new Response("Payload Too Large", { status: 413 });
        return new Response("Bad Request", { status: 400 });
      }

      if (!isPlainObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
        return rpcError(null, -32600, "Invalid Request", 400);
      }

      const notification = !Object.prototype.hasOwnProperty.call(message, "id");
      if (!notification && !isValidId(message.id)) return rpcError(null, -32600, "Invalid Request", 400);
      if (notification) {
        if (message.method === "notifications/initialized") return new Response(null, { status: 202, headers: { "Cache-Control": "no-store" } });
        return new Response(null, { status: 202, headers: { "Cache-Control": "no-store" } });
      }

      if (message.method !== "initialize") {
        const protocolHeader = request.headers.get("MCP-Protocol-Version");
        if (protocolHeader !== MCP_PROTOCOL_VERSION) {
          return rpcError(message.id, -32600, "MCP-Protocol-Version ausente ou incompatível.", 400);
        }
      }

      switch (message.method) {
        case "initialize": {
          const params = message.params;
          if (!isPlainObject(params) || params.protocolVersion !== MCP_PROTOCOL_VERSION) {
            return rpcError(message.id, -32602, "Versão MCP não suportada. Use 2025-11-25.", 400);
          }
          if (!isPlainObject(params.clientInfo) || typeof params.clientInfo.name !== "string" || typeof params.clientInfo.version !== "string") {
            return rpcError(message.id, -32602, "clientInfo inválido.");
          }
          return jsonResponse({
            jsonrpc: "2.0",
            id: message.id,
            result: {
              protocolVersion: MCP_PROTOCOL_VERSION,
              capabilities: { tools: { listChanged: false } },
              serverInfo: SERVER_INFO,
              instructions: "AUTO AI Bridge em fase de testes. Após autorização, disponibiliza somente a consulta de métricas técnicas do aparelho AUTO vinculado; não permite alterações nem acessa arquivos, localização ou credenciais."
            }
          });
        }
        case "ping":
          return jsonResponse({ jsonrpc: "2.0", id: message.id, result: {} });
        case "tools/list":
          return jsonResponse({
            jsonrpc: "2.0",
            id: message.id,
            result: { tools: core.listTools() }
          });
        case "tools/call": {
          if (!context || !Array.isArray(context.scopes) || !context.scopes.includes("mcp:read")) {
            return rpcError(message.id, -32001, "Acesso não autorizado.", 401);
          }
          const result = await core.callTool(message.params, context);
          return jsonResponse({ jsonrpc: "2.0", id: message.id, result });
        }
        default:
          return rpcError(message.id, -32601, "Method not found", 404);
      }
    }
  };
}

module.exports = Object.freeze({ createWorkerHandler, MCP_PROTOCOL_VERSION, MAX_BODY_BYTES });
