import { clearAuthSession, UnauthorizedError } from './auth.service'

export interface MessagePerson {
  id: string
  name: string
  association: string
  role: 'associationAdmin' | 'propManager' | 'searchUser'
}

export interface Message {
  id: string
  sender: MessagePerson
  recipient: MessagePerson
  subject: string
  body: string
  createdAt: string
  readAt: string | null
  type: 'message' | 'loanRejection'
  loanId: string | null
  inReplyToId: string | null
}
export interface Conversation {
  id: string
  latest: Message
  unreadCount: number
}

export class MessageSendUncertainError extends Error {
  constructor() {
    super('Beskeden kan muligvis være sendt. Kontrollér Sendte, før du prøver igen.')
  }
}

function isPerson(value: unknown): value is MessagePerson {
  if (!value || typeof value !== 'object') return false
  const person = value as Partial<MessagePerson>
  return typeof person.id === 'string' && /^[a-f\d]{24}$/i.test(person.id)
    && typeof person.name === 'string' && !!person.name.trim()
    && typeof person.association === 'string' && !!person.association.trim()
    && (person.role === 'associationAdmin' || person.role === 'propManager' || person.role === 'searchUser')
}

function isMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false
  const message = value as Partial<Message>
  return typeof message.id === 'string' && /^[a-f\d]{24}$/i.test(message.id)
    && isPerson(message.sender) && isPerson(message.recipient)
    && typeof message.subject === 'string' && typeof message.body === 'string'
    && typeof message.createdAt === 'string' && Number.isFinite(Date.parse(message.createdAt))
    && (message.readAt === null || (typeof message.readAt === 'string' && Number.isFinite(Date.parse(message.readAt))))
    && (message.type === 'message' || message.type === 'loanRejection')
    && (message.loanId === null || (typeof message.loanId === 'string' && /^[a-f\d]{24}$/i.test(message.loanId)))
    && (message.inReplyToId === null || (typeof message.inReplyToId === 'string' && /^[a-f\d]{24}$/i.test(message.inReplyToId)))
}

async function request(path: string, input?: { recipientId: string, subject: string, body: string, inReplyToId?: string } | { query: string }): Promise<unknown> {
  const token = sessionStorage.getItem('rekvisit-register.access-token')
  if (!token) throw new UnauthorizedError('Du er ikke logget ind.')
  const sending = input !== undefined && 'recipientId' in input
  let response: Response
  try {
    response = await fetch(`/api/messages${path}`, {
      method: input ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(input ? { 'Content-Type': 'application/json' } : {}) },
      ...(input ? { body: JSON.stringify(input) } : {}),
    })
  } catch {
    if (sending) throw new MessageSendUncertainError()
    throw new Error('Beskederne kunne ikke hentes. Kontrollér forbindelsen, og prøv igen.')
  }
  if (response.status === 401) {
    clearAuthSession()
    throw new UnauthorizedError('Dit login er udløbet. Log ind igen.')
  }
  if (sending && response.status >= 500) throw new MessageSendUncertainError()
  if (sending && response.ok && response.status !== 201) throw new MessageSendUncertainError()
  let result: unknown
  try {
    result = await response.json()
  } catch {
    if (sending && response.ok) throw new MessageSendUncertainError()
    throw new Error('Serveren returnerede et ugyldigt svar om beskeder.')
  }
  if (!response.ok) {
    if (typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string') throw new Error(result.error)
    throw new Error(`Beskederne kunne ikke behandles (HTTP ${response.status}).`)
  }
  return result
}

export async function getMessageRecipients(): Promise<MessagePerson[]> {
  const result = await request('/recipients')
  if (!result || typeof result !== 'object' || !('recipients' in result) || !Array.isArray(result.recipients) || !result.recipients.every(isPerson)) throw new Error('Serveren returnerede ugyldige modtagere.')
  return result.recipients
}

export async function getUnreadMessageCount(): Promise<number> {
  const result = await request('/unread-count')
  if (!result || typeof result !== 'object' || !('count' in result)
    || typeof result.count !== 'number' || !Number.isSafeInteger(result.count) || result.count < 0) {
    throw new Error('Serveren returnerede et ugyldigt antal ulæste beskeder.')
  }
  return result.count
}

export async function getMessages(folder: 'inbox' | 'sent'): Promise<Message[]> {
  const result = await request(`?folder=${folder}`)
  if (!result || typeof result !== 'object' || !('messages' in result) || !Array.isArray(result.messages) || !result.messages.every(isMessage)) throw new Error('Serveren returnerede ugyldige beskeder.')
  return result.messages
}

function parseConversations(result: unknown): Conversation[] {
  if (!result || typeof result !== 'object' || !('conversations' in result) || !Array.isArray(result.conversations)
    || !result.conversations.every((item: unknown) => typeof item === 'object' && item !== null
      && 'id' in item && typeof item.id === 'string' && /^[a-f\d]{24}$/i.test(item.id)
      && 'latest' in item && isMessage(item.latest)
      && 'unreadCount' in item && typeof item.unreadCount === 'number' && Number.isSafeInteger(item.unreadCount) && item.unreadCount >= 0)) {
    throw new Error('Serveren returnerede ugyldige samtaler.')
  }
  return result.conversations
}

export async function getConversations(folder: 'inbox' | 'sent'): Promise<Conversation[]> {
  return parseConversations(await request(`/conversations?folder=${folder}`))
}

export async function searchConversations(query: string): Promise<Conversation[]> {
  return parseConversations(await request('/conversations/search', { query }))
}

export async function getConversation(id: string): Promise<Message[]> {
  const result = await request(`/conversations/${encodeURIComponent(id)}`)
  if (!result || typeof result !== 'object' || !('messages' in result) || !Array.isArray(result.messages)
    || result.messages.length === 0 || !result.messages.every(isMessage)) {
    throw new Error('Serveren returnerede en ugyldig samtale.')
  }
  return result.messages
}

export async function getMessage(id: string): Promise<Message> {
  const result = await request(`/${encodeURIComponent(id)}`)
  if (!result || typeof result !== 'object' || !('message' in result) || !isMessage(result.message)) throw new Error('Serveren returnerede en ugyldig besked.')
  return result.message
}

export async function sendMessage(input: { recipientId: string, subject: string, body: string, inReplyToId?: string }): Promise<Message> {
  const result = await request('', input)
  if (!result || typeof result !== 'object' || !('message' in result) || !isMessage(result.message)) throw new MessageSendUncertainError()
  return result.message
}
