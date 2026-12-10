import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MessagesView from '../views/admin/MessagesView.vue'

const { list, read, recipients, send, UncertainError } = vi.hoisted(() => ({
  list: vi.fn(), read: vi.fn(), recipients: vi.fn(), send: vi.fn(),
  UncertainError: class MessageSendUncertainError extends Error {},
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('../services/message.service', () => ({
  getMessages: list, getMessage: read, getMessageRecipients: recipients, sendMessage: send,
  MessageSendUncertainError: UncertainError,
}))
const sender = { id: 'a'.repeat(24), name: 'Anna', association: 'Teater', role: 'propManager' }
const recipient = { id: 'b'.repeat(24), name: 'Ida', association: 'Scenen', role: 'associationAdmin' }
const message = { id: 'c'.repeat(24), sender, recipient, subject: 'Hej', body: 'En besked', createdAt: '2027-01-01T12:00:00.000Z', readAt: null, type: 'message', loanId: null, inReplyToId: null }

describe('messages', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue([message])
    read.mockReset().mockResolvedValue({ ...message, readAt: '2027-01-02T12:00:00.000Z' })
    recipients.mockReset().mockResolvedValue([sender])
    send.mockReset().mockResolvedValue(message)
  })

  it('loads inbox, opens messages and switches to sent', async () => {
    const wrapper = mount(MessagesView)
    await flushPromises()
    expect(list).toHaveBeenCalledWith('inbox')
    expect(wrapper.text()).toContain('Ulæst')
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    expect(read).toHaveBeenCalledWith(message.id)
    expect(wrapper.text()).not.toContain('Ulæst')
    expect(wrapper.get('h3:not(.sr-only)').text()).toBe('Hej')
    await wrapper.findAll('button').find((button) => button.text() === 'Sendte')!.trigger('click')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith('sent')
  })

  it('sends a reply with the original id', async () => {
    const wrapper = mount(MessagesView)
    await flushPromises()
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Svar på besked')!.trigger('click')
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('#message-subject').element.value).toBe('Sv: Hej')
    expect(wrapper.get('[role="combobox"]').text()).toContain('Anna')
    await wrapper.get('#message-body').setValue('Svar')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(send).toHaveBeenCalledWith({ recipientId: sender.id, subject: 'Sv: Hej', body: 'Svar', inReplyToId: message.id })
    expect(list).toHaveBeenLastCalledWith('sent')
    expect(wrapper.text()).toContain('Beskeden er sendt.')
    expect(wrapper.get('[aria-label="Sendte beskeder"]').element.parentElement?.classList.contains('hidden')).toBe(false)
  })

  it('shows loading errors rather than an empty inbox', async () => {
    list.mockRejectedValue(new Error('Netværksfejl'))
    const wrapper = mount(MessagesView)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Netværksfejl')
    expect(wrapper.text()).not.toContain('Ingen beskeder i denne mappe.')
  })

  it('prevents resending when delivery is uncertain', async () => {
    send.mockRejectedValue(new UncertainError('Kontrollér Sendte, før du prøver igen.'))
    const wrapper = mount(MessagesView)
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === '+ Ny besked')!.trigger('click')
    await flushPromises()
    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"]').trigger('click')
    await wrapper.get('#message-subject').setValue('Hej')
    await wrapper.get('#message-body').setValue('Test')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Kontrollér Sendte')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(send).toHaveBeenCalledOnce()
  })

  it('allows retrying when recipients cannot be loaded', async () => {
    recipients.mockRejectedValueOnce(new Error('Netværksfejl'))
    const wrapper = mount(MessagesView)
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === '+ Ny besked')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Netværksfejl')
    expect(wrapper.text()).not.toContain('Ingen modtagere er tilgængelige.')
    await wrapper.findAll('button').find((button) => button.text() === 'Prøv at hente modtagere igen')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="combobox"]').attributes('disabled')).toBeUndefined()
  })
})
