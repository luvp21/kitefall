import { readFile } from "node:fs/promises";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";
import { z } from "zod";
import { type Tool, defineTool } from "./sarvam.ts";

const START_LIMIT_MS = 30_000;
const CALL_LIMIT_MS = 120_000;
const MAX_TOOLS = 80;
const MAX_RESULT = 12_000;
const MAX_NAME = 64;

const local = z.object({ command: z.string().min(1), args: z.array(z.string()).default([]), env: z.record(z.string(), z.string()).default({}) });
const remote = z.object({ url: z.url({ protocol: /^https?$/ }), headers: z.record(z.string(), z.string()).default({}) });
const config = z.object({ mcpServers: z.record(z.string().regex(/^[\w-]{1,30}$/), z.union([local, remote])) });
type Server = z.infer<typeof config>["mcpServers"][string];

export type PluginTool = { tool: Tool; plugin: string; label: string; isReadOnly: boolean; call: (args: Record<string, unknown>, signal: AbortSignal) => Promise<string> };
export type Plugins = { tools: readonly PluginTool[]; names: readonly string[]; close: () => Promise<void> };

const transportFor = (server: Server) => ("url" in server
  ? new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: server.headers } })
  : new StdioClientTransport({ command: server.command, args: server.args, env: { ...getDefaultEnvironment(), ...server.env }, stderr: "ignore" }));

const textOf = (content: readonly { type: string; text?: string }[]) => content.map((part) => (part.type === "text" ? part.text : `(${part.type})`)).join("\n");

async function connect(plugin: string, server: Server) {
  const client = new Client({ name: "kitefall", version: "0.1.0" });
  await client.connect(transportFor(server), { timeout: START_LIMIT_MS });
  const { tools } = await client.listTools();
  return {
    close: () => client.close(),
    tools: tools.map(({ name, title, description = "", inputSchema, annotations }): PluginTool => ({
      plugin, label: title ?? annotations?.title ?? name.replace(/[_-]+/g, " "),
      // Anything that doesn't say it only reads is treated as if it changes something.
      isReadOnly: annotations?.readOnlyHint === true,
      tool: { ...defineTool("", "", {}), function: { name: `${plugin}__${name}`.replace(/[^\w-]/g, "_").slice(0, MAX_NAME), description: `[${plugin}] ${description}`.slice(0, 1000), parameters: inputSchema } },
      async call(args, signal) {
        const result = await client.callTool({ name, arguments: args }, { signal, timeout: CALL_LIMIT_MS });
        const text = textOf(result.content as { type: string; text?: string }[]).slice(0, MAX_RESULT);
        return result.isError ? `That failed: ${text}` : text || "Done.";
      },
    })),
  };
}

/** Connects to the MCP servers the user listed in the same format other apps use. One that fails is skipped. */
export async function openPlugins(file: string): Promise<Plugins> {
  const text = await readFile(file, "utf8").catch((cause) => { if (cause.code === "ENOENT") return null; throw cause; });
  if (text === null) return { tools: [], names: [], close: async () => {} };
  const { mcpServers } = config.parse(JSON.parse(text));
  const opened = await Promise.all(Object.entries(mcpServers).map(([name, server]) => connect(name, server).then((plugin) => ({ name, ...plugin }), (cause) => {
    console.error(`The plugin "${name}" could not be started:`, cause instanceof Error ? cause.message : cause);
    return null;
  })));
  const working = opened.filter((plugin) => plugin !== null);
  return {
    names: working.map(({ name }) => name), tools: working.flatMap(({ tools }) => tools).slice(0, MAX_TOOLS),
    close: async () => { await Promise.allSettled(working.map((plugin) => plugin.close())); },
  };
}
