export type UserRole = 'farmer' | 'operator' | 'admin'

/** Money and decimal values are serialized as strings to avoid float precision errors. */
export type DecimalString = string

/** ISO-8601 UTC timestamp string (e.g. "2026-07-01T05:30:00Z"). */
export type IsoTimestamp = string

export interface ApiErrorResponse {
  detail: string
  code?: string
}

export interface FastApiValidationIssue {
  loc: Array<string | number>
  msg: string
  type: string
}

export interface FastApiValidationErrorResponse {
  detail: FastApiValidationIssue[]
}

export interface SlotConflictErrorResponse extends ApiErrorResponse {
  code: 'SLOT_CONFLICT'
  alternatives?: AllocationAlternative[]
}

export type AnyApiErrorResponse =
  | ApiErrorResponse
  | FastApiValidationErrorResponse
  | SlotConflictErrorResponse

export interface PaginationParams {
  limit?: number
  offset?: number
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
}

// --- Auth & Villages ---

export interface AuthUser {
  id: number
  name: string
  role: UserRole
  phone?: string
  email?: string | null
  farmer_id?: number | null
  operator_id?: number | null
}

export interface RegisterRequest {
  name: string
  phone: string
  password: string
  village_id: number
}

export interface RegisterResponse {
  id: number
  name: string
  phone: string
  role: 'farmer'
}

export interface LoginRequest {
  phone: string
  password: string
}

export interface LoginResponse {
  access_token: string
  token_type: 'bearer'
  user: AuthUser
}

export type MeResponse = AuthUser

export interface Village {
  id: number
  name: string
  latitude: DecimalString
  longitude: DecimalString
}

// --- Farmers & Group Rates ---

export interface GroupRate {
  id: number
  name: string
  discount_percent: DecimalString
}

export interface Farmer {
  id: number
  user_id: number
  name: string
  phone: string
  village_id: number
  village_name?: string
  group_rate_id: number | null
  group_rate_name?: string | null
  address_note: string | null
  created_at: IsoTimestamp
}

export interface CreateFarmerRequest {
  name: string
  phone: string
  password: string
  village_id: number
  group_rate_id?: number | null
  address_note?: string | null
}

export interface UpdateFarmerRequest {
  name?: string
  village_id?: number
  group_rate_id?: number | null
  address_note?: string | null
}

// --- Fields ---

export interface Field {
  id: number
  farmer_id: number
  village_id: number
  name: string
  area_acres: DecimalString
  crop_type: string | null
  latitude?: DecimalString | null
  longitude?: DecimalString | null
}

export interface CreateFieldRequest {
  name: string
  village_id: number
  area_acres: DecimalString
  crop_type?: string | null
  latitude?: DecimalString | null
  longitude?: DecimalString | null
}

export interface UpdateFieldRequest {
  name?: string
  village_id?: number
  area_acres?: DecimalString
  crop_type?: string | null
  latitude?: DecimalString | null
  longitude?: DecimalString | null
}

// --- Machine Types, Fleet & Operators ---

export type MachineTypeCode =
  | 'tractor_rotavator'
  | 'seed_drill'
  | 'combine_harvester'
  | 'straw_reaper'
  | 'small_tool'

export type BillingUnit = 'hour' | 'acre' | 'day'

export type MachineStatus = 'available' | 'maintenance' | 'broken' | 'retired'

export interface MachineType {
  id: number
  code: MachineTypeCode
  name: string
  billing_unit: BillingUnit
  rate: DecimalString
  deposit: DecimalString
  service_interval_hours: number | null
  needs_operator: boolean
  is_assumed_rate?: boolean
}

export interface Machine {
  id: number
  machine_type_id: number
  machine_type_name?: string
  machine_type_code?: MachineTypeCode
  name: string
  registration: string | null
  status: MachineStatus
  engine_hours: DecimalString
  last_service_hours: DecimalString
  home_village_id: number
  home_village_name?: string
  service_due?: boolean
}

export interface CreateMachineRequest {
  machine_type_id: number
  name: string
  registration?: string | null
  status?: MachineStatus
  engine_hours?: DecimalString
  last_service_hours?: DecimalString
  home_village_id: number
}

