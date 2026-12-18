import { describe, expect, it } from "vitest";
import { getCurrentUser, requireAdmin, requireStaff, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addCustomerReply, createTicket as createPortalTicket, getMyTicket } from "@/lib/portal";
import { addMessage, changeTicket } from "@/lib/ticket-mutations";
import { listStaff } from "@/lib/tickets";
import { createTicket, createUser } from "../support/factories";
import { expectRedirect, loginAs } from "../support/session";

// 停止（disabledAt）したユーザーは、ログイン状態でも即座に締め出し、担当者の候補・通知の宛先からも外す。

describe("停止したユーザーの締め出し", () => {
  it("停止中なら、有効な cookie を持っていても未ログイン扱い", async () => {
    const user = await createUser({ role: "AGENT", disabled: true });
    await loginAs(user);

    expect(await getCurrentUser()).toBeNull();
    await expectRedirect(requireUser(), "/login");
    await expectRedirect(requireStaff(), "/login");
  });

  it("ログイン後に停止されると、次のアクセスから締め出される", async () => {
    const user = await createUser({ role: "AGENT" });
    await loginAs(user);
    expect(await getCurrentUser()).not.toBeNull();

    await prisma.user.update({ where: { id: user.id }, data: { disabledAt: new Date() } });

    expect(await getCurrentUser()).toBeNull();
  });
});

describe("再開", () => {
  it("disabledAt を null に戻すと、役割はそのままで復帰する", async () => {
    const user = await createUser({ role: "AGENT", disabled: true });
    await loginAs(user);
    expect(await getCurrentUser()).toBeNull();

    await prisma.user.update({ where: { id: user.id }, data: { disabledAt: null } });

    expect(await getCurrentUser()).toMatchObject({ id: user.id, role: "AGENT" });
  });
});

describe("requireAdmin", () => {
  it("ADMIN は通る", async () => {
    const admin = await createUser({ role: "ADMIN" });
    await loginAs(admin);
    expect(await requireAdmin()).toMatchObject({ id: admin.id, role: "ADMIN" });
  });

  it("AGENT は /admin、利用者は /portal、未ログインは /login へ", async () => {
    await loginAs(await createUser({ role: "AGENT" }));
    await expectRedirect(requireAdmin(), "/admin");

    await loginAs(await createUser({ role: "REQUESTER" }));
    await expectRedirect(requireAdmin(), "/portal");
  });

  it("未ログインは /login", async () => {
    await expectRedirect(requireAdmin(), "/login");
  });

  it("停止中の ADMIN は通らない", async () => {
    await loginAs(await createUser({ role: "ADMIN", disabled: true }));
    await expectRedirect(requireAdmin(), "/login");
  });
});

