import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UnauthorizedError } from '../services/auth.service'
import { addProjectProp, getProjectProps, ProjectPropUncertainError } from '../services/project-prop.service'

const projectId = 'a'.repeat(24)
const propId = 'b'.repeat(24)

describe('project prop API', () => {
  beforeEach(() => sessionStorage.setItem('rekvisit-register.access-token', 'test-token'))
  afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals() })

  it('validates list contents and rejects duplicate or malformed entries', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: 'Stol', deleted: false, description: 'En stol', imageId: 'c'.repeat(24) }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: 'Stol', deleted: false, description: '' }, { propId, name: 'Stol', deleted: true }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: '', deleted: false }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: 'Stol', deleted: false, description: '', imageId: 'bad' }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: 'Stol', deleted: false }] })))
    vi.stubGlobal('fetch', fetch)
    expect(await getProjectProps(projectId)).toEqual([{ propId, name: 'Stol', deleted: false, description: 'En stol', imageId: 'c'.repeat(24) }])
    expect(fetch).toHaveBeenCalledWith(`/api/associations/current/projects/${projectId}/props`, expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }))
    await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
    await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
    await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
    await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
  })

  it('validates creation responses and reports uncertain results', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ propId }), { status: 201 }))
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(new Response('{}', { status: 201 }))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
    vi.stubGlobal('fetch', fetch)
    await expect(addProjectProp(projectId, propId)).resolves.toBeUndefined()
    for (let i = 0; i < 3; i++) await expect(addProjectProp(projectId, propId)).rejects.toBeInstanceOf(ProjectPropUncertainError)
  })

  it('clears session on unauthorized responses and returns server conflicts', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Allerede tilføjet' }), { status: 409 }))
      .mockResolvedValueOnce(new Response('{}', { status: 401 })))
    await expect(addProjectProp(projectId, propId)).rejects.toThrow('Allerede tilføjet')
    await expect(getProjectProps(projectId)).rejects.toBeInstanceOf(UnauthorizedError)
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })
})
