import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectReservationControl from '../components/admin/ProjectReservationControl.vue'
import { UnauthorizedError } from '../services/auth.service'

const { reserve, replace } = vi.hoisted(() => ({ reserve: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/project-prop.service', () => ({ reserveProjectProp: reserve }))
const props = { projectId: 'a'.repeat(24), propId: 'b'.repeat(24), startDate: '2027-03-01', endDate: '2027-04-15' }

describe('project reservation', () => {
  beforeEach(() => { reserve.mockReset(); replace.mockReset() })

  it('displays the exact period and requests a refresh after success', async () => {
    reserve.mockResolvedValue(undefined)
    const wrapper = mount(ProjectReservationControl, { props })
    expect(wrapper.text()).toContain('Gemt til planlægning')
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
    expect(wrapper.find('button').exists()).toBe(false)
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

  it('redirects on unauthorized reservation', async () => {
    reserve.mockRejectedValue(new UnauthorizedError())
    const wrapper = mount(ProjectReservationControl, { props })
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
