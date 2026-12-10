import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MessagesView from '../views/admin/MessagesView.vue'

describe('messages preview', () => {
  it('switches folders and marks an example message as read when opened', async () => {
    const wrapper = mount(MessagesView)
    expect(wrapper.text()).toContain('forhåndsvisning med eksempeldata')
    const unread = wrapper.findAll('li').find((item) => item.text().includes('Afhentning af kufferten'))!
    expect(unread.text()).toContain('Ulæst')
    await unread.get('button').trigger('click')
    expect(unread.text()).not.toContain('Ulæst')
    expect(wrapper.get('h3:not(.sr-only)').text()).toBe('Afhentning af kufferten')
    expect(wrapper.text()).toContain('9. december 2026')
    await wrapper.findAll('button').find((button) => button.text() === 'Sendte')!.trigger('click')
    expect(wrapper.text()).toContain('Tak for hjælpen')
    expect(wrapper.text()).not.toContain('Afhentning af kufferten')
    await wrapper.findAll('button').find((button) => button.text() === 'Indbakke')!.trigger('click')
    expect(wrapper.text()).not.toContain('Ulæst')
  })

  it('prepares replies and new messages without enabling sending', async () => {
    const wrapper = mount(MessagesView)
    await wrapper.findAll('button').find((button) => button.text() === 'Svar på besked')!.trigger('click')
    expect(wrapper.get('h3:not(.sr-only)').text()).toBe('Svar på besked')
    expect(wrapper.get<HTMLInputElement>('#message-subject').element.value).toBe('Sv: Rekvisitter til forårsforestillingen')
    expect(wrapper.get('[role="combobox"]').text()).toContain('Anna Larsen')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('#message-body').setValue('Et testsvar')
    await wrapper.findAll('button').find((button) => button.text().includes('Tilbage til beskeder'))!.trigger('click')
    await wrapper.findAll('button').find((button) => button.text() === '+ Ny besked')!.trigger('click')
    expect(wrapper.get('h3:not(.sr-only)').text()).toBe('Ny besked')
    expect(wrapper.get<HTMLInputElement>('#message-subject').element.value).toBe('')
    expect(wrapper.get<HTMLTextAreaElement>('#message-body').element.value).toBe('')
    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.findAll('[role="option"]').find((option) => option.text().includes('Peter Nielsen'))!.trigger('click')
    expect(wrapper.get('[role="combobox"]').text()).toContain('Peter Nielsen')
    expect(wrapper.get('h3:not(.sr-only)').text()).toBe('Ny besked')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
  })
})
