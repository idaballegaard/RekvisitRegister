import { clearAuthSession, getAccessToken, UnauthorizedError } from './auth.service'

export class PublicPropLoanConflictError extends Error {}

export interface AssociationContactPerson {
  name: string
  email: string
  phone: string
}

export interface AssociationProfile {
  name: string
  contactPerson: AssociationContactPerson | null
  storageLocations: StorageLocation[]
}

export interface AssociationDirectoryEntry {
  id: string
  name: string
}

export interface AssociationOverviewEntry extends Omit<AssociationProfile, 'name'> {
  id: string
  name: string | null
  hasUnavailableContactInformation: boolean
  hasUnavailableStorageLocations: boolean
}

export interface PublicPropSearchResult {
  id: string
  name: string
  description: string
  imageIds: string[]
  association: AssociationDirectoryEntry
}

export interface PublicPropOccupiedPeriod {
  id: string
  type: 'reservation' | 'loan'
  startDate: string
  endDate: string
}

export interface PublicPropDetail {
  id: string
  name: string
  description: string
  imageIds: string[]
  dimensions: AssociationProp['dimensions']
  quantity: number
  colour: string
  historicalPeriod: string
  condition: string
  tags: string[]
  placement: string
  storageLocation: Omit<StorageLocation, 'id'>
  association: {
    id: string
    name: string
    contactPerson: AssociationContactPerson | null
  }
  occupiedPeriods: PublicPropOccupiedPeriod[]
  pendingLoanPeriods: { startDate: string; endDate: string }[]
}

export interface PublicPropSearchInput {
  q?: string
  associationId?: string
  fromDate?: string
  toDate?: string
}

export interface PublicPropLoanRequestInput {
  startDate: string
  endDate: string
  borrowerMessage?: string
  projectId?: string
}

export interface StorageLocation {
  id: string
  address: string
  postalCode: string
  city: string
}

export interface AssociationProp {
  id: string
  name: string
  description: string
  storageLocationId: string
  availability: boolean
  dimensions: {
    height: number
    width: number
    depth: number
    unit: string
  }
  quantity: number
  colour: string
  placement: string
  tags: string[]
  condition: string
  historicalPeriod: string
  imageIds?: string[]
}

export interface AssociationReservation {
  id: string
  propId: string
  startDate: string
  endDate: string
  createdAt: string
  projectId?: string
}

export interface AssociationLoan {
  id: string
  type: 'loan' | 'lending'
  propName: string
  propId?: string
  imageId?: string
  associationName: string
  projectId?: string
  projectName?: string
  startDate: string
  endDate: string
  status: 'Afventer svar' | 'Godkendt' | 'Afvist' | 'Afleveret' | 'Annulleret'
}

export interface AssociationLoanDetail extends AssociationLoan {
  borrowerMessage: string | null
  rejectionReason: string | null
  requesterName: string | null
}

export type LoanDecision = 'Godkendt' | 'Afvist' | 'Afleveret' | 'Annulleret'

export interface AssociationUser {
  id: string
  firstName: string
  lastName: string
  userName: string
  email: string
  role: 'associationAdmin' | 'propManager' | 'searchUser'
  status: 'active' | 'pending' | 'unverified'
  createdAt: string
}

export interface CreateAssociationUserInput {
  firstName: string
  lastName: string
  userName: string
  email: string
  role: 'propManager' | 'searchUser'
}

export type UpdateAssociationPropInput = Omit<AssociationProp, 'id' | 'imageIds'>

export interface UpdateAssociationInput {
  name: string
  contactPerson: AssociationContactPerson
}

export interface CreateStorageLocationInput {
  address: string
  postalCode: string
  city: string
}

function isAssociationContactPerson(value: unknown): value is AssociationContactPerson {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const contactPerson = value as Partial<AssociationContactPerson>
  return typeof contactPerson.name === 'string'
    && typeof contactPerson.email === 'string'
    && typeof contactPerson.phone === 'string'
}

function isAssociationProfile(value: unknown): value is AssociationProfile {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const association = value as Partial<AssociationProfile>
  return typeof association.name === 'string'
    && Array.isArray(association.storageLocations)
    && association.storageLocations.every(isStorageLocation)
    && (
      association.contactPerson === null
      || isAssociationContactPerson(association.contactPerson)
    )
}

