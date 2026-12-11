import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MessagesView from '../views/admin/MessagesView.vue'

const { list, search, read, recipients, send, UncertainError } = vi.hoisted(() => ({
  list: vi.fn(), search: vi.fn(), read: vi.fn(), recipients: vi.fn(), send: vi.fn(),
  UncertainError: class MessageSendUncertainError extends Error {},
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('../services/message.service', () => ({
  getConversations: async (folder: string) => (await list(folder)).map((item: typeof message) => ({ id: item.id, latest: item, unreadCount: item.readAt ? 0 : 1 })),
  searchConversations: search,
  getConversation: async (id: string) => {
    const result = await read(id)
    return Array.isArray(result) ? result : [result]
  },
  getMessageRecipients: recipients, sendMessage: send,
  MessageSendUncertainError: UncertainError,
}))
const sender = { id: 'a'.repeat(24), name: 'Anna', association: 'Teater', role: 'propManager' }
const recipient = { id: 'b'.repeat(24), name: 'Ida', association: 'Scenen', role: 'associationAdmin' }
const message = { id: 'c'.repeat(24), sender, recipient, subject: 'Hej', body: 'En besked', createdAt: '2027-01-01T12:00:00.000Z', readAt: null, type: 'message', loanId: null, inReplyToId: null }

describe('messages', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue([message])
    search.mockReset().mockResolvedValue([{ id: message.id, latest: message, unreadCount: 1 }])
    read.mockReset().mockResolvedValue({ ...message, readAt: '2027-01-02T12:00:00.000Z' })
    recipients.mockReset().mockResolvedValue([sender])
    send.mockReset().mockResolvedValue(message)
  })

  it('loads inbox, opens messages and switches to sent', async () => {
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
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

  it('searches both folders, opens results and restores the selected folder when cleared', async () => {
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
    await flushPromises()
    await wrapper.get('#message-search').setValue('  gammel tekst  ')
    await vi.waitFor(() => expect(search).toHaveBeenCalledWith('gammel tekst'))
    await flushPromises()
    expect(wrapper.get('[aria-label="Søgeresultater"]').text()).toContain('Fra: Anna')
    expect(wrapper.text()).toContain('Ulæst')
    await wrapper.get('[aria-label="Søgeresultater"] button').trigger('click')
    await flushPromises()
    expect(read).toHaveBeenCalledWith(message.id)
    await wrapper.get('#message-search').setValue('')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith('inbox')
    expect(wrapper.find('[aria-label="Søgeresultater"]').exists()).toBe(false)
  })

  it('shows empty search results and resets search when changing folders', async () => {
    search.mockResolvedValue([])
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
    await flushPromises()
    await wrapper.get('#message-search').setValue('findes ikke')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Ingen samtaler matcher din søgning.'))
    await wrapper.findAll('button').find((button) => button.text() === 'Sendte')!.trigger('click')
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('#message-search').element.value).toBe('')
    expect(list).toHaveBeenLastCalledWith('sent')
  })

  it('shows search errors and retries without losing the query', async () => {
    search.mockRejectedValueOnce(new Error('Søgningen mislykkedes'))
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
    await flushPromises()
    await wrapper.get('#message-search').setValue('Anna')
    await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toBe('Søgningen mislykkedes'))
    await wrapper.findAll('button').find((button) => button.text() === 'Prøv igen')!.trigger('click')
    await flushPromises()
    expect(search).toHaveBeenLastCalledWith('Anna')
    expect(wrapper.get('[aria-label="Søgeresultater"]').text()).toContain('Hej')
  })

  it('does not replace newer search results with an older response', async () => {
    let resolveOld!: (value: unknown) => void
    search.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
    await flushPromises()
    await wrapper.get('#message-search').setValue('første')
    await vi.waitFor(() => expect(search).toHaveBeenCalledWith('første'))
    await wrapper.get('#message-search').setValue('andet')
    await vi.waitFor(() => expect(search).toHaveBeenCalledWith('andet'))
    resolveOld([])
    await flushPromises()
    expect(wrapper.get('[aria-label="Søgeresultater"]').text()).toContain('Hej')
  })

  it.each([
    ['Din låneanmodning er blevet afvist.\n\nForklaring:\nOptaget', 'Din låneanmodning er blevet afvist.'],
    ['Din låneanmodning er blevet afvist uden en forklaring.', 'Din låneanmodning er blevet afvist uden en forklaring.'],
  ])('highlights only the rejection notice', async (body, introduction) => {
    const rejection = { ...message, type: 'loanRejection', loanId: 'd'.repeat(24), body }
    list.mockResolvedValue([rejection])
    read.mockResolvedValue(rejection)
    const wrapper = mount(MessagesView, { props: { userId: recipient.id }, global: { stubs: { RouterLink: true } } })
    await flushPromises()
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    const paragraph = wrapper.get('p.whitespace-pre-wrap')
    expect(paragraph.get('span.text-brand').text()).toBe(introduction)
    expect(paragraph.element.textContent).toBe(body)
  })

  it('does not highlight or change ordinary and unrecognized messages', async () => {
    for (const type of ['message', 'loanRejection']) {
      const body = 'Din låneanmodning er blevet afvist.\n\nEn personlig tekst'
      const item = { ...message, type, body }
      list.mockResolvedValue([item])
      read.mockResolvedValue(item)
      const wrapper = mount(MessagesView, { props: { userId: recipient.id }, global: { stubs: { RouterLink: true } } })
      await flushPromises()
      await wrapper.get('li button').trigger('click')
      await flushPromises()
      const paragraph = wrapper.get('p.whitespace-pre-wrap')
      expect(paragraph.element.textContent).toBe(body)
      expect(paragraph.find('span.text-brand').exists()).toBe(type === 'loanRejection')
      wrapper.unmount()
    }
    const legacy = { ...message, type: 'loanRejection', body: 'En ældre afvisning' }
    list.mockResolvedValue([legacy])
    read.mockResolvedValue(legacy)
    const wrapper = mount(MessagesView, { props: { userId: recipient.id }, global: { stubs: { RouterLink: true } } })
    await flushPromises()
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    expect(wrapper.get('p.whitespace-pre-wrap').text()).toBe(legacy.body)
    expect(wrapper.find('p.whitespace-pre-wrap span.text-brand').exists()).toBe(false)
  })

  it('sends a reply with the original id', async () => {
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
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

  it('keeps the complete conversation above the reply while composing', async () => {
    const earlier = { ...message, type: 'loanRejection', subject: 'Låneanmodning afvist', body: 'Din låneanmodning er blevet afvist.\n\nForklaring:\nOptaget', loanId: 'd'.repeat(24) }
    const sent = { ...message, id: 'e'.repeat(24), sender: recipient, recipient: sender, subject: 'Sv: Låneanmodning afvist', body: 'Mit svar' }
    const received = { ...message, id: 'f'.repeat(24), subject: 'Sv: Låneanmodning afvist', body: 'Seneste svar' }
    read.mockResolvedValue([earlier, sent, received])
    const wrapper = mount(MessagesView, { props: { userId: recipient.id }, global: { stubs: { RouterLink: true } } })
    await flushPromises()
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Svar på besked')!.trigger('click')
    await flushPromises()
    const articles = wrapper.findAll('article')
    expect(articles).toHaveLength(3)
    expect(articles.map((article) => article.get('p.whitespace-pre-wrap').text())).toEqual([
      earlier.body, sent.body, received.body,
    ])
    expect(articles[0]!.get('span.text-brand').text()).toBe('Din låneanmodning er blevet afvist.')
    expect(articles[2]!.element.compareDocumentPosition(wrapper.get('form').element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(wrapper.get<HTMLInputElement>('#message-subject').element.value).toBe('Sv: Låneanmodning afvist')
    await wrapper.get('#message-body').setValue('Et nyt svar')
    expect(wrapper.get('article:last-of-type').text()).toContain('Seneste svar')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(send).toHaveBeenCalledWith({ recipientId: sender.id, subject: 'Sv: Låneanmodning afvist', body: 'Et nyt svar', inReplyToId: received.id })
  })

  it('does not show a previously selected conversation when composing a new message', async () => {
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
    await flushPromises()
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === '+ Ny besked')!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('article')).toHaveLength(0)
    expect(wrapper.get('h3:not(.sr-only)').text()).toBe('Ny besked')
  })

  it('shows loading errors rather than an empty inbox', async () => {
    list.mockRejectedValue(new Error('Netværksfejl'))
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Netværksfejl')
    expect(wrapper.text()).not.toContain('Ingen beskeder i denne mappe.')
  })

  it('prevents resending when delivery is uncertain', async () => {
    send.mockRejectedValue(new UncertainError('Kontrollér Sendte, før du prøver igen.'))
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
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
    const wrapper = mount(MessagesView, { props: { userId: recipient.id } })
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
