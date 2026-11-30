import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import HomeView from '../views/HomeView.vue'

describe('HomeView', () => {
  it('renders the public prop search form and empty results state', () => {
    const wrapper = mount(HomeView)

    expect(wrapper.get('h1').text()).toBe('Find rekvisitter til din næste forestilling')
    expect(wrapper.get('input[type="search"]').attributes('placeholder'))
      .toBe('Søg fx efter en stol, kuffert eller lampe')
    expect(wrapper.get('#association-filter').text()).toContain('Alle foreninger')
    expect(wrapper.findAll('input[type="date"]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Rekvisitter på tværs af foreningerne vises her.')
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
