"use client";

import type { Table } from "@tanstack/react-table";
import { Bot, ChevronDown, CircleDot, Trash2, X } from "lucide-react";
import * as React from "react";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
} from "@/types";

interface ApplicationRow {
  _id: string;
}

interface ApplicationsTableActionBarProps<T extends ApplicationRow> {
  table: Table<T>;
  onDelete: (ids: string[]) => void | Promise<void>;
  onChangeStatus: (ids: string[], status: ApplicationStatus) => void | Promise<void>;
  onChangeBot?: (ids: string[], bot: boolean) => void | Promise<void>;
  deleting?: boolean;
  updating?: boolean;
}

export function ApplicationsTableActionBar<T extends ApplicationRow>({
  table,
  onDelete,
  onChangeStatus,
  onChangeBot,
  deleting = false,
  updating = false,
}: ApplicationsTableActionBarProps<T>) {
  const rows = table.getFilteredSelectedRowModel().rows;
  const ids = React.useMemo(() => rows.map((row) => row.original._id), [rows]);
  const busy = deleting || updating;

  const onOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open) {
        table.toggleAllRowsSelected(false);
      }
    },
    [table],
  );

  const onDeleteSelected = React.useCallback(() => {
    void onDelete(ids);
  }, [onDelete, ids]);

  return (
    <ActionBar open={rows.length > 0} onOpenChange={onOpenChange}>
      <ActionBarSelection>
        <span className="font-medium">{rows.length}</span>
        <span>selected</span>
        <ActionBarSeparator />
        <ActionBarClose onClick={() => onOpenChange(false)}>
          <X />
        </ActionBarClose>
      </ActionBarSelection>
      <ActionBarSeparator />
      <ActionBarGroup>
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={busy}
            render={<ActionBarItem />}
          >
            <CircleDot />
            Status
            <ChevronDown className="size-3.5 opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" side="top" className="w-44">
            {APPLICATION_STATUSES.map((status) => (
              <DropdownMenuItem
                key={status}
                disabled={busy}
                onClick={() => void onChangeStatus(ids, status)}
              >
                {APPLICATION_STATUS_LABELS[status]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {onChangeBot ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={busy}
              render={<ActionBarItem />}
            >
              <Bot />
              Bot
              <ChevronDown className="size-3.5 opacity-60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" side="top" className="w-44">
              <DropdownMenuItem
                disabled={busy}
                onClick={() => void onChangeBot(ids, true)}
              >
                Mark as bot
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={busy}
                onClick={() => void onChangeBot(ids, false)}
              >
                Mark as non-bot
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <ActionBarItem
          variant="destructive"
          onClick={onDeleteSelected}
          disabled={busy}
        >
          <Trash2 />
          {deleting ? "Deleting…" : "Delete"}
        </ActionBarItem>
      </ActionBarGroup>
    </ActionBar>
  );
}