function isAssociationDirectoryEntry(value: unknown): value is AssociationDirectoryEntry {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const association = value as Partial<AssociationDirectoryEntry>
  return typeof association.id === 'string'
    && /^[a-f\d]{24}$/i.test(association.id)
    && typeof association.name === 'string'
    && association.name.trim().length > 0
}

function isPublicPropSearchResult(value: unknown): value is PublicPropSearchResult {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const result = value as Partial<PublicPropSearchResult>
  return typeof result.id === 'string'
    && /^[a-f\d]{24}$/i.test(result.id)
    && typeof result.name === 'string'
    && typeof result.description === 'string'
    && Array.isArray(result.imageIds)
    && result.imageIds.every((id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id))
    && isAssociationDirectoryEntry(result.association)
}

function isPublicPropOccupiedPeriod(value: unknown): value is PublicPropOccupiedPeriod {
  if (typeof value !== 'object' || value === null) return false
  const period = value as Partial<PublicPropOccupiedPeriod>
  return typeof period.id === 'string'
    && /^[a-f\d]{24}$/i.test(period.id)
    && (period.type === 'reservation' || period.type === 'loan')
    && isDateOnly(period.startDate)
    && isDateOnly(period.endDate)
    && period.startDate <= period.endDate
}

function isPublicStorageLocation(value: unknown): value is PublicPropDetail['storageLocation'] {
  if (typeof value !== 'object' || value === null) return false
  const location = value as Partial<PublicPropDetail['storageLocation']>
  return typeof location.address === 'string'
    && typeof location.postalCode === 'string'
    && typeof location.city === 'string'
}

function isPublicPropDetail(value: unknown): value is PublicPropDetail {
  if (typeof value !== 'object' || value === null) return false
  const prop = value as Partial<PublicPropDetail>
  const dimensions = prop.dimensions
  return typeof prop.id === 'string'
    && /^[a-f\d]{24}$/i.test(prop.id)
    && typeof prop.name === 'string'
    && typeof prop.description === 'string'
    && Array.isArray(prop.imageIds)
    && prop.imageIds.every((id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id))
    && typeof dimensions === 'object'
    && dimensions !== null
    && Number.isFinite(dimensions.height)
    && Number.isFinite(dimensions.width)
    && Number.isFinite(dimensions.depth)
    && typeof dimensions.unit === 'string'
    && typeof prop.quantity === 'number'
    && Number.isFinite(prop.quantity)
    && typeof prop.colour === 'string'
    && typeof prop.historicalPeriod === 'string'
    && typeof prop.condition === 'string'
    && Array.isArray(prop.tags)
    && prop.tags.every((tag) => typeof tag === 'string')
    && typeof prop.placement === 'string'
    && isPublicStorageLocation(prop.storageLocation)
    && typeof prop.association === 'object'
    && prop.association !== null
    && isAssociationDirectoryEntry(prop.association)
    && (
      prop.association.contactPerson === null
      || isAssociationContactPerson(prop.association.contactPerson)
    )
    && Array.isArray(prop.occupiedPeriods)
    && prop.occupiedPeriods.every(isPublicPropOccupiedPeriod)
    && Array.isArray(prop.pendingLoanPeriods)
    && prop.pendingLoanPeriods.every((period) => (
      typeof period === 'object' && period !== null
      && isDateOnly(period.startDate) && isDateOnly(period.endDate)
      && period.startDate <= period.endDate
    ))
}

function isStorageLocation(value: unknown): value is StorageLocation {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const location = value as Partial<StorageLocation>
  return typeof location.id === 'string'
    && typeof location.address === 'string'
    && typeof location.postalCode === 'string'
    && typeof location.city === 'string'
}

