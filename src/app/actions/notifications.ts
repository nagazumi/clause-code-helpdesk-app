"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth";
import { markAllRead, markRead } from "@/lib/notifications";

export async function markReadAction(id: number) {
  const user = await requireUser();
  if (!Number.isInteger(id) || id < 1) return;
  await markRead(user.id, id);
  refresh();
}

export async function markAllReadAction() {
  const user = await requireUser();
  await markAllRead(user.id);
  refresh();
}
