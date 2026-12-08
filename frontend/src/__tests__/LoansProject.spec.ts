import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoansView from '../views/admin/LoansView.vue'
import { getCurrentAssociationLoan, getCurrentAssociationLoans } from '../services/association.service'

vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))

const loan = {
  id: 'a'.repeat(24), type: 'loan', propName: 'Stol', associationName: 'Ejer',
  startDate: '2099-01-01', endDate: '2099-01-02', status: 'Afventer svar',
}
const projectId = 'c'.repeat(24)

describe('loan project name', () => {
  afterEach(() => {
    sessionStorage.clear()
    vi.unstubAllGlobals()
  })

  it('displays the current project in the list and details and removes stale information', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ loans: [{ ...loan, projectId, projectName: 'Tidligere navn' }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ loan: { ...loan, projectId, projectName: 'Nyt navn', borrowerMessage: null } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ loan: { ...loan, borrowerMessage: null } }))))
    const wrapper = mount(LoansView, { props: { canManageDecisions: true } })
    await flushPromises()
    expect(wrapper.text()).toContain('Projekt: Tidligere navn')
    await wrapper.get('button[aria-label="Se lån for Stol"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('dl').text()).toContain('Nyt navn')
    await wrapper.findAll('button').find((button) => button.text().includes('Tilbage til lån'))!.trigger('click')
    expect(wrapper.text()).toContain('Projekt: Nyt navn')
    await wrapper.get('button[aria-label="Se lån for Stol"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('dl').text()).not.toContain('Projekt')
    await wrapper.findAll('button').find((button) => button.text().includes('Tilbage til lån'))!.trigger('click')
    expect(wrapper.text()).not.toContain('Projekt:')
  })

  it.each([null, '', '  ', 7, {}])('rejects invalid project names: %s', async (projectName) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ loans: [{ ...loan, projectId, projectName }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ loan: { ...loan, projectId, projectName, borrowerMessage: null } }))))
    await expect(getCurrentAssociationLoans()).rejects.toThrow('kunne ikke indlæses')
    await expect(getCurrentAssociationLoan(loan.id)).rejects.toThrow('kunne ikke indlæses')
  })

  it('rejects project names on an owner lending response', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      loans: [{ ...loan, type: 'lending', projectId, projectName: 'Privat projekt' }],
    }))))
    await expect(getCurrentAssociationLoans()).rejects.toThrow('kunne ikke indlæses')
  })

  it.each([{ projectId }, { projectName: 'Projekt' }, { projectId: 'invalid', projectName: 'Projekt' }])('rejects invalid project identity: %s', async (project) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ loans: [{ ...loan, ...project }] }))))
    await expect(getCurrentAssociationLoans()).rejects.toThrow('kunne ikke indlæses')
  })
})
