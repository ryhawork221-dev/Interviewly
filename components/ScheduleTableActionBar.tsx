"use client";

import type { Table } from "@tanstack/react-table";
import { Trash2, X } from "lucide-react";
import * as React from "react";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";

interface ScheduleTableActionBarProps<T> {
  table: Table<T>;
  onDelete: (rows: T[]) => void | Promise<void>;
  deleting?: boolean;
}

export function ScheduleTableActionBar<T>({
  table,
  onDelete,
  deleting = false,
}: ScheduleTableActionBarProps<T>) {
  const rows = table.getFilteredSelectedRowModel().rows;

  const onOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open) {
        table.toggleAllRowsSelected(false);
      }
    },
    [table],
  );

  const onDeleteSelected = React.useCallback(() => {
    void onDelete(rows.map((row) => row.original));
  }, [onDelete, rows]);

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
        <ActionBarItem
          variant="destructive"
          onClick={onDeleteSelected}
          disabled={deleting}
        >
          <Trash2 />
          {deleting ? "Deleting…" : "Delete"}
        </ActionBarItem>
      </ActionBarGroup>
    </ActionBar>
  );
}
