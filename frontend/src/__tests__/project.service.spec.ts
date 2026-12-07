import { afterEach, describe, expect, it, vi } from 'vitest'
import { getCurrentAssociationProjects } from '../services/project.service'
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
})
