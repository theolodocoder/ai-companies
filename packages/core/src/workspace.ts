import { cookies } from "next/headers";

export const WS_COOKIE = "ws";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Each visitor gets a private copy of the sample data, keyed by a cookie the proxy sets. */
export async function workspaceId() {
  const id = (await cookies()).get(WS_COOKIE)?.value;
  if (!id || !UUID.test(id)) throw new Error("missing workspace cookie");
  return id;
}

export const isUuid = (s: string) => UUID.test(s);