function isAssociationProp(value: unknown): value is AssociationProp {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const prop = value as Partial<AssociationProp>
  const dimensions = prop.dimensions
  return typeof prop.id === 'string'
    && typeof prop.name === 'string'
    && typeof prop.description === 'string'
    && typeof prop.storageLocationId === 'string'
    && typeof prop.availability === 'boolean'
    && typeof dimensions === 'object'
    && dimensions !== null
    && typeof dimensions.height === 'number'
    && Number.isFinite(dimensions.height)
    && typeof dimensions.width === 'number'
    && Number.isFinite(dimensions.width)
    && typeof dimensions.depth === 'number'
    && Number.isFinite(dimensions.depth)
    && typeof dimensions.unit === 'string'
    && typeof prop.quantity === 'number'
    && Number.isFinite(prop.quantity)
    && typeof prop.colour === 'string'
    && typeof prop.placement === 'string'
    && Array.isArray(prop.tags)
    && prop.tags.every((tag) => typeof tag === 'string')
    && typeof prop.condition === 'string'
    && typeof prop.historicalPeriod === 'string'
    && (prop.imageIds === undefined || (
      Array.isArray(prop.imageIds)
      && prop.imageIds.every((id) => typeof id === 'string' && /^[a-f\d]{24}$/.test(id))
    ))
}

