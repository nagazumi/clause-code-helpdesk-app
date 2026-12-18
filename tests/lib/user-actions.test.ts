import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { changeUserRoleAction, saveUserAction, setUserDisabledAction } from "@/app/actions/users";
import { createTicket, createUser } from "../support/factories";
import { expectRedirect, loginAs } from "../support/session";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

describe("ユーザー管理の Server Action", () => {
  it("管理者以外は弾かれる", async () => {
    const target = await createUser({ role: "AGENT" });
    await loginAs(await createUser({ role: "AGENT" }));
    await expectRedirect(setUserDisabledAction(target.id, true, ""), "/admin");
    await expectRedirect(changeUserRoleAction(target.id, "ADMIN", ""), "/admin");
    await expectRedirect(saveUserAction({}, form({ name: "a", email: "a@example.com", role: "AGENT" })), "/admin");
  });

  it("不正な id・役割・付け替え先は、lib に渡さずエラーにする", async () => {
    await loginAs(await createUser({ role: "ADMIN" }));
    const agent = await createUser({ role: "AGENT" });
    expect((await setUserDisabledAction(-1, true, "")).error).toBeTruthy();
    expect((await setUserDisabledAction(1.5, true, "")).error).toBeTruthy();
    expect((await setUserDisabledAction(agent.id, true, "abc")).error).toBeTruthy();
    expect((await changeUserRoleAction(agent.id, "ROOT", "")).error).toBeTruthy();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).disabledAt).toBeNull();
  });

  it("付け替え先の '' は指定なし、'none' は未割り当て、数字はそのスタッフ", async () => {
    await loginAs(await createUser({ role: "ADMIN" }));
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    await createTicket(requester.id, { assigneeId: agent.id, status: "NEW" });
    expect((await setUserDisabledAction(agent.id, true, "")).error).toBeTruthy();
    expect((await setUserDisabledAction(agent.id, true, "none")).error).toBeUndefined();
  });

  it("追加フォーム：エラー時は入力値を返し、成功すると保存される", async () => {
    await loginAs(await createUser({ role: "ADMIN" }));
    const bad = await saveUserAction({}, form({ name: "山田", email: "bad", role: "AGENT" }));
    expect(bad.error).toBeTruthy();
    expect(bad.values).toMatchObject({ name: "山田", email: "bad" });
    const ok = await saveUserAction({}, form({ name: "山田", email: "y@example.com", role: "AGENT" }));
    expect(ok.ok).toBe(true);
    expect(await prisma.user.count({ where: { email: "y@example.com", role: "AGENT" } })).toBe(1);
  });

  it("編集フォーム（id あり）は名前とメールだけ更新し、役割は変えない", async () => {
    await loginAs(await createUser({ role: "ADMIN" }));
    const agent = await createUser({ role: "AGENT" });
    await saveUserAction({}, form({ id: String(agent.id), name: "改名", email: "n@example.com", role: "ADMIN" }));
    expect(await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).toMatchObject({ name: "改名", role: "AGENT" });
  });
});
