import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCurrentAssociationProject, getCurrentAssociationProjects, ProjectCreationUncertainError } from '../services/project.service'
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
})
