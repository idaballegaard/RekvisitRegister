import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAssociationDirectory, getAssociationOverview } from '../services/association.service'
import { clearAuthSession } from '../services/auth.service'

describe('association overview API', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearAuthSession()
  })

  it('fetches and validates the authenticated overview', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const association = {
      id: 'abcdef0123456789abcdef01', name: 'Teater', contactPerson: null, storageLocations: [], hasUnavailableContactInformation: true, hasUnavailableStorageLocations: true,
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ associations: [association] })))
    vi.stubGlobal('fetch', fetchMock)
    expect(await getAssociationOverview()).toEqual([association])
    expect(fetchMock).toHaveBeenCalledWith('/api/associations/overview', {
      headers: { Authorization: 'Bearer test-token' },
    })
  })

  it('rejects overview responses missing the contact warning flag', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      associations: [{ id: 'abcdef0123456789abcdef01', name: 'Teater', contactPerson: null, storageLocations: [], hasUnavailableStorageLocations: false }],
    }))))
    await expect(getAssociationOverview()).rejects.toThrow('Serveren returnerede ugyldige foreningsoplysninger.')
  })

  it('rejects invalid overview data and clears expired sessions', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      associations: [{ id: 'abcdef0123456789abcdef01', name: 'Teater', storageLocations: [] }],
    }))).mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Udløbet' }), { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getAssociationOverview()).rejects.toThrow('Serveren returnerede ugyldige foreningsoplysninger.')
    await expect(getAssociationOverview()).rejects.toThrow('Dit login er udløbet.')
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('keeps the existing lightweight directory for search', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      associations: [{ id: 'abcdef0123456789abcdef01', name: 'Teater' }],
    })))
    vi.stubGlobal('fetch', fetchMock)
    await getAssociationDirectory()
    expect(fetchMock).toHaveBeenCalledWith('/api/associations', expect.anything())
  })
})
