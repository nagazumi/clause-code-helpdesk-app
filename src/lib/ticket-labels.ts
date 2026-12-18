import type {
  Category,
  Priority,
  Role,
  TicketStatus,
} from "@/generated/prisma/client";

// 画面に出す日本語ラベルと色。サーバー・クライアントのどちらからも使えるよう server-only にしない。

export const STATUSES: TicketStatus[] = ["NEW", "IN_PROGRESS", "ON_HOLD", "RESOLVED"];
export const PRIORITIES: Priority[] = ["URGENT", "HIGH", "NORMAL", "LOW"];
export const CATEGORIES: Category[] = ["ACCOUNT", "BILLING", "BUG", "OTHER"];

export const STATUS_LABEL: Record<TicketStatus, string> = {
  NEW: "新規",
  IN_PROGRESS: "対応中",
  ON_HOLD: "保留",
  RESOLVED: "解決済み",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  URGENT: "緊急",
  HIGH: "高",
  NORMAL: "通常",
  LOW: "低",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  ACCOUNT: "アカウント",
  BILLING: "請求・契約",
  BUG: "不具合",
  OTHER: "その他",
};

// Tailwind は完成したクラス名しか拾えないので、文字列を組み立てずに全て書く
export const PRIORITY_BAR: Record<Priority, string> = {
  URGENT: "bg-priority-urgent",
  HIGH: "bg-priority-high",
  NORMAL: "bg-priority-normal",
  LOW: "bg-priority-low",
};

export const PRIORITY_DOT = PRIORITY_BAR;

const dateTime = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** 例: 12/15 10:42（日本時間） */
export function formatDateTime(date: Date): string {
  return dateTime.format(date);
}

/** 例: 3分前 / 2時間前 / 昨日 / 5日前 */
export function formatRelative(date: Date, now: number = Date.now()): string {
  const minutes = Math.floor((now - date.getTime()) / 60_000);
  if (minutes < 1) return "たった今";
  if (minutes < 60) return `${minutes}分前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}時間前`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "昨日" : `${days}日前`;
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "管理者",
  AGENT: "担当者",
  REQUESTER: "利用者",
};
