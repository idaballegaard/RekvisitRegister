import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import HomeView from '../views/HomeView.vue'

const { getAssociationDirectoryMock, searchPublicPropsMock, routerReplace, routerPush } = vi.hoisted(() => ({
  getAssociationDirectoryMock: vi.fn(),
  searchPublicPropsMock: vi.fn(),
  routerReplace: vi.fn(),
  routerPush: vi.fn(),
}))

vi.mock('../services/association.service', () => ({
  getAssociationDirectory: getAssociationDirectoryMock,
  searchPublicProps: searchPublicPropsMock,
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: routerReplace, push: routerPush }),
}))

describe('HomeView', () => {
  beforeEach(() => {
    getAssociationDirectoryMock.mockReset()
    getAssociationDirectoryMock.mockResolvedValue([])
    searchPublicPropsMock.mockReset()
    searchPublicPropsMock.mockResolvedValue([])
    routerReplace.mockReset()
    routerPush.mockReset()
  })

  afterEach(() => {
    sessionStorage.clear()
  })

  it('renders the prop search form and empty results state', () => {
    const wrapper = mount(HomeView)

    expect(wrapper.get('h1').text()).toBe('Find rekvisitter til din næste forestilling')
    expect(wrapper.get('input[type="search"]').attributes('placeholder'))
      .toBe('Søg fx efter en stol, kuffert eller lampe')
    expect(wrapper.get('#association-filter').text()).toContain('Alle foreninger')
    expect(wrapper.get('#from-date').attributes('placeholder')).toBe('dd.mm.åååå')
    expect(wrapper.get('#to-date').attributes('placeholder')).toBe('dd.mm.åååå')
    expect(wrapper.text()).toContain('Rekvisitter på tværs af foreningerne vises her.')
  })

  it('loads associations into the filter', async () => {
    getAssociationDirectoryMock.mockResolvedValue([
      { id: '0123456789abcdef01234567', name: 'Skarntyden' },
      { id: 'fedcba9876543210fedcba98', name: 'Teaterforeningen' },
    ])
    const wrapper = mount(HomeView)
    await flushPromises()

    expect(getAssociationDirectoryMock).toHaveBeenCalledOnce()
    await wrapper.get('#association-filter').trigger('click')
    expect(wrapper.get('[role="listbox"]').text()).toContain('Skarntyden')
    expect(wrapper.get('[role="listbox"]').text()).toContain('Teaterforeningen')
    expect(wrapper.get('#association-filter').element).toHaveProperty('disabled', false)
    await wrapper.get('#association-filter').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    await wrapper.get('#association-filter').trigger('keydown', { key: 'ArrowDown' })
    await wrapper.get('#association-filter').trigger('keydown', { key: 'ArrowDown' })
    await wrapper.get('#association-filter').trigger('keydown', { key: 'Enter' })
    expect(wrapper.get('#association-filter').text()).toContain('Skarntyden')
  })

  it('shows a retry action when associations cannot be loaded', async () => {
    getAssociationDirectoryMock
      .mockRejectedValueOnce(new Error('Foreningerne kunne ikke hentes.'))
      .mockResolvedValueOnce([{ id: '0123456789abcdef01234567', name: 'Skarntyden' }])
    const wrapper = mount(HomeView)
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('Foreningerne kunne ikke hentes.')
    expect(wrapper.get('#association-filter').element).toHaveProperty('disabled', true)

    await wrapper.findAll('button').find((button) => button.text() === 'Prøv igen')!.trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await wrapper.get('#association-filter').trigger('click')
    expect(wrapper.get('[role="listbox"]').text()).toContain('Skarntyden')
  })

  it('submits the selected search filters and renders matching prop cards', async () => {
    getAssociationDirectoryMock.mockResolvedValue([
      { id: 'fedcba9876543210fedcba98', name: 'Skarntyden' },
    ])
    searchPublicPropsMock.mockResolvedValue([{
      id: '0123456789abcdef01234567',
      name: 'Bordlampe',
      description: 'Lampe med messingfod.',
      imageIds: ['abcdef0123456789abcdef01'],
      association: {
        id: 'fedcba9876543210fedcba98',
        name: 'Skarntyden',
      },
    }])
    const wrapper = mount(HomeView, {
      global: {
        stubs: {
          PropImage: {
            props: ['propId', 'imageId', 'source'],
            template: '<span data-testid="search-prop-image">{{ propId }}:{{ imageId }}:{{ source }}</span>',
          },
        },
      },
    })

    await wrapper.get('input[type="search"]').setValue('lampe')
    await wrapper.get('#association-filter').trigger('click')
    await wrapper.get('[role="option"]:nth-child(2)').trigger('click')
    await wrapper.get('#from-date').setValue('01.12.2026')
    await wrapper.get('#from-date').trigger('blur')
    await wrapper.get('#to-date').setValue('31.12.2026')
    await wrapper.get('#to-date').trigger('blur')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(searchPublicPropsMock).toHaveBeenCalledWith({
      q: 'lampe',
      associationId: 'fedcba9876543210fedcba98',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    })
    expect(wrapper.get('h3').text()).toBe('Bordlampe')
    expect(wrapper.text()).toContain('Skarntyden')
    expect(wrapper.text()).toContain('1 rekvisit fundet')
    expect(wrapper.get('[data-testid="search-prop-image"]').text())
      .toBe('0123456789abcdef01234567:abcdef0123456789abcdef01:search')

    await wrapper.findAll('button').find((button) => button.text() === 'Nulstil')!.trigger('click')

    expect(wrapper.get('input[type="search"]').element).toHaveProperty('value', '')
    expect(wrapper.get('#from-date').element).toHaveProperty('value', '')
    expect(wrapper.get('#to-date').element).toHaveProperty('value', '')
    expect(wrapper.text()).toContain('Rekvisitter på tværs af foreningerne vises her.')
  })

  it('navigates from a search result card to its public prop detail', async () => {
    searchPublicPropsMock.mockResolvedValue([{
      id: '0123456789abcdef01234567',
      name: 'Bordlampe',
      description: 'Lampe med messingfod.',
      imageIds: [],
      association: {
        id: 'fedcba9876543210fedcba98',
        name: 'Skarntyden',
      },
    }])
    const wrapper = mount(HomeView)
    await wrapper.get('input[type="search"]').setValue('lampe')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await wrapper.get('button[aria-label="Åbn rekvisit Bordlampe"]').trigger('click')

    expect(routerPush).toHaveBeenCalledWith({
      name: 'search-prop-detail',
      params: { propId: '0123456789abcdef01234567' },
    })
  })

  it('requires a search term or association before sending a request', async () => {
    const wrapper = mount(HomeView)

    await wrapper.get('form').trigger('submit')

    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Skriv et søgeord, eller vælg en forening.',
    )
  })

  it('requires both dates and rejects an invalid date range', async () => {
    const wrapper = mount(HomeView)
    await wrapper.get('input[type="search"]').setValue('stol')

    await wrapper.get('#from-date').setValue('10.12.2026')
    await wrapper.get('#from-date').trigger('blur')
    await wrapper.get('form').trigger('submit')
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('Vælg både fra- og til-dato')

    await wrapper.get('#to-date').setValue('01.12.2026')
    await wrapper.get('#to-date').trigger('blur')
    await wrapper.get('form').trigger('submit')
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('Til-datoen skal være')
  })

  it('shows an empty state when the search has no matches', async () => {
    const wrapper = mount(HomeView)
    await wrapper.get('input[type="search"]').setValue('ukendt')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(searchPublicPropsMock).toHaveBeenCalledWith({ q: 'ukendt' })
    expect(wrapper.get('[role="status"]').text()).toBe('Ingen rekvisitter matcher søgningen.')
  })

  it('shows search errors and redirects to login when the session has expired', async () => {
    const wrapper = mount(HomeView)
    await wrapper.get('input[type="search"]').setValue('lampe')
    searchPublicPropsMock.mockRejectedValueOnce(new Error('Søgetjenesten er ikke tilgængelig.'))
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Søgetjenesten er ikke tilgængelig.')

    const { UnauthorizedError } = await import('../services/auth.service')
    searchPublicPropsMock.mockRejectedValueOnce(new UnauthorizedError('Login udløbet'))
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(routerReplace).toHaveBeenCalledWith({ name: 'login', query: { redirect: '/' } })
  })
})
