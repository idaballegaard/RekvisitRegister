import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createPlatformAssociation,
  getPlatformAssociations,
  getPlatformUsers,
  invitePlatformAssociationAdmin,
  setPlatformAssociationStatus,
  setPlatformUserStatus,
} from '../services/platform-administration.service'
import { clearAuthSession } from '../services/auth.service'

const association = {
  id: 'abcdef0123456789abcdef01',
  name: 'Teater',
  contactPerson: { name: 'Kontakt', email: 'kontakt@example.dk', phone: '123' },
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const user = {
  id: 'abcdef0123456789abcdef02',
  firstName: 'Ada',
  lastName: 'Lovelace',
  userName: 'ada.admin',
  email: 'ada@example.dk',
  role: 'associationAdmin',
  associationId: association.id,
  associationName: association.name,
  status: 'pending',
  createdAt: '2026-01-01T00:00:00.000Z',
}

describe('platform administration API', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearAuthSession()
  })

  it('fetches sanitized platform directories using the authenticated token', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ associations: [association] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ users: [user] })))
    vi.stubGlobal('fetch', fetchMock)

    expect(await getPlatformAssociations()).toEqual([association])
    expect(await getPlatformUsers()).toEqual([user])
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/platform/associations', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    })
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/platform/users', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    })
  })

  it('creates associations and invites admins using the platform endpoints', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ association })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user })))
    vi.stubGlobal('fetch', fetchMock)

    expect(await createPlatformAssociation({
      name: association.name,
      contactPerson: association.contactPerson,
    })).toEqual(association)
    expect(await invitePlatformAssociationAdmin(association.id, {
      firstName: user.firstName,
      lastName: user.lastName,
      userName: user.userName,
      email: user.email,
    })).toEqual(user)
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/platform/associations', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: association.name, contactPerson: association.contactPerson }),
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`/api/platform/associations/${association.id}/admins`)
  })

  it('updates status, reports API errors, and clears expired sessions', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ association: { ...association, status: 'disabled' } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: user.id, status: 'disabled' } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Den sidste aktive superadmin kan ikke spærres.' }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Udløbet' }), { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await setPlatformAssociationStatus(association.id, 'disabled')).toMatchObject({ status: 'disabled' })
    expect(await setPlatformUserStatus(user.id, 'disabled')).toEqual({ id: user.id, status: 'disabled' })
    await expect(setPlatformUserStatus(user.id, 'disabled')).rejects.toThrow('Den sidste aktive superadmin')
    await expect(getPlatformAssociations()).rejects.toThrow('Dit login er udløbet.')
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })
})
