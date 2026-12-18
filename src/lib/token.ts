// 推測できないトークン（セッション・招待・リセットで共通）。DB には SHA-256 だけを置く。
// server-only を付けない：スクリプトからも使えるようにするため。
import { createHash, randomBytes } from "node:crypto";

/** 43 文字の base64url（32 byte）以外は、DB を引く前に捨てる */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const newToken = () => randomBytes(32).toString("base64url");

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
