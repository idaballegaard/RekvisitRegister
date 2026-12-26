import type { RequestHandler } from 'express'
import { ObjectId } from 'mongodb'
import { findAssociationById } from '../repositories/association.repository.ts'
import { findUserById } from '../repositories/user.repository.ts'
import { ACCESS_TOKEN_TTL_SECONDS } from '../services/access-token.service.ts'
import { EmailConfigurationError } from '../services/email.service.ts'
import { isValidEmail } from '../services/user.service.ts'
import {
  changePassword,
  EmailAlreadyInUseError,
  EmailVerificationDeliveryError,
  IncorrectCurrentPasswordError,
  InvalidEmailVerificationTokenError,
  InvalidPasswordResetInputError,
  InvalidPasswordResetTokenError,
  InvalidProfileInputError,
  InvalidPasswordChangeInputError,
  InvalidLoginInputError,
  login,
  PasswordChangeConflictError,
  PasswordChangeUserNotFoundError,
  PasswordResetDeliveryError,
  ProfileUserNotFoundError,
  type ChangePasswordInput,
  type ConfirmEmailInput,
  type LoginInput,
  type RequestPasswordResetInput,
  type ResetPasswordInput,
  type UpdateProfileInput,
  confirmEmail,
  requestEmailVerification,
  requestPasswordReset,
  resetPassword,
  updateProfile,
  validateLoginInput,
  validateChangePasswordInput,
  validateConfirmEmailInput,
  validateRequestPasswordResetInput,
  validateResetPasswordInput,
  validateUpdateProfileInput,
} from '../services/auth.service.ts'
import { assertEmailDeliveryConfigured } from '../services/email.service.ts'
import { getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import {
  acceptAssociationUserInvitation,
  InvalidInvitationError,
  InvalidInvitationInputError,
  validateAcceptInvitationInput,
} from '../services/association-user.service.ts'

export const postLogin: RequestHandler = async (request, response, next) => {
  let input: LoginInput
  try {
    input = validateLoginInput(request.body)
  } catch (error) {
    if (error instanceof InvalidLoginInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    next(error)
    return
  }

  try {
    const result = await login(input)
    if (!result) {
      response.status(401).json({ error: 'Brugernavn eller adgangskode er forkert' })
      return
    }

    response.json({
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      accessToken: result.accessToken,
      user: result.user,
    })
  } catch (error) {
    next(error)
  }
}

export const getCurrentUser: RequestHandler = async (request, response) => {
  const authenticatedUser = getAuthenticatedUser(request)
  const user = await findUserById(new ObjectId(authenticatedUser.userId))
  if (!user) {
    response.status(404).json({ error: 'Brugeren blev ikke fundet.' })
    return
  }
  if (typeof user.email !== 'string' || !isValidEmail(user.email)) {
    throw new Error('Brugerens e-mail mangler eller er ugyldig')
  }

  const isSuperAdmin = authenticatedUser.role === 'superAdmin' && user.associationId === null
  let associationName: string | null = null
  if (!isSuperAdmin) {
    if (!(user.associationId instanceof ObjectId)) throw new Error('Brugerens foreningsreference er ugyldig')
    const association = await findAssociationById(user.associationId)
    if (!association) {
      response.status(404).json({ error: 'Brugerens forening blev ikke fundet' })
      return
    }
    associationName = association.name
  }

  response.json({
    user: {
      userId: user._id.toHexString(),
      firstName: user.firstName,
      lastName: user.lastName,
      userName: user.userName,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      role: user.role,
      associationId: user.associationId instanceof ObjectId ? user.associationId.toHexString() : null,
      associationName,
    },
  })
}

export const patchProfile: RequestHandler = async (request, response, next) => {
  let input: UpdateProfileInput
  try {
    input = validateUpdateProfileInput(request.body)
  } catch (error) {
    if (error instanceof InvalidProfileInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    next(error)
    return
  }

  try {
    const user = getAuthenticatedUser(request)
    const updatedProfile = await updateProfile(user.userId, input)
    response.json({
      message: 'E-mailadressen er opdateret.',
      emailVerified: updatedProfile.emailVerified,
    })
  } catch (error) {
    if (error instanceof EmailAlreadyInUseError) {
      response.status(409).json({ error: 'E-mailadressen er allerede knyttet til en anden konto af samme type.' })
      return
    }
    if (error instanceof ProfileUserNotFoundError) {
      response.status(404).json({ error: 'Brugeren blev ikke fundet.' })
      return
    }
    next(error)
  }
}

export const patchPassword: RequestHandler = async (request, response, next) => {
  let input: ChangePasswordInput
  try {
    input = validateChangePasswordInput(request.body)
  } catch (error) {
    if (error instanceof InvalidPasswordChangeInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    next(error)
    return
  }

  try {
    const user = getAuthenticatedUser(request)
    await changePassword(user.userId, input)
    response.json({ message: 'Adgangskoden er opdateret.' })
  } catch (error) {
    if (error instanceof InvalidPasswordChangeInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    if (error instanceof IncorrectCurrentPasswordError) {
      response.status(400).json({ error: 'Den nuværende adgangskode er forkert.' })
      return
    }
    if (error instanceof PasswordChangeUserNotFoundError) {
      response.status(404).json({ error: 'Brugeren blev ikke fundet.' })
      return
    }
    if (error instanceof PasswordChangeConflictError) {
      response.status(409).json({
        error: 'Adgangskoden blev ændret samtidig. Prøv igen.',
      })
      return
    }
    next(error)
  }
}

export const postForgotPassword: RequestHandler = async (request, response, next) => {
  let input: RequestPasswordResetInput
  try {
    input = validateRequestPasswordResetInput(request.body)
    assertEmailDeliveryConfigured()
  } catch (error) {
    if (error instanceof InvalidPasswordResetInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    if (error instanceof EmailConfigurationError) {
      response.status(503).json({
        error: 'Nulstilling af adgangskode er ikke konfigureret. Kontakt administratoren.',
      })
      return
    }
    next(error)
    return
  }

  try {
    await requestPasswordReset(input.userName, input.email)
    response.status(202).json({
      message: 'Hvis brugernavn og e-mailadresse matcher en konto, sender vi et link til nulstilling.',
    })
  } catch (error) {
    if (error instanceof PasswordResetDeliveryError) {
      response.status(503).json({
        error: 'Nulstillingsmailen kunne ikke sendes. Prøv igen senere.',
      })
      return
    }
    next(error)
  }
}

export const postResetPassword: RequestHandler = async (request, response, next) => {
  let input: ResetPasswordInput
  try {
    input = validateResetPasswordInput(request.body)
  } catch (error) {
    if (error instanceof InvalidPasswordResetInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    next(error)
    return
  }

  try {
    await resetPassword(input)
    response.json({ message: 'Adgangskoden er nulstillet. Du kan nu logge ind.' })
  } catch (error) {
    if (error instanceof InvalidPasswordResetTokenError) {
      response.status(400).json({
        error: 'Nulstillingslinket er ugyldigt eller udløbet. Bed om et nyt link.',
      })
      return
    }
    next(error)
  }
}

export const postAcceptInvitation: RequestHandler = async (request, response, next) => {
  let input
  try {
    input = validateAcceptInvitationInput(request.body)
  } catch (error) {
    if (error instanceof InvalidInvitationInputError) {
      response.status(400).json({
        error: error.message || 'Invitationsoplysningerne er ugyldige.',
      })
      return
    }
    next(error)
    return
  }

  try {
    await acceptAssociationUserInvitation(input.token, input.newPassword)
    response.json({ message: 'Kontoen er aktiveret. Du kan nu logge ind.' })
  } catch (error) {
    if (error instanceof InvalidInvitationError) {
      response.status(400).json({
        error: 'Invitationslinket er ugyldigt eller udløbet. Kontakt foreningsansvarlig.',
      })
      return
    }
    next(error)
  }
}

export const postRequestEmailVerification: RequestHandler = async (
  request,
  response,
  next,
) => {
  try {
    const user = getAuthenticatedUser(request)
    assertEmailDeliveryConfigured()
    await requestEmailVerification(user.userId)
    response.status(202).json({
      message: 'Hvis e-mailadressen ikke allerede er bekræftet, sender vi et bekræftelseslink.',
    })
  } catch (error) {
    if (error instanceof EmailConfigurationError) {
      response.status(503).json({
        error: 'E-mailbekræftelse er ikke konfigureret. Kontakt administratoren.',
      })
      return
    }
    if (error instanceof EmailVerificationDeliveryError) {
      response.status(503).json({
        error: 'Bekræftelsesmailen kunne ikke sendes. Prøv igen senere.',
      })
      return
    }
    if (error instanceof ProfileUserNotFoundError) {
      response.status(404).json({ error: 'Brugeren blev ikke fundet.' })
      return
    }
    next(error)
  }
}

export const postConfirmEmail: RequestHandler = async (request, response, next) => {
  let input: ConfirmEmailInput
  try {
    input = validateConfirmEmailInput(request.body)
  } catch (error) {
    if (error instanceof InvalidEmailVerificationTokenError) {
      response.status(400).json({
        error: 'Bekræftelseslinket er ugyldigt eller udløbet. Bed om et nyt link.',
      })
      return
    }
    next(error)
    return
  }

  try {
    await confirmEmail(input)
    response.json({ message: 'E-mailadressen er bekræftet.' })
  } catch (error) {
    if (error instanceof InvalidEmailVerificationTokenError) {
      response.status(400).json({
        error: 'Bekræftelseslinket er ugyldigt eller udløbet. Bed om et nyt link.',
      })
      return
    }
    next(error)
  }
}
