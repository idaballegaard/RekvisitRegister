import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectPropsList from '../components/admin/ProjectPropsList.vue'
import PropCard from '../components/PropCard.vue'
import { UnauthorizedError } from '../services/auth.service'

const { load, replace, push } = vi.hoisted(() => ({ load: vi.fn(), replace: vi.fn(), push: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace, push }) }))
vi.mock('../services/project-prop.service', () => ({ getProjectProps: load }))

const projectId = 'a'.repeat(24)
const propId = 'b'.repeat(24)

describe('project prop list', () => {
  beforeEach(() => {
    load.mockReset().mockResolvedValue([])
    replace.mockReset()
    push.mockReset()
  })

  it('shows guidance and an empty list without an add button', async () => {
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt' } })
    await flushPromises()
    expect(wrapper.text()).toContain('Gå til Egne rekvisitter')
    expect(wrapper.text()).toContain('reserverer ikke')
    expect(wrapper.text()).toContain('Der er endnu ingen rekvisitter')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('shows loading, retry and deleted items', async () => {
    let reject!: (error: Error) => void
    load.mockReturnValueOnce(new Promise((_resolve, rejectPromise) => { reject = rejectPromise }))
      .mockResolvedValueOnce([{ propId, name: 'Gammel stol', deleted: true }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt' } })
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

  it('shows clickable cards with current image, description and association', async () => {
    load.mockResolvedValue([{ propId, name: 'Stol', deleted: false, description: 'En stol', imageId: 'c'.repeat(24) }])
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Aktivt', associationName: 'Foreningen' }, global: { stubs: { PropImage: true } } })
    await flushPromises()
    const card = wrapper.getComponent(PropCard)
    expect(card.props()).toMatchObject({ name: 'Stol', description: 'En stol', imageId: 'c'.repeat(24), associationName: 'Foreningen', clickable: true })
    expect(wrapper.get('[aria-label="Projektets rekvisitter"]').classes()).toContain('lg:grid-cols-4')
    await wrapper.get('button[aria-label="Åbn rekvisit Stol"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'admin-prop-detail', params: { propId } })
  })

  it('shows different guidance for completed projects and redirects unauthorized users', async () => {
    load.mockRejectedValue(new UnauthorizedError())
    const wrapper = mount(ProjectPropsList, { props: { projectId, status: 'Afsluttet' } })
    await flushPromises()
    expect(wrapper.text()).toContain('afsluttede projekter')
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
