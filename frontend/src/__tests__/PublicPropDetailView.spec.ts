import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PublicPropDetailView from '../views/PublicPropDetailView.vue'

const { getDetail, getProfile, getProjects, historyState, routerBack, routerReplace } = vi.hoisted(() => ({
  getDetail: vi.fn(),
  getProfile: vi.fn(),
  getProjects: vi.fn(),
  historyState: { back: null as string | null },
  routerBack: vi.fn(),
  routerReplace: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { propId: '0123456789abcdef01234567' }, fullPath: '/props/0123456789abcdef01234567' }),
  useRouter: () => ({ options: { history: { state: historyState } }, replace: routerReplace, back: routerBack }),
}))

vi.mock('../services/association.service', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/association.service')>(),
  getPublicPropDetail: getDetail,
}))

vi.mock('../services/auth.service', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/auth.service')>(),
  getCurrentUser: getProfile,
}))

vi.mock('../services/project.service', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/project.service')>(),
  getCurrentAssociationProjects: getProjects,
}))

describe('loan request message', () => {
  beforeEach(() => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    getDetail.mockResolvedValue({
      id: '0123456789abcdef01234567',
      name: 'Stol',
      description: '',
      imageIds: [],
      dimensions: { height: 1, width: 1, depth: 1, unit: 'cm' },
      quantity: 1,
      colour: '',
      historicalPeriod: '',
      condition: '',
      tags: [],
      placement: '',
      storageLocation: { address: 'Teatergade 2', postalCode: '6700', city: 'Esbjerg' },
      association: { id: 'abcdef0123456789abcdef01', name: 'Teater', contactPerson: null },
      occupiedPeriods: [],
      pendingLoanPeriods: [],
    })
    getProfile.mockResolvedValue({ associationId: 'fedcba9876543210fedcba98', role: 'associationAdmin' })
    getProjects.mockResolvedValue([])
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    sessionStorage.clear()
    getDetail.mockReset()
    getProfile.mockReset()
    getProjects.mockReset()
    historyState.back = null
    routerBack.mockReset()
    routerReplace.mockReset()
  })

  it('lets authorized users select an active project without changing loan dates', async () => {
    const projectId = 'a'.repeat(24)
    getProfile.mockResolvedValue({ associationId: 'fedcba9876543210fedcba98', role: 'associationAdmin' })
    getProjects.mockResolvedValue([
      { id: projectId, name: 'Forestilling', startDate: '2098-01-01', endDate: '2098-02-01', status: 'Aktivt' },
      { id: 'b'.repeat(24), name: 'Afsluttet projekt', startDate: '2098-01-01', endDate: '2098-02-01', status: 'Afsluttet' },
    ])
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: 'Låneanmodningen er sendt.',
      loan: { id: 'c'.repeat(24), startDate: '2099-01-01', endDate: '2099-01-02', status: 'Afventer svar' },
    }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    await wrapper.get('#loan-project').trigger('click')
    const options = wrapper.findAll('[role="option"]')
    expect(options).toHaveLength(2)
    expect(options[0]!.text()).toBe('Intet projekt')
    expect(options[1]!.text()).toContain('Forestilling')
    await options[1]!.trigger('click')
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      startDate: '2099-01-01', endDate: '2099-01-02', borrowerMessage: '', projectId,
    })
    expect(wrapper.get('#loan-project').element).toHaveProperty('disabled', true)
    await wrapper.findAll('button').find((button) => button.text() === 'Send en ny låneanmodning')!.trigger('click')
    expect(wrapper.get('#loan-project').text()).toContain('Intet projekt')
    wrapper.unmount()
  })

  it('omits projectId when an authorized user sends a loan without a project', async () => {
    getProfile.mockResolvedValue({ associationId: 'fedcba9876543210fedcba98', role: 'associationAdmin' })
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: 'Låneanmodningen er sendt.',
      loan: { id: 'c'.repeat(24), startDate: '2099-01-01', endDate: '2099-01-02', status: 'Afventer svar' },
    }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      startDate: '2099-01-01', endDate: '2099-01-02', borrowerMessage: '',
    })
    wrapper.unmount()
  })

  it('supports choosing and clearing a project with the keyboard', async () => {
    getProfile.mockResolvedValue({ associationId: 'fedcba9876543210fedcba98', role: 'propManager' })
    getProjects.mockResolvedValue([{ id: 'a'.repeat(24), name: 'Forestilling', startDate: '2098-01-01', endDate: '2098-02-01', status: 'Aktivt' }])
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    const dropdown = wrapper.get('#loan-project')
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    await dropdown.trigger('keydown', { key: 'Enter' })
    expect(dropdown.text()).toContain('Forestilling')
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    await dropdown.trigger('keydown', { key: 'Home' })
    await dropdown.trigger('keydown', { key: 'Enter' })
    expect(dropdown.text()).toContain('Intet projekt')
    wrapper.unmount()
  })

  it('does not request projects for search users or their own association', async () => {
    getProfile.mockResolvedValue({ associationId: 'fedcba9876543210fedcba98', role: 'searchUser' })
    const search = mount(PublicPropDetailView)
    await flushPromises()
    expect(search.find('#loan-project').exists()).toBe(false)
    expect(search.find('form').exists()).toBe(false)
    expect(search.text()).toContain('Kun foreningsansvarlige og rekvisitansvarlige kan anmode om lån.')
    expect(getProjects).not.toHaveBeenCalled()
    search.unmount()
    getProfile.mockResolvedValue({ associationId: 'abcdef0123456789abcdef01', role: 'associationAdmin' })
    const own = mount(PublicPropDetailView)
    await flushPromises()
    expect(own.find('#loan-project').exists()).toBe(false)
    expect(getProjects).not.toHaveBeenCalled()
    own.unmount()
  })

  it('allows an unlinked loan if projects fail to load and supports retry', async () => {
    getProfile.mockResolvedValue({ associationId: 'fedcba9876543210fedcba98', role: 'propManager' })
    getProjects.mockRejectedValueOnce(new Error('Ingen forbindelse')).mockResolvedValueOnce([])
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    expect(wrapper.text()).toContain('Ingen forbindelse')
    expect(wrapper.text()).toContain('Du kan stadig anmode uden projekt')
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', false)
    await wrapper.findAll('button').find((button) => button.text() === 'Prøv at hente projekter igen')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Der er ingen aktive projekter.')
    wrapper.unmount()
  })

  it('refreshes projects on conflict and requires a new selection if the project was completed', async () => {
    const projectId = 'a'.repeat(24)
    getProfile.mockResolvedValue({ associationId: 'fedcba9876543210fedcba98', role: 'propManager' })
    getProjects.mockResolvedValueOnce([{ id: projectId, name: 'Forestilling', startDate: '2098-01-01', endDate: '2098-02-01', status: 'Aktivt' }])
      .mockResolvedValueOnce([{ id: projectId, name: 'Forestilling', startDate: '2098-01-01', endDate: '2098-02-01', status: 'Afsluttet' }])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Kun aktive projekter kan tilknyttes låneanmodninger.' }), { status: 409 })))
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    await wrapper.get('#loan-project').trigger('click')
    await wrapper.findAll('[role="option"]').find((option) => option.text().startsWith('Forestilling'))!.trigger('click')
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Det valgte projekt er ikke længere aktivt.')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', true)
    await wrapper.get('#loan-project').trigger('click')
    await wrapper.findAll('[role="option"]').find((option) => option.text() === 'Intet projekt')!.trigger('click')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', false)
    wrapper.unmount()
  })
  it.each([
    { back: null, label: 'Tilbage til forsiden', usesHistory: false },
    { back: '/', label: 'Tilbage til forsiden', usesHistory: true },
    { back: '/?search=stol', label: 'Tilbage til forsiden', usesHistory: true },
    { back: '/admin?tab=loans', label: 'Tilbage', usesHistory: true },
    { back: '/profile', label: 'Tilbage', usesHistory: true },
    { back: 'https://example.com', label: 'Tilbage til forsiden', usesHistory: false },
  ])('labels and navigates back correctly from $back', async ({ back, label, usesHistory }) => {
    historyState.back = back
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    const button = wrapper.get('main > button')
    expect(button.text()).toBe(`← ${label}`)
    await button.trigger('click')
    if (usesHistory) {
      expect(routerBack).toHaveBeenCalledOnce()
      expect(routerReplace).not.toHaveBeenCalled()
    } else {
      expect(routerReplace).toHaveBeenCalledWith({ name: 'home' })
      expect(routerBack).not.toHaveBeenCalled()
    }
    wrapper.unmount()
  })

  it('shows the association in its details rather than above the prop title', async () => {
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()

    expect(wrapper.get('article').element.firstElementChild?.id).toBe('public-prop-heading')
    expect(wrapper.get('#public-prop-heading').text()).toBe('Stol')
    expect(wrapper.get('section[aria-labelledby="association-heading"]').text()).toContain('Teater')
    wrapper.unmount()
  })

  it.each([
    { associationId: 'ABCDEF0123456789ABCDEF01', ownAssociation: true },
    { associationId: 'fedcba9876543210fedcba98', ownAssociation: false },
  ])('shows the appropriate loan message for association $associationId', async ({ associationId, ownAssociation }) => {
    getProfile.mockResolvedValue({ associationId, role: 'associationAdmin' })
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()

    expect(wrapper.text().includes('Du kan ikke anmode om lån af rekvisitter fra din egen forening.')).toBe(ownAssociation)
    expect(wrapper.text().includes('Ejerforeningen skal godkende din anmodning, før lånet er aftalt.')).toBe(!ownAssociation)

    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', ownAssociation)
    wrapper.unmount()
  })

  it('blocks overlapping pending requests and permits a different period', async () => {
    const detail = await getDetail()
    detail.pendingLoanPeriods = [{ startDate: '2099-01-10', endDate: '2099-01-12' }]
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    expect(wrapper.text()).toContain('Din forenings ventende låneanmodninger')
    await wrapper.get('#loan-from-date').setValue('09.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('10.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', true)
    expect(wrapper.text()).toContain('overlapper den valgte periode')
    await wrapper.get('form').trigger('submit')
    expect(fetchMock).not.toHaveBeenCalled()
    await wrapper.get('#loan-from-date').setValue('13.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('14.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', false)
    wrapper.unmount()
  })

  it.each(['Til vores forestilling.\nMange tak!', ''])(
    'sends the optional message to the loan API: %s',
    async (message) => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        message: 'Låneanmodningen er sendt.',
        loan: {
          id: 'abcdef0123456789abcdef01',
          startDate: '2099-01-01',
          endDate: '2099-01-02',
          status: 'Afventer svar',
        },
      }), { status: 201 }))
      vi.stubGlobal('fetch', fetchMock)
      const wrapper = mount(PublicPropDetailView)
      await flushPromises()
      expect(wrapper.get('#loan-message').attributes('maxlength')).toBe('2000')
      await wrapper.get('#loan-from-date').setValue('01.01.2099')
      await wrapper.get('#loan-from-date').trigger('blur')
      await wrapper.get('#loan-to-date').setValue('02.01.2099')
      await wrapper.get('#loan-to-date').trigger('blur')
      await wrapper.get('#loan-message').setValue(message)
      await wrapper.get('form').trigger('submit')
      await flushPromises()

      expect(fetchMock).toHaveBeenCalledWith(
        '/api/props/0123456789abcdef01234567/loans',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            startDate: '2099-01-01',
            endDate: '2099-01-02',
            borrowerMessage: message,
          }),
        }),
      )
      expect(wrapper.text()).toContain('Din låneanmodning er sendt til foreningen.')
      expect(wrapper.text()).not.toContain('Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.')
      expect(wrapper.find('button[type="submit"]').exists()).toBe(false)
      expect(wrapper.text()).toContain('Ejerforeningen skal nu behandle anmodningen. Lånet er først aftalt, når foreningen har godkendt det.')
      expect(wrapper.text()).toContain('Har du også brug for rekvisitten i en anden periode?')
      expect(wrapper.get('#loan-message').element).toHaveProperty('disabled', true)
      await wrapper.get('form').trigger('submit')
      expect(fetchMock).toHaveBeenCalledOnce()

      const requestAnotherButton = wrapper.findAll('button')
        .find((button) => button.text() === 'Send en ny låneanmodning')
      expect(requestAnotherButton).toBeDefined()
      await requestAnotherButton!.trigger('click')
      expect(wrapper.text()).not.toContain('Din låneanmodning er sendt til foreningen.')
      expect(wrapper.get('#loan-message').element).toHaveProperty('value', '')
      expect(wrapper.get('#loan-from-date').element).toHaveProperty('value', '')
      expect(wrapper.get('#loan-to-date').element).toHaveProperty('value', '')
      expect(wrapper.get('button[type="submit"]').text()).toContain('Anmod om lån')
      await wrapper.get('#loan-from-date').setValue('01.01.2099')
      await wrapper.get('#loan-from-date').trigger('blur')
      await wrapper.get('#loan-to-date').setValue('02.01.2099')
      await wrapper.get('#loan-to-date').trigger('blur')
      expect(wrapper.text()).toContain('Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.')
      expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', true)
    },
  )

  it('keeps the message and displays an error if sending fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'Beskeden kunne ikke sendes.' }),
      { status: 400 },
    ))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    await wrapper.get('#loan-message').setValue('Min besked')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('Beskeden kunne ikke sendes.')
    expect((wrapper.get('#loan-message').element as HTMLTextAreaElement).value).toBe('Min besked')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('refreshes occupied periods after a conflict without losing the form', async () => {
    const detail = await getDetail()
    getDetail.mockResolvedValueOnce(detail).mockResolvedValueOnce({
      ...detail,
      occupiedPeriods: [{ id: 'aaaaaaaaaaaaaaaaaaaaaaaa', type: 'reservation', startDate: '2099-01-02', endDate: '2099-01-03' }],
    })
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'Rekvisitten er allerede reserveret.' }), { status: 409 },
    ))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    await wrapper.get('#loan-message').setValue('Min besked')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(getDetail).toHaveBeenCalledTimes(3)
    expect(wrapper.text()).toContain('2. januar 2099 – 3. januar 2099')
    expect(wrapper.get('[role="alert"]').text()).toContain('Perioderne er opdateret')
    expect(wrapper.get('#loan-message').element).toHaveProperty('value', 'Min besked')
    expect(wrapper.get('#loan-from-date').element).toHaveProperty('value', '01.01.2099')
    expect(wrapper.get('#loan-to-date').element).toHaveProperty('value', '02.01.2099')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', true)
    await wrapper.get('#loan-to-date').setValue('01.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', false)
    wrapper.unmount()
  })

  it('blocks new requests and allows retry when refreshing periods fails', async () => {
    const detail = await getDetail()
    getDetail.mockResolvedValueOnce(detail)
      .mockRejectedValueOnce(new Error('Netværksfejl.'))
      .mockResolvedValueOnce(detail)
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'Perioden er ikke længere ledig.' }), { status: 409 },
    ))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    await wrapper.get('#loan-message').setValue('Min besked')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Perioderne kunne ikke opdateres: Netværksfejl.')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', true)
    await wrapper.get('form').trigger('submit')
    expect(fetchMock).toHaveBeenCalledOnce()
    await wrapper.findAll('button').find((button) => button.text().includes('Prøv at opdatere perioderne igen'))!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Perioderne er opdateret')
    expect(wrapper.get('#loan-message').element).toHaveProperty('value', 'Min besked')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', false)
    wrapper.unmount()
  })

  it('prevents a second request while the first is being sent', async () => {
    let resolveRequest!: (response: Response) => void
    const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>((resolve) => {
      resolveRequest = resolve
    }))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(PublicPropDetailView)
    await flushPromises()
    await wrapper.get('#loan-from-date').setValue('01.01.2099')
    await wrapper.get('#loan-from-date').trigger('blur')
    await wrapper.get('#loan-to-date').setValue('02.01.2099')
    await wrapper.get('#loan-to-date').trigger('blur')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('button[type="submit"]').element).toHaveProperty('disabled', true)
    expect(wrapper.get('#loan-from-date').element).toHaveProperty('disabled', true)
    await wrapper.get('form').trigger('submit')
    expect(fetchMock).toHaveBeenCalledOnce()

    resolveRequest(new Response(JSON.stringify({
      message: 'Låneanmodningen er sendt.',
      loan: {
        id: 'abcdef0123456789abcdef01',
        startDate: '2099-01-01',
        endDate: '2099-01-02',
        status: 'Afventer svar',
      },
    }), { status: 201 }))
    await flushPromises()
    expect(wrapper.find('button[type="submit"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Din låneanmodning er sendt til foreningen.')
  })
})
