import { clearAuthSession, UnauthorizedError } from './auth.service'

export interface AssociationProject {
  id: string
  name: string
  startDate: string
  endDate: string
  status: 'Aktivt' | 'Afsluttet'
}

export interface ProjectInput {
  name: string
  description: string
  startDate: string
  endDate: string
}

export interface AssociationProjectDetail extends AssociationProject {
  description: string
}

export class ProjectUpdateUncertainError extends Error {
  constructor() {
    super('Ændringerne kunne ikke bekræftes. Gå tilbage til projektet for at kontrollere oplysningerne.')
  }
}

export class ProjectCreationUncertainError extends Error {
  constructor() {
    super('Oprettelsen kunne ikke bekræftes. Gå tilbage til oversigten og kontrollér, om projektet er oprettet, før du prøver igen.')
  }
}

export class ProjectCompletionUncertainError extends Error {
  constructor() {
    super('Afslutningen kunne ikke bekræftes. Opdatér projektet for at kontrollere dets status.')
  }
}

export class ProjectCompletionConflictError extends Error {
  constructor(message: string) {
    super(message)
  }
}

export class ProjectReactivationUncertainError extends Error {
  constructor() {
    super('Genaktiveringen kunne ikke bekræftes. Opdatér projektet for at kontrollere dets status.')
  }
}

export class ProjectReactivationConflictError extends Error {}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isProject(value: unknown): value is AssociationProject {
  if (typeof value !== 'object' || value === null) return false
  const project = value as Partial<AssociationProject>
  return typeof project.id === 'string' && /^[a-f\d]{24}$/i.test(project.id)
    && typeof project.name === 'string' && !!project.name.trim()
    && isDateOnly(project.startDate) && isDateOnly(project.endDate)
    && project.startDate <= project.endDate
    && (project.status === 'Aktivt' || project.status === 'Afsluttet')
}

export async function getCurrentAssociationProjects(): Promise<AssociationProject[]> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch('/api/associations/current/projects', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    throw new Error('Projekterne kunne ikke hentes. Kontrollér forbindelsen, og prøv igen.')
  }

  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar om projekterne.')
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
      throw new Error(body.error)
    }
    throw new Error(`Projekterne kunne ikke hentes (HTTP ${response.status}).`)
  }
  if (typeof body !== 'object' || body === null || !('projects' in body)
    || !Array.isArray(body.projects) || !body.projects.every(isProject)) {
    throw new Error('Serveren returnerede ugyldige projektoplysninger.')
  }
  return body.projects
}

export async function createCurrentAssociationProject(input: ProjectInput): Promise<AssociationProject> {
  const accessToken = sessionStorage.getItem('rekvisit-register.access-token')
  if (!accessToken) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch('/api/associations/current/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  } catch {
    throw new ProjectCreationUncertainError()
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (response.status >= 500) throw new ProjectCreationUncertainError()
  let body: unknown
  try {
    body = await response.json()
  } catch {
    if (response.ok) throw new ProjectCreationUncertainError()
    throw new Error(`Projektet kunne ikke oprettes (HTTP ${response.status}).`)
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
      throw new Error(body.error)
    }
    throw new Error(`Projektet kunne ikke oprettes (HTTP ${response.status}).`)
  }
  if (response.status !== 201 || typeof body !== 'object' || body === null || !('project' in body)
    || !isProject(body.project) || body.project.status !== 'Aktivt'
    || body.project.name !== input.name.trim() || body.project.startDate !== input.startDate
    || body.project.endDate !== input.endDate) {
    throw new ProjectCreationUncertainError()
  }
  return body.project
}

function isProjectDetail(value: unknown): value is AssociationProjectDetail {
  return isProject(value) && 'description' in value && typeof value.description === 'string'
    && value.description.length <= 2000
}

export async function getCurrentAssociationProject(id: string): Promise<AssociationProjectDetail> {
  const token = sessionStorage.getItem('rekvisit-register.access-token')
  if (!token) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch(`/api/associations/current/projects/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new Error('Projektet kunne ikke hentes. Kontrollér forbindelsen, og prøv igen.')
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error('Serveren returnerede et ugyldigt svar om projektet.')
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') throw new Error(body.error)
    throw new Error(`Projektet kunne ikke hentes (HTTP ${response.status}).`)
  }
  if (typeof body !== 'object' || body === null || !('project' in body)
    || !isProjectDetail(body.project) || body.project.id.toLowerCase() !== id.toLowerCase()) {
    throw new Error('Serveren returnerede ugyldige projektoplysninger.')
  }
  return body.project
}

export async function updateCurrentAssociationProject(id: string, input: ProjectInput): Promise<AssociationProjectDetail> {
  const token = sessionStorage.getItem('rekvisit-register.access-token')
  if (!token) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch(`/api/associations/current/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  } catch {
    throw new ProjectUpdateUncertainError()
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (response.status >= 500) throw new ProjectUpdateUncertainError()
  let body: unknown
  try {
    body = await response.json()
  } catch {
    if (response.ok) throw new ProjectUpdateUncertainError()
    throw new Error(`Projektet kunne ikke opdateres (HTTP ${response.status}).`)
  }
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') throw new Error(body.error)
    throw new Error(`Projektet kunne ikke opdateres (HTTP ${response.status}).`)
  }
  if (response.status !== 200 || typeof body !== 'object' || body === null || !('project' in body)
    || !isProjectDetail(body.project) || body.project.id.toLowerCase() !== id.toLowerCase()
    || body.project.name !== input.name.trim() || body.project.description !== input.description.trim()
    || body.project.startDate !== input.startDate || body.project.endDate !== input.endDate) {
    throw new ProjectUpdateUncertainError()
  }
  return body.project
}

export async function completeCurrentAssociationProject(id: string): Promise<void> {
  return changeProjectStatus(id, 'complete')
}

export async function reactivateCurrentAssociationProject(id: string): Promise<void> {
  return changeProjectStatus(id, 'reactivate')
}

async function changeProjectStatus(id: string, action: 'complete' | 'reactivate'): Promise<void> {
  const reactivate = action === 'reactivate'
  const uncertain = () => reactivate ? new ProjectReactivationUncertainError() : new ProjectCompletionUncertainError()
  const conflict = (message: string) => reactivate ? new ProjectReactivationConflictError(message) : new ProjectCompletionConflictError(message)
  const failure = reactivate ? 'Projektet kunne ikke genaktiveres' : 'Projektet kunne ikke afsluttes'
  const token = sessionStorage.getItem('rekvisit-register.access-token')
  if (!token) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch(`/api/associations/current/projects/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw uncertain()
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (response.status >= 500) throw uncertain()
  let body: unknown
  try {
    body = await response.json()
  } catch {
    if (response.ok) throw uncertain()
    if (response.status === 409 || response.status === 404) throw conflict('Projektets status kunne ikke bekræftes.')
    throw new Error(`${failure} (HTTP ${response.status}).`)
  }
  if (!response.ok) {
    const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
      ? body.error : `${failure} (HTTP ${response.status}).`
    if (response.status === 409 || response.status === 404) throw conflict(message)
    throw new Error(message)
  }
  if (response.status !== 200 || typeof body !== 'object' || body === null || !('id' in body)
    || typeof body.id !== 'string' || body.id.toLowerCase() !== id.toLowerCase()
    || !('status' in body) || body.status !== (reactivate ? 'Aktivt' : 'Afsluttet')) {
    throw uncertain()
  }
}