describe("担当者の候補", () => {
  it("listStaff は停止中のスタッフと利用者を含まない", async () => {
    const me = await createUser({ name: "有効A", role: "ADMIN" });
    await createUser({ name: "有効B", role: "AGENT" });
    await createUser({ name: "停止中", role: "AGENT", disabled: true });
    await createUser({ name: "利用者", role: "REQUESTER" });
    await loginAs(me);

    expect((await listStaff()).map((s) => s.name)).toEqual(["有効A", "有効B"]);
  });

  it("停止中のスタッフは、担当者にできない", async () => {
    const agent = await createUser({ role: "AGENT" });
    const stopped = await createUser({ role: "AGENT", disabled: true });
    const ticket = await createTicket((await createUser()).id);
    await loginAs(agent);

    const result = await changeTicket(ticket.id, "assignee", String(stopped.id));

    expect(result.ok).toBe(false);
    expect(await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({ assigneeId: null });
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe("通知の宛先", () => {
  it("起票の通知は、有効なスタッフにだけ届く", async () => {
    const active = await createUser({ role: "AGENT" });
    const stopped = await createUser({ role: "ADMIN", disabled: true });
    const requester = await createUser({ role: "REQUESTER" });
    await loginAs(requester);

    const result = await createPortalTicket({ subject: "件名", description: "本文", category: "OTHER" });

    expect(result.ok).toBe(true);
    expect(await prisma.notification.count({ where: { userId: active.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: stopped.id } })).toBe(0);
  });

  it("内部メモの通知は、停止中の担当者には届かない", async () => {
    const stopped = await createUser({ role: "AGENT", disabled: true });
    const writer = await createUser({ role: "AGENT" });
    const ticket = await createTicket((await createUser()).id, { assigneeId: stopped.id });
    await loginAs(writer);

    expect((await addMessage(ticket.id, "NOTE", "メモ")).ok).toBe(true);

    expect(await prisma.notification.count()).toBe(0);
  });

  describe("解決済みのチケットへの返信", () => {
    async function resolvedTicket(assignee: { id: number } | null) {
      const requester = await createUser({ role: "REQUESTER" });
      const ticket = await createTicket(requester.id, { status: "RESOLVED", assigneeId: assignee?.id ?? null });
      await loginAs(requester);
      return ticket;
    }
    const statusOf = async (id: number) => (await prisma.ticket.findUniqueOrThrow({ where: { id } })).status;

    it("有効な担当者がいれば、対応中に戻して、その人に通知する", async () => {
      const agent = await createUser({ role: "AGENT" });
      const other = await createUser({ role: "AGENT" });
      const ticket = await resolvedTicket(agent);

      await addCustomerReply(ticket.id, "まだ直っていません");

      expect(await statusOf(ticket.id)).toBe("IN_PROGRESS");
      expect(await prisma.notification.count({ where: { userId: agent.id } })).toBe(1);
      expect(await prisma.notification.count({ where: { userId: other.id } })).toBe(0);
    });

    it("担当者が停止中なら、新規（NEW）に戻し、有効なスタッフ全員に通知する。停止者には通知しない", async () => {
      const stopped = await createUser({ role: "AGENT", disabled: true });
      const active = await createUser({ role: "AGENT" });
      const ticket = await resolvedTicket(stopped);

      await addCustomerReply(ticket.id, "まだ直っていません");

      expect(await statusOf(ticket.id)).toBe("NEW");
      expect(await prisma.notification.count({ where: { userId: stopped.id } })).toBe(0);
      expect(await prisma.notification.count({ where: { userId: active.id } })).toBe(1);
    });

    it("担当者が降格して利用者になっていても、同じ扱い", async () => {
      const demoted = await createUser({ role: "REQUESTER" });
      const active = await createUser({ role: "AGENT" });
      const ticket = await resolvedTicket(demoted);

      await addCustomerReply(ticket.id, "まだ直っていません");

      expect(await statusOf(ticket.id)).toBe("NEW");
      expect(await prisma.notification.count({ where: { userId: demoted.id } })).toBe(0);
      expect(await prisma.notification.count({ where: { userId: active.id } })).toBe(1);
    });

    it("未割り当てなら、新規に戻し、有効なスタッフ全員に通知する", async () => {
      const a = await createUser({ role: "AGENT" });
      const b = await createUser({ role: "ADMIN" });
      await createUser({ role: "AGENT", disabled: true });
      const ticket = await resolvedTicket(null);

      await addCustomerReply(ticket.id, "まだ直っていません");

      expect(await statusOf(ticket.id)).toBe("NEW");
      expect(await prisma.notification.count()).toBe(2);
      expect(await prisma.notification.count({ where: { userId: { in: [a.id, b.id] } } })).toBe(2);
    });
  });
});

describe("発言者のラベル（依頼者かどうか）", () => {
  it("ポータルの会話は、依頼者本人の発言かだけを返し、内部のユーザー ID は返さない", async () => {
    const requester = await createUser({ role: "REQUESTER" });
    const agent = await createUser({ role: "AGENT" });
    const ticket = await createTicket(requester.id);
    await loginAs(agent);
    await addMessage(ticket.id, "REPLY", "担当者の返信");
    await loginAs(requester);
    await addCustomerReply(ticket.id, "依頼者の返信");

    const detail = await getMyTicket(ticket.id);

    expect(detail?.events.map((e) => e.fromRequester)).toEqual([false, true]);
    expect(detail).not.toHaveProperty("requesterId");
    expect(detail!.events.map((e) => Object.keys(e.author!))).toEqual([["name"], ["name"]]);
  });
});

describe("簡易ログイン（loginAction）", () => {
  it("停止中のユーザーは、選んでもログインできない", async () => {
    const { loginAction } = await import("@/app/actions/auth");
    const stopped = await createUser({ role: "AGENT", disabled: true });
    const form = new FormData();
    form.set("userId", String(stopped.id));

    await expectRedirect(loginAction(form), "/login");
    expect(await getCurrentUser()).toBeNull();
  });
});
