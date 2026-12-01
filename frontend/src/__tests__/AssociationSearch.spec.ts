import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearAuthSession } from '../services/auth.service'
import { searchPublicProps } from '../services/association.service'

describe('searchPublicProps', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearAuthSession()
  })

  it('sends search filters with the access token and validates results', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      results: [{
        id: '0123456789abcdef01234567',
        name: 'Bordlampe',
        description: 'Lampe med messingfod.',
        association: {
          id: 'fedcba9876543210fedcba98',
          name: 'Skarntyden',
        },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    const results = await searchPublicProps({
      q: 'bordlampe & lampe',
      associationId: 'fedcba9876543210fedcba98',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/props/search?q=bordlampe+%26+lampe&associationId=fedcba9876543210fedcba98&fromDate=2026-12-01&toDate=2026-12-31',
      { headers: { Authorization: 'Bearer test-token' } },
    )
    expect(results[0]?.association.name).toBe('Skarntyden')
  })

  it('clears the session and throws when the access token has expired', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'expired-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'Login er ugyldigt eller udløbet' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    )))

    await expect(searchPublicProps({ q: 'lampe' }))
      .rejects.toThrow('Dit login er udløbet. Log ind igen.')
    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
  })

  it('rejects malformed search responses', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ results: [{ id: 'bad-result' }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )))

    await expect(searchPublicProps({ q: 'lampe' }))
      .rejects.toThrow('Serveren returnerede ugyldige søgeresultater.')
  })
})