export interface UpdateMachineRequest {
  name?: string
  registration?: string | null
  status?: MachineStatus
  engine_hours?: DecimalString
  last_service_hours?: DecimalString
  home_village_id?: number
}

export interface Operator {
  id: number
  user_id: number
  name: string
  phone: string
  home_village_id: number
  home_village_name?: string
  skills: MachineTypeCode[]
  daily_wage: DecimalString
  is_available: boolean
}

export interface CreateOperatorRequest {
  name: string
  phone: string
  password: string
  home_village_id: number
  skills: MachineTypeCode[]
  daily_wage: DecimalString
  is_available?: boolean
}

export interface UpdateOperatorRequest {
  home_village_id?: number
  skills?: MachineTypeCode[]
  daily_wage?: DecimalString
  is_available?: boolean
}

// --- Bookings ---

/** Matches backend ALLOWED_TRANSITIONS in app/services/booking_service.py. */
export type BookingStatus =
  | 'requested'
  | 'allocated'
  | 'in_progress'
  | 'completed'
  | 'billed'
  | 'closed'
  | 'cancelled'
  | 'rejected'

export type BookingPriority = 1 | 2 | 3

export interface CreateBookingRequest {
  field_id: number
  machine_type_id: number
  requested_start: IsoTimestamp
  estimated_quantity: DecimalString
  notes?: string | null
}

export interface CreateBookingResponse {
  id: number
  status: BookingStatus
  priority: BookingPriority
  estimated_cost: DecimalString
  machine_type: string
}

export interface BookingAllocationSummary {
  machine_id?: number
  machine_name: string
  operator_id?: number | null
  operator_name: string | null
  slot_start?: IsoTimestamp
  slot_end?: IsoTimestamp
}

export interface Booking {
  id: number
  farmer_id: number
  farmer_name?: string
  field_id: number
  field_name?: string
  village_id?: number
  village_name?: string
  machine_type_id: number
  machine_type: string
  requested_start: IsoTimestamp
  estimated_duration_minutes: number | null
  estimated_quantity: DecimalString
  estimated_cost: DecimalString
  priority: BookingPriority
  status: BookingStatus
  notes: string | null
  rejection_reason?: string | null
  allocation?: BookingAllocationSummary | null
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
}

export interface CancelBookingRequest {
  reason?: string
}

export interface RejectBookingRequest {
  reason: string
}

export interface BookingListParams extends PaginationParams {
  status?: BookingStatus
  village_id?: number
  from?: IsoTimestamp
  to?: IsoTimestamp
}

// --- Allocation & Schedule ---

export type AllocationSuggestionStatus = 'suggested' | 'no_resource'

export type AllocationStatus = 'active' | 'released'

export interface AllocationSuggestRequest {
  booking_id: number
}

export interface AllocationSuggestion {
  machine_id: number
  machine_name: string
  operator_id: number | null
  operator_name: string | null
  slot_start: IsoTimestamp
  slot_end: IsoTimestamp
  travel_buffer_minutes: number
  score: number
  reason: string
}

export interface AllocationAlternative {
  machine_id: number
  machine_name?: string
  operator_id: number | null
  operator_name?: string | null
  slot_start?: IsoTimestamp
  slot_end?: IsoTimestamp
  travel_buffer_minutes?: number
  score: number
  reason: string
}

export interface RejectedCandidate {
  machine_id: number
  machine_name?: string
  reason: string
}

export interface AllocationSuggestResponse {
  booking_id: number
  allocation_status: AllocationSuggestionStatus
  suggestion: AllocationSuggestion | null
  alternatives: AllocationAlternative[]
  rejected: RejectedCandidate[]
}

export interface AllocationConfirmRequest {
  booking_id: number
  machine_id: number
  operator_id: number | null
  slot_start: IsoTimestamp
  slot_end: IsoTimestamp
}

export interface Allocation {
  id: number
  booking_id: number
  machine_id: number
  machine_name?: string
  operator_id: number | null
  operator_name?: string | null
  slot_start: IsoTimestamp
  slot_end: IsoTimestamp
  travel_buffer_minutes: number
  score: number | DecimalString | null
  reason: string | null
  status: AllocationStatus
  job_id?: number
}

