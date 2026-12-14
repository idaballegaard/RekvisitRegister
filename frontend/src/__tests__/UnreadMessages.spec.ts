import { defineComponent, inject } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminLayout from '../components/admin/AdminLayout.vue'
import { refreshUnreadMessagesKey } from '../composables/admin/unreadMessages'
import type { CurrentUserProfile } from '../services/auth.service'

const { getCount, replace } = vi.hoisted(() => ({ getCount: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/message.service', () => ({ getUnreadMessageCount: getCount }))

const profile: CurrentUserProfile = {
  userId: 'a'.repeat(24), firstName: 'Ada', lastName: 'Test', userName: 'ada',
  email: 'ada@example.test', emailVerified: true, role: 'associationAdmin',
  associationId: 'b'.repeat(24), associationName: 'Teater',
}
const RefreshButton = defineComponent({
  setup() {
    const refresh = inject(refreshUnreadMessagesKey)
    return { refresh }
  },
  template: '<button @click="refresh?.()">Opdatér</button>',
})

describe('unread message badge', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    getCount.mockReset().mockResolvedValue(0)
    replace.mockReset()
  })
  afterEach(() => { vi.useRealTimers() })

  it('shows the count accessibly, refreshes after reading and hides zero', async () => {
    getCount.mockResolvedValueOnce(2).mockResolvedValueOnce(1).mockResolvedValueOnce(0)
    const wrapper = mount(AdminLayout, {
      props: { profile, activeTab: 'general' },
      slots: { default: RefreshButton },
    })
    await flushPromises()
    const tab = wrapper.findAll('nav button').find((button) => button.text().includes('Beskeder'))!
    expect(tab.attributes('aria-label')).toBe('Beskeder, 2 ulæste beskeder')
    expect(tab.text()).toContain('2')
    await wrapper.findAll('button').find((button) => button.text() === 'Opdatér')!.trigger('click')
    await flushPromises()
    expect(tab.attributes('aria-label')).toBe('Beskeder, 1 ulæst besked')
    await wrapper.findAll('button').find((button) => button.text() === 'Opdatér')!.trigger('click')
    await flushPromises()
    expect(tab.text().trim()).toBe('Beskeder')
    wrapper.unmount()
  })

  it('refreshes periodically and reports errors until a retry succeeds', async () => {
    getCount.mockRejectedValueOnce(new Error('Netværksfejl')).mockResolvedValueOnce(3)
    const wrapper = mount(AdminLayout, { props: { profile, activeTab: 'general' } })
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toContain('kunne ikke hentes')
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(wrapper.findAll('nav button').find((button) => button.text().includes('Beskeder'))!.attributes('aria-label')).toBe('Beskeder, 3 ulæste beskeder')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(getCount).toHaveBeenCalledTimes(2)
  })

  it('does not replace a newer count with an older response', async () => {
    let resolveOld!: (value: number) => void
    getCount.mockReturnValueOnce(new Promise<number>((resolve) => { resolveOld = resolve })).mockResolvedValueOnce(0)
    const wrapper = mount(AdminLayout, {
      props: { profile, activeTab: 'general' },
      slots: { default: RefreshButton },
    })
    await wrapper.findAll('button').find((button) => button.text() === 'Opdatér')!.trigger('click')
    await flushPromises()
    resolveOld(5)
    await flushPromises()
    expect(wrapper.findAll('nav button').find((button) => button.text().includes('Beskeder'))!.text().trim()).toBe('Beskeder')
    wrapper.unmount()
  })
})
