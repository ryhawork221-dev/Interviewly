"use client";

import { flexRender, type Column, type Header, type Table as TanstackTable } from "@tanstack/react-table";
import { useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";

import { DataTablePagination } from "@/components/data-table/data-table-pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { getColumnPinningStyle } from "@/lib/data-table";
import { cn } from "@/lib/utils";

function isFixedWidthColumn<TData>(column: Column<TData>) {
  const { minSize, maxSize } = column.columnDef;
  return (
    minSize !== undefined &&
    maxSize !== undefined &&
    minSize === maxSize
  );
}

function shouldTruncateCell<TData>(column: Column<TData>) {
  const meta = column.columnDef.meta;
  if (meta?.truncate === false) return false;
  return Boolean(meta?.truncate || meta?.widthRatio !== undefined);
}

function getDataTableCellClassName<TData>(column: Column<TData>) {
  const meta = column.columnDef.meta;
  const fixed = isFixedWidthColumn(column);
  const hasRatio = meta?.widthRatio !== undefined;
  const fitContent = meta?.fitContent ?? (!meta?.truncate && !hasRatio && !fixed);

  return cn(
    meta?.className,
    (meta?.truncate || hasRatio) && "min-w-0 whitespace-normal",
    fitContent && "w-px whitespace-nowrap",
  );
}

type ColumnLayoutContext = {
  fixedTotalPx: number;
  totalRatio: number;
};

function buildColumnLayoutContext<TData>(
  headers: Header<TData, unknown>[],
): ColumnLayoutContext {
  const fixedTotalPx = headers
    .filter((header) => isFixedWidthColumn(header.column))
    .reduce((sum, header) => sum + header.column.getSize(), 0);

  const totalRatio = headers.reduce(
    (sum, header) => sum + (header.column.columnDef.meta?.widthRatio ?? 0),
    0,
  );

  return { fixedTotalPx, totalRatio };
}

/** Pixel widths — calc(% + px) is ignored on table cols in most browsers. */
function getColumnWidthStyle<TData>(
  column: Column<TData>,
  context: ColumnLayoutContext,
  tableWidth: number,
): CSSProperties {
  if (isFixedWidthColumn(column)) {
    const size = column.getSize();
    return { width: size, minWidth: size, maxWidth: size };
  }

  const ratio = column.columnDef.meta?.widthRatio;
  if (ratio !== undefined && context.totalRatio > 0 && tableWidth > 0) {
    const flexible = Math.max(0, tableWidth - context.fixedTotalPx);
    const px = Math.max(0, Math.floor((flexible * ratio) / context.totalRatio));
    return { width: px, maxWidth: px, minWidth: 0 };
  }

  return {};
}

interface DataTableProps<TData> extends ComponentProps<"div"> {
  table: TanstackTable<TData>;
  actionBar?: ReactNode;
  onRowClick?: (row: TData) => void;
  showPagination?: boolean;
  pageSizeOptions?: number[];
  emptyMessage?: string;
  /** Cap height to parent; body scrolls with sticky headers (no blank fill) */
  fillHeight?: boolean;
  /** Skeleton body rows only; keeps filters, header, and pagination */
  loading?: boolean;
  loadingRowCount?: number;
}

export function DataTable<TData>({
  table,
  actionBar,
  onRowClick,
  showPagination = true,
  pageSizeOptions,
  emptyMessage = "No results.",
  fillHeight = false,
  loading = false,
  loadingRowCount = 10,
  children,
  className,
  ...props
}: DataTableProps<TData>) {
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [tableWidth, setTableWidth] = useState(0);

  const headerGroup = table.getHeaderGroups()[0];
  const layoutContext = headerGroup
    ? buildColumnLayoutContext(headerGroup.headers)
    : { fixedTotalPx: 0, totalRatio: 0 };
  const visibleColumns = table.getVisibleLeafColumns();

  useLayoutEffect(() => {
    const node = tableContainerRef.current;
    if (!node) return;

    const updateWidth = () => {
      setTableWidth(node.clientWidth);
    };

    updateWidth();

    const observer = new ResizeObserver(() => {
      updateWidth();
    });
    observer.observe(node);

    return () => observer.disconnect();
  }, [headerGroup?.headers.length]);

  const getWidthStyle = (column: Column<TData>) =>
    getColumnWidthStyle(column, layoutContext, tableWidth);

  const rows = table.getRowModel().rows;
  const leafColumns = table.getVisibleLeafColumns();
  const showFooter =
    !loading &&
    rows.length > 0 &&
    leafColumns.some((column) => column.columnDef.footer != null);
  const footerHeaderByColumnId = new Map(
    (table.getFooterGroups()[0]?.headers ?? []).map((header) => [
      header.column.id,
      header,
    ]),
  );

  return (
    <div
      className={cn(
        "flex w-full flex-col gap-2.5 overflow-hidden",
        fillHeight && "min-h-0 flex-1",
        className,
      )}
      {...props}
    >
      {children ? <div className="shrink-0">{children}</div> : null}
      <div
        ref={tableContainerRef}
        className={cn(
          "rounded-md border",
          fillHeight
            ? "min-h-0 flex-1 overflow-auto"
            : "overflow-hidden",
        )}
      >
        <Table
          className={cn(
            "w-full table-fixed",
            fillHeight && "border-separate border-spacing-0",
          )}
          containerClassName={fillHeight ? "overflow-visible" : undefined}
        >
          {headerGroup ? (
            <colgroup>
              {headerGroup.headers.map((header) => (
                <col
                  key={header.id}
                  style={getWidthStyle(header.column)}
                />
              ))}
            </colgroup>
          ) : null}
          <TableHeader
            className={
              fillHeight
                ? "sticky top-0 z-20 bg-background"
                : undefined
            }
          >
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className={fillHeight ? "border-0" : undefined}>
                {group.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    colSpan={header.colSpan}
                    className={cn(
                      getDataTableCellClassName(header.column),
                      fillHeight && "border-b border-border bg-background",
                    )}
                    style={{
                      ...getWidthStyle(header.column),
                      ...getColumnPinningStyle({ column: header.column }),
                    }}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody
            className={
              fillHeight ? "[&_tr:last-child>td]:border-b-0" : undefined
            }
          >
            {loading
              ? Array.from({ length: loadingRowCount }).map((_, rowIndex) => (
                  <TableRow
                    key={`loading-${rowIndex}`}
                    className={cn("hover:bg-transparent", fillHeight && "border-0")}
                  >
                    {visibleColumns.map((column) => (
                      <TableCell
                        key={column.id}
                        className={cn(
                          getDataTableCellClassName(column),
                          fillHeight && "border-b border-border",
                        )}
                        style={{
                          ...getWidthStyle(column),
                          ...getColumnPinningStyle({ column }),
                        }}
                      >
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : rows.length
                ? rows.map((row) => (
                    <TableRow
                      key={row.id}
                      data-state={row.getIsSelected() && "selected"}
                      className={cn(
                        onRowClick && "cursor-pointer",
                        fillHeight && "border-0",
                      )}
                      onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell
                          key={cell.id}
                          className={cn(
                            getDataTableCellClassName(cell.column),
                            fillHeight && "border-b border-border",
                          )}
                          style={{
                            ...getWidthStyle(cell.column),
                            ...getColumnPinningStyle({ column: cell.column }),
                          }}
                        >
                          {shouldTruncateCell(cell.column) ? (
                            <div className="min-w-0 truncate">
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )}
                            </div>
                          ) : (
                            flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                : (
                    <TableRow className={fillHeight ? "border-0" : undefined}>
                      <TableCell
                        colSpan={table.getAllColumns().length}
                        className={cn(
                          "h-24 text-center",
                          fillHeight && "border-b border-border",
                        )}
                      >
                        {emptyMessage}
                      </TableCell>
                    </TableRow>
                  )}
          </TableBody>
          {showFooter ? (
            <TableFooter>
              <TableRow className="hover:bg-transparent">
                {leafColumns.map((column) => {
                  const header = footerHeaderByColumnId.get(column.id);
                  return (
                    <TableCell
                      key={column.id}
                      className={getDataTableCellClassName(column)}
                      style={{
                        ...getWidthStyle(column),
                        ...getColumnPinningStyle({ column }),
                      }}
                    >
                    {column.columnDef.footer
                        ? flexRender(
                            column.columnDef.footer,
                            header?.getContext() ?? {
                              table,
                              column,
                              header: header as never,
                            },
                          )
                        : null}
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
      {showPagination || actionBar ? (
        <div className="flex shrink-0 flex-col gap-2.5">
          {showPagination ? (
            <DataTablePagination
              table={table}
              pageSizeOptions={pageSizeOptions}
            />
          ) : null}
          {actionBar &&
            table.getFilteredSelectedRowModel().rows.length > 0 &&
            actionBar}
        </div>
      ) : null}
    </div>
  );
}
