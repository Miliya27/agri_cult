import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { STRINGS } from '@/lib/strings'

interface TablePaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (nextPage: number) => void
}

export function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
}: TablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1
  const end = Math.min(total, page * pageSize)

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-1 pt-4 text-sm sm:flex-row">
      <p className="text-muted-foreground tabular-nums">
        {STRINGS.pages.admin.showingPrefix} {start}–{end} {STRINGS.pages.admin.ofLabel} {total}
      </p>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="h-8 gap-1"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.admin.previousPage}</span>
        </Button>
        <span className="min-w-12 text-center text-xs text-muted-foreground tabular-nums">
          {page} / {totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="h-8 gap-1"
        >
          <span>{STRINGS.pages.admin.nextPage}</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
