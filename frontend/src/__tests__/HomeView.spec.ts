import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import HomeView from '../views/HomeView.vue'

const { getAssociationDirectoryMock, routerReplace } = vi.hoisted(() => ({
  getAssociationDirectoryMock: vi.fn(),
  routerReplace: vi.fn(),
}))

vi.mock('../services/association.service', () => ({
  getAssociationDirectory: getAssociationDirectoryMock,
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: routerReplace }),
}))

describe('HomeView', () => {
  beforeEach(() => {
    getAssociationDirectoryMock.mockReset()
    getAssociationDirectoryMock.mockResolvedValue([])
    routerReplace.mockReset()
  })

  afterEach(() => {
    sessionStorage.clear()
  })

  it('renders the prop search form and empty results state', () => {
    const wrapper = mount(HomeView)

    expect(wrapper.get('h1').text()).toBe('Find rekvisitter til din næste forestilling')
    expect(wrapper.get('input[type="search"]').attributes('placeholder'))
      .toBe('Søg fx efter en stol, kuffert eller lampe')
    expect(wrapper.get('#association-filter').text()).toContain('Alle foreninger')
    expect(wrapper.findAll('input[type="date"]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Rekvisitter på tværs af foreningerne vises her.')
  })

  it('loads associations into the filter', async () => {
    getAssociationDirectoryMock.mockResolvedValue([
      { id: '0123456789abcdef01234567', name: 'Skarntyden' },
      { id: 'fedcba9876543210fedcba98', name: 'Teaterforeningen' },
    ])
    const wrapper = mount(HomeView)
    await flushPromises()

    expect(getAssociationDirectoryMock).toHaveBeenCalledOnce()
    expect(wrapper.get('#association-filter').text()).toContain('Skarntyden')
    expect(wrapper.get('#association-filter').text()).toContain('Teaterforeningen')
    expect(wrapper.get('#association-filter').element).toHaveProperty('disabled', false)
  })

  it('shows a retry action when associations cannot be loaded', async () => {
    getAssociationDirectoryMock
      .mockRejectedValueOnce(new Error('Foreningerne kunne ikke hentes.'))
      .mockResolvedValueOnce([{ id: '0123456789abcdef01234567', name: 'Skarntyden' }])
    const wrapper = mount(HomeView)
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('Foreningerne kunne ikke hentes.')
    expect(wrapper.get('#association-filter').element).toHaveProperty('disabled', true)

    await wrapper.get('button[type="button"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('#association-filter').text()).toContain('Skarntyden')
  })

  it('shows the unavailable search status on submit and resets all search fields', async () => {
    const wrapper = mount(HomeView)

    await wrapper.get('input[type="search"]').setValue('lampe')
    await wrapper.get('input[type="date"]').setValue('2026-12-01')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.get('[role="status"]').text())
      .toBe('Fællessøgning efter rekvisitter er endnu ikke tilgængelig.')

    await wrapper.get('button[type="button"]').trigger('click')

    expect(wrapper.get('input[type="search"]').element).toHaveProperty('value', '')
    expect(wrapper.get('input[type="date"]').element).toHaveProperty('value', '')
    expect(wrapper.text()).toContain('Rekvisitter på tværs af foreningerne vises her.')
  })
})
