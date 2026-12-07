import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ProjectsView from '../views/admin/ProjectsView.vue'
import { UnauthorizedError } from '../services/auth.service'

const { load, replace } = vi.hoisted(() => ({ load: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/project.service', () => ({ getCurrentAssociationProjects: load }))

describe('project overview', () => {
  afterEach(() => { load.mockReset(); replace.mockReset() })

  it('filters by stored status and displays project periods', async () => {
    load.mockResolvedValue([
      { id: '1', name: 'Forår', startDate: '2027-03-01', endDate: '2027-04-15', status: 'Aktivt' },
      { id: '2', name: 'Tidligere', startDate: '2020-03-01', endDate: '2020-04-01', status: 'Afsluttet' },
    ])
    const wrapper = mount(ProjectsView)
    await flushPromises()
    expect(wrapper.text()).toContain('Forår')
    expect(wrapper.text()).toContain('1.3.2027 – 15.4.2027')
    expect(wrapper.text()).not.toContain('Tidligere')
    expect(wrapper.findAll('button').find((button) => button.text().includes('Opret projekt'))?.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('button').find((button) => button.text().includes('Se rekvisitliste'))?.attributes('disabled')).toBeDefined()
    const finished = wrapper.findAll('button').find((button) => button.text() === 'Afsluttede projekter')
    expect(finished).toBeDefined()
    await finished!.trigger('click')
    expect(wrapper.text()).toContain('Tidligere')
    expect(wrapper.text()).not.toContain('Forår')
  })

  it('shows empty states and retries errors', async () => {
    load.mockRejectedValueOnce(new Error('Netværksfejl')).mockResolvedValueOnce([])
    const wrapper = mount(ProjectsView)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Netværksfejl')
    await wrapper.findAll('button').find((button) => button.text() === 'Prøv igen')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Der er ingen aktive projekter.')
    await wrapper.findAll('button').find((button) => button.text() === 'Afsluttede projekter')!.trigger('click')
    expect(wrapper.text()).toContain('Der er ingen afsluttede projekter.')
  })

  it('redirects expired sessions to login', async () => {
    load.mockRejectedValue(new UnauthorizedError())
    mount(ProjectsView)
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
