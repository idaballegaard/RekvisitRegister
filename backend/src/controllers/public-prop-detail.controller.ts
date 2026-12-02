import type { RequestHandler } from 'express'
import { getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import {
  getPublicPropDetail,
  PublicPropDetailsError,
  PublicPropNotFoundError,
} from '../services/public-prop-detail.service.ts'

export const getPublicPropDetailById: RequestHandler = async (request, response, next) => {
  try {
    const propId = typeof request.params.propId === 'string' ? request.params.propId : ''
    const prop = await getPublicPropDetail(propId, getAuthenticatedUser(request).associationId)
    response.set('Cache-Control', 'private, no-store')
    response.json({ prop })
  } catch (error) {
    if (error instanceof PublicPropNotFoundError) {
      response.status(404).json({ error: 'Rekvisitten blev ikke fundet.' })
      return
    }
    if (error instanceof PublicPropDetailsError) {
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}
