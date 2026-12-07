import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import SiteFooter from '../components/SiteFooter.vue'

describe('SiteFooter', () => {
  it('shows the shared footer and links to the association directory', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/associations', name: 'associations', component: { template: '<div />' } },
    ] })
    await router.push('/associations')
    await router.isReady()
    const wrapper = mount(SiteFooter, { global: { plugins: [router] } })
    const directoryLink = wrapper.get('a')

    expect(wrapper.text()).toContain('Et fælles overblik. Mere plads til teater.')
    expect(wrapper.text()).toContain('Esbjerg Amatørteater Råd')
    expect(wrapper.text()).toContain('Kontakt din foreningsansvarlige.')
    expect(directoryLink.text()).toContain('Find din forening')
    expect(directoryLink.attributes('href')).toBe('/associations')
  })
})
