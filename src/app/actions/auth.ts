"use server";

import { redirect } from "next/navigation";
import { isStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clearSession, setSession } from "@/lib/session";

/** 簡易ログイン: 一覧から選んだユーザーとしてログインする（パスワードなし・POC 用） */
export async function loginAction(formData: FormData) {
  const userId = Number(formData.get("userId"));
  if (!Number.isInteger(userId)) redirect("/login");

  const user = await prisma.user.findUnique({
    where: { id: userId, disabledAt: null },
    select: { id: true, role: true },
  });
  if (!user) redirect("/login");

  await setSession(user.id);
  redirect(isStaff(user.role) ? "/admin" : "/portal");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}
