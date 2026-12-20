import * as React from 'react';
import {
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	useReactTable
} from '@tanstack/react-table';
import {
	AlertTriangle,
	ArrowDown,
	ArrowUp,
	ArrowUpDown,
	ChevronLeft,
	ChevronRight,
	ChevronsLeft,
	ChevronsRight,
	Columns3,
	Inbox,
	RefreshCw,
	Search
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from './button';
import { Checkbox } from './checkbox';
import { Input } from './input';
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger
} from './dropdown-menu';
import { Skeleton } from './skeleton';

function DataTablePagination({ table, totalRows, pageSizeOptions }) {
	const pageCount = table.getPageCount();
	const { pageIndex, pageSize } = table.getState().pagination;
	const total = totalRows ?? table.getFilteredRowModel().rows.length;
	const from = total === 0 ? 0 : pageIndex * pageSize + 1;
	const to = Math.min(total, (pageIndex + 1) * pageSize);

	return (
		<div className="flex flex-col gap-3 border-t border-[#e4eaf2] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
			<div className="text-xs text-muted-foreground">
				{total === 0 ? 'No rows' : `Showing ${from}–${to} of ${total}`}
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<label className="flex items-center gap-2 text-xs text-muted-foreground">
					Rows
					<select
						className="h-8 rounded-[9px] border border-[#dbe3ee] bg-white px-2.5 text-xs font-medium text-[#334155] shadow-[0_1px_2px_rgba(16,37,64,0.04)] outline-none transition-[border-color,box-shadow] duration-150 focus:border-[#102540]/40 focus:ring-[3px] focus:ring-[#102540]/10"
						value={pageSize}
						onChange={(event) => table.setPageSize(Number(event.target.value))}
					>
						{(pageSizeOptions || [10, 20, 50, 100]).map((size) => (
							<option key={size} value={size}>{size}</option>
						))}
					</select>
				</label>
				<div className="flex items-center gap-1">
					<Button
						type="button"
						variant="outline"
						size="icon"
						className="h-8 w-8"
						onClick={() => table.setPageIndex(0)}
						disabled={!table.getCanPreviousPage()}
						aria-label="First page"
					>
						<ChevronsLeft className="h-4 w-4" />
					</Button>
					<Button
						type="button"
						variant="outline"
						size="icon"
						className="h-8 w-8"
						onClick={() => table.previousPage()}
						disabled={!table.getCanPreviousPage()}
						aria-label="Previous page"
					>
						<ChevronLeft className="h-4 w-4" />
					</Button>
					<span className="px-2 text-xs font-medium text-[#475569]">
						Page {pageIndex + 1} of {Math.max(1, pageCount)}
					</span>
					<Button
						type="button"
						variant="outline"
						size="icon"
						className="h-8 w-8"
						onClick={() => table.nextPage()}
						disabled={!table.getCanNextPage()}
						aria-label="Next page"
					>
						<ChevronRight className="h-4 w-4" />
					</Button>
					<Button
						type="button"
						variant="outline"
						size="icon"
						className="h-8 w-8"
						onClick={() => table.setPageIndex(Math.max(0, pageCount - 1))}
						disabled={!table.getCanNextPage()}
						aria-label="Last page"
					>
						<ChevronsRight className="h-4 w-4" />
					</Button>
				</div>
			</div>
		</div>
	);
}

function SortIcon({ direction }) {
	if (direction === 'asc') return <ArrowUp className="h-3.5 w-3.5" />;
	if (direction === 'desc') return <ArrowDown className="h-3.5 w-3.5" />;
	return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
}

