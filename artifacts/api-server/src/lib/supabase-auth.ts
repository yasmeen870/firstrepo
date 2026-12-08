import type { Request } from "express";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export type RequestAuth =
  | { kind: "anonymous" }
  | { kind: "invalid" }
  | { kind: "authenticated"; user: User };

export async function getRequestAuth(req: Request): Promise<RequestAuth> {
  const authorization = req.get("authorization");
  if (!authorization) return { kind: "anonymous" };

  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match?.[1]) return { kind: "invalid" };

  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data.user) return { kind: "invalid" };
  return { kind: "authenticated", user: data.user };
}