function isAssociationReservation(value: unknown): value is AssociationReservation {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const reservation = value as Partial<AssociationReservation>
  return typeof reservation.id === 'string'
    && typeof reservation.propId === 'string'
    && typeof reservation.startDate === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(reservation.startDate)
    && typeof reservation.endDate === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(reservation.endDate)
    && typeof reservation.createdAt === 'string'
    && (reservation.projectId === undefined || (typeof reservation.projectId === 'string' && /^[a-f\d]{24}$/i.test(reservation.projectId)))
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isAssociationLoan(value: unknown): value is AssociationLoan {
  if (typeof value !== 'object' || value === null) return false
  const loan = value as Partial<AssociationLoan>
  return typeof loan.id === 'string' && /^[a-f\d]{24}$/i.test(loan.id)
    && (loan.type === 'loan' || loan.type === 'lending')
    && typeof loan.propName === 'string' && loan.propName.trim().length > 0
    && (loan.propId === undefined || (typeof loan.propId === 'string' && /^[a-f\d]{24}$/i.test(loan.propId)))
    && (loan.imageId === undefined || (typeof loan.imageId === 'string' && /^[a-f\d]{24}$/.test(loan.imageId)))
    && typeof loan.associationName === 'string' && loan.associationName.trim().length > 0
    && ((loan.projectId === undefined && loan.projectName === undefined)
      || (loan.type === 'loan' && typeof loan.projectId === 'string' && /^[a-f\d]{24}$/i.test(loan.projectId)
        && typeof loan.projectName === 'string' && loan.projectName.trim().length > 0))
    && isDateOnly(loan.startDate) && isDateOnly(loan.endDate)
    && loan.startDate <= loan.endDate
    && ['Afventer svar', 'Godkendt', 'Afvist', 'Afleveret', 'Annulleret'].includes(loan.status ?? '')
}

async function fetchAssociationLoans(path: string, decision?: LoanDecision, rejectionReason?: string): Promise<unknown> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch(path, {
      ...(decision ? { method: 'PATCH', body: JSON.stringify({ status: decision, ...(rejectionReason !== undefined ? { rejectionReason } : {}) }) } : {}),
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(decision ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new Error(decision
      ? 'Afgørelsen kunne ikke bekræftes. Kontrollér forbindelsen, og opdatér lånet for at se den aktuelle status.'
      : 'Lån og udlån kunne ikke hentes. Kontrollér forbindelsen, og prøv igen.')
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error(decision
      ? 'Afgørelsen kunne ikke bekræftes. Opdatér lånet for at se den aktuelle status.'
      : 'Lån og udlån kunne ikke hentes. Prøv igen senere.')
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body
      && typeof body.error === 'string') throw new Error(body.error)
    throw new Error(decision
      ? `Lånet kunne ikke behandles (HTTP ${response.status}). Opdatér lånet for at se den aktuelle status.`
      : `Lån og udlån kunne ikke hentes (HTTP ${response.status}).`)
  }
  return body
}

export async function getCurrentAssociationLoans(): Promise<AssociationLoan[]> {
  const body = await fetchAssociationLoans('/api/associations/current/loans')
  if (typeof body !== 'object' || body === null || !('loans' in body)
    || !Array.isArray(body.loans) || !body.loans.every(isAssociationLoan)) {
    throw new Error('Lån og udlån kunne ikke indlæses. Kontakt teknisk support.')
  }
  return body.loans
}

export async function getCurrentAssociationLoan(loanId: string): Promise<AssociationLoanDetail> {
  const body = await fetchAssociationLoans(`/api/associations/current/loans/${encodeURIComponent(loanId)}`)
  if (typeof body !== 'object' || body === null || !('loan' in body)
    || !isAssociationLoan(body.loan) || !('borrowerMessage' in body.loan)
    || (body.loan.borrowerMessage !== null && typeof body.loan.borrowerMessage !== 'string')
    || !('rejectionReason' in body.loan)
    || (body.loan.rejectionReason !== null && typeof body.loan.rejectionReason !== 'string')
    || !('requesterName' in body.loan)
    || (body.loan.requesterName !== null && (typeof body.loan.requesterName !== 'string' || !body.loan.requesterName.trim()))
    || body.loan.id.toLowerCase() !== loanId.toLowerCase()) {
    throw new Error('Lånet kunne ikke indlæses. Kontakt teknisk support.')
  }

  return { ...body.loan, borrowerMessage: body.loan.borrowerMessage, rejectionReason: body.loan.rejectionReason, requesterName: body.loan.requesterName }
}

export async function decideCurrentAssociationLoan(loanId: string, decision: LoanDecision, rejectionReason?: string): Promise<{ notificationSent?: boolean }> {
  const body = await fetchAssociationLoans(`/api/associations/current/loans/${encodeURIComponent(loanId)}`, decision, rejectionReason)
  if (typeof body !== 'object' || body === null || !('status' in body) || body.status !== decision) {
    throw new Error('Lånets status kunne ikke bekræftes. Opdatér lånet for at se den aktuelle status.')
  }
  if (decision === 'Afvist') {
    if (!('notificationSent' in body) || typeof body.notificationSent !== 'boolean') throw new Error('Afvisningen kunne ikke bekræftes. Opdatér lånet for at se den aktuelle status.')
    return { notificationSent: body.notificationSent }
  }
  return {}
}

function isAssociationUser(value: unknown): value is AssociationUser {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const user = value as Partial<AssociationUser>
  return typeof user.id === 'string'
    && typeof user.firstName === 'string'
    && typeof user.lastName === 'string'
    && typeof user.userName === 'string'
    && typeof user.email === 'string'
    && ['associationAdmin', 'propManager', 'searchUser'].includes(user.role ?? '')
    && ['active', 'pending', 'unverified'].includes(user.status ?? '')
    && typeof user.createdAt === 'string'
    && Number.isFinite(Date.parse(user.createdAt))
}

async function requestAssociationUsers(
  method: 'GET' | 'POST',
  input?: CreateAssociationUserInput,
  userId?: string,
): Promise<unknown> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) throw new UnauthorizedError('Du er ikke logget ind.')

  let response: Response
  try {
    const endpoint = userId
      ? `/api/associations/current/users/${encodeURIComponent(userId)}/invitation`
      : '/api/associations/current/users'
    response = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(input ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(input ? { body: JSON.stringify(input) } : {}),
    })
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    if (method === 'GET') {
      throw new Error('Brugerlisten kunne ikke indlæses. Prøv igen senere.')
    }
    if (userId) {
      throw new Error('Invitationen kunne ikke sendes igen. Prøv igen senere.')
    }
    throw new Error(
      'Brugeroprettelsen kunne ikke gennemføres på grund af en teknisk fejl. '
      + 'Kontrollér, om brugeren allerede står på listen, før du prøver igen.',
    )
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body
      && typeof body.error === 'string') {
      throw new Error(body.error)
    }
    throw new Error(`Brugerne kunne ikke behandles (HTTP ${response.status}).`)
  }
  return body
}

export async function getCurrentAssociationUsers(): Promise<AssociationUser[]> {
  const body = await requestAssociationUsers('GET')
  if (typeof body !== 'object' || body === null || !('users' in body)
    || !Array.isArray(body.users) || !body.users.every(isAssociationUser)) {
    throw new Error('Serveren returnerede ugyldige brugeroplysninger.')
  }
  return body.users
}

