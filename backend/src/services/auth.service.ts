import { createHash, randomBytes } from 'node:crypto'
import { MongoServerError, ObjectId, type WithId } from 'mongodb'
import { ROLES, type UserDocument } from '../models/user.model.ts'
import { findAssociationById } from '../repositories/association.repository.ts'
import {
  clearEmailVerificationToken,
  clearPasswordResetToken,
  confirmUserEmail,
  findUserByEmailVerificationToken,
  findUserById,
  findUserByPasswordResetToken,
  findUserByUserName,
  findUserByUserNameAndEmail,
  storePasswordResetToken,
  storeEmailVerificationToken,
  updatePasswordWithResetToken,
  updateUserPasswordHash,
  updateUserProfile,
} from '../repositories/user.repository.ts'
import {
  hashPassword,
  isValidEmail,
  normalizeEmail,
  normalizeUserName,
  verifyPassword,
} from './user.service.ts'
import { createAccessToken, type AuthenticatedUser } from './access-token.service.ts'
import {
  createEmailVerificationUrl,
  createPasswordResetUrl,
  sendEmailVerification,
  sendPasswordResetEmail,
} from './email.service.ts'

export interface LoginInput {
  userName: string
  password: string
}

export class InvalidLoginInputError extends Error {}
export class InvalidPasswordChangeInputError extends Error {}
export class PasswordChangeUserNotFoundError extends Error {}
export class IncorrectCurrentPasswordError extends Error {}
export class PasswordChangeConflictError extends Error {}
export class InvalidProfileInputError extends Error {}
export class ProfileUserNotFoundError extends Error {}
export class EmailAlreadyInUseError extends Error {}
export class InvalidPasswordResetInputError extends Error {}
export class InvalidPasswordResetTokenError extends Error {}
export class PasswordResetDeliveryError extends Error {}
export class EmailVerificationDeliveryError extends Error {}
export class InvalidEmailVerificationTokenError extends Error {}

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

export interface UpdateProfileInput {
  email: string
}

export interface RequestPasswordResetInput {
  userName: string
  email: string
}

export interface ResetPasswordInput {
  token: string
  newPassword: string
}

export interface ConfirmEmailInput {
  token: string
}

export function validateLoginInput(input: unknown): LoginInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidLoginInputError('Login-oplysningerne er ugyldige')
  }

  const { userName, password } = input as Record<string, unknown>
  if (
    typeof userName !== 'string'
    || typeof password !== 'string'
    || !userName.trim()
    || !password
  ) {
    throw new InvalidLoginInputError('Brugernavn og adgangskode skal udfyldes')
  }

  const normalizedUserName = normalizeUserName(userName)
  if (!/^[a-z0-9._-]{3,32}$/.test(normalizedUserName)) {
    throw new InvalidLoginInputError('Brugernavn eller adgangskode er ugyldigt')
  }

  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new InvalidLoginInputError('Adgangskoden er for lang')
  }

  return { userName: normalizedUserName, password }
}

export async function login(input: LoginInput): Promise<{
  accessToken: string
  user: AuthenticatedUser
} | null> {
  const user = await findUserByUserName(input.userName)
  const authenticated = await authenticateUser(input, user)
  if (!authenticated || !user) return authenticated
  if (user.disabledAt) return null
  if (user.role === ROLES.SUPER_ADMIN) return authenticated
  if (!(user.associationId instanceof ObjectId)) return null
  const association = await findAssociationById(user.associationId)
  if (!association || association.disabledAt) return null
  return authenticated
}

export function validateChangePasswordInput(input: unknown): ChangePasswordInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidPasswordChangeInputError('Adgangskodefelterne er ugyldige')
  }

  const { currentPassword, newPassword } = input as Record<string, unknown>
  if (
    typeof currentPassword !== 'string'
    || !currentPassword
    || typeof newPassword !== 'string'
    || !newPassword
  ) {
    throw new InvalidPasswordChangeInputError(
      'Nuværende og ny adgangskode skal udfyldes',
    )
  }

  const newPasswordBytes = Buffer.byteLength(newPassword, 'utf8')
  if (newPasswordBytes < 12 || newPasswordBytes > 72) {
    throw new InvalidPasswordChangeInputError(
      'Den nye adgangskode skal være mindst 12 og højst 72 bytes',
    )
  }

  if (Buffer.byteLength(currentPassword, 'utf8') > 72) {
    throw new InvalidPasswordChangeInputError('Den nuværende adgangskode er ugyldig')
  }

  return { currentPassword, newPassword }
}

