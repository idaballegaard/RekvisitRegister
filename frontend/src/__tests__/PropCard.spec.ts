import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PropCard from '../components/PropCard.vue'

describe('PropCard', () => {
  it('renders a static search card with its image source and association', () => {
    const wrapper = mount(PropCard, {
      props: {
        propId: '0123456789abcdef01234567',
        name: 'Bordlampe',
        description: 'Lampe med messingfod.',
        imageId: 'abcdef0123456789abcdef01',
        imageSource: 'search',
        associationName: 'Skarntyden',
      },
      global: {
        stubs: {
          PropImage: {
            props: ['propId', 'imageId', 'alt', 'fit', 'source'],
            template: '<img data-testid="prop-image" :data-prop-id="propId" :data-image-id="imageId" :data-source="source" />',
          },
        },
      },
    })

    expect(wrapper.element.tagName).toBe('ARTICLE')
    expect(wrapper.get('h3').text()).toBe('Bordlampe')
    expect(wrapper.get('h3').classes()).toContain('text-[18px]')
    expect(wrapper.get('p').classes()).toContain('text-[16px]')
    expect(wrapper.text()).toContain('Skarntyden')
    expect(wrapper.get('[data-testid="prop-image"]').attributes('data-source')).toBe('search')
  })

  it('renders an accessible button and emits select when interactive', async () => {
    const onSelect = vi.fn()
    const wrapper = mount(PropCard, {
      props: {
        propId: '0123456789abcdef01234567',
        name: 'Træstol',
        description: '',
        clickable: true,
        onSelect,
      },
    })

    expect(wrapper.element.tagName).toBe('BUTTON')
    expect(wrapper.attributes('aria-label')).toBe('Åbn rekvisit Træstol')
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Intet billede af Træstol')
    expect(wrapper.text()).toContain('Ingen beskrivelse')

    await wrapper.trigger('click')

    expect(onSelect).toHaveBeenCalledOnce()
  })
})