export async function createCurrentAssociationUser(
  input: CreateAssociationUserInput,
): Promise<AssociationUser> {
  const body = await requestAssociationUsers('POST', input)
  if (typeof body !== 'object' || body === null || !('user' in body)
    || !isAssociationUser(body.user) || !('message' in body)
    || body.message !== 'Brugeren er oprettet, og en invitation er sendt.') {
    throw new Error('Serveren returnerede ugyldige brugeroplysninger.')
  }
  return body.user
}

export async function resendCurrentAssociationUserInvitation(userId: string): Promise<void> {
  const body = await requestAssociationUsers('POST', undefined, userId)
  if (typeof body !== 'object' || body === null || !('message' in body)
    || body.message !== 'Invitationen er sendt igen.') {
    throw new Error('Serveren returnerede et ugyldigt invitationssvar.')
  }
}

async function imageRequest(
  propId: string,
  method: 'GET' | 'POST' | 'DELETE',
  imageId?: string,
  file?: File,
  source: 'association' | 'search' | 'loan' = 'association',
): Promise<Response> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) throw new UnauthorizedError('Du er ikke logget ind.')
  const path = source === 'search'
    ? `/api/props/${encodeURIComponent(propId)}/images`
    : `/api/associations/current/${source === 'loan' ? 'loans' : 'props'}/${encodeURIComponent(propId)}/images`
  let response: Response
  try {
    response = await fetch(imageId ? `${path}/${encodeURIComponent(imageId)}` : path, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(file ? { 'Content-Type': file.type } : {}),
      },
      ...(file ? { body: file } : {}),
    })
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    let message = `Billedet kunne ikke behandles (HTTP ${response.status}).`
    try {
      const body: unknown = await response.json()
      if (typeof body === 'object' && body !== null && 'error' in body
        && typeof body.error === 'string') {
        message = body.error
      }
    } catch {
      // Some server errors do not have a JSON response.
    }
    throw new Error(message)
  }
  return response
}

export async function uploadPropImage(propId: string, file: File): Promise<string> {
  const response = await imageRequest(propId, 'POST', undefined, file)
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null || !('imageId' in body)
    || typeof body.imageId !== 'string' || !/^[a-f\d]{24}$/.test(body.imageId)) {
    throw new Error('Serveren returnerede et ugyldigt billed-id.')
  }
  return body.imageId
}

export async function getPropImage(propId: string, imageId: string): Promise<Blob> {
  const response = await imageRequest(propId, 'GET', imageId)
  return response.blob()
}

export async function getSearchPropImage(propId: string, imageId: string): Promise<Blob> {
  const response = await imageRequest(propId, 'GET', imageId, undefined, 'search')
  return response.blob()
}

export async function getLoanPropImage(loanId: string, imageId: string): Promise<Blob> {
  const response = await imageRequest(loanId, 'GET', imageId, undefined, 'loan')
  return response.blob()
}

export async function deletePropImage(propId: string, imageId: string): Promise<void> {
  await imageRequest(propId, 'DELETE', imageId)
}

