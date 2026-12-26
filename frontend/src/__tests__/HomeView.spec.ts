import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { UnauthorizedError } from '../services/auth.service'
import HomeView from '../views/HomeView.vue'

const { getAssociationDirectoryMock, getRecentPublicPropsMock, searchPublicPropsMock, routerReplace, routerPush } = vi.hoisted(() => ({
  getAssociationDirectoryMock: vi.fn(),
  getRecentPublicPropsMock: vi.fn(),
  searchPublicPropsMock: vi.fn(),
  routerReplace: vi.fn(),
  routerPush: vi.fn(),
}))

vi.mock('../services/association.service', () => ({
  getAssociationDirectory: getAssociationDirectoryMock,
  getRecentPublicProps: getRecentPublicPropsMock,
  searchPublicProps: searchPublicPropsMock,
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: routerReplace, push: routerPush }),
}))

describe('HomeView', () => {
  beforeEach(() => {
    getAssociationDirectoryMock.mockReset()
    getAssociationDirectoryMock.mockResolvedValue([])
    getRecentPublicPropsMock.mockReset().mockResolvedValue([])
    searchPublicPropsMock.mockReset()
    searchPublicPropsMock.mockResolvedValue([])
    routerReplace.mockReset()
    routerPush.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
    sessionStorage.clear()
  })

  it('renders the prop search form and empty results state', () => {
    const wrapper = mount(HomeView)

    expect(wrapper.get('h1').text()).toBe('Find rekvisitter til din næste forestilling')
    expect(wrapper.get('input[type="search"]').attributes('placeholder'))
      .toBe('Søg fx efter en stol, kuffert eller lampe')
    expect(wrapper.get('input[type="search"]').attributes('maxlength')).toBe('100')
    expect(wrapper.get('input[type="search"]').attributes('aria-describedby')).toBe('prop-search-limit')
    expect(wrapper.get('#prop-search-limit').text()).toBe('Søgeordet må højst være 100 tegn.')
    expect(wrapper.get('#association-filter').text()).toContain('Alle foreninger')
    expect(wrapper.get('#from-date').attributes('placeholder')).toBe('dd.mm.åååå')
    expect(wrapper.get('#to-date').attributes('placeholder')).toBe('dd.mm.åååå')
    expect(wrapper.text()).toContain('Udforsk rekvisitter')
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
    wrapper.unmount()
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
    }, expect.any(AbortSignal))
    expect(wrapper.get('h3').text()).toBe('Bordlampe')
    expect(wrapper.text()).toContain('Skarntyden')
    expect(wrapper.text()).toContain('1 rekvisit fundet')
    expect(wrapper.get('[data-testid="search-prop-image"]').text())
      .toBe('0123456789abcdef01234567:abcdef0123456789abcdef01:search')

    await wrapper.findAll('button').find((button) => button.text() === 'Nulstil')!.trigger('click')

    expect(wrapper.get('input[type="search"]').element).toHaveProperty('value', '')
    expect(wrapper.get('#from-date').element).toHaveProperty('value', '')
    expect(wrapper.get('#to-date').element).toHaveProperty('value', '')
    expect(wrapper.text()).toContain('Udforsk rekvisitter')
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

  it('shows recent cards, navigates to details, replaces them on search and restores them on reset', async () => {
    const recent = { id: '0123456789abcdef01234567', name: 'Ny stol', description: 'En stol', imageIds: [], association: { id: 'fedcba9876543210fedcba98', name: 'Teater' } }
    getRecentPublicPropsMock.mockResolvedValue([recent])
    searchPublicPropsMock.mockResolvedValue([{ ...recent, id: '1'.repeat(24), name: 'Søgeresultat' }])
    const wrapper = mount(HomeView)
    await flushPromises()
    expect(wrapper.get('[aria-label="Udforsk rekvisitter"]').text()).toContain('Ny stol')
    expect(wrapper.text()).toContain('Kontrollér ledighed')
    await wrapper.get('button[aria-label="Åbn rekvisit Ny stol"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ name: 'search-prop-detail', params: { propId: recent.id } })
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[aria-label="Udforsk rekvisitter"]').exists()).toBe(false)
    expect(wrapper.get('[aria-label="Søgeresultater"]').text()).toContain('Søgeresultat')
    await wrapper.findAll('button').find((button) => button.text() === 'Nulstil')!.trigger('click')
    expect(wrapper.get('[aria-label="Udforsk rekvisitter"]').text()).toContain('Ny stol')
    expect(getRecentPublicPropsMock).toHaveBeenCalledOnce()
  })

  it('shows and retries failures loading recent props', async () => {
    getRecentPublicPropsMock.mockRejectedValueOnce(new Error('Ingen forbindelse')).mockResolvedValueOnce([])
    const wrapper = mount(HomeView)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Ingen forbindelse')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Der er ingen rekvisitter at vise endnu.')
  })

  it('does not replace search results when a recent request resolves late', async () => {
    let resolveRecent!: (items: never[]) => void
    getRecentPublicPropsMock.mockReturnValue(new Promise((resolve) => { resolveRecent = resolve }))
    const wrapper = mount(HomeView)
    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    resolveRecent([])
    await flushPromises()
    expect(wrapper.text()).toContain('Ingen rekvisitter matcher søgningen.')
    expect(wrapper.find('#results-heading').text()).toBe('Søgeresultater')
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

  it('searches after typing pauses and manual submission cancels the scheduled search', async () => {
    const wrapper = mount(HomeView)
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('input[type="search"]').setValue('sto')
    await vi.advanceTimersByTimeAsync(400)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    await wrapper.get('input[type="search"]').setValue('stol')
    await vi.advanceTimersByTimeAsync(499)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(searchPublicPropsMock).toHaveBeenCalledOnce()
    expect(searchPublicPropsMock).toHaveBeenLastCalledWith({ q: 'stol' }, expect.any(AbortSignal))

    await wrapper.get('input[type="search"]').setValue('lampe')
    await wrapper.get('form').trigger('submit')
    expect(searchPublicPropsMock).toHaveBeenCalledTimes(2)
    expect(searchPublicPropsMock).toHaveBeenLastCalledWith({ q: 'lampe' }, expect.any(AbortSignal))
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('automatically searches by association and returns to recent props when cleared', async () => {
    getAssociationDirectoryMock.mockResolvedValue([
      { id: 'fedcba9876543210fedcba98', name: 'Skarntyden' },
    ])
    const wrapper = mount(HomeView)
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('#association-filter').trigger('click')
    await wrapper.get('[role="option"]:nth-child(2)').trigger('click')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).toHaveBeenCalledWith({ associationId: 'fedcba9876543210fedcba98' }, expect.any(AbortSignal))

    await wrapper.get('#association-filter').trigger('click')
    await wrapper.get('[role="option"]:nth-child(1)').trigger('click')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('Udforsk rekvisitter')
    wrapper.unmount()
  })

  it('waits for complete valid dates, including unfinished text in the date fields', async () => {
    const wrapper = mount(HomeView)
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.get('#from-date').setValue('10.')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Søgningen afventer. Indtast gyldige fra- og til-datoer.')

    await wrapper.get('#from-date').setValue('10.12.2026')
    await wrapper.get('#from-date').trigger('blur')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Søgningen afventer. Vælg både fra- og til-dato')
    await wrapper.get('#to-date').setValue('01.12.2026')
    await wrapper.get('#to-date').trigger('blur')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Søgningen afventer. Til-datoen skal være')

    await wrapper.get('#to-date').setValue('12.12.2026')
    await wrapper.get('#to-date').trigger('blur')
    await vi.advanceTimersByTimeAsync(500)
    expect(wrapper.text()).not.toContain('Søgningen afventer.')
    expect(searchPublicPropsMock).toHaveBeenCalledOnce()
    expect(searchPublicPropsMock).toHaveBeenCalledWith({
      q: 'stol', fromDate: '2026-12-10', toDate: '2026-12-12',
    }, expect.any(AbortSignal))
    wrapper.unmount()
  })

  it('only shows the waiting message when a search criterion is present and clears it on reset', async () => {
    getAssociationDirectoryMock.mockResolvedValue([
      { id: 'fedcba9876543210fedcba98', name: 'Skarntyden' },
    ])
    const wrapper = mount(HomeView)
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('#to-date').setValue('10.12.2026')
    await wrapper.get('#to-date').trigger('blur')
    expect(wrapper.text()).not.toContain('Søgningen afventer.')
    await wrapper.get('#association-filter').trigger('click')
    await wrapper.get('[role="option"]:nth-child(2)').trigger('click')
    expect(wrapper.text()).toContain('Søgningen afventer. Vælg både fra- og til-dato')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    await wrapper.findAll('button').find((button) => button.text() === 'Nulstil')!.trigger('click')
    expect(wrapper.text()).not.toContain('Søgningen afventer.')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('ignores a previous response as soon as filters change, before the next search starts', async () => {
    let resolveFirst!: (results: { id: string; name: string; description: string; imageIds: string[]; association: { id: string; name: string } }[]) => void
    searchPublicPropsMock
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve }))
      .mockResolvedValueOnce([])
    const wrapper = mount(HomeView)
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('input[type="search"]').setValue('stol')
    await vi.advanceTimersByTimeAsync(500)
    await wrapper.get('input[type="search"]').setValue('lampe')
    resolveFirst([{
      id: '0123456789abcdef01234567', name: 'Gammelt resultat', description: '',
      imageIds: [], association: { id: 'fedcba9876543210fedcba98', name: 'Teater' },
    }])
    await vi.advanceTimersByTimeAsync(0)
    expect(wrapper.text()).not.toContain('Gammelt resultat')
    expect(wrapper.text()).toContain('Søger efter rekvisitter')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).toHaveBeenLastCalledWith({ q: 'lampe' }, expect.any(AbortSignal))
    expect(wrapper.text()).toContain('Ingen rekvisitter matcher søgningen.')
    wrapper.unmount()
  })

  it.each([
    new Error('Gammel søgefejl'),
    new UnauthorizedError('Udløbet session'),
  ])('ignores a previous search failure after filters change: $message', async (error) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    let rejectFirst!: (reason: Error) => void
    searchPublicPropsMock
      .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectFirst = reject }))
      .mockResolvedValueOnce([])
    const wrapper = mount(HomeView)
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('input[type="search"]').setValue('stol')
    await vi.advanceTimersByTimeAsync(500)
    await wrapper.get('input[type="search"]').setValue('lampe')
    rejectFirst(error)
    await vi.advanceTimersByTimeAsync(0)
    expect(wrapper.text()).not.toContain(error.message)
    expect(routerReplace).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Søger efter rekvisitter')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).toHaveBeenLastCalledWith({ q: 'lampe' }, expect.any(AbortSignal))
    wrapper.unmount()
  })

  it('cancels scheduled searches on reset and unmount', async () => {
    const wrapper = mount(HomeView)
    await flushPromises()
    vi.useFakeTimers()

    await wrapper.get('input[type="search"]').setValue('stol')
    await wrapper.findAll('button').find((button) => button.text() === 'Nulstil')!.trigger('click')
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Udforsk rekvisitter')

    await wrapper.get('input[type="search"]').setValue('lampe')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(500)
    expect(searchPublicPropsMock).not.toHaveBeenCalled()
  })

  it('shows an empty state when the search has no matches', async () => {
    const wrapper = mount(HomeView)
    await wrapper.get('input[type="search"]').setValue('ukendt')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(searchPublicPropsMock).toHaveBeenCalledWith({ q: 'ukendt' }, expect.any(AbortSignal))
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
