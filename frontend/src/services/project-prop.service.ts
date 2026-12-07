import { clearAuthSession, UnauthorizedError } from './auth.service'

interface ProjectPropBase {
  propId: string
  name: string
}
export type ProjectProp = ProjectPropBase & (
  | { deleted: true }
  | { deleted: false, description: string, imageId?: string }
)

export class ProjectPropUncertainError extends Error {
  constructor() {
    super('Tilføjelsen kunne ikke bekræftes. Opdatér rekvisitlisten, før du prøver igen.')
  }
}

export class ProjectPropRemovalUncertainError extends Error {
  constructor() {
    super('Fjernelsen kunne ikke bekræftes. Opdatér rekvisitlisten, før du prøver igen.')
  }
}

async function request(projectId: string, propId?: string): Promise<unknown> {
  const token = sessionStorage.getItem('rekvisit-register.access-token')
  if (!token) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch(`/api/associations/current/projects/${encodeURIComponent(projectId)}/props`, {
      ...(propId ? { method: 'POST', body: JSON.stringify({ propId }) } : {}),
      headers: { Authorization: `Bearer ${token}`, ...(propId ? { 'Content-Type': 'application/json' } : {}) },
    })
  } catch {
    if (propId) throw new ProjectPropUncertainError()
    throw new Error('Rekvisitlisten kunne ikke hentes. Kontrollér forbindelsen, og prøv igen.')
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (propId && response.status >= 500) throw new ProjectPropUncertainError()
  let body: unknown
  try {
    body = await response.json()
  } catch {
    if (propId && response.ok) throw new ProjectPropUncertainError()
    throw new Error(`Rekvisitlisten kunne ikke behandles (HTTP ${response.status}).`)
  }
  if (!response.ok) {
    const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
      ? body.error : `Rekvisitlisten kunne ikke behandles (HTTP ${response.status}).`
    throw new Error(message)
  }
  if (propId && response.status !== 201) throw new ProjectPropUncertainError()
  return body
}

function isProjectProp(value: unknown): value is ProjectProp {
  if (typeof value !== 'object' || value === null) return false
  const prop = value as { propId?: unknown, name?: unknown, deleted?: unknown, description?: unknown, imageId?: unknown }
  return typeof prop.propId === 'string' && /^[a-f\d]{24}$/i.test(prop.propId)
    && typeof prop.name === 'string' && !!prop.name.trim()
    && (prop.deleted === true || (prop.deleted === false && typeof prop.description === 'string'
      && (prop.imageId === undefined || (typeof prop.imageId === 'string' && /^[a-f\d]{24}$/i.test(prop.imageId)))))
}

export async function getProjectProps(projectId: string): Promise<ProjectProp[]> {
  const body = await request(projectId)
  if (typeof body !== 'object' || body === null || !('props' in body)
    || !Array.isArray(body.props) || !body.props.every(isProjectProp)
    || new Set(body.props.map((prop) => prop.propId.toLowerCase())).size !== body.props.length) {
    throw new Error('Serveren returnerede en ugyldig rekvisitliste.')
  }
  return body.props
}

export async function addProjectProp(projectId: string, propId: string): Promise<void> {
  const body = await request(projectId, propId)
  if (typeof body !== 'object' || body === null || !('propId' in body)
    || typeof body.propId !== 'string' || body.propId.toLowerCase() !== propId.toLowerCase()) {
    throw new ProjectPropUncertainError()
  }
}

export async function removeProjectProp(projectId: string, propId: string): Promise<void> {
  const token = sessionStorage.getItem('rekvisit-register.access-token')
  if (!token) throw new UnauthorizedError('Du er ikke logget ind.')
  let response: Response
  try {
    response = await fetch(`/api/associations/current/projects/${encodeURIComponent(projectId)}/props/${encodeURIComponent(propId)}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new ProjectPropRemovalUncertainError()
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (response.status >= 500 || (response.ok && response.status !== 204)) throw new ProjectPropRemovalUncertainError()
  if (response.status === 204) return
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error(`Rekvisitten kunne ikke fjernes (HTTP ${response.status}).`)
  }
  if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
    throw new Error(body.error)
  }
  throw new Error(`Rekvisitten kunne ikke fjernes (HTTP ${response.status}).`)
}
