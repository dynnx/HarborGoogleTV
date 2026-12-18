import type { AddonField } from "@/lib/addon-formats/shared/text";

export type PluginManifest = {
  id: string;
  name: string;
  version: string;
  lang: string;
  nsfw: boolean;
  icon?: string;
  entry: string;
  /** Every language it has, when `lang` is only "multi". */
  langs?: string[];
  format?: "aidoku";
};

export type ForeignRepoKind = "tachiyomi" | "mangayomi" | "paperback" | "unknown";

export type PluginRepo = {
  name: string;
  url: string;
  plugins: PluginManifest[];
  foreign?: { kind: ForeignRepoKind; count: number };
};

export type InstalledPlugin = {
  id: string;
  name: string;
  version: string;
  lang: string;
  nsfw: boolean;
  icon?: string;
  repoUrl: string;
  baseUrl?: string;
  source: string;
  hash: string;
  enabled: boolean;
  hasTags: boolean;
  config?: Record<string, unknown>;
  /** Code written for Seanime runs through ../seanime; Aidoku's modules through ./aidoku; LNReader's
   * through lib/ebook/lnreader. */
  format?: "seanime" | "aidoku" | "lnreader";
  /** The settings an LNReader plugin said it has when it was added. */
  fields?: AddonField[];
};

export type PluginMeta = { id: string; name: string; hasTags: boolean; methods?: string[] };

export type PluginHttpResponseType = "text" | "json" | "base64";

export type PluginHttpOpts = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  responseType?: PluginHttpResponseType;
  timeoutMs?: number;
  redirect?: "follow" | "manual" | "error";
  allowReferer?: string;
  allowCookie?: string;
};

export type PluginHttpResult = {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: string;
  url?: string;
};

export type PluginGrpcOpts = {
  headers?: Record<string, string>;
  timeoutMs?: number;
  mode?: "grpc" | "grpc-web";
  allowReferer?: string;
  allowCookie?: string;
};

export type PluginGrpcResult = PluginHttpResult & {
  messages: string[];
  trailers: Record<string, string>;
  grpcStatus?: number;
  grpcMessage?: string;
};

export type HNode = { t: string; a: Record<string, string>; x: string; c: HNode[] } | { x: string };

export type ToWorker =
  | { type: "init"; source: string; config: Record<string, unknown> }
  | { type: "call"; id: string; method: string; args: unknown[] }
  | { type: "cancel"; id: string }
  | { type: "bridgeResult"; id: string; ok: boolean; value?: unknown; error?: string }
  | { type: "ping" }
  | { type: "dispose" };

export type FromWorker =
  | { type: "ready"; meta: PluginMeta }
  | { type: "initError"; error: string }
  | { type: "result"; id: string; value: unknown }
  | { type: "error"; id: string; error: string }
  | { type: "cancelled"; id: string }
  | { type: "http"; id: string; payload: { url: string; opts: PluginHttpOpts } }
  | {
      type: "grpc";
      id: string;
      payload: { url: string; requestBase64: string; opts: PluginGrpcOpts };
    }
  | { type: "parse"; id: string; payload: { html: string } }
  | { type: "log"; level: string; args: unknown[] }
  | { type: "pong" };
