import { ObjectId, type WithId } from 'mongodb'
import { getDatabase } from '../config/database.ts'
import type { MessageDocument } from '../models/message.model.ts'
import { ROLES, type UserDocument } from '../models/user.model.ts'
import type { AssociationDocument } from '../models/association.model.ts'

export class MessageInputError extends Error {}
export class MessageNotFoundError extends Error {}

const idPattern = /^[a-f\d]{24}$/i
const eligibleRoles = [ROLES.ASSOCIATION_ADMIN, ROLES.PROP_MANAGER]

function objectId(id: string): ObjectId {
  if (!idPattern.test(id)) throw new MessageNotFoundError('Beskeden blev ikke fundet.')
  return new ObjectId(id)
}

async function people(ids: ObjectId[]) {
  const users = await getDatabase().collection<UserDocument>('users').find(
    { _id: { $in: ids } },
    { projection: { firstName: 1, lastName: 1, role: 1, associationId: 1 } },
  ).toArray()
  const associationUsers = users.map((user) => {
    if (!(user.associationId instanceof ObjectId)) throw new Error('Beskedbrugerens foreningsreference er ugyldig.')
    return { user, associationId: user.associationId }
  })
  const associations = await getDatabase().collection<AssociationDocument>('associations')
    .find({ _id: { $in: associationUsers.map(({ associationId }) => associationId) } }, { projection: { name: 1 } }).toArray()
  return new Map(associationUsers.map(({ user, associationId }) => {
    const association = associations.find((item) => item._id.equals(associationId))
    if (!association) throw new Error('Beskedbrugerens forening blev ikke fundet.')
    return [user._id.toHexString(), {
      id: user._id.toHexString(), name: `${user.firstName} ${user.lastName}`,
      association: association.name, role: user.role,
    }]
  }))
}

async function serialize(messages: WithId<MessageDocument>[]) {
  const persons = await people(messages.flatMap((message) => [message.senderId, message.recipientId]))
  return messages.map((message) => {
    const sender = persons.get(message.senderId.toHexString())
    const recipient = persons.get(message.recipientId.toHexString())
    if (!sender || !recipient) throw new Error('Beskedens afsender eller modtager blev ikke fundet.')
    return {
      id: message._id.toHexString(), sender, recipient, subject: message.subject,
      body: message.body, createdAt: message.createdAt.toISOString(),
      readAt: message.readAt?.toISOString() ?? null, type: message.type,
      loanId: message.loanId?.toHexString() ?? null,
      inReplyToId: message.inReplyToId?.toHexString() ?? null,
    }
  })
}

export async function listMessageRecipients(userId: string) {
  const users = await getDatabase().collection<UserDocument>('users')
    .find({ _id: { $ne: objectId(userId) }, role: { $in: eligibleRoles } }, { projection: { _id: 1 } })
    .toArray()
  const persons = await people(users.map((user) => user._id))
  return [...persons.values()].sort((a, b) => a.name.localeCompare(b.name, 'da'))
}

export async function countUnreadMessages(userId: string): Promise<number> {
  return getDatabase().collection<MessageDocument>('messages')
    .countDocuments({ recipientId: objectId(userId), readAt: null })
}

async function findConversations(userId: ObjectId): Promise<WithId<MessageDocument>[][]> {
  const messages = await getDatabase().collection<MessageDocument>('messages')
    .find({ $or: [{ senderId: userId }, { recipientId: userId }] })
    .sort({ createdAt: 1, _id: 1 }).toArray()
  const byId = new Map(messages.map((message) => [message._id.toHexString(), message]))
  const parent = new Map(messages.map((message) => [message._id.toHexString(), message._id.toHexString()]))
  const root = (id: string): string => {
    let current = id
    while (parent.get(current) !== current) {
      const next = parent.get(current)
      if (!next) throw new Error('Beskedens samtale indeholder ugyldige oplysninger.')
      current = next
    }
    return current
  }
  for (const message of messages) {
    if (message.inReplyToId === null) continue
    if (!(message.inReplyToId instanceof ObjectId)) throw new Error('Beskedens svarreference er ugyldig.')
    const previous = byId.get(message.inReplyToId.toHexString())
    if (!previous || !previous.senderId.equals(message.recipientId) || !previous.recipientId.equals(message.senderId)) {
      throw new Error('Beskedens svarreference kunne ikke findes eller har ugyldige deltagere.')
    }
    const a = root(message._id.toHexString())
    const b = root(previous._id.toHexString())
    if (a === b) throw new Error('Beskedens samtale indeholder en cirkulær svarreference.')
    parent.set(a, b)
  }
  const groups = new Map<string, WithId<MessageDocument>[]>()
  for (const message of messages) {
    const id = root(message._id.toHexString())
    const group = groups.get(id) ?? []
    group.push(message)
    groups.set(id, group)
  }
  return [...groups.values()]
}

