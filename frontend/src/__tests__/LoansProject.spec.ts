import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoansView from '../views/admin/LoansView.vue'
import PropImage from '../components/PropImage.vue'
import { getCurrentAssociationLoan, getCurrentAssociationLoans, getLoanPropImage } from '../services/association.service'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn(), push }) }))

const loan = {
  id: 'a'.repeat(24), type: 'loan', propName: 'Stol', associationName: 'Ejer',
  startDate: '2099-01-01', endDate: '2099-01-02', status: 'Afventer svar',
}
const projectId = 'c'.repeat(24)

describe('loan project name', () => {
  afterEach(() => {
    sessionStorage.clear()
    vi.unstubAllGlobals()
    push.mockReset()
  })

  it('displays the current project in the list and details and removes stale information', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ loans: [{ ...loan, projectId, projectName: 'Tidligere navn' }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ loan: { ...loan, projectId, projectName: 'Nyt navn', borrowerMessage: null, rejectionReason: null, requesterName: null } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ loan: { ...loan, borrowerMessage: null, rejectionReason: null, requesterName: null } }))))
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
      .mockResolvedValueOnce(new Response(JSON.stringify({ loan: { ...loan, projectId, projectName, borrowerMessage: null, rejectionReason: null, requesterName: null } }))))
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

  it('displays loan thumbnails and a placeholder for loans without images', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const imageId = 'd'.repeat(24)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      loans: [{ ...loan, imageId }, { ...loan, id: 'b'.repeat(24), type: 'lending', propName: 'Bord' }],
    }))))
    const wrapper = mount(LoansView, {
      props: { canManageDecisions: true },
      global: { stubs: { PropImage: true } },
    })
    await flushPromises()
    expect(wrapper.getComponent(PropImage).props()).toMatchObject({ propId: loan.id, imageId, source: 'loan', fit: 'cover' })
    await wrapper.findAll('button').find((button) => button.text() === 'Udlån')!.trigger('click')
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Intet billede af Bord')
    expect(wrapper.find('prop-image-stub').exists()).toBe(false)
  })

  it('fetches loan images through the authenticated loan endpoint', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Blob(['image'])))
    vi.stubGlobal('fetch', fetchMock)
    const imageId = 'd'.repeat(24)
    await getLoanPropImage(loan.id, imageId)
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/associations/current/loans/${loan.id}/images/${imageId}`,
      expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer test-token' } }),
    )
  })

  it.each([null, '', 'not-an-id', 7])('rejects invalid loan image ids: %s', async (imageId) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ loans: [{ ...loan, imageId }] }))))
    await expect(getCurrentAssociationLoans()).rejects.toThrow('kunne ikke indlæses')
  })

  it.each([
    ['loan', 'search-prop-detail'],
    ['lending', 'admin-prop-detail'],
  ] as const)('opens a %s prop from its card', async (type, route) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    const propId = 'e'.repeat(24)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ loans: [{ ...loan, type, propId }] }))))
    const wrapper = mount(LoansView, { props: { canManageDecisions: true } })
    await flushPromises()
    if (type === 'lending') await wrapper.findAll('button').find((button) => button.text() === 'Udlån')!.trigger('click')
    const card = wrapper.get('button[aria-label="Åbn rekvisit Stol"]')
    expect(card.classes()).toEqual(expect.arrayContaining(['hover:text-brand', 'focus-visible:outline-brand']))
    await card.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: route, params: { propId } })
    expect(wrapper.find('button[aria-label="Se lån for Stol"]').exists()).toBe(true)
  })

  it('does not link a deleted or unavailable prop', async () => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ loans: [loan] }))))
    const wrapper = mount(LoansView, { props: { canManageDecisions: true } })
    await flushPromises()
    expect(wrapper.find('button[aria-label="Åbn rekvisit Stol"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Stol')
  })

  it.each([null, '', 'invalid', 7])('rejects invalid prop ids: %s', async (propId) => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ loans: [{ ...loan, propId }] }))))
    await expect(getCurrentAssociationLoans()).rejects.toThrow('kunne ikke indlæses')
  })
})
