import { flushPromises, mount } from '@vue/test-utils'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectPropsList from '../components/admin/ProjectPropsList.vue'
import PropCard from '../components/PropCard.vue'
import { UnauthorizedError } from '../services/auth.service'

const { load, remove, replace, push } = vi.hoisted(() => ({ load: vi.fn(), remove: vi.fn(), replace: vi.fn(), push: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace, push }) }))
vi.mock('../services/project-prop.service', () => ({ getProjectProps: load, removeProjectProp: remove }))

const projectId = 'a'.repeat(24)
const propId = 'b'.repeat(24)
const dates = { startDate: '2027-03-01', endDate: '2027-04-15' }

describe('project prop list', () => {
  const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
  beforeAll(() => Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: () => {} }))
  afterAll(() => {
    if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  })
  beforeEach(() => {
    load.mockReset().mockResolvedValue([])
    remove.mockReset().mockResolvedValue(undefined)
    replace.mockReset()
    push.mockReset()
  })

  it('shows guidance and an empty list without an add button', async () => {
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    await flushPromises()
    expect(wrapper.text()).toContain('Gå til Egne rekvisitter')
    expect(wrapper.text()).toContain('ikke reserveret')
    const guidance = wrapper.findAll('p').find((paragraph) => paragraph.text().includes('Gå til Egne rekvisitter'))!
    expect(guidance.text()).toContain('listen. Rekvisitter på listen er ikke reserveret')
    expect(wrapper.text()).toContain('Der er endnu ingen rekvisitter')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('shows loading, retry and deleted items', async () => {
    let reject!: (error: Error) => void
    load.mockReturnValueOnce(new Promise((_resolve, rejectPromise) => { reject = rejectPromise }))
      .mockResolvedValueOnce([{ propId, name: 'Gammel stol', deleted: true }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    expect(wrapper.text()).toContain('Henter rekvisitliste')
    reject(new Error('Kan ikke hente'))
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Kan ikke hente')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Gammel stol')
    expect(wrapper.text()).toContain('Slettet rekvisit')
    expect(wrapper.findComponent(PropCard).props('clickable')).toBe(false)
  })

  it('shows compact rows with current image, description and association', async () => {
    load.mockResolvedValue([{ propId, name: 'Stol', deleted: false, description: 'En stol', imageId: 'c'.repeat(24) }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', associationName: 'Foreningen', ...dates }, global: { stubs: { PropImage: true } } })
    await flushPromises()
    const card = wrapper.getComponent(PropCard)
    expect(card.props()).toMatchObject({ name: 'Stol', description: 'En stol', imageId: 'c'.repeat(24), associationName: 'Foreningen', clickable: true, compact: true })
    expect(wrapper.get('[aria-label="Projektets rekvisitter"]').classes()).toContain('divide-y')
    expect(wrapper.text()).toContain('Projektperiode')
    expect(wrapper.text()).toContain('Gemt til planlægning')
    expect(wrapper.text()).toContain('Reservér til projektet')
    await wrapper.get('button[aria-label="Åbn rekvisit Stol"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'admin-prop-detail', params: { propId } })
  })

  it('shows the status without a reservation button for completed projects', async () => {
    load.mockResolvedValue([{ propId, name: 'Stol', deleted: false, description: '' }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Afsluttet', ...dates } })
    await flushPromises()
    expect(wrapper.text()).toContain('Gemt til planlægning')
    expect(wrapper.text()).toContain('Projektperiode')
    expect(wrapper.findAll('button').some((button) => button.text() === 'Reservér til projektet')).toBe(false)
    expect(wrapper.find('button[aria-label="Fjern Stol fra rekvisitlisten"]').exists()).toBe(true)
  })

  it('treats an external prop as a loan, not an own reservation', async () => {
    load.mockResolvedValue([{ propId, name: 'Lånt stol', deleted: false, description: 'En stol', external: true, associationName: 'Ejer', available: true, imageId: 'c'.repeat(24), loan: { id: 'd'.repeat(24), status: 'Afventer svar', startDate: '2027-05-01', endDate: '2027-05-15' } }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', associationName: 'Låner', ...dates }, global: { stubs: { PropImage: true } } })
    await flushPromises()
    expect(wrapper.getComponent(PropCard).props()).toMatchObject({ imageSource: 'search', associationName: 'Ejer', clickable: true })
    expect(wrapper.text()).toContain('Lån anmodet')
    expect(wrapper.text()).toContain('Låneperiode')
    expect(wrapper.text()).not.toContain('Gemt til planlægning')
    expect(wrapper.text()).not.toContain('Reservér til projektet')
    await wrapper.get('button[aria-label="Åbn rekvisit Lånt stol"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'search-prop-detail', params: { propId } })
    await wrapper.get('button[aria-label="Fjern Lånt stol fra rekvisitlisten"]').trigger('click')
    expect(wrapper.get('dialog').text()).toContain('låneanmodningen eller lånet fortsætter')
    expect(wrapper.get('dialog').text()).not.toContain('reservation knyttet')
  })

  it.each([
    ['Afventer svar', 'Lån anmodet', 'bg-yellow-100', 'text-yellow-800', 'afventer svar'],
    ['Godkendt', 'Lånt', 'bg-green-100', 'text-green-800', 'har godkendt lånet'],
    ['Afvist', 'Afvist', 'bg-red-100', 'text-red-800', 'har afvist låneanmodningen'],
    ['Annulleret', 'Annulleret', 'bg-gray-100', 'text-gray-800', 'blevet annulleret'],
    ['Afleveret', 'Afleveret', 'bg-blue-100', 'text-blue-800', 'registreret som afleveret'],
  ])('shows loan status %s as %s even for deleted props', async (status, label, background, textColor, description) => {
    load.mockResolvedValue([{ propId, name: 'Stol', deleted: true, external: true, associationName: 'Ejer',
      loan: { id: 'd'.repeat(24), status, startDate: '2027-05-01', endDate: '2027-05-15' } }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    await flushPromises()
    const badge = wrapper.get('[role="status"] button')
    expect(badge.text()).toBe(label)
    expect(badge.classes()).toEqual(expect.arrayContaining([background, textColor]))
    expect(badge.classes()).toEqual(expect.arrayContaining(['rounded', 'px-3', 'py-2', 'text-xs', 'leading-5', 'font-semibold']))
    await badge.trigger('focus')
    expect(wrapper.get('[role="tooltip"]').text()).toContain(description)
    expect(badge.attributes('aria-describedby')).toBe(wrapper.get('[role="tooltip"]').attributes('id'))
    await badge.trigger('keydown.esc')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Slettet rekvisit')
    wrapper.unmount()
  })

  it('does not link to an unavailable external prop', async () => {
    load.mockResolvedValue([{ propId, name: 'Lånt stol', deleted: false, description: '', external: true, associationName: 'Ejer', available: false }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    await flushPromises()
    expect(wrapper.getComponent(PropCard).props('clickable')).toBe(false)
    expect(wrapper.find('button[aria-label="Fjern Lånt stol fra rekvisitlisten"]').exists()).toBe(true)
  })

  it('warns when legacy data contains multiple active loans', async () => {
    load.mockResolvedValue([{ propId, name: 'Stol', deleted: false, description: '', external: true, associationName: 'Ejer', available: true,
      loan: { id: 'd'.repeat(24), status: 'Godkendt', startDate: '2027-05-01', endDate: '2027-05-15', multipleActive: true } }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    await flushPromises()
    expect(wrapper.text()).toContain('Flere aktive lån er tilknyttet')
    wrapper.unmount()
  })

  it('shows different guidance for completed projects and redirects unauthorized users', async () => {
    load.mockRejectedValue(new UnauthorizedError())
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Afsluttet', ...dates } })
    await flushPromises()
    expect(wrapper.text()).toContain('afsluttede projekter')
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('confirms removal of a deleted prop from a completed project without deleting on cancel', async () => {
    load.mockResolvedValue([{ propId, name: 'Gammel stol', deleted: true }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Afsluttet', ...dates } })
    await flushPromises()
    await wrapper.get('button[aria-label="Fjern Gammel stol fra rekvisitlisten"]').trigger('click')
    expect(wrapper.get('dialog').text()).toContain('En reservation knyttet til dette projekt fjernes også')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Annuller')!.trigger('click')
    expect(remove).not.toHaveBeenCalled()
    await wrapper.get('button[aria-label="Fjern Gammel stol fra rekvisitlisten"]').trigger('click')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern fra listen')!.trigger('click')
    await flushPromises()
    expect(remove).toHaveBeenCalledWith(projectId, propId)
    expect(wrapper.text()).toContain('er fjernet fra rekvisitlisten')
    expect(wrapper.text()).toContain('Der er endnu ingen rekvisitter')
  })

  it('blocks retries after a failed removal until a successful refresh', async () => {
    const item = { propId, name: 'Stol', deleted: false, description: '' }
    load.mockResolvedValueOnce([item]).mockRejectedValueOnce(new Error('Ingen forbindelse')).mockResolvedValueOnce([item])
    remove.mockRejectedValue(new Error('Fjernelsen kunne ikke bekræftes.'))
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    await flushPromises()
    await wrapper.get('button[aria-label="Fjern Stol fra rekvisitlisten"]').trigger('click')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern fra listen')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog [role="alert"]').text()).toContain('kunne ikke bekræftes')
    expect(wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern fra listen')!.attributes('disabled')).toBeDefined()
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Opdatér rekvisitlisten')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog [role="alert"]').text()).toContain('Ingen forbindelse')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Opdatér rekvisitlisten')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('Stol')
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('redirects on unauthorized removal', async () => {
    load.mockResolvedValue([{ propId, name: 'Stol', deleted: false, description: '' }])
    remove.mockRejectedValue(new UnauthorizedError())
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    await flushPromises()
    await wrapper.get('button[aria-label="Fjern Stol fra rekvisitlisten"]').trigger('click')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern fra listen')!.trigger('click')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('prevents duplicate removal while a request is pending', async () => {
    load.mockResolvedValue([{ propId, name: 'Stol', deleted: false, description: '' }])
    let resolve!: () => void
    remove.mockReturnValue(new Promise<void>((done) => { resolve = done }))
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', ...dates } })
    await flushPromises()
    await wrapper.get('button[aria-label="Fjern Stol fra rekvisitlisten"]').trigger('click')
    const confirm = wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern fra listen')!
    await confirm.trigger('click')
    await confirm.trigger('click')
    expect(remove).toHaveBeenCalledTimes(1)
    expect(confirm.attributes('disabled')).toBeDefined()
    expect(wrapper.get('dialog').findAll('button')[0]!.attributes('disabled')).toBeDefined()
    resolve()
    await flushPromises()
    expect(wrapper.find('dialog').exists()).toBe(false)
  })
})
