import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PropImage from '../components/PropImage.vue'

const { getSearchPropImage, getPropImage, getLoanPropImage } = vi.hoisted(() => ({
  getSearchPropImage: vi.fn(),
  getPropImage: vi.fn(),
  getLoanPropImage: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: vi.fn() }),
}))

vi.mock('../services/association.service', () => ({
  getSearchPropImage,
  getPropImage,
  getLoanPropImage,
}))

vi.mock('../services/auth.service', () => ({
  UnauthorizedError: class UnauthorizedError extends Error {},
}))

describe('PropImage', () => {
  beforeEach(() => {
    getSearchPropImage.mockResolvedValue(new Blob(['image']))
    getPropImage.mockResolvedValue(new Blob(['image']))
    getLoanPropImage.mockResolvedValue(new Blob(['image']))
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:test-image'),
      revokeObjectURL: vi.fn(),
    })
  })

  it('scales the detail image to fit its frame without cropping', async () => {
    const wrapper = mount(PropImage, {
      props: {
        propId: '0123456789abcdef01234567',
        imageId: 'abcdef0123456789abcdef01',
        alt: 'Rekvisit',
        fit: 'contain',
        fitWithinFrame: true,
        source: 'search',
      },
    })
    await flushPromises()

    expect(wrapper.get('img').attributes('style')).toContain('width: 100%')
    expect(wrapper.get('img').attributes('style')).toContain('height: 100%')
    expect(wrapper.get('img').attributes('style')).toContain('object-fit: contain')
    expect(wrapper.get('img').attributes('style')).toContain('object-position: center')
    expect(wrapper.get('img').attributes('style')).toContain('background-color: rgb(244, 242, 239)')
    expect(wrapper.get('img').attributes('style')).not.toContain('padding')
    expect(wrapper.get('img').classes()).toEqual(expect.arrayContaining([
      'absolute',
      'inset-0',
    ]))
    expect(wrapper.get('img').classes()).not.toContain('object-cover')
    expect(getSearchPropImage).toHaveBeenCalledOnce()
  })

  it('keeps the existing image fit for the full-screen viewer', async () => {
    const wrapper = mount(PropImage, {
      props: {
        propId: '0123456789abcdef01234567',
        imageId: 'abcdef0123456789abcdef01',
        alt: 'Rekvisit',
        fit: 'contain',
        source: 'search',
      },
    })
    await flushPromises()

    expect(wrapper.get('img').classes()).toEqual(['h-full', 'w-full', 'object-contain'])
    expect(wrapper.get('img').attributes('style')).toBeUndefined()
  })
})
