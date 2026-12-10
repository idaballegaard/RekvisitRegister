import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoansView from '../views/admin/LoansView.vue'
import { UnauthorizedError } from '../services/auth.service'

const { loadLoans, loadProjects, loadLoan, replace } = vi.hoisted(() => ({
  loadLoans: vi.fn(), loadProjects: vi.fn(), loadLoan: vi.fn(), replace: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/association.service', () => ({
  getCurrentAssociationLoans: loadLoans, getCurrentAssociationLoan: loadLoan, decideCurrentAssociationLoan: vi.fn(),
}))
vi.mock('../services/project.service', () => ({ getCurrentAssociationProjects: loadProjects }))

const first = 'a'.repeat(24)
const second = 'b'.repeat(24)
const empty = 'c'.repeat(24)
const project = { name: 'Forestilling', startDate: '2099-01-01', endDate: '2099-01-15', status: 'Aktivt' }
const loan = { type: 'loan', associationName: 'Ejer', startDate: '2099-02-01', endDate: '2099-02-02', status: 'Afventer svar' }
const data = [
  { ...loan, id: '1'.repeat(24), propName: 'Stol', projectId: first, projectName: 'Forestilling' },
  { ...loan, id: '2'.repeat(24), propName: 'Bord', projectId: second, projectName: 'Forestilling' },
  { ...loan, id: '3'.repeat(24), propName: 'Lampe' },
  { ...loan, id: '4'.repeat(24), type: 'lending', propName: 'Radio' },
]

async function select(wrapper: ReturnType<typeof mount>, text: string) {
  await wrapper.get('[role="combobox"]').trigger('click')
  await flushPromises()
  await wrapper.findAll('[role="option"]').find((option) => option.text().includes(text))!.trigger('click')
}

describe('loan project filter', () => {
  beforeEach(() => {
    loadLoans.mockReset().mockResolvedValue(data)
    loadProjects.mockReset().mockResolvedValue([
      { ...project, id: first }, { ...project, id: second },
      { ...project, id: empty, name: 'Tidligere', status: 'Afsluttet' },
    ])
    loadLoan.mockReset()
    replace.mockReset()
  })

  it('filters by id, supports identical names, completed projects and loans without a project', async () => {
    const wrapper = mount(LoansView, { props: { canManageDecisions: true } })
    await flushPromises()
    expect(wrapper.findAll('ul[aria-label^="Foreningens "] > li')).toHaveLength(3)
    await wrapper.get('[role="combobox"]').trigger('click')
    await flushPromises()
    const options = wrapper.findAll('[role="option"]').map((item) => item.text())
    expect(options).toContain(`Forestilling (1.1.2099 – 15.1.2099, aktivt) – ${first}`)
    expect(options).toContain(`Forestilling (1.1.2099 – 15.1.2099, aktivt) – ${second}`)
    expect(options).toContain('Tidligere (1.1.2099 – 15.1.2099, afsluttet)')
    await wrapper.findAll('[role="option"]').find((item) => item.text().includes(first))!.trigger('click')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Stol')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).not.toContain('Bord')
    await select(wrapper, second)
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Bord')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).not.toContain('Stol')
    await select(wrapper, 'Tidligere')
    expect(wrapper.text()).toContain('Der er ingen lån for det valgte filter.')
    await select(wrapper, 'Lån uden projekt')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Lampe')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).not.toContain('Stol')
    await wrapper.findAll('button').find((button) => button.text() === 'Udlån')!.trigger('click')
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Radio')
    await wrapper.findAll('button').find((button) => button.text() === 'Lån')!.trigger('click')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Lampe')
    await select(wrapper, 'Alle lån')
    expect(wrapper.findAll('ul[aria-label^="Foreningens "] > li')).toHaveLength(3)
    expect(loadProjects).toHaveBeenCalledOnce()
  })

  it('reports project loading errors and retries without hiding loans', async () => {
    loadProjects.mockRejectedValueOnce(new Error('Ingen forbindelse')).mockResolvedValueOnce([])
    const wrapper = mount(LoansView, { props: { canManageDecisions: false } })
    await flushPromises()
    await wrapper.get('[role="combobox"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Ingen forbindelse')
    expect(wrapper.findAll('ul[aria-label^="Foreningens "] > li')).toHaveLength(3)
    await wrapper.findAll('button').find((button) => button.text() === 'Prøv at hente projekter igen')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(loadProjects).toHaveBeenCalledTimes(2)
  })

  it('supports keyboard selection and updates results when a loan is unlinked in detail', async () => {
    loadLoan.mockResolvedValue({ ...data[0], projectId: undefined, projectName: undefined, borrowerMessage: null })
    const wrapper = mount(LoansView, { props: { canManageDecisions: true } })
    await flushPromises()
    const dropdown = wrapper.get('[role="combobox"]')
    await dropdown.trigger('focusin')
    await flushPromises()
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    await dropdown.trigger('keydown', { key: 'ArrowDown' })
    await dropdown.trigger('keydown', { key: 'Enter' })
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Stol')
    await wrapper.get('button[aria-label="Se lån for Stol"]').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text().includes('Tilbage til lån'))!.trigger('click')
    expect(wrapper.text()).toContain('Der er ingen lån for det valgte filter.')
    await select(wrapper, 'Lån uden projekt')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Stol')
    expect(wrapper.get('ul[aria-label^="Foreningens "]').text()).toContain('Lampe')
  })

  it('redirects after an unauthorized project request', async () => {
    loadProjects.mockRejectedValue(new UnauthorizedError())
    const wrapper = mount(LoansView, { props: { canManageDecisions: false } })
    await flushPromises()
    await wrapper.get('[role="combobox"]').trigger('click')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })
})