export async function listConversations(userId: string, folder: unknown, search?: unknown) {
  if (folder !== 'inbox' && folder !== 'sent' && folder !== 'all') throw new MessageInputError('Vælg indbakke eller sendte beskeder.')
  if (folder === 'all' && (typeof search !== 'string' || !search.trim() || search.length > 5000)) {
    throw new MessageInputError('Søgningen skal indeholde mellem 1 og 5000 tegn.')
  }
  const id = objectId(userId)
  let groups = (await findConversations(id)).filter((group) => folder === 'all' || group.some((message) =>
    folder === 'inbox' ? message.recipientId.equals(id) : message.senderId.equals(id)))
  if (folder === 'all' && typeof search === 'string') {
    const query = search.trim().toLocaleLowerCase('da-DK')
    const serialized = await serialize(groups.flat())
    const matchingIds = new Set(serialized.filter((message) =>
      [message.subject, message.body, message.sender.name, message.recipient.name]
        .some((value) => value.toLocaleLowerCase('da-DK').includes(query)),
    ).map((message) => message.id))
    groups = groups.filter((group) => group.some((message) => matchingIds.has(message._id.toHexString())))
  }
  groups.sort((a, b) => {
    const first = a[a.length - 1]!, second = b[b.length - 1]!
    return second.createdAt.getTime() - first.createdAt.getTime() || second._id.toHexString().localeCompare(first._id.toHexString())
  })
  const previews = groups.map((group) => {
    const latest = [...group].reverse().find((message) =>
      folder === 'all' || (folder === 'inbox' ? message.recipientId.equals(id) : message.senderId.equals(id)))
    if (!latest) throw new Error('Samtalens besked i den valgte mappe blev ikke fundet.')
    return { group, latest }
  })
  const serialized = await serialize(previews.map(({ latest }) => latest))
  const byId = new Map(serialized.map((message) => [message.id, message]))
  return previews.map(({ group, latest }) => {
    return {
      id: group.find((message) => message.inReplyToId === null)!._id.toHexString(),
      latest: byId.get(latest._id.toHexString())!,
      unreadCount: group.filter((message) => message.recipientId.equals(id) && message.readAt === null).length,
    }
  })
}

export async function readConversation(userId: string, messageId: string) {
  const id = objectId(userId)
  const requestedId = objectId(messageId)
  const groups = await findConversations(id)
  const group = groups.find((items) => items.some((message) => message._id.equals(requestedId)))
  if (!group) throw new MessageNotFoundError('Samtalen blev ikke fundet.')
  const collection = getDatabase().collection<MessageDocument>('messages')
  const unreadIds = group.filter((message) => message.recipientId.equals(id) && message.readAt === null).map((message) => message._id)
  if (unreadIds.length) {
    await collection.updateMany({ _id: { $in: unreadIds }, recipientId: id, readAt: null }, { $set: { readAt: new Date() } })
    const updated = await collection.find({ _id: { $in: unreadIds }, recipientId: id }).toArray()
    const byId = new Map(updated.map((message) => [message._id.toHexString(), message]))
    for (let i = 0; i < group.length; i++) {
      const message = group[i]!
      const replacement = byId.get(message._id.toHexString())
      if (replacement) group[i] = replacement
    }
  }
  return serialize(group)
}

export async function listMessages(userId: string, folder: unknown) {
  if (folder !== 'inbox' && folder !== 'sent') throw new MessageInputError('Vælg indbakke eller sendte beskeder.')
  const id = objectId(userId)
  const messages = await getDatabase().collection<MessageDocument>('messages')
    .find(folder === 'inbox' ? { recipientId: id } : { senderId: id })
    .sort({ createdAt: -1, _id: -1 }).toArray()
  return serialize(messages)
}

export async function readMessage(userId: string, messageId: string) {
  const id = objectId(userId)
  const collection = getDatabase().collection<MessageDocument>('messages')
  const filter = { _id: objectId(messageId), $or: [{ senderId: id }, { recipientId: id }] }
  const message = await collection.findOne(filter)
  if (!message) throw new MessageNotFoundError('Beskeden blev ikke fundet.')
  if (message.recipientId.equals(id) && message.readAt === null) {
    await collection.updateOne({ _id: message._id, recipientId: id, readAt: null }, { $set: { readAt: new Date() } })
    const updated = await collection.findOne(filter)
    if (!updated) throw new MessageNotFoundError('Beskeden blev ikke fundet.')
    return (await serialize([updated]))[0]
  }
  return (await serialize([message]))[0]
}

export async function sendMessage(userId: string, input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new MessageInputError('Angiv en gyldig besked.')
  const value = input as Record<string, unknown>
  if (typeof value.recipientId !== 'string' || !idPattern.test(value.recipientId) || value.recipientId.toLowerCase() === userId.toLowerCase()) {
    throw new MessageInputError('Vælg en gyldig modtager.')
  }
  if (typeof value.subject !== 'string' || !value.subject.trim() || value.subject.trim().length > 120) throw new MessageInputError('Angiv et emne på højst 120 tegn.')
  if (typeof value.body !== 'string' || !value.body.trim() || value.body.length > 5000) throw new MessageInputError('Angiv en besked på højst 5000 tegn.')
  if (value.inReplyToId !== undefined && (typeof value.inReplyToId !== 'string' || !idPattern.test(value.inReplyToId))) throw new MessageInputError('Den besvarede besked er ugyldig.')
  const senderId = objectId(userId)
  const recipientId = new ObjectId(value.recipientId)
  const recipient = await getDatabase().collection<UserDocument>('users').findOne({
    _id: recipientId, role: { $in: eligibleRoles },
  }, { projection: { _id: 1 } })
  if (!recipient) throw new MessageInputError('Modtageren er ikke tilgængelig.')
  let inReplyToId: ObjectId | null = null
  if (typeof value.inReplyToId === 'string') {
    inReplyToId = new ObjectId(value.inReplyToId)
    const original = await getDatabase().collection<MessageDocument>('messages').findOne({
      _id: inReplyToId, recipientId: senderId, senderId: recipientId,
    })
    if (!original) throw new MessageInputError('Beskeden kan ikke besvares til denne modtager.')
  }
  const document: MessageDocument = {
    senderId, recipientId, subject: value.subject.trim(), body: value.body.trim(),
    createdAt: new Date(), readAt: null, type: 'message', loanId: null, inReplyToId,
  }
  const result = await getDatabase().collection<MessageDocument>('messages').insertOne(document)
  return (await serialize([{ ...document, _id: result.insertedId }]))[0]
}