export function DataTable({
	columns,
	data = [],
	loading = false,
	error = null,
	onRetry,
	emptyTitle = 'No results',
	emptyDescription = 'Try adjusting your search or filters.',
	emptyIcon,
	enableSelection = false,
	rowSelection,
	onRowSelectionChange,
	getRowId,
	manualPagination = false,
	manualSorting = false,
	manualFiltering = false,
	pageCount,
	pagination,
	onPaginationChange,
	sorting,
	onSortingChange,
	columnVisibility,
	onColumnVisibilityChange,
	initialColumnVisibility,
	searchValue,
	onSearchChange,
	searchPlaceholder = 'Search…',
	hideSearch = false,
	toolbar,
	totalRows,
	initialPageSize = 20,
	pageSizeOptions = [10, 20, 50, 100],
	stickyHeader = false,
	className,
	rowClassName,
	onRowClick
}) {
	const [internalSelection, setInternalSelection] = React.useState({});
	const [internalVisibility, setInternalVisibility] = React.useState(initialColumnVisibility || {});
	const [internalSorting, setInternalSorting] = React.useState([]);
	const [internalSearch, setInternalSearch] = React.useState('');
	const [internalPagination, setInternalPagination] = React.useState({ pageIndex: 0, pageSize: initialPageSize });

	const selection = rowSelection ?? internalSelection;
	const visibility = columnVisibility ?? internalVisibility;
	const sortingState = sorting ?? internalSorting;
	const paginationState = manualPagination
		? (pagination ?? { pageIndex: 0, pageSize: initialPageSize })
		: internalPagination;
	const search = onSearchChange ? (searchValue ?? '') : internalSearch;

	const tableColumns = React.useMemo(() => {
		if (!enableSelection) return columns;
		return [
			{
				id: 'milven-select',
				size: 40,
				enableSorting: false,
				enableHiding: false,
				header: ({ table }) => (
					<Checkbox
						aria-label="Select all rows"
						checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() ? 'indeterminate' : false)}
						onCheckedChange={(checked) => table.toggleAllPageRowsSelected(checked === true)}
					/>
				),
				cell: ({ row }) => (
					<Checkbox
						aria-label="Select row"
						checked={row.getIsSelected()}
						disabled={!row.getCanSelect()}
						onCheckedChange={(checked) => row.toggleSelected(checked === true)}
					/>
				)
			},
			...columns
		];
	}, [columns, enableSelection]);

	const table = useReactTable({
		data,
		columns: tableColumns,
		state: {
			sorting: sortingState,
			columnVisibility: visibility,
			rowSelection: selection,
			globalFilter: onSearchChange ? undefined : internalSearch,
			...(manualPagination ? { pagination: paginationState } : {})
		},
		enableRowSelection: enableSelection,
		onRowSelectionChange: (updater) => {
			const next = typeof updater === 'function' ? updater(selection) : updater;
			if (onRowSelectionChange) onRowSelectionChange(next);
			else setInternalSelection(next);
		},
		onColumnVisibilityChange: (updater) => {
			const next = typeof updater === 'function' ? updater(visibility) : updater;
			if (onColumnVisibilityChange) onColumnVisibilityChange(next);
			else setInternalVisibility(next);
		},
		onSortingChange: (updater) => {
			const next = typeof updater === 'function' ? updater(sortingState) : updater;
			if (onSortingChange) onSortingChange(next);
			else setInternalSorting(next);
		},
		onGlobalFilterChange: setInternalSearch,
		onPaginationChange: (updater) => {
			const next = typeof updater === 'function' ? updater(paginationState) : updater;
			if (manualPagination && onPaginationChange) onPaginationChange(next);
			else setInternalPagination(next);
		},
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
		manualPagination,
		manualSorting,
		manualFiltering: manualFiltering || Boolean(onSearchChange),
		pageCount: manualPagination ? pageCount : undefined,
		getRowId
	});

	const leafColumns = table.getVisibleLeafColumns();
	const selectedCount = Object.keys(selection).length;

	return (
		<div className={cn('w-full min-w-0 max-w-full overflow-hidden rounded-[14px] border border-[#e4eaf2] bg-white shadow-card', className)}>
			{(!hideSearch || toolbar || selectedCount > 0) && (
				<div className="flex flex-col gap-3 border-b border-[#e4eaf2] bg-white px-3.5 py-3 md:flex-row md:items-center md:justify-between">
					<div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
						{!hideSearch && (
							<div className="relative w-full sm:max-w-xs">
								<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
								<Input
									value={search}
									onChange={(event) => {
										if (onSearchChange) onSearchChange(event.target.value);
										else setInternalSearch(event.target.value);
									}}
									placeholder={searchPlaceholder}
									className="h-[38px] rounded-[10px] bg-white pl-9"
									aria-label={searchPlaceholder}
								/>
							</div>
						)}
						{toolbar}
					</div>
					<div className="flex items-center gap-2">
						{selectedCount > 0 && (
							<span className="inline-flex h-6 items-center rounded-full bg-[#eff6ff] px-2.5 text-xs font-medium text-[#1d4ed8]">
								{selectedCount} selected
							</span>
						)}
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button variant="outline" size="sm" className="h-9 gap-2 rounded-[9px]">
									<Columns3 className="h-4 w-4" />
									Columns
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" className="w-52">
								<DropdownMenuLabel>Visible columns</DropdownMenuLabel>
								<DropdownMenuSeparator />
								{table.getAllLeafColumns().filter((column) => column.getCanHide()).map((column) => (
									<DropdownMenuCheckboxItem
										key={column.id}
										checked={column.getIsVisible()}
										onCheckedChange={(checked) => column.toggleVisibility(checked === true)}
										onSelect={(event) => event.preventDefault()}
									>
										{typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id}
									</DropdownMenuCheckboxItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</div>
			)}

			{error ? (
				<div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
					<div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#fef2f2] text-[#dc2626]">
						<AlertTriangle className="h-6 w-6" />
					</div>
					<div>
						<p className="text-sm font-semibold text-[#102540]">Could not load this table</p>
						<p className="mt-1 text-xs text-muted-foreground">{typeof error === 'string' ? error : 'Please try again.'}</p>
					</div>
					{onRetry ? (
						<Button variant="outline" size="sm" onClick={onRetry} className="gap-2">
							<RefreshCw className="h-4 w-4" /> Retry
						</Button>
					) : null}
				</div>
			) : (
				<div className={cn('w-full min-w-0 overflow-x-auto', stickyHeader && 'max-h-[70vh] overflow-y-auto')}>
					<table className="w-full caption-bottom text-sm" style={{ minWidth: table.getTotalSize() }}>
						<thead className={cn('bg-[#f8fafc]', stickyHeader && 'sticky top-0 z-10')}>
							{table.getHeaderGroups().map((headerGroup) => (
								<tr key={headerGroup.id} className="border-b border-border">
									{headerGroup.headers.map((header) => {
										const canSort = header.column.getCanSort();
										return (
											<th
												key={header.id}
												colSpan={header.colSpan}
												className="h-11 px-3 text-left align-middle text-[11px] font-semibold uppercase tracking-wide text-[#64748b]"
												style={{ width: header.getSize(), minWidth: header.column.columnDef.minSize }}
											>
												{header.isPlaceholder ? null : canSort ? (
													<button
														type="button"
														className="inline-flex items-center gap-1.5 rounded-md py-1 text-left hover:text-[#102540]"
														onClick={header.column.getToggleSortingHandler()}
													>
														{flexRender(header.column.columnDef.header, header.getContext())}
														<SortIcon direction={header.column.getIsSorted()} />
													</button>
												) : (
													flexRender(header.column.columnDef.header, header.getContext())
												)}
											</th>
										);
									})}
								</tr>
							))}
						</thead>
						<tbody>
							{loading ? (
								Array.from({ length: 6 }).map((_, rowIndex) => (
									<tr key={`skeleton-${rowIndex}`} className="border-b border-border/70">
										{leafColumns.map((column, columnIndex) => (
											<td key={`${column.id}-${columnIndex}`} className="px-3 py-3">
												<Skeleton className={cn('h-4', columnIndex === 0 ? 'w-3/4' : 'w-1/2')} />
											</td>
										))}
									</tr>
								))
							) : table.getRowModel().rows.length === 0 ? (
								<tr>
									<td colSpan={Math.max(1, leafColumns.length)} className="px-6 py-14">
										<div className="flex flex-col items-center gap-3 text-center">
											<div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f1f5f9] text-[#64748b]">
												{emptyIcon || <Inbox className="h-6 w-6" />}
											</div>
											<div>
												<p className="text-sm font-semibold text-[#102540]">{emptyTitle}</p>
												<p className="mt-1 text-xs text-muted-foreground">{emptyDescription}</p>
											</div>
										</div>
									</td>
								</tr>
							) : (
								table.getRowModel().rows.map((row) => (
									<tr
										key={row.id}
										data-state={row.getIsSelected() ? 'selected' : undefined}
										className={cn(
											'border-b border-border/70 transition-colors hover:bg-[#f8fbff] data-[state=selected]:bg-[#eff6ff]',
											onRowClick && 'cursor-pointer',
											rowClassName
										)}
										onClick={onRowClick ? () => onRowClick(row.original) : undefined}
									>
										{row.getVisibleCells().map((cell) => (
											<td key={cell.id} className="px-3 py-2.5 align-middle text-[#334155]">
												{flexRender(cell.column.columnDef.cell, cell.getContext())}
											</td>
										))}
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			)}

			{!error && !loading && table.getRowModel().rows.length > 0 && (table.getPageCount() > 1 || manualPagination) && (
				<DataTablePagination table={table} totalRows={totalRows} pageSizeOptions={pageSizeOptions} />
			)}
		</div>
	);
}
