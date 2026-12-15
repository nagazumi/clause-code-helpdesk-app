"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { markAllReadAction, markReadAction } from "@/app/actions/notifications";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type BellItem = {
  id: number;
  message: string;
  when: string;
  href: string | null;
  read: boolean;
};

export function BellMenu({ items, unread }: { items: BellItem[]; unread: number }) {
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `通知（未読 ${unread}件）` : "通知"}
        >
          <Bell />
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-destructive px-1 text-[11px] leading-4 text-white"
            >
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-80 gap-0 p-0">
        <div className="flex items-center justify-between border-b px-3.5 py-2.5">
          <h2 className="text-sm font-semibold">通知</h2>
          {unread > 0 && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => startTransition(() => markAllReadAction())}
            >
              すべて既読にする
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <p className="px-3.5 py-6 text-center text-sm text-muted-foreground">
            新しい通知はありません。
          </p>
        ) : (
          <ul className="max-h-96 overflow-auto">
            {items.map((item) => {
              const body = (
                <>
                  <span className="block">{item.message}</span>
                  <time className="block text-xs text-muted-foreground">{item.when}</time>
                </>
              );
              const className = cn(
                "block border-b px-3.5 py-2.5 text-sm last:border-b-0",
                !item.read && "bg-accent/60 font-medium",
              );
              return (
                <li key={item.id}>
                  {item.href ? (
                    <Link
                      href={item.href}
                      className={cn(className, "hover:bg-muted")}
                      onClick={() => {
                        setOpen(false);
                        if (!item.read) startTransition(() => markReadAction(item.id));
                      }}
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className={className}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
