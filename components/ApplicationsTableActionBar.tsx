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

interface ApplicationRow {
  _id: string;
}

interface ApplicationsTableActionBarProps<T extends ApplicationRow> {
  table: Table<T>;
  onDelete: (ids: string[]) => void | Promise<void>;
  deleting?: boolean;
}

export function ApplicationsTableActionBar<T extends ApplicationRow>({
  table,
  onDelete,
  deleting = false,
}: ApplicationsTableActionBarProps<T>) {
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
    void onDelete(rows.map((row) => row.original._id));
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
