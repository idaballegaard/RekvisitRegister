<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useRouter } from 'vue-router'
import {
  changePassword,
  clearAuthSession,
  getCurrentUser,
  requestEmailVerification,
  UnauthorizedError,
  updateProfile,
  type CurrentUserProfile,
} from '../services/auth.service'

const router = useRouter()
const email = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const repeatedPassword = ref('')
const currentPasswordVisible = ref(false)
const newPasswordVisible = ref(false)
const repeatedPasswordVisible = ref(false)
const profile = ref<CurrentUserProfile | null>(null)
const isLoading = ref(true)
const isSavingProfile = ref(false)
const isRequestingEmailVerification = ref(false)
const isChangingPassword = ref(false)
const errorMessage = ref('')
const profileErrorMessage = ref('')
const profileSuccessMessage = ref('')
const emailVerificationErrorMessage = ref('')
const emailVerificationSuccessMessage = ref('')
const passwordErrorMessage = ref('')
const passwordSuccessMessage = ref('')
const roleNames: Record<CurrentUserProfile['role'], string> = {
  associationAdmin: 'Foreningsansvarlig',
  propManager: 'Rekvisitansvarlig',
  searchUser: 'Søgebruger',
  superAdmin: 'Superadmin',
}

async function logout(): Promise<void> {
  clearAuthSession()
  await router.replace({ name: 'login' })
}

async function submitProfileUpdate(): Promise<void> {
  profileErrorMessage.value = ''
  profileSuccessMessage.value = ''
  emailVerificationErrorMessage.value = ''
  emailVerificationSuccessMessage.value = ''
  isSavingProfile.value = true
  try {
    const updatedProfile = await updateProfile(email.value)
    if (profile.value) {
      profile.value.email = email.value.trim().toLowerCase()
      profile.value.emailVerified = updatedProfile.emailVerified
    }
    profileSuccessMessage.value = 'E-mailadressen er opdateret.'
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    profileErrorMessage.value = error instanceof Error
      ? error.message
      : 'E-mailadressen kunne ikke opdateres.'
  } finally {
    isSavingProfile.value = false
  }
}

async function submitEmailVerificationRequest(): Promise<void> {
  emailVerificationErrorMessage.value = ''
  emailVerificationSuccessMessage.value = ''
  isRequestingEmailVerification.value = true
  try {
    await requestEmailVerification()
    emailVerificationSuccessMessage.value =
      'Hvis adressen ikke allerede er bekræftet, sender vi et link til din e-mail.'
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    emailVerificationErrorMessage.value = error instanceof Error
      ? error.message
      : 'Bekræftelsesmailen kunne ikke sendes.'
  } finally {
    isRequestingEmailVerification.value = false
  }
}

async function submitPasswordChange(): Promise<void> {
  passwordErrorMessage.value = ''
  passwordSuccessMessage.value = ''

  if (newPassword.value !== repeatedPassword.value) {
    passwordErrorMessage.value = 'De nye adgangskoder er ikke ens.'
    return
  }

  isChangingPassword.value = true
  try {
    await changePassword({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
    })
    currentPassword.value = ''
    newPassword.value = ''
    repeatedPassword.value = ''
    passwordSuccessMessage.value = 'Adgangskoden er opdateret.'
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    passwordErrorMessage.value = error instanceof Error
      ? error.message
      : 'Adgangskoden kunne ikke opdateres.'
  } finally {
    isChangingPassword.value = false
  }
}

onMounted(async () => {
  try {
    profile.value = await getCurrentUser()
    email.value = profile.value.email
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Profilen kunne ikke hentes.'
  } finally {
    isLoading.value = false
  }
})
</script>

