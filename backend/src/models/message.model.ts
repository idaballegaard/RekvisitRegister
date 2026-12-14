import type { ObjectId } from 'mongodb'

export interface MessageDocument {
  senderId: ObjectId
  recipientId: ObjectId
  subject: string
  body: string
  createdAt: Date
  readAt: Date | null
  type: 'message' | 'loanRejection'
  loanId: ObjectId | null
  inReplyToId: ObjectId | null
}
