<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getAssociationDirectory, type AssociationDirectoryEntry } from '../services/association.service'
import { UnauthorizedError } from '../services/auth.service'

const router = useRouter()
const searchQuery = ref('')
const associationId = ref('')
const fromDate = ref('')
const toDate = ref('')
const hasSearched = ref(false)
const associations = ref<AssociationDirectoryEntry[]>([])
const isLoadingAssociations = ref(true)
const associationsError = ref('')

async function loadAssociations(): Promise<void> {
  isLoadingAssociations.value = true
  associationsError.value = ''
  try {
    associations.value = await getAssociationDirectory()
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: '/' } })
      return
    }
    associationsError.value = error instanceof Error
      ? error.message
      : 'Foreningerne kunne ikke hentes.'
  } finally {
    isLoadingAssociations.value = false
  }
}

onMounted(loadAssociations)

function submitSearch(): void {
  hasSearched.value = true
}

function resetSearch(): void {
  searchQuery.value = ''
  associationId.value = ''
  fromDate.value = ''
  toDate.value = ''
  hasSearched.value = false
}
</script>

<template>
  <div class="flex-1 bg-white font-sans text-gray-dark">
    <main class="mx-auto w-full max-w-[1440px] px-[6.7%] pt-14 pb-10 max-[700px]:px-5 max-[700px]:pt-9">
      <header class="mb-7">
        <p class="mb-3 text-sm font-bold tracking-[0.16em] text-brand uppercase">
          Foreningernes fælles register
        </p>
        <h1 class="text-3xl leading-tight font-bold max-[540px]:text-2xl">
          Find rekvisitter til din næste forestilling
        </h1>
        <p class="mt-2 text-lg text-gray-medium max-[540px]:text-base">
          Søg på tværs af foreningerne, og find det, du mangler.
        </p>
      </header>

      <form class="max-w-[900px]" @submit.prevent="submitSearch">
        <div class="mb-4">
          <label for="prop-search" class="mb-2 block text-base font-bold">
            Hvad leder du efter?
          </label>
          <div class="flex items-end gap-3 max-[540px]:flex-col max-[540px]:items-stretch">
            <div class="relative flex-1">
              <svg
                class="absolute top-1/2 left-5 size-5 -translate-y-1/2 text-gray-medium"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                aria-hidden="true"
              >
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                id="prop-search"
                v-model.trim="searchQuery"
                class="h-14 w-full rounded-md border border-gray-light bg-white pr-4 pl-14 text-lg focus-visible:outline-2 focus-visible:outline-brand"
                type="search"
                autocomplete="off"
                placeholder="Søg fx efter en stol, kuffert eller lampe"
              />
            </div>
            <button
              class="h-14 shrink-0 rounded-md bg-brand px-8 text-lg font-bold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[540px]:w-full"
              type="submit"
            >
              Søg
            </button>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
          <label class="grid gap-2 text-base font-bold" for="association-filter">
            Forening
            <select
              id="association-filter"
              v-model="associationId"
              :disabled="isLoadingAssociations || !!associationsError"
              :aria-busy="isLoadingAssociations"
              class="h-[50px] w-full rounded-md border border-gray-light bg-white px-4 font-normal focus-visible:outline-2 focus-visible:outline-brand"
            >
              <option value="">Alle foreninger</option>
              <option v-if="isLoadingAssociations" value="" disabled>Henter foreninger…</option>
              <option
                v-for="association in associations"
                :key="association.id"
                :value="association.id"
              >
                {{ association.name }}
              </option>
            </select>
          </label>
          <label class="grid gap-2 text-base font-bold" for="from-date">
            <span>Fra dato <span class="font-normal text-gray-medium">(valgfrit)</span></span>
            <input
              id="from-date"
              v-model="fromDate"
              class="h-[50px] w-full rounded-md border border-gray-light bg-white px-4 font-normal focus-visible:outline-2 focus-visible:outline-brand"
              type="date"
            />
          </label>
          <label class="grid gap-2 text-base font-bold" for="to-date">
            <span>Til dato <span class="font-normal text-gray-medium">(valgfrit)</span></span>
            <input
              id="to-date"
              v-model="toDate"
              class="h-[50px] w-full rounded-md border border-gray-light bg-white px-4 font-normal focus-visible:outline-2 focus-visible:outline-brand"
              type="date"
            />
          </label>
        </div>
        <p v-if="associationsError" class="mt-3 flex items-center gap-3 text-sm text-brand" role="alert">
          <span>{{ associationsError }}</span>
          <button
            class="cursor-pointer border-0 bg-transparent p-0 text-brand underline underline-offset-2"
            type="button"
            @click="loadAssociations"
          >
            Prøv igen
          </button>
        </p>

        <div class="mt-4 flex items-center justify-between gap-4 text-sm text-gray-medium max-[540px]:items-start">
          <p>Vælg begge datoer for kun at se rekvisitter, der er ledige i perioden.</p>
          <button
            class="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            type="button"
            @click="resetSearch"
          >
            Nulstil
          </button>
        </div>
      </form>

      <section class="mt-10 border-t border-[#e2e0e0] pt-8" aria-labelledby="results-heading">
        <h2 id="results-heading" class="sr-only">Søgeresultater</h2>
        <p v-if="hasSearched" class="py-8 text-center text-base text-gray-medium" role="status">
          Fællessøgning efter rekvisitter er endnu ikke tilgængelig.
        </p>
        <p v-else class="py-8 text-center text-base text-gray-medium">
          Rekvisitter på tværs af foreningerne vises her.
        </p>
      </section>
    </main>
  </div>
</template>
