/** Only Harbor Server sets this. It is never set on a TV; shared code just looks for it. */
type ServerPicture = {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  bytes: Uint8Array<ArrayBuffer>;
};

// eslint-disable-next-line no-var
declare var __HARBOR_SERVER__:
  | {
      images?: {
        wants: (url: string) => boolean;
        fetch: (
          url: string,
          timeoutMs: number,
          limit: number,
          extra?: Record<string, string>,
        ) => Promise<ServerPicture>;
      };
    }
  | undefined;
