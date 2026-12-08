import { afterEach, describe, expect, it, vi } from 'vitest'
import { completeCurrentAssociationProject, reactivateCurrentAssociationProject, createCurrentAssociationProject, getCurrentAssociationProject, getCurrentAssociationProjects, updateCurrentAssociationProject, ProjectCompletionConflictError, ProjectCompletionUncertainError, ProjectReactivationConflictError, ProjectReactivationUncertainError, ProjectCreationUncertainError, ProjectUpdateUncertainError } from '../services/project.service'
import { UnauthorizedError } from '../services/auth.service'

const project = {
  id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  name: 'Forestilling',
  startDate: '2027-03-01',
  endDate: '2027-04-15',
  status: 'Aktivt',
}

describe('project service', () => {
  afterEach(() => {
    sessionStorage.clear()
    vi.unstubAllGlobals()
  })

  it('reactivates a project and verifies the response', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: project.id, status: 'Aktivt' })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(reactivateCurrentAssociationProject(project.id)).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith(`/api/associations/current/projects/${project.id}/reactivate`, {
      method: 'POST', headers: { Authorization: 'Bearer test-token' },
    })
  })

  it.each([
    () => Promise.reject(new TypeError('Network error')),
    () => Promise.resolve(new Response('', { status: 500 })),
    () => Promise.resolve(new Response(JSON.stringify({ id: project.id, status: 'Afsluttet' }))),
    () => Promise.resolve(new Response('invalid')),
  ])('reports uncertain reactivation', async (response) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response))
    await expect(reactivateCurrentAssociationProject(project.id)).rejects.toBeInstanceOf(ProjectReactivationUncertainError)
  })

  it('handles conflicts and expired sessions during reactivation', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Allerede aktivt' }), { status: 409 }))
      .mockResolvedValueOnce(new Response('', { status: 401 })))
    await expect(reactivateCurrentAssociationProject(project.id)).rejects.toBeInstanceOf(ProjectReactivationConflictError)
    await expect(reactivateCurrentAssociationProject(project.id)).rejects.toBeInstanceOf(UnauthorizedError)
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('completes a project and verifies its id and status', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: project.id, status: 'Afsluttet' })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(completeCurrentAssociationProject(project.id)).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith(`/api/associations/current/projects/${project.id}/complete`, {
      method: 'POST', headers: { Authorization: 'Bearer test-token' },
    })
  })

  it.each([
    () => Promise.reject(new TypeError('Network error')),
    () => Promise.resolve(new Response('', { status: 500 })),
    () => Promise.resolve(new Response(JSON.stringify({ id: project.id, status: 'Aktivt' }))),
    () => Promise.resolve(new Response('invalid')),
  ])('reports an uncertain completion result', async (response) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response))
    await expect(completeCurrentAssociationProject(project.id)).rejects.toBeInstanceOf(ProjectCompletionUncertainError)
  })

  it('reports conflicts and clears expired sessions during completion', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Allerede afsluttet' }), { status: 409 }))
      .mockResolvedValueOnce(new Response('', { status: 401 })))
    await expect(completeCurrentAssociationProject(project.id)).rejects.toBeInstanceOf(ProjectCompletionConflictError)
    await expect(completeCurrentAssociationProject(project.id)).rejects.toBeInstanceOf(UnauthorizedError)
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('fetches validated projects using the session token', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ projects: [project] })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getCurrentAssociationProjects()).resolves.toEqual([project])
    expect(fetchMock).toHaveBeenCalledWith('/api/associations/current/projects', {
      headers: { Authorization: 'Bearer test-token' },
    })
  })

  it.each([
    { ...project, name: ' ' },
    { ...project, startDate: '2027-02-30' },
    { ...project, endDate: '2026-01-01' },
    { ...project, status: 'Ugyldig' },
  ])('rejects invalid project data', async (invalidProject) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ projects: [invalidProject] }))))
    await expect(getCurrentAssociationProjects()).rejects.toThrow('ugyldige projektoplysninger')
  })

  it('clears an expired session', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 401 })))
    await expect(getCurrentAssociationProjects()).rejects.toBeInstanceOf(UnauthorizedError)
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('creates a project and verifies the returned representation', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ project }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const input = { name: project.name, description: '', startDate: project.startDate, endDate: project.endDate }
    await expect(createCurrentAssociationProject(input)).resolves.toEqual(project)
    expect(fetchMock).toHaveBeenCalledWith('/api/associations/current/projects', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  })

  it.each([
    () => Promise.reject(new TypeError('Network error')),
    () => Promise.resolve(new Response('', { status: 500 })),
    () => Promise.resolve(new Response(JSON.stringify({ project: { ...project, status: 'Afsluttet' } }), { status: 201 })),
    () => Promise.resolve(new Response('invalid json', { status: 201 })),
  ])('treats ambiguous creation responses as uncertain', async (response) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response))
    await expect(createCurrentAssociationProject({ name: project.name, description: '', startDate: project.startDate, endDate: project.endDate })).rejects.toBeInstanceOf(ProjectCreationUncertainError)
  })

  it('surfaces a rejected request and clears an expired session', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Ugyldigt navn' }), { status: 400 }))
      .mockResolvedValueOnce(new Response('', { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    const input = { name: project.name, description: '', startDate: project.startDate, endDate: project.endDate }
    await expect(createCurrentAssociationProject(input)).rejects.toThrow('Ugyldigt navn')
    await expect(createCurrentAssociationProject(input)).rejects.toBeInstanceOf(UnauthorizedError)
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('loads project details and updates a validated representation', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const detail = { ...project, description: 'Beskrivelse' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ project: detail })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ project: detail })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getCurrentAssociationProject(project.id)).resolves.toEqual(detail)
    const input = { name: project.name, description: detail.description, startDate: project.startDate, endDate: project.endDate }
    await expect(updateCurrentAssociationProject(project.id, input)).resolves.toEqual(detail)
    expect(fetchMock).toHaveBeenLastCalledWith(`/api/associations/current/projects/${project.id}`, {
      method: 'PATCH', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  })

  it('rejects invalid details and reports ambiguous updates', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ project })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ project: { ...project, description: 'wrong' } })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getCurrentAssociationProject(project.id)).rejects.toThrow('ugyldige projektoplysninger')
    await expect(updateCurrentAssociationProject(project.id, { name: project.name, description: '', startDate: project.startDate, endDate: project.endDate })).rejects.toBeInstanceOf(ProjectUpdateUncertainError)
  })
})
