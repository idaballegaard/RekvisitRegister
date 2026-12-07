import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectPropsList from '../components/admin/ProjectPropsList.vue'
import { UnauthorizedError } from '../services/auth.service'
import { ProjectPropUncertainError } from '../services/project-prop.service'

const { load, loadOptions, add, replace } = vi.hoisted(() => ({
  load: vi.fn(), loadOptions: vi.fn(), add: vi.fn(), replace: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/association.service', () => ({ getCurrentAssociationProps: loadOptions }))
vi.mock('../services/project-prop.service', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/project-prop.service')>(),
  getProjectProps: load,
  addProjectProp: add,
}))

const projectId = 'a'.repeat(24)
const propId = 'b'.repeat(24)
const otherId = 'c'.repeat(24)
const button = (wrapper: ReturnType<typeof mount>, text: string) =>
  wrapper.findAll('button').find((entry) => entry.text() === text)!

describe('project prop list', () => {
  beforeEach(() => {
    load.mockReset().mockResolvedValue([])
    loadOptions.mockReset().mockResolvedValue([{ id: propId, name: 'Stol' }, { id: otherId, name: 'Bord' }])
    add.mockReset().mockResolvedValue(undefined)
    replace.mockReset()
  })

  it('shows loading, empty, retry and deleted items', async () => {
    let reject!: (error: Error) => void
    load.mockReturnValueOnce(new Promise((_resolve, rejectPromise) => { reject = rejectPromise }))
      .mockResolvedValueOnce([{ propId, name: 'Gammel stol', deleted: true }])
    const wrapper = mount(ProjectPropsList, { props: { projectId } })
    expect(wrapper.text()).toContain('Henter rekvisitliste')
    reject(new Error('Kan ikke hente'))
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Kan ikke hente')
    await button(wrapper, 'Prøv igen').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Gammel stol')
    expect(wrapper.text()).toContain('slettet rekvisit')
    expect(wrapper.text()).toContain('reserverer ikke')
  })

  it('filters already added props and adds a selected own prop', async () => {
    load.mockResolvedValueOnce([{ propId, name: 'Stol', deleted: false }])
      .mockResolvedValueOnce([{ propId, name: 'Stol', deleted: false }, { propId: otherId, name: 'Bord', deleted: false }])
    const wrapper = mount(ProjectPropsList, { props: { projectId } })
    await flushPromises()
    await button(wrapper, '+ Tilføj rekvisit').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('option').map((option) => option.text())).toEqual(['Vælg rekvisit', 'Bord'])
    await wrapper.get('select').setValue(otherId)
    await button(wrapper, 'Tilføj til projekt').trigger('click')
    await flushPromises()
    expect(add).toHaveBeenCalledWith(projectId, otherId)
    expect(wrapper.text()).toContain('Bord')
    expect(wrapper.text()).toContain('Rekvisitten er tilføjet')
  })

  it('blocks retries after an uncertain result until the list is refreshed', async () => {
    add.mockRejectedValue(new ProjectPropUncertainError())
    load.mockResolvedValueOnce([]).mockResolvedValueOnce([{ propId, name: 'Stol', deleted: false }])
    const wrapper = mount(ProjectPropsList, { props: { projectId } })
    await flushPromises()
    await button(wrapper, '+ Tilføj rekvisit').trigger('click')
    await flushPromises()
    await wrapper.get('select').setValue(propId)
    await button(wrapper, 'Tilføj til projekt').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('kunne ikke bekræftes')
    expect(button(wrapper, 'Tilføj til projekt').attributes('disabled')).toBeDefined()
    await button(wrapper, 'Opdatér rekvisitlisten').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Stol')
    expect(wrapper.findAll('option').map((option) => option.text())).not.toContain('Stol')
    expect(button(wrapper, 'Tilføj til projekt').attributes('disabled')).toBeDefined()
    expect(add).toHaveBeenCalledTimes(1)
  })

  it('retries failed options and redirects unauthorized users', async () => {
    loadOptions.mockRejectedValueOnce(new Error('Ingen forbindelse')).mockRejectedValueOnce(new UnauthorizedError())
    const wrapper = mount(ProjectPropsList, { props: { projectId } })
    await flushPromises()
    expect(wrapper.text()).toContain('Der er endnu ingen rekvisitter')
    await button(wrapper, '+ Tilføj rekvisit').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Ingen forbindelse')
    await button(wrapper, 'Prøv igen').trigger('click')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('redirects when adding a prop is unauthorized', async () => {
    add.mockRejectedValue(new UnauthorizedError())
    const wrapper = mount(ProjectPropsList, { props: { projectId } })
    await flushPromises()
    await button(wrapper, '+ Tilføj rekvisit').trigger('click')
    await flushPromises()
    await wrapper.get('select').setValue(propId)
    await button(wrapper, 'Tilføj til projekt').trigger('click')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
