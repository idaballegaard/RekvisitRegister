import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PropProjectList from '../components/admin/props/PropProjectList.vue'
import { UnauthorizedError } from '../services/auth.service'
import { ProjectPropUncertainError } from '../services/project-prop.service'

const { projects, list, add, replace } = vi.hoisted(() => ({
  projects: vi.fn(), list: vi.fn(), add: vi.fn(), replace: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/project.service', () => ({ getCurrentAssociationProjects: projects }))
vi.mock('../services/project-prop.service', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/project-prop.service')>(),
  getProjectProps: list,
  addProjectProp: add,
}))

const propId = 'a'.repeat(24)
const activeId = 'b'.repeat(24)
const secondId = 'c'.repeat(24)
const completedId = 'd'.repeat(24)
const data = [
  { id: activeId, name: 'Aktivt projekt', status: 'Aktivt', startDate: '2027-03-01', endDate: '2027-04-15' },
  { id: secondId, name: 'Andet projekt', status: 'Aktivt', startDate: '2027-03-01', endDate: '2027-04-15' },
  { id: completedId, name: 'Afsluttet projekt', status: 'Afsluttet', startDate: '2027-03-01', endDate: '2027-04-15' },
]

async function chooseProject(wrapper: ReturnType<typeof mount>, name: string) {
  await wrapper.get('#prop-project-choice').trigger('click')
  await wrapper.findAll('[role="option"]').find((option) => option.text().startsWith(name))!.trigger('click')
}

describe('adding a prop to a project', () => {
  beforeEach(() => {
    projects.mockReset().mockResolvedValue(data)
    list.mockReset().mockResolvedValue([])
    add.mockReset().mockResolvedValue(undefined)
    replace.mockReset()
  })

  it('offers active projects only, then adds the current prop', async () => {
    list.mockResolvedValueOnce([]).mockResolvedValueOnce([{ propId, name: 'Stol', deleted: false, description: '' }])
    const wrapper = mount(PropProjectList, { props: { propId } })
    await flushPromises()
    await wrapper.get('#prop-project-choice').trigger('click')
    expect(wrapper.findAll('[role="option"]').map((option) => option.text())).toEqual(['Vælg projekt', 'Aktivt projekt (1.3.2027 – 15.4.2027)', 'Andet projekt (1.3.2027 – 15.4.2027)'])
    await wrapper.findAll('[role="option"]')[1]!.trigger('click')
    expect(wrapper.text()).toContain('opretter ikke en reservation')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Tilføj til rekvisitliste')!.trigger('click')
    await flushPromises()
    expect(add).toHaveBeenCalledWith(activeId, propId)
    expect(wrapper.text()).toContain('Rekvisitten er tilføjet')
    expect(wrapper.findAll('button').find((button) => button.text() === 'Tilføj til rekvisitliste')!.attributes('disabled')).toBeDefined()
  })

  it('prevents duplicates and handles no active projects', async () => {
    list.mockResolvedValue([{ propId, name: 'Stol', deleted: false }])
    const wrapper = mount(PropProjectList, { props: { propId } })
    await flushPromises()
    await chooseProject(wrapper, 'Aktivt projekt')
    await flushPromises()
    expect(wrapper.text()).toContain('allerede på projektlisten')
    expect(wrapper.findAll('button').find((button) => button.text() === 'Tilføj til rekvisitliste')!.attributes('disabled')).toBeDefined()
    projects.mockResolvedValue([data[2]])
    const empty = mount(PropProjectList, { props: { propId } })
    await flushPromises()
    expect(empty.text()).toContain('Der er ingen aktive projekter.')
    expect(empty.find('select').exists()).toBe(false)
  })

  it('supports keyboard selection of a project', async () => {
    const wrapper = mount(PropProjectList, { props: { propId } })
    await flushPromises()
    const dropdown = wrapper.get('#prop-project-choice')
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    expect(dropdown.attributes('aria-expanded')).toBe('true')
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    await dropdown.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(dropdown.text()).toContain('Aktivt projekt')
    expect(list).toHaveBeenCalledWith(activeId)
    wrapper.unmount()
  })

  it('requires a list refresh after an uncertain result', async () => {
    add.mockRejectedValue(new ProjectPropUncertainError())
    list.mockResolvedValueOnce([]).mockResolvedValueOnce([{ propId, name: 'Stol', deleted: false }])
    const wrapper = mount(PropProjectList, { props: { propId } })
    await flushPromises()
    await chooseProject(wrapper, 'Aktivt projekt')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Tilføj til rekvisitliste')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('kunne ikke bekræftes')
    expect(wrapper.findAll('button').find((button) => button.text() === 'Tilføj til rekvisitliste')?.attributes('disabled')).toBeDefined()
    await wrapper.findAll('button').find((button) => button.text() === 'Opdatér projektlisten')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('allerede på projektlisten')
    expect(add).toHaveBeenCalledTimes(1)
  })

  it('ignores stale list responses after switching projects', async () => {
    let resolve!: (value: { propId: string }[]) => void
    list.mockReturnValueOnce(new Promise((done) => { resolve = done })).mockResolvedValueOnce([])
    const wrapper = mount(PropProjectList, { props: { propId } })
    await flushPromises()
    await chooseProject(wrapper, 'Aktivt projekt')
    await chooseProject(wrapper, 'Andet projekt')
    await flushPromises()
    resolve([{ propId }])
    await flushPromises()
    expect(wrapper.text()).not.toContain('allerede på projektlisten')
    expect(wrapper.findAll('button').find((button) => button.text() === 'Tilføj til rekvisitliste')!.attributes('disabled')).toBeUndefined()
  })

  it('retries project loading and redirects on unauthorized list requests', async () => {
    projects.mockRejectedValueOnce(new Error('Ingen forbindelse')).mockResolvedValueOnce(data)
    list.mockRejectedValueOnce(new UnauthorizedError())
    const wrapper = mount(PropProjectList, { props: { propId } })
    await flushPromises()
    expect(wrapper.text()).toContain('Ingen forbindelse')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    await chooseProject(wrapper, 'Aktivt projekt')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
