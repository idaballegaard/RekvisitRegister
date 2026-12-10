import type { RequestHandler } from 'express'
import {
  InvalidPublicPropSearchError,
  getRecentPublicProps,
  searchPublicProps,
} from '../services/public-prop-search.service.ts'

export const getRecentPublicPropResults: RequestHandler = async (_request, response, next) => {
  try {
    response.json({ results: await getRecentPublicProps() })
  } catch (error) {
    next(error)
  }
}

export const getPublicPropSearchResults: RequestHandler = async (request, response, next) => {
  try {
    const results = await searchPublicProps({
      q: request.query.q,
      associationId: request.query.associationId,
      fromDate: request.query.fromDate,
      toDate: request.query.toDate,
    })
    response.json({ results })
  } catch (error) {
    if (error instanceof InvalidPublicPropSearchError) {
      response.status(400).json({ error: error.message })
      return
    }
    next(error)
  }
}
