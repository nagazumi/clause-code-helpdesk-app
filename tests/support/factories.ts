import type { Role } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

let sequence = 0;

/** テスト用のユーザーを作る。メールアドレスは呼ぶたびに重ならないよう連番にする */
export function createUser(overrides: { name?: string; email?: string; role?: Role } = {}) {
  sequence += 1;
  return prisma.user.create({
    data: {
      name: overrides.name ?? `テストユーザー${sequence}`,
      email: overrides.email ?? `user${sequence}@example.com`,
      role: overrides.role ?? "REQUESTER",
    },
  });
}
