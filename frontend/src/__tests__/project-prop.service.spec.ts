import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UnauthorizedError } from '../services/auth.service'
import { addProjectProp, getProjectProps, removeProjectProp, reserveProjectProp, ProjectPropRemovalUncertainError, ProjectPropUncertainError } from '../services/project-prop.service'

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

  it('validates external props and unavailable or deleted entries', async () => {
    const external = { propId, name: 'Stol', deleted: false, description: '', external: true, associationName: 'Ejer', available: true }
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [external] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ ...external, available: false, imageId: 'c'.repeat(24) }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ ...external, associationName: '' }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: 'Stol', deleted: true, external: true, associationName: 'Ejer' }] }))))
    expect(await getProjectProps(projectId)).toEqual([external])
    await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
    await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
    expect((await getProjectProps(projectId))[0]).toMatchObject({ external: true, deleted: true })
  })

  it('validates external loan status and date ranges', async () => {
    const external = { propId, name: 'Stol', deleted: false, description: '', external: true, associationName: 'Ejer', available: true }
    const loan = { id: 'c'.repeat(24), status: 'Afventer svar', startDate: '2027-01-01', endDate: '2027-01-02' }
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ ...external, loan }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ ...external, loan: { ...loan, status: 'ukendt' } }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ ...external, loan: { ...loan, endDate: '2026-01-01' } }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ ...external, loan: { ...loan, multipleActive: false } }] }))))
    expect((await getProjectProps(projectId))[0]).toMatchObject({ loan })
    for (let i = 0; i < 3; i++) await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
  })

  it('clears session on unauthorized responses and returns server conflicts', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Allerede tilføjet' }), { status: 409 }))
      .mockResolvedValueOnce(new Response('{}', { status: 401 })))
    await expect(addProjectProp(projectId, propId)).rejects.toThrow('Allerede tilføjet')
    await expect(getProjectProps(projectId)).rejects.toBeInstanceOf(UnauthorizedError)
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('removes a project prop and treats ambiguous responses as uncertain', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Ikke fundet' }), { status: 404 }))
    vi.stubGlobal('fetch', fetch)
    await expect(removeProjectProp(projectId, propId)).resolves.toBeUndefined()
    expect(fetch).toHaveBeenCalledWith(`/api/associations/current/projects/${projectId}/props/${propId}`, expect.objectContaining({ method: 'DELETE' }))
    for (let i = 0; i < 3; i++) await expect(removeProjectProp(projectId, propId)).rejects.toBeInstanceOf(ProjectPropRemovalUncertainError)
    await expect(removeProjectProp(projectId, propId)).rejects.toThrow('Ikke fundet')
  })

  it('clears the session when removal is unauthorized', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    await expect(removeProjectProp(projectId, propId)).rejects.toBeInstanceOf(UnauthorizedError)
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('handles project reservations and validates their periods', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Reservationen er oprettet.' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: 'Stol', deleted: false, description: '', reservation: { id: 'c'.repeat(24), startDate: '2027-03-01', endDate: '2027-03-10' } }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ props: [{ propId, name: 'Stol', deleted: false, description: '', reservation: { id: 'c'.repeat(24), startDate: '2027-03-10', endDate: '2027-03-01' } }] })))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Optaget' }), { status: 409 }))
    vi.stubGlobal('fetch', fetch)
    await reserveProjectProp(projectId, propId)
    expect(fetch).toHaveBeenCalledWith(`/api/associations/current/projects/${projectId}/props/${propId}/reservation`, expect.objectContaining({ method: 'POST' }))
    expect((await getProjectProps(projectId))[0]).toMatchObject({ reservation: { startDate: '2027-03-01', endDate: '2027-03-10' } })
    await expect(getProjectProps(projectId)).rejects.toThrow('ugyldig rekvisitliste')
    await expect(reserveProjectProp(projectId, propId)).rejects.toThrow('kunne ikke bekræftes')
    await expect(reserveProjectProp(projectId, propId)).rejects.toThrow('Optaget')
  })
})