export interface BatchSuggestRequest {
  date: string
}

export interface BatchSuggestResponse {
  date: string
  items: AllocationSuggestResponse[]
  total: number
}

export interface AllocationReleaseResponse {
  id: number
  booking_id: number
  status: AllocationStatus
  booking_status: BookingStatus
}

export interface AllocationExplainResponse {
  booking_id: number
  booking_status: BookingStatus
  allocation_id: number | null
  stored_reason: string | null
  rejected: RejectedCandidate[]
}

export interface ScheduleParams {
  from: IsoTimestamp
  to: IsoTimestamp
  machine_id?: number
  operator_id?: number
}

export interface ScheduleItem {
  allocation_id: number
  booking_id: number
  machine_id: number
  machine_name: string
  operator_id: number | null
  operator_name: string | null
  farmer_name?: string
  village_name?: string
  slot_start: IsoTimestamp
  slot_end: IsoTimestamp
  travel_buffer_minutes?: number
  status?: AllocationStatus
  booking_status?: BookingStatus
}

// --- Jobs & Fuel ---

export type JobStatus =
  | 'assigned'
  | 'in_progress'
  | 'completed'
  | 'confirmed'
  | 'disputed'

export type JobPhotoKind = 'start' | 'completion'

export interface JobPhoto {
  id: number
  job_id: number
  url: string
  kind: JobPhotoKind
  uploaded_at: IsoTimestamp
}

export interface FuelLog {
  id: number
  machine_id: number
  job_id: number | null
  litres: DecimalString
  cost: DecimalString | null
  logged_at: IsoTimestamp
}

export interface Job {
  id: number
  booking_id: number
  allocation_id: number
  machine_id?: number
  machine_name?: string
  operator_id?: number | null
  operator_name?: string | null
  farmer_name?: string
  field_name?: string
  field_area_acres?: DecimalString | null
  crop_type?: string | null
  field_latitude?: DecimalString | null
  field_longitude?: DecimalString | null
  village_name?: string
  scheduled_start?: IsoTimestamp | null
  status: JobStatus
  started_at: IsoTimestamp | null
  completed_at: IsoTimestamp | null
  start_meter: DecimalString | null
  end_meter: DecimalString | null
  area_acres: DecimalString | null
  hours_worked: DecimalString | null
  farmer_confirmed_at: IsoTimestamp | null
  notes: string | null
  photos?: JobPhoto[]
  fuel_logs?: FuelLog[]
}

export interface JobListParams extends PaginationParams {
  status?: JobStatus
}

export interface StartJobRequest {
  start_meter: DecimalString
}

export interface CompleteJobPayload {
  end_meter: DecimalString
  area_acres?: DecimalString
  diesel_litres?: DecimalString
  photo: File
}

export interface ConfirmJobResponse extends Job {
  invoice_id?: number
}

export interface CreateFuelLogRequest {
  litres: DecimalString
  cost?: DecimalString | null
}

// --- Billing, Payments & Tool Rentals ---

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid'

export type PaymentMethod = 'cash' | 'upi'

export interface Invoice {
  id: number
  booking_id: number | null
  tool_rental_id?: number | null
  farmer_id: number
  farmer_name?: string
  machine_type_name?: string
  quantity: DecimalString
  unit: BillingUnit
  rate: DecimalString
  subtotal: DecimalString
  discount: DecimalString
  extra_charges: DecimalString
  total: DecimalString
  paid: DecimalString
  balance: DecimalString
  status: InvoiceStatus
  issued_at: IsoTimestamp
  payments?: Payment[]
}

export interface InvoiceListParams extends PaginationParams {
  status?: InvoiceStatus
  farmer_id?: number
}

export interface Payment {
  id: number
  invoice_id: number
  amount: DecimalString
  method: PaymentMethod
  reference: string | null
  paid_at: IsoTimestamp
  recorded_by: number
  recorded_by_name?: string
}

export interface PaymentListParams extends PaginationParams {
  village_id?: number
  invoice_id?: number
  farmer_id?: number
}

export interface RecordPaymentRequest {
  amount: DecimalString
  method: PaymentMethod
  reference?: string | null
}

