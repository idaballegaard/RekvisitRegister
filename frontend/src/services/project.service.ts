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

export class ProjectCreationUncertainError extends Error {
  constructor() {
    super('Oprettelsen kunne ikke bekræftes. Gå tilbage til oversigten og kontrollér, om projektet er oprettet, før du prøver igen.')
  }
}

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
