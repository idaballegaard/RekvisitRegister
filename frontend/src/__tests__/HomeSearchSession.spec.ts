import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { clearAuthSession, currentUserRole, login } from '../services/auth.service'
import HomeView from '../views/HomeView.vue'

const { routerReplace, routerPush } = vi.hoisted(() => ({
  routerReplace: vi.fn(),
  routerPush: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: routerReplace, push: routerPush }),
}))

const tokenKey = 'rekvisit-register.access-token'

function installFetch(): { respondToFirstSearch: (response: Response) => void } {
  let respondToFirstSearch!: (response: Response) => void
  let searchCount = 0
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url === '/api/associations') {
      return Promise.resolve(new Response(JSON.stringify({ associations: [] })))
    }
    if (url === '/api/props/recent') {
      return Promise.resolve(new Response(JSON.stringify({ results: [] })))
    }
    if (url.startsWith('/api/props/search?')) {
      searchCount++
      if (searchCount === 1) {
        return new Promise<Response>((resolve) => { respondToFirstSearch = resolve })
      }
      return Promise.resolve(new Response(JSON.stringify({ results: [] })))
    }
    if (url === '/api/auth/login') {
      return Promise.resolve(new Response(JSON.stringify({
        tokenType: 'Bearer',
        expiresIn: 3600,
        accessToken: 'new-token',
        user: {
          userId: 'user-id',
          firstName: 'Test',
          lastName: 'Bruger',
          userName: 'test',
          role: 'propManager',
          associationId: null,
        },
      })))
    }
    throw new Error(`Unexpected request: ${url}`)
  }))
  return { respondToFirstSearch: (response) => respondToFirstSearch(response) }
}

function unauthorized(): Response {
  return new Response('Ugyldigt login', { status: 401 })
}

describe('homepage search session handling', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    clearAuthSession()
    routerReplace.mockReset()
    routerPush.mockReset()
  })

  it('clears an expired session and redirects for the current search', async () => {
    sessionStorage.setItem(tokenKey, 'expired-token')
    const fetch = installFetch()
    const wrapper = mount(HomeView)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')

    fetch.respondToFirstSearch(unauthorized())
    await flushPromises()
    expect(sessionStorage.getItem(tokenKey)).toBeNull()
    expect(routerReplace).toHaveBeenCalledWith({ name: 'login', query: { redirect: '/' } })
    wrapper.unmount()
  })

  it('redirects for an expired session while a new search is waiting to start', async () => {
    sessionStorage.setItem(tokenKey, 'expired-token')
    const fetch = installFetch()
    const wrapper = mount(HomeView)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    await wrapper.get('input[type="search"]').setValue('lampe')

    fetch.respondToFirstSearch(unauthorized())
    await flushPromises()
    expect(sessionStorage.getItem(tokenKey)).toBeNull()
    expect(routerReplace).toHaveBeenCalledWith({ name: 'login', query: { redirect: '/' } })
    wrapper.unmount()
  })

  it('redirects when an obsolete search invalidates the current session after a newer search', async () => {
    sessionStorage.setItem(tokenKey, 'expired-token')
    const fetch = installFetch()
    const wrapper = mount(HomeView)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    await wrapper.get('input[type="search"]').setValue('lampe')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Ingen rekvisitter matcher søgningen.')

    fetch.respondToFirstSearch(unauthorized())
    await flushPromises()
    expect(sessionStorage.getItem(tokenKey)).toBeNull()
    expect(routerReplace).toHaveBeenCalledWith({ name: 'login', query: { redirect: '/' } })
    wrapper.unmount()
  })

  it('redirects for an expired session even when the search was reset', async () => {
    sessionStorage.setItem(tokenKey, 'expired-token')
    const fetch = installFetch()
    const wrapper = mount(HomeView)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    await wrapper.findAll('button').find((button) => button.text() === 'Nulstil')!.trigger('click')

    fetch.respondToFirstSearch(unauthorized())
    await flushPromises()
    expect(sessionStorage.getItem(tokenKey)).toBeNull()
    expect(routerReplace).toHaveBeenCalledWith({ name: 'login', query: { redirect: '/' } })
    wrapper.unmount()
  })

  it('preserves a newer login when an old search returns 401', async () => {
    sessionStorage.setItem(tokenKey, 'old-token')
    const fetch = installFetch()
    const wrapper = mount(HomeView)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    await login({ userName: 'test', password: 'password' })
    await wrapper.get('input[type="search"]').setValue('lampe')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    fetch.respondToFirstSearch(unauthorized())
    await flushPromises()
    expect(sessionStorage.getItem(tokenKey)).toBe('new-token')
    expect(currentUserRole.value).toBe('propManager')
    expect(routerReplace).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Ingen rekvisitter matcher søgningen.')
    wrapper.unmount()
  })

  it('reports a changed session for the current search without logging out the new user', async () => {
    sessionStorage.setItem(tokenKey, 'old-token')
    const fetch = installFetch()
    const wrapper = mount(HomeView)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    await login({ userName: 'test', password: 'password' })

    fetch.respondToFirstSearch(unauthorized())
    await flushPromises()
    expect(sessionStorage.getItem(tokenKey)).toBe('new-token')
    expect(currentUserRole.value).toBe('propManager')
    expect(routerReplace).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('Din session er ændret. Prøv at søge igen.')
    wrapper.unmount()
  })

  it('does not clear the session or navigate from an unmounted homepage', async () => {
    sessionStorage.setItem(tokenKey, 'expired-token')
    const fetch = installFetch()
    const wrapper = mount(HomeView)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    wrapper.unmount()

    fetch.respondToFirstSearch(unauthorized())
    await flushPromises()
    expect(sessionStorage.getItem(tokenKey)).toBe('expired-token')
    expect(routerReplace).not.toHaveBeenCalled()
  })
})
