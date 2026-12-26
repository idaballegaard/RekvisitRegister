import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import router from '../router'
import { clearAuthSession } from '../services/auth.service'

describe('router authentication guard', () => {
  beforeEach(async () => {
    clearAuthSession()
    await router.push('/')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('redirects to login when the home page has no access token', async () => {
    await router.push('/')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/')
  })

  it('keeps the login page available at its own route', async () => {
    await router.push('/login')

    expect(router.currentRoute.value.name).toBe('login')
  })

  it.each(['/reset-password', '/verify-email', '/accept-invitation'])(
    'keeps the access route %s available without authentication',
    async (path) => {
      await router.push(path)

      expect(router.currentRoute.value.path).toBe(path)
    },
  )

  it('allows the home page when an access token is present', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    await router.push('/')

    expect(router.currentRoute.value.name).toBe('home')
  })

  it('redirects to login when the profile has no access token', async () => {
    await router.push('/profile')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/profile')
  })

  it('redirects to login when the admin panel has no access token', async () => {
    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin')
  })

  it('redirects to login when a prop detail has no access token', async () => {
    await router.push('/admin/props/6b002a5c3c49f74ff7188de8')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect)
      .toBe('/admin/props/6b002a5c3c49f74ff7188de8')
  })

  it('protects search prop details and allows them with a token', async () => {
    await router.push('/props/6b002a5c3c49f74ff7188de8')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/props/6b002a5c3c49f74ff7188de8')

    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    await router.push('/props/6b002a5c3c49f74ff7188de8')
    expect(router.currentRoute.value.name).toBe('search-prop-detail')
  })

  it('requires authentication for the association overview', async () => {
    await router.push('/associations')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/associations')
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    await router.push('/associations')
    expect(router.currentRoute.value.name).toBe('associations')
  })

  it('redirects to login when creating a prop without a token', async () => {
    await router.push('/admin/props/new')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin/props/new')
  })

  it('routes prop creation separately from prop details', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    await router.push('/admin/props/new')
    expect(router.currentRoute.value.name).toBe('admin-prop-create')
  })

  it('allows profile navigation when an access token is present', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    await router.push('/profile')

    expect(router.currentRoute.value.name).toBe('profile')
  })

  it('allows platform administration only for superadmins', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      user: {
        userId: '0123456789abcdef01234567',
        firstName: 'Ada',
        lastName: 'Lovelace',
        userName: 'ada',
        email: 'ada@example.dk',
        emailVerified: true,
        role: 'superAdmin',
        associationId: null,
        associationName: null,
      },
    }))))

    await router.push('/platform')
    expect(router.currentRoute.value.name).toBe('platform-administration')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      user: {
        userId: '0123456789abcdef01234567',
        firstName: 'Ada',
        lastName: 'Lovelace',
        userName: 'ada',
        email: 'ada@example.dk',
        emailVerified: true,
        role: 'searchUser',
        associationId: 'fedcba9876543210fedcba98',
        associationName: 'Teater',
      },
    }))))
    await router.push('/profile')
    await router.push('/platform')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('redirects unauthenticated platform access to login', async () => {
    await router.push('/platform')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/platform')
  })
})
