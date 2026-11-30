import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SiteFooter from '../components/SiteFooter.vue'

describe('SiteFooter', () => {
  it('shows the shared footer content and keeps the association directory unavailable', () => {
    const wrapper = mount(SiteFooter)
    const directoryButton = wrapper.get('button')

    expect(wrapper.text()).toContain('Et fælles overblik. Mere plads til teater.')
    expect(wrapper.text()).toContain('Esbjerg Amatørteater Råd')
    expect(wrapper.text()).toContain('Kontakt din foreningsansvarlige.')
    expect(directoryButton.text()).toContain('Find din forening')
    expect(directoryButton.attributes('disabled')).toBeDefined()
    expect(wrapper.find('a').exists()).toBe(false)
  })
})