export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
): Promise<void> {
  if (!/^[a-f\d]{24}$/i.test(userId)) {
    throw new PasswordChangeUserNotFoundError()
  }

  const user = await findUserById(new ObjectId(userId))
  if (!user) {
    throw new PasswordChangeUserNotFoundError()
  }

  if (!await verifyPassword(input.currentPassword, user.passwordHash)) {
    throw new IncorrectCurrentPasswordError()
  }

  if (input.currentPassword === input.newPassword) {
    throw new InvalidPasswordChangeInputError(
      'Den nye adgangskode skal være forskellig fra den nuværende',
    )
  }

  const newPasswordHash = await hashPassword(input.newPassword)
  const updated = await updateUserPasswordHash(
    user._id,
    user.passwordHash,
    newPasswordHash,
  )
  if (!updated) {
    throw new PasswordChangeConflictError()
  }
}

export function validateUpdateProfileInput(input: unknown): UpdateProfileInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidProfileInputError('Profiloplysningerne er ugyldige')
  }

  const { email } = input as Record<string, unknown>
  if (typeof email !== 'string' || !email.trim()) {
    throw new InvalidProfileInputError('E-mail skal udfyldes')
  }

  const normalizedEmail = normalizeEmail(email)
  if (!isValidEmail(normalizedEmail)) {
    throw new InvalidProfileInputError('Indtast en gyldig e-mailadresse')
  }

  return { email: normalizedEmail }
}

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<{ emailVerified: boolean }> {
  if (!/^[a-f\d]{24}$/i.test(userId)) {
    throw new ProfileUserNotFoundError()
  }

  const user = await findUserById(new ObjectId(userId))
  if (!user) {
    throw new ProfileUserNotFoundError()
  }

  let updated: boolean
  try {
    updated = await updateUserProfile(user._id, input, user.email)
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new EmailAlreadyInUseError()
    }
    throw error
  }
  if (!updated) {
    throw new ProfileUserNotFoundError()
  }

  return {
    emailVerified: input.email === user.email && Boolean(user.emailVerifiedAt),
  }
}

export function validateRequestPasswordResetInput(input: unknown): RequestPasswordResetInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidPasswordResetInputError('E-mailadressen mangler eller er ugyldig')
  }

  const { userName, email } = input as Record<string, unknown>
  if (typeof userName !== 'string' || !/^[a-z0-9._-]{3,32}$/.test(normalizeUserName(userName))) {
    throw new InvalidPasswordResetInputError('Indtast et gyldigt brugernavn')
  }
  if (typeof email !== 'string' || !isValidEmail(normalizeEmail(email))) {
    throw new InvalidPasswordResetInputError('Indtast en gyldig e-mailadresse')
  }

  return { userName: normalizeUserName(userName), email: normalizeEmail(email) }
}

export function validateResetPasswordInput(input: unknown): ResetPasswordInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidPasswordResetInputError('Nulstillingsoplysningerne er ugyldige')
  }

  const { token, newPassword } = input as Record<string, unknown>
  if (
    typeof token !== 'string'
    || !/^[a-f\d]{64}$/i.test(token)
    || typeof newPassword !== 'string'
  ) {
    throw new InvalidPasswordResetInputError('Nulstillingsoplysningerne er ugyldige')
  }

  const passwordBytes = Buffer.byteLength(newPassword, 'utf8')
  if (passwordBytes < 12 || passwordBytes > 72) {
    throw new InvalidPasswordResetInputError(
      'Den nye adgangskode skal være mindst 12 og højst 72 bytes',
    )
  }

  return { token, newPassword }
}

export function validateConfirmEmailInput(input: unknown): ConfirmEmailInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidEmailVerificationTokenError()
  }
  const { token } = input as Record<string, unknown>
  if (typeof token !== 'string' || !/^[a-f\d]{64}$/i.test(token)) {
    throw new InvalidEmailVerificationTokenError()
  }
  return { token }
}

