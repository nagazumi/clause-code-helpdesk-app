import { expect } from "vitest";
import { clearSession, setSession } from "@/lib/session";

/** 本物の setSession() でログイン状態を作る（cookie はメモリ上の置き場に入る） */
export async function loginAs(user: { id: number }): Promise<void> {
  await setSession(user.id);
}

export async function logout(): Promise<void> {
  await clearSession();
}

/** redirect() / notFound() が投げる例外の digest を取り出す。投げられなければテスト失敗 */
async function digestOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const digest = (error as { digest?: unknown }).digest;
    if (typeof digest === "string") return digest;
    throw error;
  }
  throw new Error("redirect() / notFound() が呼ばれず、そのまま完了しました");
}

/** 例: expectRedirect(requireUser(), "/login") */
export async function expectRedirect(promise: Promise<unknown>, path: string): Promise<void> {
  // digest は "NEXT_REDIRECT;<replace|push>;<パス>;<ステータス>;" の形
  const digest = await digestOf(promise);
  expect(digest.startsWith("NEXT_REDIRECT;")).toBe(true);
  expect(digest.split(";")[2]).toBe(path);
}

/** 例: expectNotFound(Promise.resolve().then(() => parseTicketId("abc"))) */
export async function expectNotFound(promise: Promise<unknown>): Promise<void> {
  expect(await digestOf(promise)).toBe("NEXT_HTTP_ERROR_FALLBACK;404");
}