export interface RecordPaymentResponse {
  payment_id: number
  invoice_id: number
  total: DecimalString
  paid: DecimalString
  balance: DecimalString
  invoice_status: InvoiceStatus
}

export type ToolCondition = 'good' | 'damaged'

export interface ToolRental {
  id: number
  farmer_id: number
  farmer_name?: string
  machine_id: number
  machine_name?: string
  issued_at: IsoTimestamp
  due_at: IsoTimestamp
  returned_at: IsoTimestamp | null
  deposit_paid: DecimalString
  condition_on_return: ToolCondition | null
  damage_charge: DecimalString
  late_fee: DecimalString
  refund_amount: DecimalString | null
  extra_owed?: DecimalString
  invoice_id?: number | null
}

export interface ToolRentalListParams extends PaginationParams {
  overdue?: boolean
}

export interface IssueToolRentalRequest {
  farmer_id: number
  machine_id: number
  due_at: IsoTimestamp
  deposit_paid?: DecimalString
}

export interface ReturnToolRentalRequest {
  condition_on_return: ToolCondition
  damage_charge?: DecimalString
  returned_at?: IsoTimestamp
}

// --- Maintenance ---

export type MaintenanceKind = 'service' | 'breakdown'

export type MaintenanceStatus = 'open' | 'done'

export interface MaintenanceRecord {
  id: number
  machine_id: number
  machine_name?: string
  kind: MaintenanceKind
  status: MaintenanceStatus
  description: string
  reported_by: number
  reported_by_name?: string
  started_at: IsoTimestamp
  ended_at: IsoTimestamp | null
  engine_hours_at: DecimalString | null
  parts_used: string | null
  cost: DecimalString | null
}

export interface ReportBreakdownRequest {
  machine_id: number
  description: string
  engine_hours_at?: DecimalString | null
}

export interface AffectedBooking {
  booking_id: number
  allocation_id: number
  farmer_id: number
  status: BookingStatus
}

export interface BreakdownResponse {
  record: MaintenanceRecord
  machine_status: MachineStatus
  affected_bookings: AffectedBooking[]
}

export interface MaintenanceListParams extends PaginationParams {
  status?: MaintenanceStatus
  machine_id?: number
}

export interface CreateMaintenanceRequest {
  machine_id: number
  kind: MaintenanceKind
  description: string
}

export interface CompleteMaintenanceRequest {
  parts_used?: string | null
  cost?: DecimalString | null
  engine_hours_at?: DecimalString | null
}

export interface UpdateMaintenanceRequest {
  status?: MaintenanceStatus
  description?: string
  ended_at?: IsoTimestamp | null
  parts_used?: string | null
  cost?: DecimalString | null
}

// --- Notifications ---

export interface NotificationItem {
  id: number
  user_id: number
  message: string
  is_read: boolean
  created_at: IsoTimestamp
}

export interface NotificationListParams extends PaginationParams {
  unread_only?: boolean
}

// --- Analytics ---

export interface AnalyticsDateRangeParams {
  from?: IsoTimestamp
  to?: IsoTimestamp
}

export interface AnalyticsSummary {
  revenue_total: DecimalString
  billed_total?: DecimalString
  outstanding_total: DecimalString
  jobs_completed: number
  bookings_pending: number
  running_cost_total: DecimalString
  cash_total?: DecimalString
  upi_total?: DecimalString
}

export interface RevenueByMachineItem {
  machine_id: number
  machine_name: string
  revenue: DecimalString
  jobs: number
  hours: DecimalString
}

export interface UtilisationItem {
  machine_id: number
  machine_name: string
  booked_hours: DecimalString
  available_hours: DecimalString
  utilisation_percent: DecimalString
}

export interface DuesByVillageItem {
  village_id: number
  village_name: string
  outstanding: DecimalString
  farmers_count: number
}

export type RevenueTrendGroup = 'day' | 'week'

export interface RevenueTrendItem {
  period: IsoTimestamp
  revenue: DecimalString
}

export interface RevenueTrendResponse {
  group: RevenueTrendGroup
  items: RevenueTrendItem[]
}

export interface OperatorPaymentItem {
  operator_id: number
  operator_name: string
  jobs: number
  hours: DecimalString
  daily_wage: DecimalString
  estimated_pay: DecimalString
}
