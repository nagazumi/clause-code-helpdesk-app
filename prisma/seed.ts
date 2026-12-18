import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";
import { assertSeedAllowed } from "./seed-guard";

config({ path: ".env.local" });

// 全データを消す前に、接続先と環境を確かめる（本番・手元以外のサーバーでは中止）
assertSeedAllowed(process.env.DATABASE_URL, process.env.NODE_ENV);

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

/** 開発用ユーザー共通のパスワード（README に記載）。本番では使わない */
export const DEV_PASSWORD = "helpdesk-dev-password";

async function main() {
  const passwordHash = await hashPassword(DEV_PASSWORD);
  // 何度実行しても同じ状態になるよう、いったん全削除してから作り直す（POC 用）
  await prisma.session.deleteMany();
  await prisma.loginThrottle.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.ticketEvent.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.faq.deleteMany();
  await prisma.user.deleteMany();

  // --- ユーザー（簡易ログインで切り替える対象） ---
  const [tanaka, nakamura, kobayashi, yamamoto, minato, sato] = await Promise.all([
    prisma.user.create({ data: { name: "田中", email: "tanaka@example.com", role: "AGENT", passwordHash } }),
    prisma.user.create({ data: { name: "中村", email: "nakamura@example.com", role: "AGENT", passwordHash } }),
    prisma.user.create({ data: { name: "小林", email: "kobayashi@example.com", role: "ADMIN", passwordHash } }),
    prisma.user.create({ data: { name: "山本 美咲", email: "yamamoto@example.com", role: "REQUESTER", passwordHash } }),
    prisma.user.create({ data: { name: "株式会社ミナト", email: "minato@example.com", role: "REQUESTER", passwordHash } }),
    prisma.user.create({ data: { name: "佐藤 健", email: "sato@example.com", role: "REQUESTER", passwordHash } }),
  ]);
  // 停止中のスタッフ（ログイン・担当者の候補・通知の宛先に出ないことの確認用）
  await prisma.user.create({
    data: { name: "高橋（停止中）", email: "takahashi@example.com", role: "AGENT", passwordHash, disabledAt: new Date() },
  });

  // --- チケット（案Aのモックと同じ内容） ---
  const loginTicket = await prisma.ticket.create({
    data: {
      subject: "ログインできない（二段階認証コードが届かない）",
      description:
        "今朝からログインできません。認証コードのメールが届かず、迷惑メールも確認しましたが見当たりません。",
      status: "IN_PROGRESS",
      priority: "URGENT",
      category: "ACCOUNT",
      requesterId: yamamoto.id,
      assigneeId: tanaka.id,
      dueAt: new Date(new Date().setHours(17, 0, 0, 0)),
      createdAt: minutesAgo(150),
      events: {
        create: [
          { type: "CREATED", authorId: yamamoto.id, createdAt: minutesAgo(150) },
          { type: "PRIORITY_CHANGE", meta: { from: "NORMAL", to: "URGENT" }, createdAt: minutesAgo(148) },
          {
            type: "NOTE",
            authorId: tanaka.id,
            body: "メール配信ログを確認。直近2時間、このドメイン宛が遅延している。インフラ担当に確認中。",
            createdAt: minutesAgo(130),
          },
          {
            type: "REPLY",
            authorId: tanaka.id,
            body: "ご不便をおかけしています。現在、メール配信の遅延を調査しています。判明次第ご連絡します。",
            createdAt: minutesAgo(118),
          },
          { type: "STATUS_CHANGE", authorId: tanaka.id, meta: { from: "NEW", to: "IN_PROGRESS" }, createdAt: minutesAgo(118) },
        ],
      },
    },
  });

  const invoiceTicket = await prisma.ticket.create({
    data: {
      subject: "請求書の宛名を変更したい",
      description: "来月分から、請求書の宛名を新しい社名に変更したいです。",
      status: "NEW",
      priority: "NORMAL",
      category: "BILLING",
      requesterId: minato.id,
      assigneeId: tanaka.id,
      createdAt: minutesAgo(25),
      events: { create: [{ type: "CREATED", authorId: minato.id, createdAt: minutesAgo(25) }] },
    },
  });

  await prisma.ticket.create({
    data: {
      subject: "CSV エクスポートが途中で止まる",
      description: "顧客一覧を CSV に出力すると、途中で止まって完了しません。",
      status: "IN_PROGRESS",
      priority: "HIGH",
      category: "BUG",
      requesterId: sato.id,
      assigneeId: nakamura.id,
      createdAt: minutesAgo(60),
      events: { create: [{ type: "CREATED", authorId: sato.id, createdAt: minutesAgo(60) }] },
    },
  });

  await prisma.ticket.create({
    data: {
      subject: "メンバー追加の権限について",
      description: "メンバーを追加できる権限を、一般ユーザーにも与えられますか。",
      status: "ON_HOLD",
      priority: "LOW",
      category: "ACCOUNT",
      requesterId: yamamoto.id,
      assigneeId: tanaka.id,
      createdAt: minutesAgo(60 * 26),
      events: { create: [{ type: "CREATED", authorId: yamamoto.id, createdAt: minutesAgo(60 * 26) }] },
    },
  });

  await prisma.ticket.create({
    data: {
      subject: "API キーの再発行をお願いします",
      description: "誤って API キーを公開してしまったため、再発行をお願いします。",
      status: "NEW",
      priority: "HIGH",
      category: "ACCOUNT",
      requesterId: sato.id,
      createdAt: minutesAgo(60 * 27),
      events: { create: [{ type: "CREATED", authorId: sato.id, createdAt: minutesAgo(60 * 27) }] },
    },
  });

  await prisma.ticket.create({
    data: {
      subject: "請求書の再発行",
      description: "先月分の請求書を再発行してください。",
      status: "RESOLVED",
      priority: "NORMAL",
      category: "BILLING",
      requesterId: yamamoto.id,
      assigneeId: kobayashi.id,
      resolvedAt: minutesAgo(60 * 48),
      createdAt: minutesAgo(60 * 72),
      events: { create: [{ type: "CREATED", authorId: yamamoto.id, createdAt: minutesAgo(60 * 72) }] },
    },
  });

  // --- 通知（田中さん宛） ---
  await prisma.notification.createMany({
    data: [
      { userId: tanaka.id, ticketId: loginTicket.id, message: "山本 美咲さんがチケット #" + loginTicket.id + " に返信しました", createdAt: minutesAgo(3) },
      { userId: tanaka.id, ticketId: invoiceTicket.id, message: "#" + invoiceTicket.id + " があなたに割り当てられました", createdAt: minutesAgo(25) },
      { userId: tanaka.id, ticketId: loginTicket.id, message: "#" + loginTicket.id + " の期限まで残り2時間です", createdAt: minutesAgo(60) },
    ],
  });

  // --- FAQ ---
  await prisma.faq.createMany({
    data: [
      { category: "ACCOUNT", sortOrder: 1, question: "パスワードを再設定するには？", answer: "ログイン画面の「パスワードを忘れた方」から、登録メールアドレス宛に再設定リンクを送れます。" },
      { category: "BILLING", sortOrder: 2, question: "請求書の宛名を変更したい", answer: "契約者情報の変更後に再発行できます。サポートまでチケットでご連絡ください。" },
      { category: "ACCOUNT", sortOrder: 3, question: "担当者を追加するには？", answer: "管理者権限のアカウントで「メンバー」から招待できます。" },
      { category: "OTHER", sortOrder: 4, question: "データをエクスポートしたい", answer: "設定の「データ」から CSV でダウンロードできます。" },
    ],
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