export async function deleteCurrentAssociationProp(propId: string): Promise<void> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) {
    throw new UnauthorizedError('Du er ikke logget ind.')
  }

  let response: Response
  try {
    response = await fetch(`/api/associations/current/props/${encodeURIComponent(propId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }

  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body
      && typeof body.error === 'string') {
      throw new Error(body.error)
    }
    throw new Error(`Rekvisitten kunne ikke slettes (HTTP ${response.status}).`)
  }
  if (typeof body !== 'object' || body === null || !('message' in body)
    || body.message !== 'Rekvisitten er slettet.') {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }
}

async function requestAssociation(
  method: 'GET' | 'PATCH' | 'POST' | 'DELETE',
  input?: UpdateAssociationInput | CreateStorageLocationInput,
  locationId?: string,
): Promise<AssociationProfile> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) {
    throw new UnauthorizedError('Du er ikke logget ind.')
  }

  const endpoint = locationId
    ? `/api/associations/current/storage-locations/${encodeURIComponent(locationId)}`
    : method === 'POST'
      ? '/api/associations/current/storage-locations'
      : '/api/associations/current'
  let response: Response
  try {
    response = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(input ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(input ? { body: JSON.stringify(input) } : {}),
    })
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }

  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (
      typeof body === 'object'
      && body !== null
      && 'error' in body
      && typeof body.error === 'string'
    ) {
      throw new Error(body.error)
    }
    throw new Error(`Foreningsoplysningerne kunne ikke behandles (HTTP ${response.status}).`)
  }
  if (
    typeof body !== 'object'
    || body === null
    || !('association' in body)
    || !isAssociationProfile(body.association)
  ) {
    throw new Error('Serveren returnerede ugyldige foreningsoplysninger.')
  }

  return body.association
}

export function getCurrentAssociation(): Promise<AssociationProfile> {
  return requestAssociation('GET')
}

async function fetchAssociationDirectory(path: string): Promise<unknown> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) {
    throw new UnauthorizedError('Du er ikke logget ind.')
  }

  let response: Response
  try {
    response = await fetch(path, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }

  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (
      typeof body === 'object'
      && body !== null
      && 'error' in body
      && typeof body.error === 'string'
    ) {
      throw new Error(body.error)
    }
    throw new Error(`Foreningerne kunne ikke hentes (HTTP ${response.status}).`)
  }
  return body
}

export async function getAssociationDirectory(): Promise<AssociationDirectoryEntry[]> {
  const body = await fetchAssociationDirectory('/api/associations')
  if (
    typeof body !== 'object'
    || body === null
    || !('associations' in body)
    || !Array.isArray(body.associations)
    || !body.associations.every(isAssociationDirectoryEntry)
  ) {
    throw new Error('Serveren returnerede ugyldige foreningsoplysninger.')
  }
  return body.associations
}

export async function getAssociationOverview(): Promise<{ associations: AssociationOverviewEntry[]; currentAssociationId: string }> {
  const body = await fetchAssociationDirectory('/api/associations/overview')
  if (typeof body !== 'object' || body === null || !('associations' in body)
    || !('currentAssociationId' in body) || typeof body.currentAssociationId !== 'string'
    || !/^[a-f\d]{24}$/i.test(body.currentAssociationId)
    || !Array.isArray(body.associations)
    || !body.associations.every((entry: unknown): entry is AssociationOverviewEntry => {
      if (typeof entry !== 'object' || entry === null) return false
      const value = entry as Partial<AssociationOverviewEntry>
      return typeof value.id === 'string' && /^[a-f\d]{24}$/i.test(value.id)
        && (value.name === null || (typeof value.name === 'string' && value.name.trim().length > 0))
        && (value.contactPerson === null || isAssociationContactPerson(value.contactPerson))
        && Array.isArray(value.storageLocations) && value.storageLocations.every(isStorageLocation)
        && typeof value.hasUnavailableContactInformation === 'boolean'
        && typeof value.hasUnavailableStorageLocations === 'boolean'
    })) {
    throw new Error('Serveren returnerede ugyldige foreningsoplysninger.')
  }
  return { associations: body.associations, currentAssociationId: body.currentAssociationId }
}

export async function searchPublicProps(
  input: PublicPropSearchInput,
  signal?: AbortSignal,
): Promise<PublicPropSearchResult[]> {
  const params = new URLSearchParams()
  if (input.q) params.set('q', input.q)
  if (input.associationId) params.set('associationId', input.associationId)
  if (input.fromDate) params.set('fromDate', input.fromDate)
  if (input.toDate) params.set('toDate', input.toDate)
  return requestPublicPropResults(`/api/props/search?${params.toString()}`, signal)
}

export async function getRecentPublicProps(): Promise<PublicPropSearchResult[]> {
  return requestPublicPropResults('/api/props/recent')
}

async function requestPublicPropResults(path: string, signal?: AbortSignal): Promise<PublicPropSearchResult[]> {
  const accessToken = getAccessToken()
  if (!accessToken) {
    throw new UnauthorizedError('Du er ikke logget ind.')
  }
  let response: Response
  try {
    response = await fetch(path, {
      ...(signal ? { signal } : {}),
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    if (signal?.aborted) throw new DOMException('Søgningen blev annulleret.', 'AbortError')
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  if (signal?.aborted) throw new DOMException('Søgningen blev annulleret.', 'AbortError')
  if (response.status === 401) {
    const currentToken = getAccessToken()
    if (currentToken && currentToken !== accessToken) {
      throw new Error('Din session er ændret. Prøv at søge igen.')
    }
    if (currentToken === accessToken) clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }

  if (!response.ok) {
    if (
      typeof body === 'object'
      && body !== null
      && 'error' in body
      && typeof body.error === 'string'
    ) {
      throw new Error(body.error)
    }
    throw new Error(`Rekvisitterne kunne ikke søges frem (HTTP ${response.status}).`)
  }
  if (
    typeof body !== 'object'
    || body === null
    || !('results' in body)
    || !Array.isArray(body.results)
    || !body.results.every(isPublicPropSearchResult)
  ) {
    throw new Error('Serveren returnerede ugyldige søgeresultater.')
  }
  return body.results
}

async function requestPublicProp(
  propId: string,
  action: 'detail' | 'loan',
  input?: PublicPropLoanRequestInput,
): Promise<unknown> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) throw new UnauthorizedError('Du er ikke logget ind.')

  let response: Response
  try {
    response = await fetch(
      action === 'detail'
        ? `/api/props/${encodeURIComponent(propId)}`
        : `/api/props/${encodeURIComponent(propId)}/loans`,
      {
        method: action === 'detail' ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(input ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(input ? { body: JSON.stringify(input) } : {}),
      },
    )
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (action === 'loan' && response.status === 409) {
      const message = typeof body === 'object' && body !== null && 'error' in body
        && typeof body.error === 'string'
        ? body.error
        : 'Låneanmodningen kunne ikke sendes på grund af en konflikt.'
      throw new PublicPropLoanConflictError(message)
    }
    if (typeof body === 'object' && body !== null && 'error' in body
      && typeof body.error === 'string') {
      throw new Error(body.error)
    }
    throw new Error(action === 'detail'
      ? `Rekvisitten kunne ikke hentes (HTTP ${response.status}).`
      : `Låneanmodningen kunne ikke sendes (HTTP ${response.status}).`)
  }
  return body
}

export async function getPublicPropDetail(propId: string): Promise<PublicPropDetail> {
  const body = await requestPublicProp(propId, 'detail')
  if (typeof body !== 'object' || body === null || !('prop' in body)
    || !isPublicPropDetail(body.prop) || body.prop.id.toLowerCase() !== propId.toLowerCase()) {
    throw new Error('Serveren returnerede ugyldige rekvisitoplysninger.')
  }
  return body.prop
}

export async function requestPublicPropLoan(
  propId: string,
  input: PublicPropLoanRequestInput,
): Promise<void> {
  const body = await requestPublicProp(propId, 'loan', input)
  if (typeof body !== 'object' || body === null || !('message' in body)
    || body.message !== 'Låneanmodningen er sendt.'
    || !('loan' in body)
    || typeof body.loan !== 'object'
    || body.loan === null
    || !('id' in body.loan)
    || typeof body.loan.id !== 'string'
    || !/^[a-f\d]{24}$/i.test(body.loan.id)
    || !('status' in body.loan)
    || body.loan.status !== 'Afventer svar'
    || !('startDate' in body.loan)
    || body.loan.startDate !== input.startDate
    || !('endDate' in body.loan)
    || body.loan.endDate !== input.endDate) {
    throw new Error('Serveren returnerede et ugyldigt svar på låneanmodningen.')
  }
}

export async function getCurrentAssociationProps(): Promise<AssociationProp[]> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) {
    throw new UnauthorizedError('Du er ikke logget ind.')
  }

  let response: Response
  try {
    response = await fetch('/api/associations/current/props', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }

  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (
      typeof body === 'object'
      && body !== null
      && 'error' in body
      && typeof body.error === 'string'
    ) {
      throw new Error(body.error)
    }
    throw new Error(`Rekvisitterne kunne ikke hentes (HTTP ${response.status}).`)
  }
  if (
    typeof body !== 'object'
    || body === null
    || !('props' in body)
    || !Array.isArray(body.props)
    || !body.props.every(isAssociationProp)
  ) {
    throw new Error('Serveren returnerede ugyldige rekvisitoplysninger.')
  }

  return body.props
}

export async function getCurrentPropReservations(propId: string): Promise<AssociationReservation[]> {
  const body = await requestPropReservations(propId, 'GET')
  if (typeof body !== 'object' || body === null || !('reservations' in body)
    || !Array.isArray(body.reservations) || !body.reservations.every(isAssociationReservation)) {
    throw new Error('Serveren returnerede ugyldige reservationsoplysninger.')
  }
  return body.reservations
}

export async function createCurrentPropReservation(
  propId: string,
  dates: { startDate: string; endDate: string },
): Promise<AssociationReservation> {
  const body = await requestPropReservations(propId, 'POST', dates)
  if (typeof body !== 'object' || body === null || !('reservation' in body)
    || !isAssociationReservation(body.reservation)) {
    throw new Error('Serveren returnerede ugyldige reservationsoplysninger.')
  }
  return body.reservation
}

export async function deleteCurrentPropReservation(
  propId: string,
  reservationId: string,
): Promise<void> {
  const body = await requestPropReservations(propId, 'DELETE', undefined, reservationId)
  if (typeof body !== 'object' || body === null || !('message' in body)
    || body.message !== 'Reservationen er fjernet.') {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }
}

async function requestPropReservations(
  propId: string,
  method: 'GET' | 'POST' | 'DELETE',
  dates?: { startDate: string; endDate: string },
  reservationId?: string,
): Promise<unknown> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) {
    throw new UnauthorizedError('Du er ikke logget ind.')
  }
  const path = `/api/associations/current/props/${encodeURIComponent(propId)}/reservations`
  const endpoint = reservationId ? `${path}/${encodeURIComponent(reservationId)}` : path
  let response: Response
  try {
    response = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(dates ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(dates ? { body: JSON.stringify(dates) } : {}),
    })
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body
      && typeof body.error === 'string') {
      throw new Error(body.error)
    }
    throw new Error(`Reservationen kunne ikke behandles (HTTP ${response.status}).`)
  }
  return body
}

export async function updateCurrentAssociationProp(
  propId: string,
  input: UpdateAssociationPropInput,
): Promise<AssociationProp> {
  return saveCurrentAssociationProp('PATCH', input, propId)
}

export async function createCurrentAssociationProp(
  input: UpdateAssociationPropInput,
): Promise<AssociationProp> {
  return saveCurrentAssociationProp('POST', input)
}

async function saveCurrentAssociationProp(
  method: 'POST' | 'PATCH',
  input: UpdateAssociationPropInput,
  propId?: string,
): Promise<AssociationProp> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) {
    throw new UnauthorizedError('Du er ikke logget ind.')
  }

  let response: Response
  try {
    response = await fetch(
      propId
        ? `/api/associations/current/props/${encodeURIComponent(propId)}`
        : '/api/associations/current/props',
      {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      },
    )
  } catch {
    throw new Error('Kunne ikke kontakte serveren. Kontrollér, at backend kører.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar.')
  }

  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (!response.ok) {
    if (
      typeof body === 'object'
      && body !== null
      && 'error' in body
      && typeof body.error === 'string'
    ) {
      throw new Error(body.error)
    }
    throw new Error(`Rekvisitten kunne ikke gemmes (HTTP ${response.status}).`)
  }
  if (
    typeof body !== 'object'
    || body === null
    || !('prop' in body)
    || !isAssociationProp(body.prop)
  ) {
    throw new Error('Serveren returnerede ugyldige rekvisitoplysninger.')
  }

  return body.prop
}

export function updateCurrentAssociation(
  input: UpdateAssociationInput,
): Promise<AssociationProfile> {
  return requestAssociation('PATCH', input)
}

export function createAssociationStorageLocation(
  input: CreateStorageLocationInput,
): Promise<AssociationProfile> {
  return requestAssociation('POST', input)
}

export function updateAssociationStorageLocation(
  locationId: string,
  input: CreateStorageLocationInput,
): Promise<AssociationProfile> {
  return requestAssociation('PATCH', input, locationId)
}

export function deleteAssociationStorageLocation(locationId: string): Promise<AssociationProfile> {
  return requestAssociation('DELETE', undefined, locationId)
}