function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function requestEmailVerification(
  userId: string,
  sendEmail: (recipient: string, verificationUrl: string) => Promise<void> = sendEmailVerification,
): Promise<void> {
  if (!/^[a-f\d]{24}$/i.test(userId)) {
    throw new ProfileUserNotFoundError()
  }
  const user = await findUserById(new ObjectId(userId))
  if (!user) {
    throw new ProfileUserNotFoundError()
  }
  if (user.emailVerifiedAt) {
    return
  }

  const token = randomBytes(32).toString('hex')
  const tokenHash = hashResetToken(token)
  const stored = await storeEmailVerificationToken(
    user._id,
    tokenHash,
    new Date(Date.now() + 24 * 60 * 60 * 1000),
  )
  if (!stored) {
    throw new ProfileUserNotFoundError()
  }

  try {
    await sendEmail(user.email, createEmailVerificationUrl(token))
  } catch (error) {
    try {
      await clearEmailVerificationToken(user._id, tokenHash)
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Bekræftelsesmailen fejlede, og tokenet kunne ikke ryddes fra databasen',
      )
    }
    throw new EmailVerificationDeliveryError('Bekræftelsesmailen kunne ikke sendes', {
      cause: error,
    })
  }
}

export async function confirmEmail(input: ConfirmEmailInput): Promise<void> {
  const tokenHash = hashResetToken(input.token)
  const now = new Date()
  const user = await findUserByEmailVerificationToken(tokenHash, now)
  if (!user) {
    throw new InvalidEmailVerificationTokenError()
  }

  const verified = await confirmUserEmail(user._id, tokenHash, now)
  if (!verified) {
    throw new InvalidEmailVerificationTokenError()
  }
}

export async function requestPasswordReset(
  userName: string,
  email: string,
  sendEmail: (recipient: string, resetUrl: string) => Promise<void> = sendPasswordResetEmail,
): Promise<void> {
  const user = await findUserByUserNameAndEmail(normalizeUserName(userName), normalizeEmail(email))
  if (!user || !user.emailVerifiedAt) {
    return
  }

  const token = randomBytes(32).toString('hex')
  const tokenHash = hashResetToken(token)
  const stored = await storePasswordResetToken(
    user._id,
    tokenHash,
    new Date(Date.now() + 30 * 60 * 1000),
  )
  if (!stored) {
    return
  }

  try {
    await sendEmail(user.email, createPasswordResetUrl(token))
  } catch (error) {
    try {
      await clearPasswordResetToken(user._id, tokenHash)
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Nulstillingsmailen fejlede, og tokenet kunne ikke ryddes fra databasen',
      )
    }
    throw new PasswordResetDeliveryError('Nulstillingsmailen kunne ikke sendes', {
      cause: error,
    })
  }
}

export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  const tokenHash = hashResetToken(input.token)
  const now = new Date()
  const user = await findUserByPasswordResetToken(tokenHash, now)
  if (!user) {
    throw new InvalidPasswordResetTokenError()
  }

  const passwordHash = await hashPassword(input.newPassword)
  const updated = await updatePasswordWithResetToken(
    user._id,
    tokenHash,
    passwordHash,
    now,
  )
  if (!updated) {
    throw new InvalidPasswordResetTokenError()
  }
}

export async function authenticateUser(
  input: LoginInput,
  user: WithId<UserDocument> | null,
  tokenKey?: Uint8Array,
): Promise<{
  accessToken: string
  user: AuthenticatedUser
} | null> {
  if (!user || !await verifyPassword(input.password, user.passwordHash)) {
    return null
  }

  if (
    typeof user.firstName !== 'string'
    || !user.firstName.trim()
    || typeof user.lastName !== 'string'
    || !user.lastName.trim()
    || typeof user.userName !== 'string'
    || !user.userName.trim()
  ) {
    throw new Error('Brugerens profiloplysninger er ugyldige')
  }
  if (!Object.values(ROLES).includes(user.role)) {
    throw new Error('Brugerens rolle er ugyldig')
  }
  if (user.role === ROLES.SUPER_ADMIN ? user.associationId !== null : !(user.associationId instanceof ObjectId)) {
    throw new Error('Brugerens foreningsreference er ugyldig')
  }

  const authenticatedUser: AuthenticatedUser = {
    userId: user._id.toHexString(),
    firstName: user.firstName,
    lastName: user.lastName,
    userName: user.userName,
    role: user.role,
    associationId: user.associationId instanceof ObjectId ? user.associationId.toHexString() : null,
  }

  return {
    accessToken: await createAccessToken(authenticatedUser, tokenKey),
    user: authenticatedUser,
  }
}
