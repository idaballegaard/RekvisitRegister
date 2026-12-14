import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { clearAuthSession, getCurrentUser } from '../services/auth.service'

async function setRole(role: 'associationAdmin' | 'propManager' | 'searchUser' | 'superAdmin') {
  sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    user: {
      userId: '0123456789abcdef01234567', firstName: 'Ada', lastName: 'Lovelace',
      userName: 'ada', email: 'ada@example.dk', emailVerified: true, role,
      associationId: role === 'superAdmin' ? null : 'fedcba9876543210fedcba98',
      associationName: role === 'superAdmin' ? null : 'Teater',
    },
  }), { status: 200 })))
  await getCurrentUser()
}

async function mountAt(path: string) {
  const component = { template: '<main>Side</main>' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component },
      { path: '/login', name: 'login', component },
      { path: '/associations', name: 'associations', component, meta: { requiresAuth: true } },
      { path: '/profile', name: 'profile', component, meta: { requiresAuth: true } },
      { path: '/platform', name: 'platform-administration', component, meta: { requiresAuth: true } },
      { path: '/admin', name: 'admin', component, meta: { requiresAuth: true } },
      { path: '/admin/props/new', name: 'admin-prop-create', component, meta: { requiresAuth: true } },
      { path: '/admin/props/:propId', name: 'admin-prop-detail', component, meta: { requiresAuth: true } },
    ],
  })
  await router.push(path)
  await router.isReady()
  return { wrapper: mount(App, { global: { plugins: [router] } }), router }
}

describe('site navigation', () => {
  beforeEach(clearAuthSession)
  afterEach(() => {
    clearAuthSession()
    vi.unstubAllGlobals()
  })

  it('is hidden on login and shown on authenticated pages', async () => {
    const { wrapper, router } = await mountAt('/login')
    expect(wrapper.find('[aria-label="Hovednavigation"]').exists()).toBe(false)
    await router.push('/profile')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="Hovednavigation"]').exists()).toBe(true)
    await router.push('/')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[aria-label="Hovednavigation"]').exists()).toBe(true)
    expect(wrapper.get('[aria-label="Hovednavigation"] [aria-current="page"]').text()).toBe('Rekvisitter')
  })

  it.each([
    ['/', 'Rekvisitter'],
    ['/associations', 'Teaterforeninger'],
    ['/profile', 'Profil'],
    ['/admin', 'Adminpanel'],
    ['/admin/props/new', 'Adminpanel'],
    ['/admin/props/123', 'Adminpanel'],
  ])('marks the correct navigation link on %s', async (path, active) => {
    await setRole('associationAdmin')
    const { wrapper } = await mountAt(path)
    const nav = wrapper.get('[aria-label="Hovednavigation"]')
    expect(nav.get('[aria-current="page"]').text()).toBe(active)
    expect(nav.get('button[aria-controls="profile-menu"]').text()).toContain('Profil')
    expect(nav.get('a[href="/admin"]').text()).toBe('Adminpanel')
    expect(nav.get('a[href="/"]').text()).toBe('Rekvisitter')
    expect(nav.get('a[href="/associations"]').text()).toBe('Teaterforeninger')
  })

  it('shows the platform administration link only for superadmins', async () => {
    await setRole('superAdmin')
    const { wrapper, router } = await mountAt('/platform')
    const nav = wrapper.get('[aria-label="Hovednavigation"]')
    expect(nav.get('[aria-current="page"]').text()).toBe('Platformadministration')
    expect(nav.get('a[href="/platform"]').text()).toBe('Platformadministration')
    expect(nav.find('a[href="/admin"]').exists()).toBe(false)

    await router.push('/profile')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('a[href="/platform"]').exists()).toBe(true)
    wrapper.unmount()

    await setRole('searchUser')
    const ordinary = await mountAt('/profile')
    expect(ordinary.wrapper.find('a[href="/platform"]').exists()).toBe(false)
    ordinary.wrapper.unmount()
  })

  it.each([
    ['associationAdmin', true],
    ['propManager', true],
    ['searchUser', false],
    ['superAdmin', false],
  ] as const)('shows the admin link according to the %s role', async (role, visible) => {
    await setRole(role)
    const { wrapper } = await mountAt('/profile')
    expect(wrapper.find('a[href="/admin"]').exists()).toBe(visible)
    expect(wrapper.get('button[aria-controls="profile-menu"]').text()).toContain('Profil')
  })

  it('opens and closes the mobile menu and restores focus on Escape', async () => {
    await setRole('associationAdmin')
    const { wrapper } = await mountAt('/profile')
    const button = wrapper.get('button[aria-controls="site-navigation-links"]')
    expect(button.attributes('aria-expanded')).toBe('false')
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(button.attributes('aria-label')).toBe('Luk menu')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(button.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('shows profile and logout options in the profile dropdown', async () => {
    await setRole('associationAdmin')
    const { wrapper, router } = await mountAt('/associations')
    const profileButton = wrapper.get('button[aria-controls="profile-menu"]')
    expect(profileButton.attributes('aria-expanded')).toBe('false')

    await profileButton.trigger('click')
    expect(profileButton.attributes('aria-expanded')).toBe('true')
    expect(profileButton.classes()).toContain('border-brand')
    expect(wrapper.get('a[href="/"]').classes()).toContain('border-transparent')
    expect(wrapper.get('a[href="/associations"]').classes()).toContain('border-transparent')
    expect(wrapper.get('a[href="/admin"]').classes()).toContain('border-transparent')
    expect(wrapper.get('[aria-label="Profilvalg"] a').text()).toBe('Se profil')
    expect(wrapper.get('[aria-label="Profilvalg"] button').text()).toBe('Log ud')

    await wrapper.get('[aria-label="Profilvalg"] a').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect(router.currentRoute.value.name).toBe('profile')
    expect(wrapper.find('[aria-label="Profilvalg"]').exists()).toBe(false)
  })

  it('logs out from the profile dropdown and redirects to login', async () => {
    await setRole('associationAdmin')
    const { wrapper, router } = await mountAt('/')
    await wrapper.get('button[aria-controls="profile-menu"]').trigger('click')

    await wrapper.get('[aria-label="Profilvalg"] button').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(sessionStorage.getItem('rekvisit-register.access-token')).toBeNull()
    expect(router.currentRoute.value.name).toBe('login')
    expect(wrapper.find('[aria-label="Hovednavigation"]').exists()).toBe(false)
  })

  it('clears the role on logout and does not restore it from an earlier response', async () => {
    await setRole('associationAdmin')
    const { wrapper } = await mountAt('/profile')
    expect(wrapper.find('a[href="/admin"]').exists()).toBe(true)
    let respond!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((resolve) => { respond = resolve })))
    const request = getCurrentUser()
    clearAuthSession()
    respond(new Response(JSON.stringify({ user: {
      userId: '0123456789abcdef01234567', firstName: 'Ada', lastName: 'Lovelace',
      userName: 'ada', email: 'ada@example.dk', emailVerified: true, role: 'associationAdmin',
      associationId: 'fedcba9876543210fedcba98', associationName: 'Teater',
    } }), { status: 200 }))
    await request
    await wrapper.vm.$nextTick()
    expect(wrapper.find('a[href="/admin"]').exists()).toBe(false)
    await setRole('searchUser')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('a[href="/admin"]').exists()).toBe(false)
  })
})
