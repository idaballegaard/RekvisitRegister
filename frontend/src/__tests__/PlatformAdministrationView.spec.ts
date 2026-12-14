import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PlatformAdministrationView from '../views/PlatformAdministrationView.vue'
import { clearAuthSession } from '../services/auth.service'

const association = {
  id: 'abcdef0123456789abcdef01',
  name: 'Teaterforeningen',
  contactPerson: { name: 'Kontakt', email: 'kontakt@example.dk', phone: '12345678' },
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
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
}
const superAdmin = {
  ...user,
  id: 'abcdef0123456789abcdef03',
  firstName: 'Grace',
  lastName: 'Hopper',
  userName: 'grace.admin',
  email: 'grace@example.dk',
  role: 'superAdmin',
  associationId: null,
  associationName: null,
}

async function mountView() {
  sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/platform', name: 'platform-administration', component: PlatformAdministrationView },
      { path: '/login', name: 'login', component: { template: '<main>Login</main>' } },
    ],
  })
  await router.push('/platform')
  await router.isReady()
  return mount(PlatformAdministrationView, { global: { plugins: [router] } })
}

describe('platform administration view', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearAuthSession()
  })

  it('shows both tabs and creates a new association', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ associations: [association] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ users: [user] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ association: {
        ...association,
        id: 'abcdef0123456789abcdef03',
        name: 'Nyt Teater',
      } }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('Platformadministration')
    expect(wrapper.get('[role="tablist"]').text()).toContain('Foreninger')
    expect(wrapper.get('[role="tablist"]').text()).toContain('Brugere')
    await wrapper.get('#platform-association-name').setValue('Nyt Teater')
    await wrapper.get('#platform-contact-name').setValue('Nina Kontakt')
    await wrapper.get('#platform-contact-email').setValue('nina@example.dk')
    await wrapper.get('#platform-contact-phone').setValue('87654321')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/platform/associations')
    expect(wrapper.text()).toContain('Nyt Teater er oprettet.')
    expect(wrapper.text()).toContain('Nyt Teater')
    wrapper.unmount()
  })

  it('invites association admins and confirms account status changes', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ associations: [association] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ users: [user] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: {
        ...user,
        id: 'abcdef0123456789abcdef04',
        firstName: 'Freja',
        lastName: 'Admin',
        userName: 'freja.admin',
        email: 'freja@example.dk',
        status: 'pending',
      } }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: user.id, status: 'disabled' } })))
    vi.stubGlobal('fetch', fetchMock)
    const confirmMock = vi.fn().mockReturnValue(true)
    vi.stubGlobal('confirm', confirmMock)
    const wrapper = await mountView()
    await flushPromises()
    await wrapper.get('#platform-tab-users').trigger('click')

    await wrapper.get('#platform-admin-association').setValue(association.id)
    await wrapper.get('#platform-admin-first-name').setValue('Freja')
    await wrapper.get('#platform-admin-last-name').setValue('Admin')
    await wrapper.get('#platform-admin-username').setValue('freja.admin')
    await wrapper.get('#platform-admin-email').setValue('freja@example.dk')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Invitationen til Freja Admin er sendt.')
    expect(wrapper.text()).toContain('Afventer invitation')

    const blockButton = wrapper.findAll('button').find((button) => button.text() === 'Spær bruger')
    expect(blockButton).toBeDefined()
    await blockButton!.trigger('click')
    await flushPromises()
    expect(confirmMock).toHaveBeenCalledWith('Er du sikker på, at du vil spærre Ada Lovelace?')
    expect(wrapper.text()).toContain('Ada Lovelace er spærret.')
    expect(wrapper.text()).toContain('Spærret')
    wrapper.unmount()
  })

  it('surfaces the API protection when attempting to block the last superadmin', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ associations: [association] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ users: [superAdmin] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: 'Den sidste aktive superadmin kan ikke spærres.',
      }), { status: 409 }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    const wrapper = await mountView()
    await flushPromises()
    await wrapper.get('#platform-tab-users').trigger('click')

    await wrapper.findAll('button').find((button) => button.text() === 'Spær bruger')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Den sidste aktive superadmin kan ikke spærres.')
    expect(wrapper.text()).toContain('Platformen forhindrer spærring af den sidste aktive superadmin.')
    wrapper.unmount()
  })
})
