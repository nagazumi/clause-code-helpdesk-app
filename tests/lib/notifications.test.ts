import { describe, expect, it } from "vitest";
import { listNotifications, markAllRead, markRead } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { createUser } from "../support/factories";

// 通知は「自分宛」だけを扱う。userId は呼び出し側がログイン中のユーザーから渡す。

async function setup() {
  const me = await createUser({ role: "REQUESTER" });
  const other = await createUser({ role: "REQUESTER" });
  const mine = await prisma.notification.create({ data: { userId: me.id, message: "私宛" } });
  const theirs = await prisma.notification.create({ data: { userId: other.id, message: "他人宛" } });
  return { me, other, mine, theirs };
}

describe("通知", () => {
  it("一覧と未読件数は、自分宛だけ", async () => {
    const { me } = await setup();

    const { items, unread } = await listNotifications(me.id);

    expect(items.map((n) => n.message)).toEqual(["私宛"]);
    expect(unread).toBe(1);
  });

  it("他人の通知 id を指定しても、既読にならない", async () => {
    const { me, theirs } = await setup();

    await markRead(me.id, theirs.id);

    expect((await prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } })).readAt).toBeNull();
  });

  it("自分の通知は既読にできる", async () => {
    const { me, mine } = await setup();

    await markRead(me.id, mine.id);

    expect((await prisma.notification.findUniqueOrThrow({ where: { id: mine.id } })).readAt).not.toBeNull();
  });

  it("すべて既読にしても、他人の通知は変わらない", async () => {
    const { me, theirs } = await setup();

    await markAllRead(me.id);

    expect((await prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } })).readAt).toBeNull();
    expect((await listNotifications(me.id)).unread).toBe(0);
  });
});
