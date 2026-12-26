import type { Request, RequestHandler } from 'express'
import {
  getAccessTokenKey,
  InvalidAccessTokenError,
  verifyAccessToken,
  type AuthenticatedUser,
} from '../services/access-token.service.ts'
import { hasPermission } from '../services/user.service.ts'
import { ROLES, type Permission } from '../models/user.model.ts'
import { ObjectId } from 'mongodb'
import { getDatabase } from '../config/database.ts'
import type { UserDocument } from '../models/user.model.ts'
import type { AssociationDocument } from '../models/association.model.ts'

declare global {
  namespace Express {
    interface Request {
      authenticatedUser?: AuthenticatedUser
    }
  }
}

export const requireAuthentication: RequestHandler = async (request, response, next) => {
  const authorization = request.get('authorization')
  const match = authorization?.match(/^Bearer ([^\s]+)$/i)

  if (!match) {
    response.status(401).json({ error: 'Login er påkrævet' })
    return
  }

  const key = getAccessTokenKey()
  try {
    const tokenUser = await verifyAccessToken(match[1], key)
    if (!/^[a-f\d]{24}$/i.test(tokenUser.userId)) {
      response.status(401).json({ error: 'Login er ugyldigt eller udløbet' })
      return
    }
    const user = await getDatabase().collection<UserDocument>('users').findOne({ _id: new ObjectId(tokenUser.userId) })
    if (!user || user.disabledAt) {
      response.status(401).json({ error: 'Kontoen er spærret eller findes ikke længere. Kontakt platformadministratoren.' })
      return
    }
    if (!Object.values(ROLES).includes(user.role)
      || typeof user.firstName !== 'string' || typeof user.lastName !== 'string' || typeof user.userName !== 'string') {
      throw new Error('Brugerens loginoplysninger er ugyldige')
    }
    if (user.role === ROLES.SUPER_ADMIN) {
      if (user.associationId !== null) throw new Error('Superadmin må ikke være tilknyttet en forening')
      request.authenticatedUser = {
        userId: user._id.toHexString(), firstName: user.firstName, lastName: user.lastName,
        userName: user.userName, role: user.role, associationId: null,
      }
    } else {
      if (!(user.associationId instanceof ObjectId)) throw new Error('Brugerens foreningsreference er ugyldig')
      const association = await getDatabase().collection<AssociationDocument>('associations')
        .findOne({ _id: user.associationId }, { projection: { disabledAt: 1 } })
      if (!association || association.disabledAt) {
        response.status(401).json({ error: 'Foreningen er deaktiveret eller findes ikke længere. Kontakt platformadministratoren.' })
        return
      }
      request.authenticatedUser = {
        userId: user._id.toHexString(), firstName: user.firstName, lastName: user.lastName,
        userName: user.userName, role: user.role, associationId: user.associationId.toHexString(),
      }
    }
    next()
  } catch (error) {
    if (!(error instanceof InvalidAccessTokenError)) {
      next(error)
      return
    }
    response.status(401).json({ error: 'Login er ugyldigt eller udløbet' })
  }
}

export function requirePermission(permission: Permission): RequestHandler {
  return (request, response, next) => {
    const user = request.authenticatedUser
    if (!user) {
      response.status(401).json({ error: 'Login er påkrævet' })
      return
    }

    if (!hasPermission(user.role, permission)) {
      response.status(403).json({ error: 'Du har ikke adgang til denne handling' })
      return
    }

    next()
  }
}

export function getAuthenticatedUser(request: Request): AuthenticatedUser {
  if (!request.authenticatedUser) {
    throw new Error('Autentificeret bruger mangler efter middleware')
  }
  return request.authenticatedUser
}

export function getAuthenticatedAssociationId(request: Request): string {
  const associationId = getAuthenticatedUser(request).associationId
  if (!associationId) throw new Error('Bruger uden foreningstilknytning forsøgte at tilgå en foreningsfunktion')
  return associationId
}
