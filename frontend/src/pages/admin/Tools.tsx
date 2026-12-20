import { Hammer, Loader2, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { issueToolRental, listToolRentals, returnToolRental } from '@/api/billing'
import { listFarmers } from '@/api/farmers'
import { listMachines, listMachineTypes } from '@/api/machines'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  formatDateTime,
  formatInr,
  istDateTimeInputToUtcIso,
  normalizeNonNegativeMoneyInput,
} from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type { Farmer, Machine, MachineType, ToolCondition, ToolRental } from '@/types/api'

function isOverdue(rental: ToolRental): boolean {
  if (rental.returned_at) return false
  return Date.parse(rental.due_at) < Date.now()
}

function IssueToolBody({
  farmers,
  tools,
  onIssued,
  onClose,
}: {
  farmers: Farmer[]
  tools: Machine[]
  onIssued: () => Promise<void>
  onClose: () => void
}) {
  const [farmerId, setFarmerId] = useState('')
  const [machineId, setMachineId] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [deposit, setDeposit] = useState('1000.00')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!farmerId || !machineId || !dueAt) {
      setFormError('Select farmer, tool, and due date.')
      return
    }
    const utcDue = istDateTimeInputToUtcIso(dueAt)
    if (!utcDue) {
      setFormError('Enter a valid due date and time.')
      return
    }
    const normalizedDeposit = normalizeNonNegativeMoneyInput(deposit)
    if (normalizedDeposit === null) {
      setFormError('Enter a valid deposit amount.')
      return
    }
    setFormError(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      await issueToolRental({
        farmer_id: Number(farmerId),
        machine_id: Number(machineId),
        due_at: utcDue,
        deposit_paid: normalizedDeposit,
      })
      await onIssued()
      toast.success(STRINGS.pages.admin.toolsIssuedToast)
      onClose()
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {formError && <ErrorMessage message={formError} />}
      {Boolean(submitError) && <ErrorMessage error={submitError} />}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="tool-farmer">{STRINGS.pages.admin.pendingColFarmer}</FieldLabel>
          <Select value={farmerId} onValueChange={setFarmerId} disabled={submitting}>
            <SelectTrigger id="tool-farmer" className="h-10 w-full">
              <SelectValue placeholder="Select farmer" />
            </SelectTrigger>
            <SelectContent>
              {farmers.map((farmer) => (
                <SelectItem key={farmer.id} value={String(farmer.id)}>
                  {farmer.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="tool-machine">Tool</FieldLabel>
          <Select value={machineId} onValueChange={setMachineId} disabled={submitting}>
            <SelectTrigger id="tool-machine" className="h-10 w-full">
              <SelectValue placeholder="Select tool" />
            </SelectTrigger>
            <SelectContent>
              {tools.map((tool) => (
                <SelectItem key={tool.id} value={String(tool.id)}>
                  {tool.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="tool-due">{STRINGS.pages.admin.toolsDueDateLabel}</FieldLabel>
            <Input
              id="tool-due"
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
              disabled={submitting}
              className="h-10"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="tool-deposit">
              {STRINGS.pages.admin.toolsDepositLabel}
            </FieldLabel>
            <Input
              id="tool-deposit"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={deposit}
              onChange={(event) => setDeposit(event.target.value)}
              disabled={submitting}
              className="h-10 tabular-nums"
            />
          </Field>
        </div>
      </FieldGroup>

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          {STRINGS.common.cancel}
        </Button>
        <Button type="submit" disabled={submitting} className="gap-1.5">
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          <span>{STRINGS.pages.admin.toolsIssueAction}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

function ReturnToolBody({
  rental,
  onReturned,
  onClose,
}: {
  rental: ToolRental
  onReturned: () => Promise<void>
  onClose: () => void
}) {
  const [condition, setCondition] = useState<ToolCondition>('good')
  const [damageCharge, setDamageCharge] = useState('0.00')
  const [damageError, setDamageError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<ToolRental | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalizedDamage = normalizeNonNegativeMoneyInput(damageCharge)
    if (normalizedDamage === null) {
      setDamageError('Enter a valid damage charge (0 or higher).')
      return
    }
    setDamageError(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      const updated = await returnToolRental(rental.id, {
        condition_on_return: condition,
        damage_charge: normalizedDamage,
      })
      setResult(updated)
      await onReturned()
      toast.success(STRINGS.pages.admin.toolsReturnedToast)
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  if (result) {
    return (
      <div className="space-y-4">
        <p className="text-sm font-medium text-foreground">
          {STRINGS.pages.admin.toolsReturnSummaryTitle}
        </p>
        <dl className="divide-y divide-border rounded-md border border-border px-3 text-sm">
          <div className="flex items-center justify-between py-2">
            <dt className="text-muted-foreground">Deposit paid</dt>
            <dd className="tabular-nums text-foreground">{formatInr(result.deposit_paid)}</dd>
          </div>
          <div className="flex items-center justify-between py-2">
            <dt className="text-muted-foreground">{STRINGS.pages.admin.toolsLateFeeLabel}</dt>
            <dd className="tabular-nums text-foreground">-{formatInr(result.late_fee)}</dd>
          </div>
          <div className="flex items-center justify-between py-2">
            <dt className="text-muted-foreground">Damage charge</dt>
            <dd className="tabular-nums text-foreground">-{formatInr(result.damage_charge)}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5 font-semibold">
            <dt className="text-foreground">{STRINGS.pages.admin.toolsRefundLabel}</dt>
            <dd className="tabular-nums text-primary">
              {formatInr(result.refund_amount ?? '0.00')}
            </dd>
          </div>
          {result.extra_owed && result.extra_owed !== '0.00' && (
            <div className="flex items-center justify-between py-2 font-semibold text-destructive">
              <dt>Extra owed</dt>
              <dd className="tabular-nums">{formatInr(result.extra_owed)}</dd>
            </div>
          )}
          {result.invoice_id && (
            <div className="flex items-center justify-between py-2 text-xs text-muted-foreground">
              <dt>Invoice generated</dt>
              <dd className="tabular-nums text-foreground">#{result.invoice_id}</dd>
            </div>
          )}
        </dl>
        <DialogFooter>
          <Button type="button" onClick={onClose} className="w-full sm:w-auto">
            {STRINGS.pages.admin.toolsDoneAction}
          </Button>
        </DialogFooter>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {Boolean(submitError) && <ErrorMessage error={submitError} />}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="return-condition">
            {STRINGS.pages.admin.toolsConditionLabel}
          </FieldLabel>
          <Select
            value={condition}
            onValueChange={(value) => setCondition(value as ToolCondition)}
            disabled={submitting}
          >
            <SelectTrigger id="return-condition" className="h-10 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="good">{STRINGS.pages.admin.toolsConditionGood}</SelectItem>
              <SelectItem value="damaged">
                {STRINGS.pages.admin.toolsConditionDamaged}
              </SelectItem>
            </SelectContent>
          </Select>
        </Field>

        <Field data-invalid={Boolean(damageError)}>
          <FieldLabel htmlFor="return-damage">
            {STRINGS.pages.admin.toolsDamageLabel}
          </FieldLabel>
          <Input
            id="return-damage"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={damageCharge}
            onChange={(event) => {
              setDamageCharge(event.target.value)
              if (damageError) setDamageError(null)
            }}
            disabled={submitting}
            className="h-10 tabular-nums"
          />
          {damageError && <FieldError>{damageError}</FieldError>}
        </Field>
      </FieldGroup>

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          {STRINGS.common.cancel}
        </Button>
        <Button type="submit" disabled={submitting} className="gap-1.5">
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          <span>{STRINGS.pages.admin.toolsReturnAction}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AdminTools() {
  const [rentals, setRentals] = useState<ToolRental[]>([])
  const [farmers, setFarmers] = useState<Farmer[]>([])
  const [machines, setMachines] = useState<Machine[]>([])
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [tab, setTab] = useState<'active' | 'overdue' | 'returned' | 'all'>('active')
  const [issueOpen, setIssueOpen] = useState(false)
  const [returnTarget, setReturnTarget] = useState<ToolRental | null>(null)

  const refetchRentals = useCallback(async () => {
    const response = await listToolRentals(
      tab === 'overdue' ? { overdue: true, limit: 100 } : { limit: 100 },
    )
    setRentals(response.items)
  }, [tab])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [rentalsRes, farmersRes, machinesRes, typesRes] = await Promise.all([
        listToolRentals(tab === 'overdue' ? { overdue: true, limit: 100 } : { limit: 100 }),
        listFarmers({ limit: 100 }),
        listMachines({ limit: 100 }),
        listMachineTypes(),
      ])
      setRentals(rentalsRes.items)
      setFarmers(farmersRes.items)
      setMachines(machinesRes.items)
      setMachineTypes(typesRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [tab])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listToolRentals(tab === 'overdue' ? { overdue: true, limit: 100 } : { limit: 100 }),
      listFarmers({ limit: 100 }),
      listMachines({ limit: 100 }),
      listMachineTypes(),
    ])
      .then(([rentalsRes, farmersRes, machinesRes, typesRes]) => {
        if (!cancelled) {
          setRentals(rentalsRes.items)
          setFarmers(farmersRes.items)
          setMachines(machinesRes.items)
          setMachineTypes(typesRes.items)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab])

  const farmerNames = useMemo(
    () => new Map(farmers.map((farmer) => [farmer.id, farmer.name])),
    [farmers],
  )

  const machineNames = useMemo(
    () => new Map(machines.map((machine) => [machine.id, machine.name])),
    [machines],
  )

  const toolMachines = useMemo(() => {
    const smallToolTypeIds = new Set(
      machineTypes.filter((t) => t.code === 'small_tool').map((t) => t.id),
    )
    const smallTools = machines.filter(
      (machine) =>
        machine.machine_type_code === 'small_tool' ||
        smallToolTypeIds.has(machine.machine_type_id),
    )
    return smallTools.length > 0 ? smallTools : machines
  }, [machines, machineTypes])

  const filtered = useMemo(() => {
    if (tab === 'active') return rentals.filter((item) => !item.returned_at)
    if (tab === 'returned') return rentals.filter((item) => Boolean(item.returned_at))
    return rentals
  }, [rentals, tab])

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.toolsTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.toolsSubtitle}
          </p>
        </div>
        <Button
          type="button"
          onClick={() => setIssueOpen(true)}
          className="h-10 gap-1.5 sm:w-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.admin.toolsIssueAction}</span>
        </Button>
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as 'active' | 'overdue' | 'returned' | 'all')}
      >
        <TabsList>
          <TabsTrigger value="active">{STRINGS.pages.admin.toolsTabActive}</TabsTrigger>
          <TabsTrigger value="overdue">{STRINGS.pages.admin.toolsOverdueBadge}</TabsTrigger>
          <TabsTrigger value="returned">{STRINGS.pages.admin.toolsTabReturned}</TabsTrigger>
          <TabsTrigger value="all">{STRINGS.pages.admin.toolsTabAll}</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadData()} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Hammer}
              title={STRINGS.pages.admin.toolsNoRentals}
              description={STRINGS.pages.admin.toolsEmptyDescription}
              className="py-10"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{STRINGS.pages.admin.pendingColId}</TableHead>
                  <TableHead>Tool</TableHead>
                  <TableHead>{STRINGS.pages.admin.pendingColFarmer}</TableHead>
                  <TableHead>{STRINGS.pages.admin.toolsDueDateLabel}</TableHead>
                  <TableHead className="text-right">Deposit</TableHead>
                  <TableHead className="text-right">
                    {STRINGS.pages.admin.toolsLateFeeLabel}
                  </TableHead>
                  <TableHead className="text-right">
                    {STRINGS.pages.admin.toolsRefundLabel}
                  </TableHead>
                  <TableHead className="text-right">Extra owed</TableHead>
                  <TableHead className="text-right">
                    {STRINGS.pages.admin.pendingColAction}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((rental) => {
                  const overdue = isOverdue(rental)
                  return (
                    <TableRow
                      key={rental.id}
                      className={cn(overdue && 'bg-destructive/5 hover:bg-destructive/10')}
                    >
                      <TableCell className="tabular-nums text-muted-foreground">
                        #{rental.id}
                      </TableCell>
                      <TableCell className="font-medium">
                        {rental.machine_name ??
                          machineNames.get(rental.machine_id) ??
                          `Tool #${rental.machine_id}`}
                      </TableCell>
                      <TableCell>
                        {rental.farmer_name ??
                          farmerNames.get(rental.farmer_id) ??
                          `Farmer #${rental.farmer_id}`}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-muted-foreground">
                            {formatDateTime(rental.due_at)}
                          </span>
                          {overdue && (
                            <Badge
                              variant="outline"
                              className="border-destructive/30 bg-destructive/10 text-destructive"
                            >
                              {STRINGS.pages.admin.toolsOverdueBadge}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatInr(rental.deposit_paid)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatInr(rental.late_fee)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {rental.refund_amount !== null ? formatInr(rental.refund_amount) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {rental.extra_owed && rental.extra_owed !== '0.00'
                          ? formatInr(rental.extra_owed)
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        {!rental.returned_at ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setReturnTarget(rental)}
                            className="h-8"
                          >
                            {STRINGS.pages.admin.toolsReturnAction}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {rental.condition_on_return ?? 'Returned'}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.admin.toolsIssueTitle}</DialogTitle>
            <DialogDescription>{STRINGS.pages.admin.toolsSubtitle}</DialogDescription>
          </DialogHeader>
          <IssueToolBody
            key={issueOpen ? 'open' : 'closed'}
            farmers={farmers}
            tools={toolMachines}
            onIssued={refetchRentals}
            onClose={() => setIssueOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(returnTarget)}
        onOpenChange={(open) => {
          if (!open) setReturnTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.admin.toolsReturnTitle}</DialogTitle>
            <DialogDescription>
              {returnTarget
                ? `${returnTarget.machine_name ?? machineNames.get(returnTarget.machine_id) ?? `Tool #${returnTarget.machine_id}`} · ${returnTarget.farmer_name ?? farmerNames.get(returnTarget.farmer_id) ?? ''}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {returnTarget && (
            <ReturnToolBody
              key={returnTarget.id}
              rental={returnTarget}
              onReturned={refetchRentals}
              onClose={() => setReturnTarget(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
