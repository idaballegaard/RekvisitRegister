<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { login, requestPasswordReset } from '../services/auth.service'

const router = useRouter()
const passwordVisible = ref(false)
const userName = ref('')
const password = ref('')
const resetUserName = ref('')
const resetEmail = ref('')
const isSubmitting = ref(false)
const isRequestingReset = ref(false)
const showForgotPassword = ref(false)
const errorMessage = ref('')
const resetErrorMessage = ref('')
const resetMessage = ref('')

async function submitLogin(): Promise<void> {
  isSubmitting.value = true
  errorMessage.value = ''

  try {
    await login({ userName: userName.value, password: password.value })
    password.value = ''
    await router.replace({ name: 'home' })
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Login kunne ikke gennemføres.'
  } finally {
    isSubmitting.value = false
  }
}

async function submitForgotPassword(): Promise<void> {
  isRequestingReset.value = true
  resetErrorMessage.value = ''
  resetMessage.value = ''
  try {
    await requestPasswordReset({ userName: resetUserName.value, email: resetEmail.value })
    resetMessage.value = 'Hvis brugernavn og e-mailadresse matcher en konto, sender vi et link til nulstilling.'
  } catch (error) {
    resetErrorMessage.value = error instanceof Error
      ? error.message
      : 'Anmodningen kunne ikke gennemføres.'
  } finally {
    isRequestingReset.value = false
  }
}
</script>

<template>
  <div
    class="flex flex-1 flex-col border-t-[6px] border-brand bg-white font-sans text-gray-dark"
  >
    <header
      class="flex min-h-[78px] items-center justify-between border-b border-[#e2e0e0] px-[4.3%] max-[540px]:min-h-[68px] max-[540px]:px-5"
    >
      <a
        class="text-xl font-bold text-brand no-underline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand max-[540px]:text-lg"
        href="#login"
      >
        Rekvisit Register
      </a>
      <span
        class="text-sm text-gray-medium max-[540px]:max-w-[115px] max-[540px]:text-right max-[540px]:text-xs"
      >
        Esbjerg Amatørteater Råd
      </span>
    </header>

    <main
      id="login"
      class="grid flex-1 place-items-center px-6 pt-[50px] pb-[44px] max-[540px]:px-[22px] max-[540px]:py-[46px]"
    >
      <section class="w-full max-w-[340px]" aria-labelledby="login-heading">
        <h1 id="login-heading" class="page-title mb-1.5">
          Velkommen tilbage
        </h1>
        <p class="mt-0 mb-[18px] text-base leading-[1.45] text-gray-medium">
          Log ind for at finde, dele og holde styr på rekvisitter.
        </p>

        <form class="flex flex-col" @submit.prevent="submitLogin">
          <label for="userName" class="mb-[9px] text-base font-bold">Brugernavn</label>
          <input
            id="userName"
            name="userName"
            type="text"
            autocomplete="username"
            placeholder="Dit brugernavn"
            v-model="userName"
            required
            class="mb-[17px] h-control w-full rounded-[5px] border border-gray-light bg-white px-[10px] text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand"
          />

          <label for="password" class="mb-[9px] text-base font-bold">Adgangskode</label>
          <div class="relative">
            <input
              id="password"
              name="password"
              :type="passwordVisible ? 'text' : 'password'"
              autocomplete="current-password"
              v-model="password"
              required
              class="h-control w-full rounded-[5px] border border-gray-light bg-white py-0 pr-20 pl-[10px] text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand"
            />
            <button
              class="absolute top-0 right-0 h-control cursor-pointer border-0 bg-transparent px-[11px] text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand"
              type="button"
              :aria-label="passwordVisible ? 'Skjul adgangskode' : 'Vis adgangskode'"
              @click="passwordVisible = !passwordVisible"
            >
              {{ passwordVisible ? 'Skjul' : 'Vis' }}
            </button>
          </div>

          <button
            class="mt-3 mb-5 ml-auto border-0 bg-transparent p-0 text-base text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand"
            type="button"
            aria-label="Glemt adgangskode?"
            @click="showForgotPassword = !showForgotPassword; resetErrorMessage = ''; resetMessage = ''"
          >
            Glemt adgangskode?
          </button>

          <button
            class="action-button flex w-full cursor-pointer items-center justify-center gap-4 rounded-[5px] border-0 bg-brand font-bold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand"
            type="submit"
            :disabled="isSubmitting"
            :aria-busy="isSubmitting"
          >
            <span>{{ isSubmitting ? 'Logger ind…' : 'Log ind' }}</span>
            <span aria-hidden="true">→</span>
          </button>
          <p v-if="errorMessage" class="mt-[9px] text-base text-brand" role="alert">
            {{ errorMessage }}
          </p>
        </form>
        <form
          v-if="showForgotPassword"
          aria-label="Anmod om nulstilling"
          class="mb-4 flex flex-col border-t border-[#d8d6d6] pt-3"
          @submit.prevent="submitForgotPassword"
        >
          <label for="reset-user-name" class="mb-2 text-base font-bold">Brugernavn</label>
          <input
            id="reset-user-name"
            v-model.trim="resetUserName"
            name="resetUserName"
            type="text"
            autocomplete="username"
            minlength="3"
            maxlength="32"
            required
            class="mb-3 h-control w-full rounded-[5px] border border-gray-light bg-white px-[10px] text-base focus-visible:outline-2 focus-visible:outline-brand"
          />
          <label for="reset-email" class="mb-2 text-base font-bold">E-mailadresse</label>
          <input
            id="reset-email"
            v-model.trim="resetEmail"
            name="resetEmail"
            type="email"
            autocomplete="email"
            required
            class="mb-3 h-control w-full rounded-[5px] border border-gray-light bg-white px-[10px] text-base focus-visible:outline-2 focus-visible:outline-brand"
          />
          <button
            class="action-button rounded-[5px] border-0 bg-[#f5eded] font-bold text-brand disabled:opacity-60"
            type="submit"
            :disabled="isRequestingReset"
          >
            {{ isRequestingReset ? 'Sender…' : 'Send nulstillingslink' }}
          </button>
          <p v-if="resetMessage" class="mt-2 text-base text-gray-medium" role="status">
            {{ resetMessage }}
          </p>
          <p v-if="resetErrorMessage" class="mt-2 text-base text-brand" role="alert">
            {{ resetErrorMessage }}
          </p>
        </form>

        <div class="mt-[15px] border-t border-[#d8d6d6] pt-[14px]">
          <h2 class="text-sm leading-[1.3] font-bold">Har du ikke adgang?</h2>
          <p class="mt-1.5 text-base leading-[1.45] text-gray-medium">
            Kontakt din foreningsansvarlige for at blive oprettet.
          </p>
        </div>
      </section>
    </main>

  </div>
</template>