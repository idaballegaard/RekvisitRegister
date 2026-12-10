import { flushPromises, mount } from '@vue/test-utils'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectReservationControl from '../components/admin/ProjectReservationControl.vue'
import ProjectStatusTooltip from '../components/admin/ProjectStatusTooltip.vue'
import { formatProjectDateRange } from '../composables/admin/projectDate'
import { UnauthorizedError } from '../services/auth.service'

const { reserve, remove, replace } = vi.hoisted(() => ({ reserve: vi.fn(), remove: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/project-prop.service', () => ({ reserveProjectProp: reserve }))
vi.mock('../services/association.service', () => ({ deleteCurrentPropReservation: remove }))
const props = { projectId: 'a'.repeat(24), propId: 'b'.repeat(24), startDate: '2027-03-01', endDate: '2027-04-15' }

describe('project reservation', () => {
  const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
  beforeAll(() => Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: () => {} }))
  afterAll(() => {
    if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  })
  beforeEach(() => { reserve.mockReset(); remove.mockReset(); replace.mockReset() })

  it('formats date ranges within and across years and a single day', () => {
    expect(formatProjectDateRange('2027-03-01', '2027-04-15')).toBe('1. mar. – 15. apr. 2027')
    expect(formatProjectDateRange('2027-12-30', '2028-01-02')).toBe('30. dec. 2027 – 2. jan. 2028')
    expect(formatProjectDateRange('2027-03-01', '2027-03-01')).toBe('1. mar. 2027')
  })

  it('displays the exact period and requests a refresh after success', async () => {
    reserve.mockResolvedValue(undefined)
    const wrapper = mount(ProjectReservationControl, { props })
    expect(wrapper.text()).toContain('Gemt til planlægning')
    expect(wrapper.findAll('p').find((p) => p.text() === 'Gemt til planlægning')!.classes()).toEqual(expect.arrayContaining(['bg-blue-50', 'text-blue-800']))
    expect(wrapper.text()).toContain('1.3.2027 – 15.4.2027')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(reserve).toHaveBeenCalledWith(props.projectId, props.propId)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })

  it('shows a reservation and its period without offering another reservation', () => {
    const wrapper = mount(ProjectReservationControl, { props: { ...props, reservation: { id: 'c'.repeat(24), startDate: props.startDate, endDate: props.endDate } } })
    expect(wrapper.text()).toContain('Reserveret til projektet: 1.3.2027 – 15.4.2027')
    expect(wrapper.get('[role="status"]').classes()).toEqual(expect.arrayContaining(['bg-green-50', 'text-green-800']))
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it.each([true, false])('confirms removal of the exact reservation and refreshes the list (canReserve=%s)', async (canReserve) => {
    const reservation = { id: 'c'.repeat(24), startDate: props.startDate, endDate: props.endDate }
    remove.mockResolvedValue(undefined)
    const wrapper = mount(ProjectReservationControl, { props: { ...props, propName: 'Stol', listLayout: true, canReserve, reservation } })
    await wrapper.get('button[aria-label="Fjern reservation for Stol"]').trigger('click')
    expect(wrapper.get('dialog').text()).toContain('Rekvisitten bliver på projektlisten')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Annuller')!.trigger('click')
    expect(remove).not.toHaveBeenCalled()
    await wrapper.get('button[aria-label="Fjern reservation for Stol"]').trigger('click')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern reservation')!.trigger('click')
    await flushPromises()
    expect(remove).toHaveBeenCalledOnce()
    expect(remove).toHaveBeenCalledWith(props.propId, reservation.id)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
  })

  it('requires a refresh after an unsuccessful or uncertain removal', async () => {
    remove.mockRejectedValue(new Error('Reservationen blev ikke fundet.'))
    const reservation = { id: 'c'.repeat(24), startDate: props.startDate, endDate: props.endDate }
    const wrapper = mount(ProjectReservationControl, { props: { ...props, listLayout: true, reservation } })
    await wrapper.get('button[aria-label="Fjern reservation"]').trigger('click')
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern reservation')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog [role="alert"]').text()).toContain('Opdatér projektlisten')
    expect(wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern reservation')!.attributes('disabled')).toBeDefined()
    await wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Opdatér projektlisten')!.trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    expect(remove).toHaveBeenCalledOnce()
  })

  it('prevents duplicate removal and redirects unauthorized users', async () => {
    let reject!: (error: Error) => void
    remove.mockReturnValue(new Promise((_resolve, fail) => { reject = fail }))
    const reservation = { id: 'c'.repeat(24), startDate: props.startDate, endDate: props.endDate }
    const wrapper = mount(ProjectReservationControl, { props: { ...props, listLayout: true, reservation } })
    await wrapper.get('button[aria-label="Fjern reservation"]').trigger('click')
    const confirm = wrapper.get('dialog').findAll('button').find((button) => button.text() === 'Fjern reservation')!
    await confirm.trigger('click')
    await confirm.trigger('click')
    expect(remove).toHaveBeenCalledOnce()
    reject(new UnauthorizedError())
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('shows the list layout with a period, status and action slot', async () => {
    reserve.mockResolvedValue(undefined)
    const wrapper = mount(ProjectReservationControl, {
      props: { ...props, listLayout: true },
      slots: { actions: '<button>Fjern fra listen</button>' },
    })
    expect(wrapper.text()).toContain('Projektperiode')
    expect(wrapper.text()).toContain('1. mar.')
    expect(wrapper.text()).toContain('15. apr. 2027')
    expect(wrapper.text()).toContain('Gemt til planlægning')
    const badge = wrapper.get('[role="status"] button')
    expect(badge.classes()).toEqual(expect.arrayContaining(['bg-blue-100', 'text-blue-800', 'rounded', 'px-3', 'py-2', 'text-xs', 'leading-5', 'font-semibold']))
    await badge.trigger('focus')
    expect(wrapper.get('[role="tooltip"]').text()).toContain('endnu ikke reserveret')
    await badge.trigger('blur')
    expect(wrapper.text()).toContain('Fjern fra listen')
    await wrapper.findAll('button').find((button) => button.text() === 'Reservér til projektet')!.trigger('click')
    await flushPromises()
    expect(reserve).toHaveBeenCalledWith(props.projectId, props.propId)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
  })

  it('shows a reserved list item using the reservation dates', async () => {
    const wrapper = mount(ProjectReservationControl, {
      props: { ...props, listLayout: true, reservation: { id: 'c'.repeat(24), startDate: '2027-05-01', endDate: '2027-05-15' } },
    })
    expect(wrapper.get('[role="status"]').text()).toBe('Reserveret til projektet')
    const badge = wrapper.get('[role="status"] button')
    expect(badge.classes()).toEqual(expect.arrayContaining(['bg-green-100', 'text-green-800', 'rounded', 'px-3', 'py-2', 'text-xs', 'leading-5', 'font-semibold']))
    await wrapper.getComponent(ProjectStatusTooltip).trigger('mouseenter')
    expect(wrapper.get('[role="tooltip"]').text()).toContain('reserveret til projektet i den viste periode')
    await wrapper.getComponent(ProjectStatusTooltip).trigger('mouseleave')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('maj 2027')
    expect(wrapper.text()).not.toContain('mar.')
    expect(wrapper.find('button[aria-label="Fjern reservation"]').exists()).toBe(true)
  })

  it('requires refresh after an uncertain or conflicting request', async () => {
    reserve.mockRejectedValue(new Error('Reservationen kunne ikke bekræftes.'))
    const wrapper = mount(ProjectReservationControl, { props })
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('kunne ikke bekræftes')
    expect(wrapper.findAll('button')[0]!.attributes('disabled')).toBeDefined()
    await wrapper.findAll('button')[1]!.trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    expect(reserve).toHaveBeenCalledTimes(1)
  })

  it('keeps errors and refresh available in the list layout', async () => {
    reserve.mockRejectedValue(new Error('Reservationen kunne ikke bekræftes.'))
    const wrapper = mount(ProjectReservationControl, { props: { ...props, listLayout: true } })
    const reserveButton = wrapper.findAll('button').find((button) => button.text() === 'Reservér til projektet')!
    await reserveButton.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('kunne ikke bekræftes')
    expect(reserveButton.attributes('disabled')).toBeDefined()
    await wrapper.findAll('button').find((button) => button.text() === 'Opdatér projektlisten')!.trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
  })

  it('redirects on unauthorized reservation', async () => {
    reserve.mockRejectedValue(new UnauthorizedError())
    const wrapper = mount(ProjectReservationControl, { props })
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
