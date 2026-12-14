import { clearAuthSession, getAccessToken, UnauthorizedError } from './auth.service'

export type PlatformStatus = 'active' | 'disabled'
export type PlatformUserStatus = PlatformStatus | 'pending' | 'unverified'
export type PlatformUserRole = 'associationAdmin' | 'propManager' | 'searchUser' | 'superAdmin'

export interface PlatformContactPerson {
  name: string
  email: string
  phone: string
}

export interface PlatformAssociation {
  id: string
  name: string
  contactPerson: PlatformContactPerson | null
  status: PlatformStatus
  createdAt: string | null
  updatedAt: string | null
}

export interface PlatformUser {
  id: string
  firstName: string
  lastName: string
  userName: string
  email: string
  role: PlatformUserRole
  associationId: string | null
  associationName: string | null
  status: PlatformUserStatus
  createdAt: string | null
}

export interface CreatePlatformAssociationInput {
  name: string
  contactPerson: PlatformContactPerson
}

export interface CreatePlatformAdminInput {
  firstName: string
  lastName: string
  userName: string
  email: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isContactPerson(value: unknown): value is PlatformContactPerson {
  return isRecord(value)
    && typeof value.name === 'string'
    && typeof value.email === 'string'
    && typeof value.phone === 'string'
}

function isPlatformAssociation(value: unknown): value is PlatformAssociation {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && (value.contactPerson === null || isContactPerson(value.contactPerson))
    && (value.status === 'active' || value.status === 'disabled')
    && (typeof value.createdAt === 'string' || value.createdAt === null)
    && (typeof value.updatedAt === 'string' || value.updatedAt === null)
}

function isPlatformUser(value: unknown): value is PlatformUser {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.firstName === 'string'
    && typeof value.lastName === 'string'
    && typeof value.userName === 'string'
    && typeof value.email === 'string'
    && ['associationAdmin', 'propManager', 'searchUser', 'superAdmin'].includes(String(value.role))
    && (typeof value.associationId === 'string' || value.associationId === null)
    && (typeof value.associationName === 'string' || value.associationName === null)
    && ['active', 'disabled', 'pending', 'unverified'].includes(String(value.status))
    && (typeof value.createdAt === 'string' || value.createdAt === null)
}

async function request(path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const token = getAccessToken()
  if (!token) throw new UnauthorizedError('Du er ikke logget ind.')

  let response: Response
  try {
    response = await fetch(`/api/platform${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new Error('Platformadministration kunne ikke kontaktes. Kontrollér forbindelsen, og prøv igen.')
  }

  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }

  let result: unknown
  try {
    result = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar fra platformadministrationen.')
  }

  if (!response.ok) {
    if (isRecord(result) && typeof result.error === 'string') throw new Error(result.error)
    throw new Error(`Platformadministration fejlede (HTTP ${response.status}).`)
  }
  return result
}

export async function getPlatformAssociations(): Promise<PlatformAssociation[]> {
  const result = await request('/associations')
  if (!isRecord(result) || !Array.isArray(result.associations)
    || !result.associations.every(isPlatformAssociation)) {
    throw new Error('Serveren returnerede en ugyldig foreningsoversigt.')
  }
  return result.associations
}

export async function createPlatformAssociation(
  input: CreatePlatformAssociationInput,
): Promise<PlatformAssociation> {
  const result = await request('/associations', 'POST', input)
  if (!isRecord(result) || !isPlatformAssociation(result.association)) {
    throw new Error('Serveren returnerede ugyldige foreningsoplysninger.')
  }
  return result.association
}

export async function setPlatformAssociationStatus(
  associationId: string,
  status: PlatformStatus,
): Promise<PlatformAssociation> {
  const result = await request(`/associations/${encodeURIComponent(associationId)}/status`, 'PATCH', { status })
  if (!isRecord(result) || !isPlatformAssociation(result.association)) {
    throw new Error('Serveren returnerede ugyldige foreningsoplysninger.')
  }
  return result.association
}

export async function invitePlatformAssociationAdmin(
  associationId: string,
  input: CreatePlatformAdminInput,
): Promise<PlatformUser> {
  const result = await request(
    `/associations/${encodeURIComponent(associationId)}/admins`,
    'POST',
    input,
  )
  if (!isRecord(result) || !isPlatformUser(result.user)) {
    throw new Error('Serveren returnerede ugyldige brugeroplysninger.')
  }
  return result.user
}

export async function getPlatformUsers(): Promise<PlatformUser[]> {
  const result = await request('/users')
  if (!isRecord(result) || !Array.isArray(result.users) || !result.users.every(isPlatformUser)) {
    throw new Error('Serveren returnerede en ugyldig brugeroversigt.')
  }
  return result.users
}

export async function setPlatformUserStatus(
  userId: string,
  status: PlatformStatus,
): Promise<{ id: string; status: PlatformUserStatus }> {
  const result = await request(`/users/${encodeURIComponent(userId)}/status`, 'PATCH', { status })
  if (!isRecord(result) || !isRecord(result.user) || typeof result.user.id !== 'string') {
    throw new Error('Serveren returnerede ugyldige brugeroplysninger.')
  }
  const updatedStatus = result.user.status
  if (updatedStatus !== 'active' && updatedStatus !== 'disabled'
    && updatedStatus !== 'pending' && updatedStatus !== 'unverified') {
    throw new Error('Serveren returnerede ugyldige brugeroplysninger.')
  }
  return { id: result.user.id, status: updatedStatus }
}
