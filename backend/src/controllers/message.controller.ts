import type { RequestHandler } from 'express'
import { getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import { listMessageRecipients, listMessages, MessageInputError, MessageNotFoundError, readMessage, sendMessage } from '../services/message.service.ts'

function handleError(error: unknown, response: Parameters<RequestHandler>[1], next: Parameters<RequestHandler>[2]): void {
  if (error instanceof MessageInputError) {
    response.status(400).json({ error: error.message })
  } else if (error instanceof MessageNotFoundError) {
    response.status(404).json({ error: error.message })
  } else {
    next(error)
  }
}

export const getMessageRecipients: RequestHandler = async (request, response, next) => {
  try {
    response.set('Cache-Control', 'private, no-store').json({ recipients: await listMessageRecipients(getAuthenticatedUser(request).userId) })
  } catch (error) { handleError(error, response, next) }
}

export const getMessages: RequestHandler = async (request, response, next) => {
  try {
    response.set('Cache-Control', 'private, no-store').json({ messages: await listMessages(getAuthenticatedUser(request).userId, request.query.folder) })
  } catch (error) { handleError(error, response, next) }
}

export const getMessage: RequestHandler = async (request, response, next) => {
  try {
    response.set('Cache-Control', 'private, no-store').json({ message: await readMessage(getAuthenticatedUser(request).userId, String(request.params.messageId)) })
  } catch (error) { handleError(error, response, next) }
}

export const postMessage: RequestHandler = async (request, response, next) => {
  try {
    response.set('Cache-Control', 'private, no-store').status(201).json({ message: await sendMessage(getAuthenticatedUser(request).userId, request.body) })
  } catch (error) { handleError(error, response, next) }
}