<template>
  <div class="bg-white font-sans text-gray-dark">
    <main class="mx-auto w-full max-w-[1440px] px-5 pt-14 pb-10 sm:px-8 max-[700px]:pt-9">
      <header class="border-b border-[#e2e0e0] pb-8">
        <h1 class="page-title">Min profil</h1>
        <p class="mt-2 text-lg text-gray-medium max-[540px]:text-base">Se og opdatér dine personlige oplysninger.</p>
        <p v-if="isLoading" class="mt-4 text-base text-gray-medium" role="status">
          Henter profil…
        </p>
        <p v-else-if="errorMessage" class="mt-4 text-base text-brand" role="alert">
          {{ errorMessage }}
        </p>

        <div v-if="profile" class="mt-6 flex items-center gap-4">
          <div
            class="grid size-12 shrink-0 place-items-center rounded-full bg-[#f5eded] text-xl text-brand"
            aria-hidden="true"
          >
            {{ profile.firstName.charAt(0).toUpperCase() }}
          </div>
          <div>
            <p class="text-lg font-bold">{{ profile.firstName }} {{ profile.lastName }}</p>
            <p class="mt-1 text-base text-gray-medium">
              {{ profile.associationName ?? 'Ingen foreningstilknytning' }} · {{ roleNames[profile.role] }}
            </p>
          </div>
        </div>
        <RouterLink
          v-if="profile?.role === 'associationAdmin' || profile?.role === 'propManager'"
          class="mt-4 inline-block text-base text-brand underline underline-offset-2"
          :to="profile.role === 'propManager'
            ? { name: 'admin', query: { tab: 'props' } }
            : { name: 'admin' }"
        >
          {{ profile.role === 'propManager' ? 'Gå til egne rekvisitter →' : 'Gå til adminpanel →' }}
        </RouterLink>
      </header>

      <div
        v-if="profile"
        class="grid grid-cols-2 gap-x-8 gap-y-10 border-b border-[#e2e0e0] py-8 max-[700px]:grid-cols-1"
      >
        <section class="w-full max-w-form" aria-labelledby="personal-heading">
          <h2 id="personal-heading" class="mb-5 text-xl font-bold text-brand">
            Personlige oplysninger
          </h2>
          <form class="flex flex-col" @submit.prevent="submitProfileUpdate">
            <label for="profile-name" class="mb-2 text-base">Navn</label>
            <input
              id="profile-name"
              name="name"
              type="text"
              :value="`${profile.firstName} ${profile.lastName}`"
              autocomplete="name"
              readonly
              class="mb-4 h-control w-full rounded-[4px] border border-gray-light bg-white px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />

            <label for="profile-email" class="mb-2 text-base">E-mail</label>
            <input
              id="profile-email"
              name="email"
              type="email"
              v-model.trim="email"
              autocomplete="email"
              required
              class="h-control w-full rounded-[4px] border border-gray-light bg-white px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            <p v-if="profileErrorMessage" class="mt-3 text-base text-brand" role="alert">
              {{ profileErrorMessage }}
            </p>
            <p v-if="profileSuccessMessage" class="mt-3 text-base text-green-700" role="status">
              {{ profileSuccessMessage }}
            </p>
            <p
              v-if="profile && !profile.emailVerified"
              class="mt-3 text-base text-gray-medium"
              role="status"
            >
              E-mailadressen er ikke bekræftet endnu og kan derfor ikke bruges til nulstilling af adgangskode.
            </p>
            <button
              v-if="profile && !profile.emailVerified"
              class="action-button mt-3 rounded-[4px] border border-brand bg-white text-brand hover:bg-[#f5eded] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
              type="button"
              :disabled="isRequestingEmailVerification"
              @click="submitEmailVerificationRequest"
            >
              {{ isRequestingEmailVerification ? 'Sender…' : 'Bekræft e-mailadresse' }}
            </button>
            <p
              v-if="emailVerificationSuccessMessage"
              class="mt-2 text-base text-green-700"
              role="status"
            >
              {{ emailVerificationSuccessMessage }}
            </p>
            <p v-if="emailVerificationErrorMessage" class="mt-2 text-base text-brand" role="alert">
              {{ emailVerificationErrorMessage }}
            </p>
            <button
              class="action-button mt-5 rounded-[4px] border-0 bg-brand text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
              type="submit"
              :disabled="isSavingProfile"
            >
              {{ isSavingProfile ? 'Gemmer…' : 'Gem ændringer' }}
            </button>
          </form>
        </section>

        <section class="w-full max-w-form" aria-labelledby="password-heading">
          <h2 id="password-heading" class="mb-3 text-xl font-bold text-brand">
            Adgangskode
          </h2>
          <p class="mb-5 text-base text-gray-medium">Du kan ændre din adgangskode her.</p>

          <form class="flex flex-col" @submit.prevent="submitPasswordChange">
            <label for="current-password" class="mb-2 text-base">Nuværende adgangskode</label>
            <div class="relative mb-4">
              <input
                id="current-password"
                name="currentPassword"
                v-model="currentPassword"
                :type="currentPasswordVisible ? 'text' : 'password'"
                autocomplete="current-password"
                required
                class="h-control w-full rounded-[4px] border border-gray-light bg-white py-0 pr-20 pl-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              />
              <button
                class="absolute inset-y-0 right-0 px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
                type="button"
                :aria-label="currentPasswordVisible ? 'Skjul nuværende adgangskode' : 'Vis nuværende adgangskode'"
                @click="currentPasswordVisible = !currentPasswordVisible"
              >
                {{ currentPasswordVisible ? 'Skjul' : 'Vis' }}
              </button>
            </div>

            <label for="new-password" class="mb-2 text-base">Ny adgangskode</label>
            <div class="relative mb-4">
              <input
                id="new-password"
                name="newPassword"
                v-model="newPassword"
                :type="newPasswordVisible ? 'text' : 'password'"
                autocomplete="new-password"
                required
                class="h-control w-full rounded-[4px] border border-gray-light bg-white py-0 pr-20 pl-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              />
              <button
                class="absolute inset-y-0 right-0 px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
                type="button"
                :aria-label="newPasswordVisible ? 'Skjul ny adgangskode' : 'Vis ny adgangskode'"
                @click="newPasswordVisible = !newPasswordVisible"
              >
                {{ newPasswordVisible ? 'Skjul' : 'Vis' }}
              </button>
            </div>

            <label for="repeat-password" class="mb-2 text-base">Gentag ny adgangskode</label>
            <div class="relative">
              <input
                id="repeat-password"
                name="repeatPassword"
                v-model="repeatedPassword"
                :type="repeatedPasswordVisible ? 'text' : 'password'"
                autocomplete="new-password"
                required
                class="h-control w-full rounded-[4px] border border-gray-light bg-white py-0 pr-20 pl-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              />
              <button
                class="absolute inset-y-0 right-0 px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
                type="button"
                :aria-label="repeatedPasswordVisible ? 'Skjul gentaget adgangskode' : 'Vis gentaget adgangskode'"
                @click="repeatedPasswordVisible = !repeatedPasswordVisible"
              >
                {{ repeatedPasswordVisible ? 'Skjul' : 'Vis' }}
              </button>
            </div>

            <p v-if="passwordErrorMessage" class="mt-3 text-base text-brand" role="alert">
              {{ passwordErrorMessage }}
            </p>
            <p v-if="passwordSuccessMessage" class="mt-3 text-base text-green-700" role="status">
              {{ passwordSuccessMessage }}
            </p>
            <button
              class="action-button mt-5 rounded-[4px] border-0 bg-brand text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
              type="submit"
              :disabled="isChangingPassword"
            >
              {{ isChangingPassword ? 'Opdaterer…' : 'Opdatér adgangskode' }}
            </button>
          </form>
        </section>
      </div>

      <section
        v-if="profile"
        class="border-b border-[#e2e0e0] py-8"
        aria-labelledby="association-heading"
      >
        <h2 id="association-heading" class="mb-5 text-xl font-bold text-brand">
          Forening og rolle
        </h2>
        <dl class="grid max-w-[700px] grid-cols-2 gap-8 max-[540px]:grid-cols-1 max-[540px]:gap-4">
          <div>
            <dt class="mb-1 text-base text-gray-medium">Forening</dt>
            <dd class="text-base">{{ profile.associationName ?? 'Ingen foreningstilknytning' }}</dd>
          </div>
          <div>
            <dt class="mb-1 text-base text-gray-medium">Rolle</dt>
            <dd class="text-base">{{ roleNames[profile.role] }}</dd>
          </div>
        </dl>
        <p class="mt-4 text-base text-gray-medium">
          Din rolle bestemmer, hvilke funktioner du har adgang til. Den kan ikke ændres fra profilsiden.
        </p>
      </section>

      <footer
        v-if="profile"
        class="flex items-center justify-between gap-5 pt-6 max-[540px]:items-start max-[540px]:flex-col"
      >
        <p class="text-base text-gray-medium">
          Bruger du en fælles computer? Husk at logge ud, når du er færdig.
        </p>
        <button
          class="action-button flex shrink-0 items-center gap-4 rounded-[4px] border-0 bg-brand text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          type="button"
          aria-label="Log ud"
          @click="logout"
        >
          Log ud <span aria-hidden="true">→</span>
        </button>
      </footer>
    </main>
  </div>
</template>
