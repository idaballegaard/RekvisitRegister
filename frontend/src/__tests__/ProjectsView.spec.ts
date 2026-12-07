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
    expect(wrapper.findAll('button').find((button) => button.text().includes('Opret projekt'))?.attributes('disabled')).toBeUndefined()
    expect(wrapper.findAll('button').find((button) => button.text().includes('Se rekvisitliste'))?.attributes('disabled')).toBeDefined()
    const finished = wrapper.findAll('button').find((button) => button.text() === 'Afsluttede projekter')
    expect(finished).toBeDefined()
    await finished!.trigger('click')
    expect(wrapper.text()).toContain('Tidligere')
    expect(wrapper.text()).not.toContain('Forår')
  })

  it('opens the creation form and returns to the selected overview without saving', async () => {
    load.mockResolvedValue([
      { id: '2', name: 'Tidligere', startDate: '2020-03-01', endDate: '2020-04-01', status: 'Afsluttet' },
    ])
    const wrapper = mount(ProjectsView, { attachTo: document.body })
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Afsluttede projekter')!.trigger('click')
    await wrapper.findAll('button').find((button) => button.text().includes('+ Opret projekt'))!.trigger('click')
    expect(wrapper.get('#create-project-heading').text()).toBe('Opret projekt')
    expect(document.activeElement).toBe(wrapper.get('#create-project-heading').element)
    expect(wrapper.find('#projects-heading').exists()).toBe(false)
    await wrapper.get('#project-name').setValue('Ny forestilling')
    await wrapper.get('#project-description').setValue('En beskrivelse')
    expect((wrapper.get('#project-name').element as HTMLInputElement).value).toBe('Ny forestilling')
    expect((wrapper.get('#project-description').element as HTMLTextAreaElement).value).toBe('En beskrivelse')
    expect(wrapper.get('label[for="project-start-date"]').text()).toBe('Startdato')
    expect(wrapper.get('label[for="project-end-date"]').text()).toBe('Slutdato')
    await wrapper.get('#project-start-date').setValue('01.03.2027')
    await wrapper.get('#project-start-date').trigger('blur')
    await wrapper.get('#project-end-date').setValue('15.04.2027')
    await wrapper.get('#project-end-date').trigger('blur')
    expect((wrapper.get('#project-start-date').element as HTMLInputElement).value).toBe('01.03.2027')
    expect((wrapper.get('#project-end-date').element as HTMLInputElement).value).toBe('15.04.2027')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Indtastede oplysninger bliver ikke gemt')
    await wrapper.findAll('button').find((button) => button.text() === 'Annuller')!.trigger('click')
    expect(wrapper.text()).toContain('Tidligere')
    expect(document.activeElement).toBe(wrapper.findAll('button').find((button) => button.text().includes('+ Opret projekt'))!.element)
    await wrapper.findAll('button').find((button) => button.text().includes('+ Opret projekt'))!.trigger('click')
    expect((wrapper.get('#project-name').element as HTMLInputElement).value).toBe('')
    await wrapper.findAll('button').find((button) => button.text().includes('Tilbage til projekter'))!.trigger('click')
    expect(wrapper.text()).toContain('Tidligere')
    expect(load).toHaveBeenCalledTimes(1)
    wrapper.unmount()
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
