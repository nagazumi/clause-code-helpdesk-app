import { describe, expect, it } from "vitest";
import { countTickets, listTickets } from "@/lib/tickets";
import { createTicket, createUser } from "../support/factories";
import { loginAs } from "../support/session";

// スタッフ画面の一覧の絞り込み（?view=&status=&q=）。「自分の担当」と「未割り当て」は解決済みを除く。

async function setup() {
  const requester = await createUser({ name: "山本 美咲", role: "REQUESTER" });
  const me = await createUser({ name: "田中", role: "AGENT" });
  const other = await createUser({ name: "中村", role: "AGENT" });
  const mineOpen = await createTicket(requester.id, { subject: "私の対応中", assigneeId: me.id, status: "IN_PROGRESS" });
  const mineDone = await createTicket(requester.id, { subject: "私の解決済み", assigneeId: me.id, status: "RESOLVED" });
  const unassigned = await createTicket(requester.id, { subject: "未割り当て" });
  const unassignedDone = await createTicket(requester.id, { subject: "未割り当ての解決済み", status: "RESOLVED" });
  const others = await createTicket(requester.id, { subject: "他の人の担当", assigneeId: other.id });
  await loginAs(me);
  return { requester, mineOpen, mineDone, unassigned, unassignedDone, others };
}

const ids = (list: { id: number }[]) => list.map((t) => t.id).sort((a, b) => a - b);

describe("listTickets", () => {
  it("mine: 自分の担当で、解決済みを除く", async () => {
    const { mineOpen } = await setup();

    expect(ids(await listTickets({ view: "mine" }))).toEqual([mineOpen.id]);
  });

  it("unassigned: 未割り当てで、解決済みを除く", async () => {
    const { unassigned } = await setup();

    expect(ids(await listTickets({ view: "unassigned" }))).toEqual([unassigned.id]);
  });

  it("all: 全件（解決済みも含む）", async () => {
    await setup();

    expect(await listTickets({ view: "all" })).toHaveLength(5);
  });

  it("status を指定すると、解決済みも出る", async () => {
    const { mineDone } = await setup();

    expect(ids(await listTickets({ view: "mine", status: "RESOLVED" }))).toEqual([mineDone.id]);
  });

  it("検索：件名・依頼者名・番号（#付きも）で絞れる", async () => {
    const { unassigned, requester } = await setup();

    expect(ids(await listTickets({ view: "all", q: "未割り当ての解決済み" }))).toHaveLength(1);
    expect(await listTickets({ view: "all", q: requester.name })).toHaveLength(5);
    expect(ids(await listTickets({ view: "all", q: `#${unassigned.id}` }))).toEqual([unassigned.id]);
    expect(ids(await listTickets({ view: "all", q: String(unassigned.id) }))).toEqual([unassigned.id]);
  });
});

describe("countTickets", () => {
  it("mine / unassigned は解決済みを除き、all と status は全体を数える", async () => {
    await setup();

    const counts = await countTickets();

    expect(counts).toMatchObject({ mine: 1, unassigned: 1, all: 5 });
    expect(counts.status).toMatchObject({ RESOLVED: 2 });
  });
});
